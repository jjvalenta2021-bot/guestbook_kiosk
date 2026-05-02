import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { createPageUrl } from '../utils';
import { base44 } from '@/api/base44Client';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Heart, Camera, Upload,
  RotateCcw, Send, Loader2, CheckCircle, User, AlertCircle, Calendar, MapPin, XCircle,
} from 'lucide-react';
import { format, parseISO } from 'date-fns';
import CameraRecorder from '../components/CameraRecorder';
import { Checkbox }   from '@/components/ui/checkbox';
import { Button }     from '@/components/ui/button';
import { Input }      from '@/components/ui/input';
import { Label }      from '@/components/ui/label';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Progress }    from '@/components/ui/progress';
import { motion }      from 'framer-motion';
import TooltipWrapper  from '../components/TooltipWrapper';
import { useKioskMode }        from '../kiosk/hooks/useKioskMode';
import { useLocalVideoStore }  from '../kiosk/hooks/useLocalVideoStore';

/**
 * GuestUpload
 *
 * The guest-facing video recording and upload page.
 *
 * Normal mode  (?code=AB12CD)
 *   Records or uploads a video and sends it directly to the cloud via
 *   base44.integrations.Core.UploadFile + base44.entities.Video.create.
 *
 * Kiosk mode   (?mode=kiosk&code=AB12CD)
 *   Records a video and saves it to IndexedDB via useLocalVideoStore.
 *   The background WiFi queue in useLocalVideoStore will upload it silently
 *   when connectivity is available. No internet is required at the moment of
 *   recording.
 *
 *   After a successful save the page shows a thank-you screen for 8 seconds,
 *   then navigates back to KioskSplash automatically ready for the next guest.
 *   The idle timer (mounted in Layout.jsx) also resets the session if the
 *   guest walks away mid-flow.
 */
