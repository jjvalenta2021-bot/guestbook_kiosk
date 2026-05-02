import React, { useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { createPageUrl } from '../utils';
import { base44 } from '@/api/base44Client';
import {
  Upload, CheckCircle, AlertCircle, Loader2,
  HardDrive, Trash2, RefreshCw, ChevronRight, Film, User,
} from 'lucide-react';
import { format, parseISO } from 'date-fns';
import { Button }   from '@/components/ui/button';
import { Input }    from '@/components/ui/input';
import { Label }    from '@/components/ui/label';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { Badge }    from '@/components/ui/badge';
import { useLocalVideoStore } from '../kiosk/hooks/useLocalVideoStore';

/**
 * BulkUpload
 *
 * Operator-facing end-of-event page. Shows all videos currently stored on
 * the device and lets the operator upload any that haven't already been
 * synced by the background WiFi queue.
 *
 * Most videos will already be marked uploaded=true if WiFi was available
 * during the event. This page handles the remainder and provides a final
 * "clear device" step.
 *
 * Route:  /BulkUpload
 * Access: No kiosk params needed — this is admin use, not guest-facing.
 *
 * Add to pages.config.js:
 *   import BulkUpload from './pages/BulkUpload';
 *   "BulkUpload": BulkUpload,
 */

function formatBytes(bytes) {
  if (!bytes) return '0 B';
  const u = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(1024));
  return `${(bytes / Math.pow(1024, i)).toFixed(1)} ${u[i]}`;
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
  } catch (_) { return null; }
}

