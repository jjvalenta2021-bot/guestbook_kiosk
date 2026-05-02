import { useEffect, useRef, useCallback } from 'react';

/**
 * useIdleTimer
 *
 * Watches touch/mouse/keyboard events. If no activity occurs for `timeoutMs`
 * milliseconds, `onIdle` is called. Any new activity calls `onActive`.
 *
 * @param {object}   options
 * @param {function} options.onIdle      Called when user goes idle.
 * @param {function} [options.onActive]  Called when user becomes active again.
 * @param {number}   [options.timeoutMs] Idle threshold in ms. Default: 60000.
 * @param {boolean}  [options.enabled]   Set false to disable (e.g. outside kiosk mode).
 *
 * Usage:
 *   useIdleTimer({
 *     onIdle: () => setWarningVisible(true),
 *     onActive: () => setWarningVisible(false),
 *     timeoutMs: 60_000,
 *     enabled: isKiosk,
 *   });
 */
export function useIdleTimer({ onIdle, onActive, timeoutMs = 60_000, enabled = true }) {
  const timerRef   = useRef(null);
  const onIdleRef  = useRef(onIdle);
  const onActiveRef = useRef(onActive);

  useEffect(() => { onIdleRef.current  = onIdle;  }, [onIdle]);
  useEffect(() => { onActiveRef.current = onActive; }, [onActive]);

  const reset = useCallback(() => {
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => onIdleRef.current?.(), timeoutMs);
  }, [timeoutMs]);

  useEffect(() => {
    if (!enabled) return;

    const EVENTS = ['touchstart', 'touchmove', 'mousemove', 'mousedown', 'keydown', 'scroll'];

    const handleActivity = () => {
      onActiveRef.current?.();
      reset();
    };

    EVENTS.forEach(e => window.addEventListener(e, handleActivity, { passive: true }));
    reset();

    return () => {
      EVENTS.forEach(e => window.removeEventListener(e, handleActivity));
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [enabled, reset]);
}
