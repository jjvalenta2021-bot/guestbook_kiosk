import React, { useState, useEffect } from 'react';
import { Button } from '@/components/ui/button';

/**
 * IdleWarningOverlay
 *
 * Full-screen semi-transparent overlay with a countdown timer, shown when the
 * kiosk user has been idle. If the user taps "Keep going" the session resumes.
 * If they tap "Start over" (or the countdown reaches zero), the session resets
 * and navigates back to KioskSplash.
 *
 * Props:
 *   visible      {boolean}   Whether the overlay is showing.
 *   onContinue   {function}  Called when user taps "Keep going".
 *   onReset      {function}  Called when user taps "Start over" or countdown expires.
 *   countdownSec {number}    Seconds before auto-reset fires. Default: 30.
 */
export default function IdleWarningOverlay({ visible, onContinue, onReset, countdownSec = 30 }) {
  const [remaining, setRemaining] = useState(countdownSec);

  useEffect(() => {
    if (!visible) return;
    setRemaining(countdownSec);
    const interval = setInterval(() => {
      setRemaining(prev => {
        if (prev <= 1) {
          clearInterval(interval);
          onReset();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(interval);
  }, [visible, countdownSec, onReset]);

  if (!visible) return null;

  return (
    <div
      onClick={onContinue}
      style={{
        position:       'absolute',
        inset:          0,
        minHeight:      '100vh',
        background:     'rgba(0,0,0,0.65)',
        display:        'flex',
        alignItems:     'center',
        justifyContent: 'center',
        zIndex:         9999,
      }}
    >
      <div
        onClick={e => e.stopPropagation()}
        style={{
          background:   'var(--color-background-primary, #fff)',
          borderRadius: 16,
          padding:      '36px 28px',
          width:        'min(340px, 92vw)',
          display:      'flex',
          flexDirection:'column',
          alignItems:   'center',
          gap:          16,
          border:       '0.5px solid rgba(0,0,0,0.08)',
        }}
      >
        {/* Countdown ring */}
        <div style={{
          width:          72,
          height:         72,
          borderRadius:   '50%',
          border:         '2.5px solid #D4537E',
          display:        'flex',
          alignItems:     'center',
          justifyContent: 'center',
          fontSize:       28,
          fontWeight:     500,
          color:          '#D4537E',
        }}>
          {remaining}
        </div>

        <h2 style={{ fontSize: 18, fontWeight: 500, margin: 0, textAlign: 'center' }}>
          Still there?
        </h2>

        <p style={{ fontSize: 14, color: '#666', textAlign: 'center', lineHeight: 1.5, margin: 0 }}>
          This session will reset in {remaining} second{remaining !== 1 ? 's' : ''} if
          there's no activity.
        </p>

        <Button
          onClick={onContinue}
          className="w-full bg-gradient-to-r from-rose-500 to-pink-500 hover:from-rose-600 hover:to-pink-600 text-white"
          style={{ fontSize: 15, padding: '12px' }}
        >
          Yes, keep going
        </Button>

        <Button
          variant="outline"
          onClick={onReset}
          className="w-full"
          style={{ fontSize: 14 }}
        >
          Start over
        </Button>
      </div>
    </div>
  );
}
