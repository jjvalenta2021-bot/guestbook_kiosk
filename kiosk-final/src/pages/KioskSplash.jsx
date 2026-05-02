import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { createPageUrl } from '../utils';
import { base44 } from '@/api/base44Client';
import { useQuery } from '@tanstack/react-query';
import { Heart } from 'lucide-react';
import { format, parseISO } from 'date-fns';

/**
 * KioskSplash
 *
 * The full-screen attract screen shown when the kiosk is idle between guests.
 * Fetches the wedding/event details by event code so the couple's names and
 * date are displayed. Guests tap anywhere to begin the upload flow.
 *
 * Route:  /KioskSplash
 * Params: ?mode=kiosk&code=AB12CD
 *
 * Add to pages.config.js:
 *   import KioskSplash from './pages/KioskSplash';
 *   "KioskSplash": KioskSplash,
 *
 * On the tablet, point the browser (or Fully Kiosk Browser) to:
 *   https://your-app.base44.app/KioskSplash?mode=kiosk&code=AB12CD
 */
export default function KioskSplash() {
  const navigate  = useNavigate();
  const [pulse,   setPulse] = useState(true);

  const code = new URLSearchParams(window.location.search).get('code');

  const { data: wedding } = useQuery({
    queryKey: ['kiosk-splash-wedding', code],
    queryFn:  async () => {
      if (!code) return null;
      const results = await base44.entities.Wedding.filter({ wedding_code: code });
      return results[0] ?? null;
    },
    enabled: !!code,
    // Cache for 5 minutes — the splash screen doesn't need live data
    staleTime: 5 * 60 * 1000,
  });

  // Slow pulse on the tap-ring to draw attention
  useEffect(() => {
    const id = setInterval(() => setPulse(v => !v), 1200);
    return () => clearInterval(id);
  }, []);

  const handleTap = () => {
    navigate(
      `${createPageUrl('GuestUpload')}?mode=kiosk&code=${code ?? ''}`
    );
  };

  const coupleNames = wedding?.couple_names ?? 'the happy couple';
  const eventDate   = wedding?.wedding_date
    ? format(parseISO(wedding.wedding_date), 'do MMMM yyyy')
    : null;

  return (
    <div
      onClick={handleTap}
      style={{
        minHeight:       '100vh',
        background:      '#0f1a2e',
        display:         'flex',
        flexDirection:   'column',
        alignItems:      'center',
        justifyContent:  'center',
        gap:             28,
        padding:         '48px 32px',
        cursor:          'pointer',
        userSelect:      'none',
        WebkitUserSelect:'none',
      }}
    >
      {/* Heart badge */}
      <div style={{
        width:          80,
        height:         80,
        borderRadius:   '50%',
        background:     '#D4537E',
        display:        'flex',
        alignItems:     'center',
        justifyContent: 'center',
      }}>
        <Heart style={{ width: 40, height: 40, fill: 'white', color: 'white' }} />
      </div>

      {/* Heading */}
      <div style={{ textAlign: 'center' }}>
        <h1 style={{
          fontSize:    'clamp(28px, 5vw, 52px)',
          fontWeight:  500,
          color:       '#ffffff',
          lineHeight:  1.2,
          margin:      '0 0 12px',
        }}>
          Leave a video message
        </h1>
        <p style={{ fontSize: 'clamp(16px, 2.5vw, 24px)', color: 'rgba(255,255,255,0.6)', margin: 0 }}>
          for {coupleNames}
        </p>
        {eventDate && (
          <p style={{ fontSize: 16, color: 'rgba(255,255,255,0.3)', marginTop: 8 }}>
            {eventDate}
          </p>
        )}
      </div>

      {/* Tap prompt */}
      <div style={{
        border:       `1.5px solid rgba(255,255,255,${pulse ? 0.55 : 0.15})`,
        borderRadius: 99,
        padding:      '18px 48px',
        marginTop:    8,
        transition:   'border-color 0.9s ease',
      }}>
        <p style={{
          fontSize:   'clamp(16px, 2vw, 22px)',
          color:      `rgba(255,255,255,${pulse ? 0.92 : 0.45})`,
          fontWeight: 500,
          margin:     0,
          transition: 'color 0.9s ease',
        }}>
          Tap anywhere to start
        </p>
      </div>

      <p style={{ fontSize: 14, color: 'rgba(255,255,255,0.2)', margin: 0 }}>
        Takes about 2 minutes
      </p>
    </div>
  );
}