export default function BulkUpload() {
  const navigate = useNavigate();
  const {
    videos, loading, storageInfo,
    getBlob, markUploaded, deleteAllUploaded,
  } = useLocalVideoStore();

  const [eventCode,     setEventCode]     = useState('');
  const [wedding,       setWedding]       = useState(null);
  const [lookupError,   setLookupError]   = useState('');
  const [lookupLoading, setLookupLoading] = useState(false);

  const [uploading,      setUploading]      = useState(false);
  const [uploadResults,  setUploadResults]  = useState([]);
  const [totalDone,      setTotalDone]      = useState(0);
  const [cleanedUp,      setCleanedUp]      = useState(false);

  const pendingVideos  = videos.filter(v => !v.uploaded && (!wedding || v.eventCode === eventCode.trim().toUpperCase()));
  const storagePercent = storageInfo.quota ? Math.round((storageInfo.used / storageInfo.quota) * 100) : 0;
  const allDone        = uploadResults.length > 0 && uploadResults.every(r => r.status === 'done' || r.status === 'error');
  const successCount   = uploadResults.filter(r => r.status === 'done').length;
  const errorCount     = uploadResults.filter(r => r.status === 'error').length;

  // ── Step 1: Look up event ─────────────────────────────────────────────────
  const handleLookup = useCallback(async () => {
    const code = eventCode.trim().toUpperCase();
    if (!code) return;
    setLookupError('');
    setLookupLoading(true);
    try {
      const results = await base44.entities.Wedding.filter({ wedding_code: code });
      if (!results.length) {
        setLookupError('No event found with that code. Please check and try again.');
        setWedding(null);
      } else {
        setWedding(results[0]);
      }
    } catch (_) {
      setLookupError('Could not reach the server. Check your connection and try again.');
    } finally {
      setLookupLoading(false);
    }
  }, [eventCode]);

  // ── Step 2: Upload remaining pending videos ───────────────────────────────
  const handleBulkUpload = useCallback(async () => {
    if (!wedding || !pendingVideos.length) return;
    setUploading(true);
    setTotalDone(0);
    setUploadResults(pendingVideos.map(v => ({ id: v.id, status: 'pending' })));

    let done = 0;
    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + 30);

    for (const video of pendingVideos) {
      setUploadResults(prev => prev.map(r => r.id === video.id ? { ...r, status: 'uploading' } : r));

      try {
        const blob = await getBlob(video.id);
        if (!blob) throw new Error('Video data not found on device');

        // Upload video
        const videoFile    = new File([blob], `kiosk-${video.id}.webm`, { type: blob.type || 'video/webm' });
        const uploadResult = await base44.integrations.Core.UploadFile({ file: videoFile });
        const file_url     = uploadResult.file_url;

        // Thumbnail
        let thumbnail_url = null;
        const thumbBlob   = await generateThumbnail(blob);
        if (thumbBlob) {
          try {
            const thumbFile   = new File([thumbBlob], `thumb-${video.id}.jpg`, { type: 'image/jpeg' });
            const thumbResult = await base44.integrations.Core.UploadFile({ file: thumbFile });
            thumbnail_url     = thumbResult.file_url;
          } catch (_) {}
        }

        // Create entity
        await base44.entities.Video.create({
          wedding_id:    wedding.id,
          guest_name:    video.guestName,
          file_url,
          thumbnail_url,
          expires_at:    expiresAt.toISOString(),
          source:        'kiosk',
          recorded_at:   video.recordedAt,
        });

        await markUploaded(video.id);
        done++;
        setTotalDone(done);
        setUploadResults(prev => prev.map(r => r.id === video.id ? { ...r, status: 'done' } : r));
      } catch (err) {
        setUploadResults(prev => prev.map(r =>
          r.id === video.id ? { ...r, status: 'error', error: err.message } : r
        ));
      }
    }

    setUploading(false);
  }, [wedding, pendingVideos, getBlob, markUploaded]);

  // ── Step 3: Clean up ──────────────────────────────────────────────────────
  const handleCleanUp = useCallback(async () => {
    await deleteAllUploaded();
    setCleanedUp(true);
  }, [deleteAllUploaded]);

  // ── Render ────────────────────────────────────────────────────────────────
  return (
    <div className="min-h-screen py-10 px-4 sm:px-6 lg:px-8 bg-gradient-to-br from-rose-50 via-white to-pink-50">
      <div className="max-w-2xl mx-auto space-y-6">

        {/* Header */}
        <div className="text-center">
          <div className="inline-flex items-center justify-center w-14 h-14 rounded-full bg-gradient-to-br from-teal-400 to-teal-600 mb-4">
            <Upload className="w-7 h-7 text-white" />
          </div>
          <h1 className="text-2xl font-bold text-gray-800">Bulk Video Upload</h1>
          <p className="text-gray-500 mt-1 text-sm">
            Upload any locally stored videos that haven't synced yet
          </p>
        </div>

        {/* Storage usage */}
        <Card>
          <CardContent className="pt-5 pb-4">
            <div className="flex items-center gap-3 mb-2">
              <HardDrive className="w-4 h-4 text-gray-400" />
              <span className="text-sm font-medium text-gray-700">Device storage</span>
              <span className="ml-auto text-sm text-gray-500">
                {formatBytes(storageInfo.used)} used
                {storageInfo.quota ? ` of ${formatBytes(storageInfo.quota)}` : ''}
              </span>
            </div>
            {storageInfo.quota > 0 && <Progress value={storagePercent} className="h-1.5" />}
            {storagePercent > 80 && (
              <p className="text-xs text-amber-600 mt-2 flex items-center gap-1">
                <AlertCircle className="w-3 h-3" /> Storage is getting full — upload soon.
              </p>
            )}
          </CardContent>
        </Card>

        {/* Video list */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <Film className="w-4 h-4 text-teal-500" />
              Videos on this device
            </CardTitle>
          </CardHeader>
          <CardContent>
            {loading ? (
              <div className="flex items-center gap-2 text-sm text-gray-500">
                <Loader2 className="w-4 h-4 animate-spin" /> Loading…
              </div>
            ) : videos.length === 0 ? (
              <p className="text-sm text-gray-500">No videos stored on this device.</p>
            ) : (
              <div className="space-y-2">
                {videos.map(v => {
                  const result = uploadResults.find(r => r.id === v.id);
                  return (
                    <div key={v.id} className="flex items-center gap-3 py-2 border-b border-gray-100 last:border-0">
                      <User className="w-4 h-4 text-gray-400 flex-shrink-0" />
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium text-gray-800 truncate">{v.guestName}</p>
                        <p className="text-xs text-gray-400">
                          {format(parseISO(v.recordedAt), 'MMM d, h:mm a')} · {formatBytes(v.sizeBytes)} · {v.eventCode}
                        </p>
                        {result?.error && (
                          <p className="text-xs text-red-500 mt-0.5">{result.error}</p>
                        )}
                      </div>
                      {result?.status === 'uploading' && <Loader2 className="w-4 h-4 text-teal-500 animate-spin" />}
                      {result?.status === 'done'      && <CheckCircle className="w-4 h-4 text-green-500" />}
                      {result?.status === 'error'     && <AlertCircle className="w-4 h-4 text-red-500" />}
                      {v.uploaded && !result           && <Badge variant="outline" className="text-xs text-green-600 border-green-300">Synced</Badge>}
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Step 1 — Event code lookup */}
        {!wedding ? (
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Step 1 — Enter event code</CardTitle>
              <CardDescription>
                Enter the event code from your dashboard to link these videos to the correct wedding.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="space-y-1.5">
                <Label htmlFor="code-input">Event code</Label>
                <div className="flex gap-2">
                  <Input
                    id="code-input"
                    value={eventCode}
                    onChange={e => setEventCode(e.target.value.toUpperCase())}
                    onKeyDown={e => e.key === 'Enter' && handleLookup()}
                    placeholder="e.g. AB12CD"
                    className="font-mono tracking-widest uppercase"
                    maxLength={8}
                  />
                  <Button
                    onClick={handleLookup}
                    disabled={!eventCode.trim() || lookupLoading}
                    className="bg-gradient-to-r from-teal-500 to-teal-600 text-white"
                  >
                    {lookupLoading
                      ? <Loader2 className="w-4 h-4 animate-spin" />
                      : <ChevronRight className="w-4 h-4" />
                    }
                  </Button>
                </div>
              </div>
              {lookupError && (
                <p className="text-sm text-red-500 flex items-center gap-1">
                  <AlertCircle className="w-4 h-4" /> {lookupError}
                </p>
              )}
            </CardContent>
          </Card>

        ) : (
          /* Step 2 — Upload */
          <Card>
            <CardHeader>
              <CardTitle className="text-base flex items-center justify-between">
                <span>Step 2 — Upload to {wedding.couple_names ?? 'event'}</span>
                <Button variant="ghost" size="sm" onClick={() => { setWedding(null); setUploadResults([]); setTotalDone(0); }}>
                  Change
                </Button>
              </CardTitle>
              <CardDescription>
                {pendingVideos.length} video{pendingVideos.length !== 1 ? 's' : ''} pending · event code{' '}
                <span className="font-mono font-semibold text-teal-600">{eventCode}</span>
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">

              {/* Progress bar */}
              {uploadResults.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-sm text-gray-600">
                    <span>
                      {totalDone} / {uploadResults.length} uploaded
                      {errorCount > 0 && <span className="text-red-500 ml-2">· {errorCount} failed</span>}
                    </span>
                    <span>{Math.round((totalDone / uploadResults.length) * 100)}%</span>
                  </div>
                  <Progress value={(totalDone / uploadResults.length) * 100} className="h-2" />
                </div>
              )}

              {!allDone ? (
                <Button
                  onClick={handleBulkUpload}
                  disabled={uploading || pendingVideos.length === 0}
                  className="w-full bg-gradient-to-r from-teal-500 to-teal-600 hover:from-teal-600 hover:to-teal-700 text-white"
                >
                  {uploading
                    ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" /> Uploading…</>
                    : <><Upload className="w-4 h-4 mr-2" /> Upload {pendingVideos.length} video{pendingVideos.length !== 1 ? 's' : ''}</>
                  }
                </Button>
              ) : (
                <div className="space-y-3">
                  <div className="flex items-center gap-2 p-3 bg-green-50 rounded-lg">
                    <CheckCircle className="w-5 h-5 text-green-500 flex-shrink-0" />
                    <p className="text-sm text-green-700">
                      {successCount} video{successCount !== 1 ? 's' : ''} uploaded successfully
                      {errorCount > 0 && ` · ${errorCount} failed`}
                    </p>
                  </div>

                  {errorCount > 0 && (
                    <Button variant="outline" onClick={handleBulkUpload} className="w-full">
                      <RefreshCw className="w-4 h-4 mr-2" /> Retry failed uploads
                    </Button>
                  )}

                  {!cleanedUp ? (
                    <Button
                      variant="outline"
                      onClick={handleCleanUp}
                      className="w-full text-red-600 border-red-200 hover:bg-red-50"
                    >
                      <Trash2 className="w-4 h-4 mr-2" /> Clear uploaded videos from device
                    </Button>
                  ) : (
                    <div className="flex items-center gap-2 p-3 bg-gray-50 rounded-lg">
                      <CheckCircle className="w-4 h-4 text-gray-400" />
                      <p className="text-sm text-gray-500">Device storage cleared.</p>
                    </div>
                  )}

                  <Button
                    onClick={() => navigate(createPageUrl('Dashboard'))}
                    className="w-full bg-gradient-to-r from-rose-500 to-pink-500 text-white"
                  >
                    Go to dashboard
                  </Button>
                </div>
              )}
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}
