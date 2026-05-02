import { useState, useEffect, useRef, useCallback } from 'react';
import { base44 } from '@/api/base44Client';

/**
 * useLocalVideoStore
 *
 * Stores kiosk video recordings in IndexedDB so the tablet can operate
 * fully offline during an event. When a WiFi connection is detected, a
 * background queue uploads pending videos to the cloud silently — no UI
 * required, no operator action needed.
 *
 * ─── IndexedDB schema (DB: "kioskVideoDB", store: "kiosk_videos") ──────────
 *   id          {string}  Auto-generated unique ID
 *   eventCode   {string}  The wedding/event code (e.g. "AB12CD")
 *   guestName   {string}  Name the guest entered
 *   recordedAt  {string}  ISO timestamp of the recording
 *   blob        {Blob}    Raw video blob (NOT returned in list — stays on disk)
 *   sizeBytes   {number}  blob.size, stored separately for display without loading blobs
 *   uploaded    {boolean} true once successfully synced to the cloud
 *   uploadedAt  {string|null} ISO timestamp when upload completed
 *
 * ─── Background WiFi sync ───────────────────────────────────────────────────
 * On mount (and every hour), the hook checks navigator.onLine and attempts
 * to upload any pending (uploaded: false) videos. Each video is uploaded
 * to the same Cloudinary/base44 endpoint used by GuestUpload, then the
 * entity record is created identically to a normal guest upload.
 * On failure it backs off and retries on the next cycle.
 *
 * ─── Exported API ───────────────────────────────────────────────────────────
 *   videos           {array}    Metadata list (no blobs). Sorted newest first.
 *   loading          {boolean}
 *   storageInfo      {object}   { used, quota } in bytes
 *   saveVideo        {fn}       Save a new recording locally.
 *   getBlob          {fn}       Retrieve a raw Blob by ID (for manual bulk upload).
 *   markUploaded     {fn}       Mark a video as uploaded (called by bulk upload page).
 *   deleteVideo      {fn}       Delete a single video by ID.
 *   deleteAllUploaded {fn}      Clear all successfully uploaded videos from device.
 *   refresh          {fn}       Force-refresh the video list.
 */

const DB_NAME    = 'kioskVideoDB';
const DB_VERSION = 1;
const STORE      = 'kiosk_videos';
const SYNC_INTERVAL_MS = 60 * 60 * 1000; // 1 hour

function openDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = e => {
      const db = e.target.result;
      if (!db.objectStoreNames.contains(STORE)) {
        const store = db.createObjectStore(STORE, { keyPath: 'id' });
        store.createIndex('eventCode', 'eventCode', { unique: false });
        store.createIndex('uploaded',  'uploaded',  { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror   = () => reject(req.error);
  });
}

function genId() {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

async function generateThumbnail(blob) {
  try {
    const url   = URL.createObjectURL(blob);
    const video = document.createElement('video');
    video.src         = url;
    video.currentTime = 1;
    await new Promise(res => { video.onloadeddata = res; });
    const canvas = document.createElement('canvas');
    canvas.width  = 640;
    canvas.height = 360;
    canvas.getContext('2d').drawImage(video, 0, 0, 640, 360);
    URL.revokeObjectURL(url);
    return new Promise(res => canvas.toBlob(res, 'image/jpeg', 0.8));
  } catch (_) {
    return null;
  }
}

async function uploadOneVideo(record, blob) {
  // 1. Upload video file
  const videoFile  = new File([blob], `kiosk-${record.id}.webm`, { type: blob.type || 'video/webm' });
  const uploadResult = await base44.integrations.Core.UploadFile({ file: videoFile });
  const file_url   = uploadResult.file_url;

  // 2. Generate + upload thumbnail
  let thumbnail_url = null;
  const thumbBlob   = await generateThumbnail(blob);
  if (thumbBlob) {
    try {
      const thumbFile   = new File([thumbBlob], `thumb-${record.id}.jpg`, { type: 'image/jpeg' });
      const thumbResult = await base44.integrations.Core.UploadFile({ file: thumbFile });
      thumbnail_url     = thumbResult.file_url;
    } catch (_) {}
  }

  // 3. Create Video entity — identical schema to GuestUpload.jsx
  const expiresAt = new Date();
  expiresAt.setDate(expiresAt.getDate() + 30);

  await base44.entities.Video.create({
    wedding_id:    record.weddingId,   // resolved during save by looking up the event code
    guest_name:    record.guestName,
    file_url,
    thumbnail_url,
    expires_at:    expiresAt.toISOString(),
    source:        'kiosk',
    recorded_at:   record.recordedAt,
  });
}

export function useLocalVideoStore() {
  const [videos,      setVideos]      = useState([]);
  const [loading,     setLoading]     = useState(true);
  const [storageInfo, setStorageInfo] = useState({ used: 0, quota: 0 });
  const syncRunning = useRef(false);

  // ── Storage estimate ──────────────────────────────────────────────────────
  const refreshStorageInfo = useCallback(async () => {
    try {
      if (navigator.storage?.estimate) {
        const { usage, quota } = await navigator.storage.estimate();
        setStorageInfo({ used: usage ?? 0, quota: quota ?? 0 });
      }
    } catch (_) {}
  }, []);

  // ── Load metadata list (no blobs) ─────────────────────────────────────────
  const refresh = useCallback(async () => {
    try {
      const db  = await openDB();
      const tx  = db.transaction(STORE, 'readonly');
      const req = tx.objectStore(STORE).getAll();
      await new Promise((res, rej) => { req.onsuccess = res; req.onerror = rej; });
      const rows = (req.result ?? []).map(({ blob: _b, ...meta }) => meta);
      setVideos(rows.sort((a, b) => new Date(b.recordedAt) - new Date(a.recordedAt)));
    } catch (err) {
      console.error('[kiosk] refresh failed:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  // ── Background WiFi sync ──────────────────────────────────────────────────
  const runSync = useCallback(async () => {
    if (syncRunning.current || !navigator.onLine) return;
    syncRunning.current = true;

    try {
      const db  = await openDB();
      const tx  = db.transaction(STORE, 'readonly');
      const idx = tx.objectStore(STORE).index('uploaded');
      const req = idx.getAll(IDBKeyRange.only(false));
      await new Promise((res, rej) => { req.onsuccess = res; req.onerror = rej; });
      const pending = req.result ?? [];

      for (const record of pending) {
        if (!navigator.onLine) break;
        try {
          const blobTx  = db.transaction(STORE, 'readonly');
          const blobReq = blobTx.objectStore(STORE).get(record.id);
          await new Promise((res, rej) => { blobReq.onsuccess = res; blobReq.onerror = rej; });
          const blob = blobReq.result?.blob;
          if (!blob) continue;

          // Resolve weddingId from eventCode if not already stored
          let weddingId = record.weddingId;
          if (!weddingId) {
            const weddings = await base44.entities.Wedding.filter({ wedding_code: record.eventCode });
            weddingId = weddings[0]?.id;
            if (!weddingId) continue;
          }

          await uploadOneVideo({ ...record, weddingId }, blob);

          // Mark uploaded in DB
          const writeTx    = db.transaction(STORE, 'readwrite');
          const writeStore  = writeTx.objectStore(STORE);
          const getReq      = writeStore.get(record.id);
          await new Promise((res, rej) => { getReq.onsuccess = res; getReq.onerror = rej; });
          if (getReq.result) {
            writeStore.put({ ...getReq.result, uploaded: true, uploadedAt: new Date().toISOString() });
          }
          await new Promise((res, rej) => { writeTx.oncomplete = res; writeTx.onerror = rej; });

        } catch (uploadErr) {
          // Silent fail — will retry on next sync cycle
          console.warn('[kiosk] background upload failed for', record.id, uploadErr.message);
        }
      }
    } catch (err) {
      console.warn('[kiosk] sync error:', err);
    } finally {
      syncRunning.current = false;
      await refresh();
    }
  }, [refresh]);

  useEffect(() => {
    refresh();
    refreshStorageInfo();

    // Run sync immediately on mount, then every hour
    runSync();
    const interval = setInterval(runSync, SYNC_INTERVAL_MS);

    // Also sync whenever the device comes back online
    window.addEventListener('online', runSync);

    return () => {
      clearInterval(interval);
      window.removeEventListener('online', runSync);
    };
  }, [refresh, refreshStorageInfo, runSync]);

  // ── saveVideo ─────────────────────────────────────────────────────────────
  const saveVideo = useCallback(async ({ eventCode, guestName, blob }) => {
    // Pre-resolve weddingId while we have a connection (optional — sync will resolve it too)
    let weddingId = null;
    if (navigator.onLine) {
      try {
        const weddings = await base44.entities.Wedding.filter({ wedding_code: eventCode });
        weddingId = weddings[0]?.id ?? null;
      } catch (_) {}
    }

    const record = {
      id:         genId(),
      eventCode:  eventCode?.trim().toUpperCase(),
      weddingId,
      guestName:  guestName?.trim() || 'Anonymous Guest',
      recordedAt: new Date().toISOString(),
      blob,
      sizeBytes:  blob.size,
      uploaded:   false,
      uploadedAt: null,
    };

    const db = await openDB();
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put(record);
    await new Promise((res, rej) => { tx.oncomplete = res; tx.onerror = rej; });
    await refresh();
    await refreshStorageInfo();

    // Attempt immediate upload if online
    runSync();

    const { blob: _b, ...meta } = record;
    return meta;
  }, [refresh, refreshStorageInfo, runSync]);

  // ── getBlob ───────────────────────────────────────────────────────────────
  const getBlob = useCallback(async (id) => {
    const db  = await openDB();
    const tx  = db.transaction(STORE, 'readonly');
    const req = tx.objectStore(STORE).get(id);
    await new Promise((res, rej) => { req.onsuccess = res; req.onerror = rej; });
    return req.result?.blob ?? null;
  }, []);

  // ── markUploaded ─────────────────────────────────────────────────────────
  const markUploaded = useCallback(async (id) => {
    const db    = await openDB();
    const tx    = db.transaction(STORE, 'readwrite');
    const store = tx.objectStore(STORE);
    const req   = store.get(id);
    await new Promise((res, rej) => { req.onsuccess = res; req.onerror = rej; });
    if (req.result) store.put({ ...req.result, uploaded: true, uploadedAt: new Date().toISOString() });
    await new Promise((res, rej) => { tx.oncomplete = res; tx.onerror = rej; });
    await refresh();
  }, [refresh]);

  // ── deleteVideo ───────────────────────────────────────────────────────────
  const deleteVideo = useCallback(async (id) => {
    const db = await openDB();
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).delete(id);
    await new Promise((res, rej) => { tx.oncomplete = res; tx.onerror = rej; });
    await refresh();
    await refreshStorageInfo();
  }, [refresh, refreshStorageInfo]);

  // ── deleteAllUploaded ─────────────────────────────────────────────────────
  const deleteAllUploaded = useCallback(async () => {
    const db    = await openDB();
    const tx    = db.transaction(STORE, 'readwrite');
    const store = tx.objectStore(STORE);
    const req   = store.index('uploaded').getAllKeys(IDBKeyRange.only(true));
    await new Promise((res, rej) => { req.onsuccess = res; req.onerror = rej; });
    for (const key of req.result ?? []) store.delete(key);
    await new Promise((res, rej) => { tx.oncomplete = res; tx.onerror = rej; });
    await refresh();
    await refreshStorageInfo();
  }, [refresh, refreshStorageInfo]);

  return {
    videos,
    loading,
    storageInfo,
    saveVideo,
    getBlob,
    markUploaded,
    deleteVideo,
    deleteAllUploaded,
    refresh,
  };
}
