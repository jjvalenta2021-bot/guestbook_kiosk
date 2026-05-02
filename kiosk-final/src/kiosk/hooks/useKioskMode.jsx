import { useMemo } from 'react';

/**
 * useKioskMode
 *
 * Reads ?mode=kiosk&code=XXXXXX from the current URL.
 *
 * Returns:
 *   isKiosk    {boolean} — true when mode=kiosk is present
 *   eventCode  {string|null} — the event code from the URL (e.g. "AB12CD")
 *
 * Usage:
 *   const { isKiosk, eventCode } = useKioskMode();
 *
 * To activate kiosk mode on a tablet, navigate to:
 *   /KioskSplash?mode=kiosk&code=AB12CD
 *
 * The same params propagate through GuestUpload automatically so that
 * recordings are tagged to the correct event and saved locally.
 */
export function useKioskMode() {
  return useMemo(() => {
    const params = new URLSearchParams(window.location.search);
    return {
      isKiosk: params.get('mode') === 'kiosk',
      eventCode: params.get('code') ?? null,
    };
  }, []);
}
