import React, { useState, useCallback } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { createPageUrl } from './utils';
import { base44 } from '@/api/base44Client';
import { useQuery } from '@tanstack/react-query';
import { Heart, Menu, X, User, LogOut, Shield, MessageSquare } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useKioskMode }        from './kiosk/hooks/useKioskMode';
import { useIdleTimer }        from './kiosk/hooks/useIdleTimer';
import IdleWarningOverlay      from './kiosk/components/IdleWarningOverlay';

/**
 * Layout
 *
 * Global app shell. Wraps every page.
 *
 * In normal mode:  renders the header, floating chat button, and footer as usual.
 * In kiosk mode:  hides all nav, the chat button, and the footer. Mounts the
 *                 idle timer so guests who walk away mid-flow are returned to
 *                 KioskSplash automatically after 60 seconds of inactivity.
 *
 * Kiosk mode is activated by visiting any page with ?mode=kiosk in the URL.
 */
export default function Layout({ children, currentPageName }) {
  const [mobileMenuOpen,      setMobileMenuOpen]      = useState(false);
  const [idleWarningVisible,  setIdleWarningVisible]  = useState(false);
  const navigate = useNavigate();

  const { isKiosk, eventCode } = useKioskMode();

  // Idle timer — only active in kiosk mode
  useIdleTimer({
    onIdle:    useCallback(() => setIdleWarningVisible(true),  []),
    onActive:  useCallback(() => {
      // Only dismiss warning if it fired from inactivity, not from countdown expiry
      // (onReset handles the countdown expiry case)
    }, []),
    timeoutMs: 60_000,
    enabled:   isKiosk,
  });

  const handleContinue = useCallback(() => {
    setIdleWarningVisible(false);
  }, []);

  const handleReset = useCallback(() => {
    setIdleWarningVisible(false);
    navigate(
      `${createPageUrl('KioskSplash')}?mode=kiosk${eventCode ? `&code=${eventCode}` : ''}`
    );
  }, [navigate, eventCode]);

  const { data: user } = useQuery({
    queryKey: ['currentUser'],
    queryFn: async () => {
      const isAuth = await base44.auth.isAuthenticated();
      if (!isAuth) return null;
      return base44.auth.me();
    },
  });

  const isAdmin = user?.role === 'admin';

  const handleLogout = () => base44.auth.logout();
  const handleLogin  = () => base44.auth.redirectToLogin(window.location.href);

  return (
    <div
      className="min-h-screen bg-gradient-to-br from-rose-50 via-white to-pink-50"
      style={{ position: 'relative' }}
    >
      <style>{`
        :root {
          --primary-rose: #e11d48;
          --primary-rose-light: #fda4af;
          --primary-teal: #0d9488;
          --accent-gold: #d4af37;
        }
      `}</style>

      {/* Kiosk idle warning overlay — sits above everything */}
      <IdleWarningOverlay
        visible={idleWarningVisible}
        onContinue={handleContinue}
        onReset={handleReset}
        countdownSec={30}
      />

      {/* ── Header (hidden in kiosk mode) ───────────────────────────────── */}
      {!isKiosk && (
        <header className="sticky top-0 z-50 bg-white/80 backdrop-blur-lg border-b border-rose-100">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="flex items-center justify-between h-16">

              {/* Logo */}
              <Link to={createPageUrl('Home')} className="flex items-center group">
                <img
                  src="https://qtrypzzcjebvfcihiynt.supabase.co/storage/v1/object/public/base44-prod/public/698cca65472f73ac608b8572/841d2ecb1_asimplisticplacec.png"
                  alt="MyWishClips"
                  className="h-16 w-auto"
                />
              </Link>

              {/* Desktop nav */}
              {currentPageName !== 'GuestPortal' && currentPageName !== 'GuestUpload' && (
                <nav className="hidden md:flex items-center gap-6">
                  {user && currentPageName !== 'PublicEventGallery' && (
                    <Link to={createPageUrl('Dashboard')} className="text-gray-600 hover:text-teal-600 font-medium transition-colors">
                      Create Events
                    </Link>
                  )}
                  {currentPageName !== 'ClientVideoGallery' && currentPageName !== 'PublicEventGallery' && (
                    <>
                      <Link to={createPageUrl('AllEvents')} className="text-gray-600 hover:text-teal-600 font-medium transition-colors">
                        View All Events
                      </Link>
                      <Link to={createPageUrl('GuestPortal')} className="text-gray-600 hover:text-teal-600 font-medium transition-colors">
                        Guest Portal
                      </Link>
                    </>
                  )}
                  {isAdmin && currentPageName !== 'PublicEventGallery' && (
                    <Link to={createPageUrl('AdminDashboard')} className="text-gray-600 hover:text-teal-600 font-medium transition-colors flex items-center gap-1">
                      <Shield className="w-4 h-4" />
                      Admin Dashboard
                    </Link>
                  )}
                  {currentPageName !== 'PublicEventGallery' && (
                    <a href="mailto:support@appymoments.com" className="text-gray-600 hover:text-teal-600 font-medium transition-colors">
                      Contact Us
                    </a>
                  )}
                  {currentPageName !== 'ClientVideoGallery' && currentPageName !== 'PublicEventGallery' && (
                    <>
                      {user ? (
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button variant="ghost" className="flex items-center gap-2">
                              <div className="w-8 h-8 rounded-full bg-gradient-to-br from-rose-400 to-pink-500 flex items-center justify-center">
                                <User className="w-4 h-4 text-white" />
                              </div>
                              <span className="text-gray-700">{user.full_name || user.email}</span>
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end" className="w-48">
                            <DropdownMenuItem asChild>
                              <Link to={createPageUrl('Dashboard')}>
                                <Heart className="w-4 h-4 mr-2" /> My Events
                              </Link>
                            </DropdownMenuItem>
                            <DropdownMenuItem onClick={handleLogout} className="text-red-600">
                              <LogOut className="w-4 h-4 mr-2" /> Logout
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      ) : (
                        <Button onClick={handleLogin} className="bg-gradient-to-r from-rose-500 to-pink-500 hover:from-rose-600 hover:to-pink-600 text-white">
                          Sign Up/Sign In
                        </Button>
                      )}
                    </>
                  )}
                </nav>
              )}

              {/* Mobile menu button */}
              <button className="md:hidden p-2" onClick={() => setMobileMenuOpen(!mobileMenuOpen)}>
                {mobileMenuOpen
                  ? <X    className="w-6 h-6 text-gray-600" />
                  : <Menu className="w-6 h-6 text-gray-600" />
                }
              </button>
            </div>
          </div>

          {/* Mobile menu */}
          {mobileMenuOpen && currentPageName !== 'PublicEventGallery' && currentPageName !== 'GuestPortal' && currentPageName !== 'GuestUpload' && (
            <div className="md:hidden bg-white border-t border-rose-100 py-4 px-4 space-y-3">
              {user && (
                <Link to={createPageUrl('Dashboard')} className="block py-2 text-gray-600 hover:text-teal-600 font-medium" onClick={() => setMobileMenuOpen(false)}>
                  My Events
                </Link>
              )}
              {currentPageName !== 'ClientVideoGallery' && (
                <>
                  <Link to={createPageUrl('AllEvents')} className="block py-2 text-gray-600 hover:text-teal-600 font-medium" onClick={() => setMobileMenuOpen(false)}>
                    View All Events
                  </Link>
                  <Link to={createPageUrl('GuestPortal')} className="block py-2 text-gray-600 hover:text-teal-600 font-medium" onClick={() => setMobileMenuOpen(false)}>
                    Guest Portal
                  </Link>
                </>
              )}
              {isAdmin && (
                <Link to={createPageUrl('AdminDashboard')} className="block py-2 text-gray-600 hover:text-teal-600 font-medium flex items-center gap-1" onClick={() => setMobileMenuOpen(false)}>
                  <Shield className="w-4 h-4" /> Admin Dashboard
                </Link>
              )}
              <a href="mailto:support@appymoments.com" className="block py-2 text-gray-600 hover:text-teal-600 font-medium" onClick={() => setMobileMenuOpen(false)}>
                Contact Us
              </a>
              {currentPageName !== 'ClientVideoGallery' && (
                <>
                  {user ? (
                    <button onClick={handleLogout} className="block w-full text-left py-2 text-red-600 font-medium">
                      Logout
                    </button>
                  ) : (
                    <Button onClick={handleLogin} className="w-full bg-gradient-to-r from-rose-500 to-pink-500 hover:from-rose-600 hover:to-pink-600 text-white">
                      Sign Up/Sign In
                    </Button>
                  )}
                </>
              )}
            </div>
          )}
        </header>
      )}

      {/* ── Main content ─────────────────────────────────────────────────── */}
      <main className="flex-1">
        {children}
      </main>

      {/* ── Floating chat button (hidden in kiosk mode) ───────────────── */}
      {!isKiosk && (
        <Link
          to={createPageUrl('WeddingManagerChat')}
          className="fixed bottom-6 right-6 z-50 bg-gradient-to-r from-teal-500 to-teal-600 hover:from-teal-600 hover:to-teal-700 text-white rounded-full p-4 shadow-lg hover:shadow-xl transition-all duration-300 flex items-center gap-2 group"
        >
          <MessageSquare className="w-6 h-6" />
          <span className="max-w-0 overflow-hidden group-hover:max-w-xs transition-all duration-300 whitespace-nowrap">
            Chat with Wedding Manager
          </span>
        </Link>
      )}

      {/* ── Footer (hidden in kiosk mode) ────────────────────────────── */}
      {!isKiosk && (
        <footer className="bg-white border-t border-rose-100 py-8 mt-auto">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
            <div className="flex items-center justify-center mb-2">
              <img
                src="https://qtrypzzcjebvfcihiynt.supabase.co/storage/v1/object/public/base44-prod/public/698cca65472f73ac608b8572/841d2ecb1_asimplisticplacec.png"
                alt="MyWishClips"
                className="h-14 w-auto"
              />
            </div>
            <p className="text-gray-500 text-sm">Capturing your special moments, one video at a time</p>
          </div>
        </footer>
      )}
    </div>
  );
}