export default function GuestUpload() {
  const navigate     = useNavigate();
  const queryClient  = useQueryClient();
  const { isKiosk, eventCode: kioskCode } = useKioskMode();
  const { saveVideo } = useLocalVideoStore();

  const [code] = useState(() => new URLSearchParams(window.location.search).get('code'));

  const [guestName,          setGuestName]          = useState('');
  const [videoFile,          setVideoFile]           = useState(null);
  const [videoPreview,       setVideoPreview]        = useState(null);
  const [uploadSuccess,      setUploadSuccess]       = useState(false);
  const [termsAccepted,      setTermsAccepted]       = useState(false);
  const [uploadProgress,     setUploadProgress]      = useState(0);
  const [uploadError,        setUploadError]         = useState(null);
  const [showTroubleshooting,setShowTroubleshooting] = useState(false);

  // In kiosk mode: auto-return to splash 8 seconds after a successful save
  useEffect(() => {
    if (!uploadSuccess || !isKiosk) return;
    const timer = setTimeout(() => {
      navigate(`${createPageUrl('KioskSplash')}?mode=kiosk&code=${kioskCode ?? code ?? ''}`);
    }, 8000);
    return () => clearTimeout(timer);
  }, [uploadSuccess, isKiosk, navigate, kioskCode, code]);

  // Fetch wedding details by code
  const { data: wedding, isLoading, error } = useQuery({
    queryKey: ['wedding', code],
    queryFn:  async () => {
      if (!code) return null;
      const weddings = await base44.entities.Wedding.filter({ wedding_code: code });
      return weddings[0] || null;
    },
    enabled: !!code,
  });

  // ── Upload mutation ────────────────────────────────────────────────────────
  const uploadMutation = useMutation({
    mutationFn: async () => {
      const file = videoFile;
      if (!file) throw new Error('No video file selected');

      setUploadProgress(10);
      setUploadError(null);

      // ── KIOSK MODE: save to IndexedDB, background WiFi queue handles upload ──
      if (isKiosk) {
        try {
          setUploadProgress(40);
          await saveVideo({
            eventCode: (code ?? kioskCode ?? '').toUpperCase(),
            guestName: guestName.trim() || 'Anonymous Guest',
            blob:      file,
          });
          setUploadProgress(100);
          return { savedLocally: true };
        } catch (err) {
          throw new Error('Could not save video to device. Storage may be full.');
        }
      }

      // ── NORMAL MODE: upload directly to cloud ─────────────────────────────
      try {
        setUploadProgress(30);
        const uploadResult = await base44.integrations.Core.UploadFile({ file });
        setUploadProgress(60);
        const file_url = uploadResult.file_url;

        // Generate thumbnail
        let thumbnail_url = null;
        if (file.type.startsWith('video/')) {
          try {
            const videoEl = document.createElement('video');
            videoEl.src         = URL.createObjectURL(file);
            videoEl.currentTime = 1;
            await new Promise(resolve => {
              videoEl.onloadeddata = async () => {
                const canvas = document.createElement('canvas');
                canvas.width  = 640;
                canvas.height = 360;
                canvas.getContext('2d').drawImage(videoEl, 0, 0, 640, 360);
                canvas.toBlob(async blob => {
                  try {
                    const reader = new FileReader();
                    reader.onload = async event => {
                      const thumbResult = await base44.integrations.Core.UploadFile({ file: event.target.result });
                      thumbnail_url = thumbResult.file_url;
                      URL.revokeObjectURL(videoEl.src);
                      resolve();
                    };
                    reader.readAsDataURL(blob);
                  } catch (_) {
                    URL.revokeObjectURL(videoEl.src);
                    resolve();
                  }
                }, 'image/jpeg', 0.8);
              };
            });
          } catch (_) {}
        }

        setUploadProgress(70);
        const expiresAt = new Date();
        expiresAt.setDate(expiresAt.getDate() + 30);

        const videoResult = await base44.entities.Video.create({
          wedding_id:  wedding.id,
          guest_name:  guestName.trim() || 'Anonymous Guest',
          file_url,
          thumbnail_url,
          expires_at:  expiresAt.toISOString(),
        });

        setUploadProgress(100);
        return videoResult;
      } catch (err) {
        throw new Error(err.message || 'Upload failed. Please try again.');
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries(['weddingVideos']);
      setUploadSuccess(true);
    },
    onError: err => {
      setUploadError(err.message || 'Upload failed. Please check your connection and try again.');
      setUploadProgress(0);
    },
  });

  const handleRecordingComplete = (file, preview) => {
    setVideoFile(file);
    setVideoPreview(preview);
  };

  const handleFileUpload = e => {
    const file = e.target.files[0];
    if (!file) return;
    if (file.size > 500 * 1024 * 1024) {
      setUploadError('Video file is too large. Please choose a file smaller than 500MB.');
      return;
    }
    setVideoFile(file);
    setVideoPreview(URL.createObjectURL(file));
    setUploadError(null);
  };

  const resetVideo = () => {
    setVideoFile(null);
    setVideoPreview(null);
    setUploadProgress(0);
    setUploadError(null);
  };

  // ── Guard screens ──────────────────────────────────────────────────────────
  if (!code) {
    return (
      <div className="min-h-screen flex items-center justify-center px-4">
        <Card className="max-w-md w-full">
          <CardContent className="pt-6 text-center">
            <AlertCircle className="w-16 h-16 text-amber-500 mx-auto mb-4" />
            <h2 className="text-xl font-bold text-gray-800 mb-2">No Event Code</h2>
            <p className="text-gray-600 mb-4">Please enter an event code to upload your video.</p>
            <Button onClick={() => navigate(createPageUrl('GuestPortal'))}>Go to Guest Portal</Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Loader2 className="w-8 h-8 text-rose-500 animate-spin" />
      </div>
    );
  }

  if (!wedding) {
    return (
      <div className="min-h-screen flex items-center justify-center px-4">
        <Card className="max-w-md w-full">
          <CardContent className="pt-6 text-center">
            <AlertCircle className="w-16 h-16 text-red-500 mx-auto mb-4" />
            <h2 className="text-xl font-bold text-gray-800 mb-2">Wedding Not Found</h2>
            <p className="text-gray-600 mb-4">The code "{code}" was not found. Please check and try again.</p>
            <Button onClick={() => navigate(createPageUrl('GuestPortal'))}>Try Different Code</Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (!wedding.is_active) {
    return (
      <div className="min-h-screen flex items-center justify-center px-4">
        <Card className="max-w-md w-full">
          <CardContent className="pt-6 text-center">
            <Heart className="w-16 h-16 text-gray-400 mx-auto mb-4" />
            <h2 className="text-xl font-bold text-gray-800 mb-2">Video Collection Closed</h2>
            <p className="text-gray-600">This wedding is no longer accepting video messages.</p>
          </CardContent>
        </Card>
      </div>
    );
  }

  // ── Success screen ─────────────────────────────────────────────────────────
  if (uploadSuccess) {
    return (
      <div className="min-h-screen flex items-center justify-center px-4">
        <motion.div initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.5 }}>
          <Card className="max-w-md w-full">
            <CardContent className="pt-8 pb-8 text-center">
              <div className="w-20 h-20 mx-auto mb-6 rounded-full bg-gradient-to-br from-green-400 to-green-500 flex items-center justify-center">
                <CheckCircle className="w-10 h-10 text-white" />
              </div>
              <h2 className="text-2xl font-bold text-gray-800 mb-2">Thank You!</h2>
              <p className="text-gray-600 mb-6">
                {isKiosk
                  ? `Your video has been saved and will be delivered to ${wedding.couple_names}. They'll treasure it forever!`
                  : `Your video message has been sent to ${wedding.couple_names}. They'll treasure it forever!`
                }
              </p>
              <Heart className="w-8 h-8 text-rose-500 mx-auto animate-pulse mb-6" />

              {isKiosk ? (
                // Kiosk: auto-returns in 8s, just show a friendly prompt
                <p className="text-sm text-gray-400">Returning to start screen in a moment…</p>
              ) : (
                <div className="flex flex-col gap-3">
                  <TooltipWrapper content="Send another video message for this wedding">
                    <Button
                      onClick={() => {
                        setUploadSuccess(false);
                        setVideoFile(null);
                        setVideoPreview(null);
                        setGuestName('');
                        setTermsAccepted(false);
                        setUploadProgress(0);
                        setUploadError(null);
                      }}
                      className="w-full bg-gradient-to-r from-rose-500 to-pink-500 hover:from-rose-600 hover:to-pink-600"
                    >
                      Upload Another Video
                    </Button>
                  </TooltipWrapper>
                  <TooltipWrapper content="Go back to enter a different wedding code">
                    <Button variant="outline" onClick={() => navigate(createPageUrl('GuestPortal'))} className="w-full">
                      Exit
                    </Button>
                  </TooltipWrapper>
                </div>
              )}
            </CardContent>
          </Card>
        </motion.div>
      </div>
    );
  }

  // ── Main upload form ───────────────────────────────────────────────────────
  return (
    <div className="min-h-screen py-8 px-4 sm:px-6 lg:px-8">
      <div className="max-w-lg mx-auto">
        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6 }}>

          {/* Wedding info header */}
          <div className="text-center mb-8">
            {wedding.cover_photo_url && (
              <div className="w-24 h-24 mx-auto mb-4 rounded-full overflow-hidden border-4 border-white shadow-lg">
                <img src={wedding.cover_photo_url} alt={wedding.couple_names} className="w-full h-full object-cover" />
              </div>
            )}
            <h1 className="text-2xl md:text-3xl font-bold text-gray-800 flex items-center justify-center gap-2">
              <Heart className="w-6 h-6 text-rose-500 fill-rose-500" />
              {wedding.couple_names}
            </h1>
            {wedding.personal_message && (
              <div className="text-center bg-rose-50 p-3 rounded-lg mt-3 mb-3 text-rose-700 text-sm">
                "{wedding.personal_message}"
              </div>
            )}
            <div className="flex items-center justify-center gap-4 mt-2 text-gray-600 text-sm">
              <span className="flex items-center gap-1">
                <Calendar className="w-4 h-4" />
                {format(parseISO(wedding.wedding_date), 'PPP')}
              </span>
              {wedding.venue && (
                <span className="flex items-center gap-1">
                  <MapPin className="w-4 h-4" />
                  {wedding.venue}
                </span>
              )}
            </div>
          </div>

          <Card className="shadow-xl">
            <CardHeader>
              <CardTitle className="text-center">
                Please Share a Personal Video Message with {wedding.couple_names}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-6">

              {/* Guest name */}
              <div className="space-y-2">
                <Label htmlFor="guestName" className="flex items-center gap-2">
                  <User className="w-4 h-4 text-gray-500" />
                  Your Name (optional)
                </Label>
                <TooltipWrapper content="Let the couple know who sent this video message">
                  <Input
                    id="guestName"
                    placeholder="Anonymous Guest"
                    value={guestName}
                    onChange={e => setGuestName(e.target.value)}
                  />
                </TooltipWrapper>
              </div>

              {/* Video area */}
              {videoPreview ? (
                <div className="space-y-4">
                  <div className="space-y-2">
                    <Label className="text-sm font-medium">Preview Your Video</Label>
                    <div className="aspect-video bg-black rounded-xl overflow-hidden">
                      <video src={videoPreview} controls className="w-full h-full" />
                    </div>
                    <p className="text-xs text-gray-500 text-center">
                      Watch your video to make sure it looks good before sending
                    </p>
                  </div>

                  {uploadError && (
                    <div className="flex items-start gap-3 p-4 bg-red-50 border border-red-200 rounded-lg">
                      <XCircle className="w-5 h-5 text-red-500 flex-shrink-0 mt-0.5" />
                      <div className="flex-1">
                        <p className="text-sm font-medium text-red-800">Upload Failed</p>
                        <p className="text-sm text-red-600 mt-1">{uploadError}</p>
                      </div>
                    </div>
                  )}

                  {uploadMutation.isPending && (
                    <div className="space-y-2">
                      <div className="flex items-center justify-between text-sm">
                        <span className="text-gray-600">
                          {isKiosk ? 'Saving to device…' : 'Uploading your video…'}
                        </span>
                        <span className="font-medium text-rose-600">{uploadProgress}%</span>
                      </div>
                      <Progress value={uploadProgress} className="h-2" />
                    </div>
                  )}

                  <div className="space-y-4">
                    <div className="flex items-start gap-3 p-4 bg-gray-50 rounded-lg">
                      <Checkbox
                        id="terms"
                        checked={termsAccepted}
                        onCheckedChange={setTermsAccepted}
                        className="mt-1"
                      />
                      <label htmlFor="terms" className="text-sm text-gray-700 cursor-pointer">
                        By uploading a video, you confirm that you have permission to share this content and
                        that it does not violate anyone's privacy or rights. My Wish Clips is not responsible
                        for the videos guests upload.
                      </label>
                    </div>

                    <TooltipWrapper content="Delete current video and record or upload a new one">
                      <Button variant="outline" onClick={resetVideo} className="w-full" disabled={uploadMutation.isPending}>
                        <RotateCcw className="w-4 h-4 mr-2" /> Start Over
                      </Button>
                    </TooltipWrapper>

                    <TooltipWrapper content={!termsAccepted ? 'Accept terms to send your video message' : 'Send your video message to the couple'}>
                      <Button
                        onClick={() => uploadMutation.mutate()}
                        disabled={uploadMutation.isPending || !termsAccepted}
                        className="w-full bg-gradient-to-r from-rose-500 to-pink-500 hover:from-rose-600 hover:to-pink-600"
                      >
                        {uploadMutation.isPending ? (
                          <><Loader2 className="w-4 h-4 mr-2 animate-spin" /> {isKiosk ? 'Saving…' : 'Uploading…'}</>
                        ) : (
                          <><Send className="w-4 h-4 mr-2" /> Send Video</>
                        )}
                      </Button>
                    </TooltipWrapper>
                  </div>
                </div>

              ) : (
                <Tabs defaultValue="record" className="w-full">
                  <TabsList className="grid w-full grid-cols-2">
                    <TooltipWrapper content="Record a video message using your phone or computer camera">
                      <TabsTrigger value="record">
                        <Camera className="w-4 h-4 mr-2" /> Record
                      </TabsTrigger>
                    </TooltipWrapper>
                    <TooltipWrapper content="Upload a video file you've already recorded">
                      <TabsTrigger value="upload">
                        <Upload className="w-4 h-4 mr-2" /> Upload
                      </TabsTrigger>
                    </TooltipWrapper>
                  </TabsList>

                  <TabsContent value="record" className="space-y-4">
                    <CameraRecorder onRecordingComplete={handleRecordingComplete} />
                  </TabsContent>

                  <TabsContent value="upload" className="space-y-4">
                    <label className="block">
                      <div className="aspect-video border-2 border-dashed border-gray-300 rounded-xl flex flex-col items-center justify-center cursor-pointer hover:border-rose-400 hover:bg-rose-50 transition-colors">
                        <Upload className="w-12 h-12 text-gray-400 mb-3" />
                        <p className="font-medium text-gray-700">Click to upload video</p>
                        <p className="text-sm text-gray-500">MP4, MOV, WebM supported</p>
                      </div>
                      <input type="file" accept="video/*" onChange={handleFileUpload} className="hidden" />
                    </label>
                  </TabsContent>
                </Tabs>
              )}
            </CardContent>
          </Card>

          {/* Troubleshooting — hidden in kiosk mode (operator doesn't need it on the guest screen) */}
          {!isKiosk && (
            <div className="text-center mt-6">
              <TooltipWrapper content="Get help with common video recording and upload issues">
                <button onClick={() => setShowTroubleshooting(true)} className="text-sm text-gray-600 hover:text-teal-600 underline">
                  Having trouble? Click here for help
                </button>
              </TooltipWrapper>
            </div>
          )}
        </motion.div>

        {/* Troubleshooting dialog */}
        <Dialog open={showTroubleshooting} onOpenChange={setShowTroubleshooting}>
          <DialogContent className="max-w-2xl max-h-[80vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle className="text-2xl">🎥 Quick Troubleshooting Guide</DialogTitle>
              <DialogDescription>For Guests Recording &amp; Uploading Their Video Message</DialogDescription>
            </DialogHeader>
            <div className="space-y-6 py-4">
              <div>
                <h3 className="text-lg font-semibold text-gray-800 mb-2">📱 If you can't record a video</h3>
                <ul className="space-y-2 text-sm text-gray-700 ml-4">
                  <li><strong>Camera permission is off</strong><br />Go to your phone's settings → allow camera access for your browser.</li>
                  <li><strong>Your camera is already in use</strong><br />Close other apps that might be using the camera (FaceTime, Instagram, Snapchat, etc.).</li>
                  <li><strong>Screen is black or frozen</strong><br />Flip between front/back camera once. Refresh the page and try again.</li>
                </ul>
              </div>
              <div>
                <h3 className="text-lg font-semibold text-gray-800 mb-2">📤 If your video won't upload</h3>
                <ul className="space-y-2 text-sm text-gray-700 ml-4">
                  <li><strong>Weak Wi‑Fi or no signal</strong><br />Move closer to the venue's Wi‑Fi or step outside for better service.</li>
                  <li><strong>File is too large</strong><br />Keep the message short (under 60 seconds) and re-record using your phone's default camera.</li>
                  <li><strong>Upload stuck at 0%</strong><br />Refresh the page and retry.</li>
                </ul>
              </div>
              <div>
                <h3 className="text-lg font-semibold text-gray-800 mb-2">🔁 If all else fails</h3>
                <ul className="list-disc space-y-1 text-sm text-gray-700 ml-6">
                  <li>Refresh the page</li>
                  <li>Restart your phone</li>
                  <li>Try recording in your phone's camera app, then upload from your gallery</li>
                  <li>Ask a nearby guest or wedding party member for help</li>
                </ul>
              </div>
            </div>
          </DialogContent>
        </Dialog>
      </div>
    </div>
  );
}
