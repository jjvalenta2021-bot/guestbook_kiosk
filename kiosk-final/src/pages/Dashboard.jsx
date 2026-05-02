import React, { useState, useEffect } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { createPageUrl } from '../utils';
import { base44 } from '@/api/base44Client';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { 
  Heart, Video, QrCode, Share2, Settings, Download, Trash2, 
  Play, Loader2, ToggleLeft, ToggleRight, Copy, Check, 
  Calendar, MapPin, MessageSquare, ExternalLink, Upload, Edit2, XCircle,
  Monitor
} from 'lucide-react';
import { format, parseISO, addDays } from 'date-fns';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { motion, AnimatePresence } from 'framer-motion';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import QRCodeDisplay from '../components/QRCodeDisplay';
import VideoGallery from '../components/VideoGallery';
import ImageCropper from '../components/ImageCropper';
import TooltipWrapper from '../components/TooltipWrapper';

export default function Dashboard() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [copied, setCopied] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [cropperOpen, setCropperOpen] = useState(false);
  const [imageToCrop, setImageToCrop] = useState(null);
  const [editMode, setEditMode] = useState(false);
  const [editData, setEditData] = useState({
    couple_names: '',
    wedding_date: '',
    venue: '',
    personal_message: '',
    owner_email: '',
  });

  const { data: user, isLoading: userLoading } = useQuery({
    queryKey: ['currentUser'],
    queryFn: async () => {
      const isAuth = await base44.auth.isAuthenticated();
      if (!isAuth) {
        base44.auth.redirectToLogin(createPageUrl('Dashboard'));
        return null;
      }
      return base44.auth.me();
    },
  });

  const { data: weddings, isLoading: weddingLoading, refetch: refetchWedding } = useQuery({
    queryKey: ['userWedding', user?.email],
    queryFn: () => base44.entities.Wedding.filter({ owner_email: user.email }),
    enabled: !!user?.email,
  });

  const { data: subscription, isLoading: subscriptionLoading } = useQuery({
    queryKey: ['userSubscription', user?.email],
    queryFn: async () => {
      const subs = await base44.entities.Subscription.filter({ 
        user_email: user.email,
        status: 'active'
      });
      return subs[0] || null;
    },
    enabled: !!user?.email,
  });

  const wedding = weddings?.[0];

  const { data: videos, isLoading: videosLoading } = useQuery({
    queryKey: ['weddingVideos', wedding?.id],
    queryFn: () => base44.entities.Video.filter({ wedding_id: wedding.id }),
    enabled: !!wedding?.id,
  });

  useEffect(() => {
    if (wedding) {
      setEditData({
        couple_names: wedding.couple_names || '',
        wedding_date: wedding.wedding_date || '',
        venue: wedding.venue || '',
        personal_message: wedding.personal_message || '',
        owner_email: wedding.owner_email || '',
      });
    }
  }, [wedding]);

  useEffect(() => {
    const urlParams = new URLSearchParams(window.location.search);
    const subscriptionStatus = urlParams.get('subscription');

    if (subscriptionStatus === 'success') {
      // Subscription created - refetch subscription data
      queryClient.invalidateQueries(['userSubscription']);
      window.history.replaceState({}, document.title, createPageUrl('Dashboard'));
    }
  }, []);



  const toggleActiveMutation = useMutation({
    mutationFn: async () => {
      return base44.entities.Wedding.update(wedding.id, { is_active: !wedding.is_active });
    },
    onSuccess: () => {
      queryClient.invalidateQueries(['userWedding']);
    },
  });

  const deleteWeddingMutation = useMutation({
    mutationFn: async () => {
      // Delete all videos first
      if (videos?.length > 0) {
        for (const video of videos) {
          await base44.entities.Video.delete(video.id);
        }
      }
      return base44.entities.Wedding.delete(wedding.id);
    },
    onSuccess: () => {
      queryClient.invalidateQueries(['userWedding']);
      navigate(createPageUrl('Home'));
    },
  });

  const updateCoverPhotoMutation = useMutation({
    mutationFn: async (file) => {
      setUploadingPhoto(true);
      
      // Convert file to Base64
      const reader = new FileReader();
      const uploadResult = await new Promise((resolve, reject) => {
        reader.onload = async (event) => {
          const file_base64 = event.target.result;
          const result = await base44.functions.invoke('uploadToCloudinary', {
            file_base64,
            file_name: file.name,
            file_type: file.type,
          });
          resolve(result);
        };
        reader.onerror = (error) => reject(error);
        reader.readAsDataURL(file);
      });
      
      const updated = await base44.entities.Wedding.update(wedding.id, { 
        cover_photo_url: uploadResult.data.file_url 
      });
      setUploadingPhoto(false);
      return updated;
    },
    onSuccess: () => {
      queryClient.invalidateQueries(['userWedding']);
    },
  });

  const updateWeddingMutation = useMutation({
    mutationFn: async (data) => {
      return base44.entities.Wedding.update(wedding.id, data);
    },
    onSuccess: () => {
      queryClient.invalidateQueries(['userWedding']);
      setEditMode(false);
    },
  });

  const handlePhotoChange = (e) => {
    const file = e.target.files[0];
    if (file) {
      const reader = new FileReader();
      reader.addEventListener('load', () => {
        setImageToCrop(reader.result);
        setCropperOpen(true);
      });
      reader.readAsDataURL(file);
    }
  };

  const handleCropComplete = async (croppedFile) => {
    updateCoverPhotoMutation.mutate(croppedFile);
  };

  const handleSaveEdit = () => {
    updateWeddingMutation.mutate(editData);
  };

  const handleSubscriptionCheckout = async () => {
    if (window.self !== window.top) {
      alert('Checkout is only available from the published app, not from preview.');
      return;
    }

    try {
      // Use the monthly subscription price ID
      const response = await base44.functions.invoke('createSubscription', {
        priceId: 'price_1Szkv7DjYAGRvpBR2s05Qb7h',
      });
      if (response.data?.sessionUrl) {
        window.location.href = response.data.sessionUrl;
      }
    } catch (error) {
      alert('Failed to start checkout. Please try again.');
    }
  };

  const copyLink = () => {
    const url = `${window.location.origin}${createPageUrl('GuestUpload')}?code=${wedding.wedding_code}`;
    navigator.clipboard.writeText(url);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  if (userLoading || subscriptionLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Loader2 className="w-8 h-8 text-rose-500 animate-spin" />
      </div>
    );
  }



  if (!wedding) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4">
        <Card className="max-w-md">
          <CardHeader>
            <CardTitle>No Events Yet</CardTitle>
            <CardDescription>
              Create your first event to start collecting videos
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-4">
              <div className="p-4 bg-gray-50 rounded-lg">
                <p className="text-sm text-gray-700">
                  Events available: {5 + (subscription?.additional_events_purchased || 0) - (subscription?.event_count || 0)} of {5 + (subscription?.additional_events_purchased || 0)}
                </p>
              </div>
              <Button
                onClick={() => navigate(createPageUrl('CreateWedding'))}
                className="w-full bg-gradient-to-r from-rose-500 to-pink-500"
              >
                <Heart className="w-4 h-4 mr-2" />
                Create Event
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  const guestUploadUrl = `${window.location.origin}${createPageUrl('GuestUpload')}?code=${wedding.wedding_code}`;
  const galleryExpirationDate = addDays(parseISO(wedding.wedding_date), 30);
  const isGalleryExpired = new Date() > galleryExpirationDate;

  return (
    <div className="min-h-screen py-8 px-4 sm:px-6 lg:px-8">
      <div className="max-w-6xl mx-auto">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6 }}
        >
          {/* Header */}
          <div className="mb-8">
            <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
              <div>
                <h1 className="text-3xl font-bold text-gray-800 mb-1">My Events</h1>
                <p className="text-gray-600">Manage your event and video collection</p>
                <p className="text-sm text-gray-500 mt-1">
                   Events: {subscription?.event_count || 0} of {5 + (subscription?.additional_events_purchased || 0)} used
                </p>
              </div>
              <Button
                onClick={() => navigate(createPageUrl('CreateWedding'))}
                className="bg-gradient-to-r from-teal-500 to-teal-600 hover:from-teal-600 hover:to-teal-700 text-white"
              >
                <Heart className="w-5 h-5 mr-2" />
                Create New Event
              </Button>
              <div className="flex items-center gap-3">
                <Badge 
                  variant={wedding.is_active ? "default" : "secondary"}
                  className={wedding.is_active ? "bg-green-100 text-green-700" : "bg-gray-100 text-gray-600"}
                >
                  {wedding.is_active ? "Active" : "Inactive"}
                </Badge>
                <div className="flex items-center gap-2">
                  <span className="text-sm text-gray-600">
                    {wedding.is_active ? "Receiving videos" : "Not receiving"}
                  </span>
                  <TooltipWrapper content={wedding.is_active ? "Turn off to stop guests from uploading new videos" : "Turn on to allow guests to upload videos"}>
                    <Switch
                      checked={wedding.is_active}
                      onCheckedChange={() => toggleActiveMutation.mutate()}
                      disabled={toggleActiveMutation.isPending}
                    />
                  </TooltipWrapper>
                </div>
              </div>
            </div>
          </div>

          {/* Event Info Card */}
          <Card className="mb-8 overflow-hidden">
            <div className="relative">
              {wedding.cover_photo_url ? (
                <div 
                  className="h-72 w-72 bg-cover bg-center bg-no-repeat"
                  style={{ backgroundImage: `url(${wedding.cover_photo_url})` }}
                />
              ) : (
                <div className="h-72 w-72 bg-gradient-to-br from-rose-100 to-pink-100 flex items-center justify-center">
                  <Upload className="w-12 h-12 text-gray-400" />
                </div>
              )}
              <label className="absolute top-4 right-4 cursor-pointer">
                <div className="bg-white/90 backdrop-blur-sm hover:bg-white px-4 py-2 rounded-lg shadow-lg flex items-center gap-2 transition-all">
                  {uploadingPhoto ? (
                    <>
                      <Loader2 className="w-4 h-4 text-teal-600 animate-spin" />
                      <span className="text-sm font-medium text-gray-700">Uploading...</span>
                    </>
                  ) : (
                    <>
                      <Upload className="w-4 h-4 text-teal-600" />
                      <span className="text-sm font-medium text-gray-700">Change Photo</span>
                    </>
                  )}
                </div>
                <input
                  type="file"
                  accept="image/*"
                  onChange={handlePhotoChange}
                  className="hidden"
                  disabled={uploadingPhoto}
                />
              </label>
            </div>
            <CardContent className="p-6">
              {editMode ? (
                <div className="space-y-4">
                  <div className="space-y-2">
                    <Label htmlFor="edit_couple_names">Couple Names</Label>
                    <Input
                      id="edit_couple_names"
                      value={editData.couple_names}
                      onChange={(e) => setEditData({ ...editData, couple_names: e.target.value })}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="edit_wedding_date">Event Date</Label>
                    <Input
                      id="edit_wedding_date"
                      type="date"
                      value={editData.wedding_date}
                      onChange={(e) => setEditData({ ...editData, wedding_date: e.target.value })}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="edit_owner_email">Owner Email</Label>
                    <Input
                      id="edit_owner_email"
                      type="email"
                      value={editData.owner_email}
                      onChange={(e) => setEditData({ ...editData, owner_email: e.target.value })}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="edit_venue">Venue (Optional)</Label>
                    <Input
                      id="edit_venue"
                      value={editData.venue}
                      onChange={(e) => setEditData({ ...editData, venue: e.target.value })}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="edit_personal_message">Personal Message (Optional)</Label>
                    <Textarea
                      id="edit_personal_message"
                      value={editData.personal_message}
                      onChange={(e) => setEditData({ ...editData, personal_message: e.target.value })}
                      rows={3}
                    />
                  </div>
                  <div className="flex justify-end gap-3">
                    <Button variant="outline" onClick={() => setEditMode(false)}>
                      Cancel
                    </Button>
                    <Button 
                      onClick={handleSaveEdit}
                      disabled={updateWeddingMutation.isPending}
                      className="bg-teal-600 hover:bg-teal-700"
                    >
                      {updateWeddingMutation.isPending ? (
                        <>
                          <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                          Saving...
                        </>
                      ) : (
                        'Save Changes'
                      )}
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div className="flex-1">
                    <h2 className="text-2xl font-bold text-gray-800 flex items-center gap-2">
                      <Heart className="w-6 h-6 text-rose-500 fill-rose-500" />
                      {wedding.couple_names}
                    </h2>
                    <div className="flex flex-wrap items-center gap-4 mt-2 text-gray-600">
                      <div className="flex flex-col gap-1">
                        <span className="flex items-center gap-1">
                          <Calendar className="w-4 h-4" />
                          {format(parseISO(wedding.wedding_date), 'PPPP')}
                        </span>
                        <span className="text-sm text-gray-500 ml-5">
                          Gallery expires: {format(galleryExpirationDate, 'PPPP')}
                        </span>
                      </div>
                      {wedding.venue && (
                        <span className="flex items-center gap-1">
                          <MapPin className="w-4 h-4" />
                          {wedding.venue}
                        </span>
                      )}
                    </div>
                    {wedding.personal_message && (
                      <div className="mt-3 p-3 bg-rose-50 rounded-lg">
                        <p className="text-sm text-gray-700 flex items-start gap-2">
                          <MessageSquare className="w-4 h-4 text-rose-500 mt-0.5" />
                          {wedding.personal_message}
                        </p>
                      </div>
                    )}
                  </div>
                  <div className="flex flex-col gap-2">
                    <Badge variant="outline" className="text-lg px-4 py-2">
                      <Video className="w-4 h-4 mr-2" />
                      {videos?.length || 0} Videos
                    </Badge>
                    <TooltipWrapper content="Edit your event details including names, date, venue, and personal message">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setEditMode(true)}
                        disabled={new Date().toDateString() === new Date(wedding.wedding_date).toDateString()}
                        className="text-teal-600 hover:text-teal-700 hover:bg-teal-50"
                      >
                        <Edit2 className="w-4 h-4 mr-2" />
                        Edit Details
                      </Button>
                    </TooltipWrapper>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>

          {isGalleryExpired ? (
            <Card className="mb-8">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-rose-600">
                  <XCircle className="w-5 h-5" />
                  Gallery Expired
                </CardTitle>
                <CardDescription>
                  The video gallery for this event expired on {format(galleryExpirationDate, 'PPPP')}.
                  To regain access, please contact support.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <Button
                  onClick={() => navigate(createPageUrl('Home'))}
                  className="bg-rose-500 hover:bg-rose-600 text-white"
                >
                  Return to Home
                </Button>
              </CardContent>
            </Card>
          ) : (
            <Tabs defaultValue="videos" className="space-y-6">
              <TabsList className="bg-white border">
                <TabsTrigger value="videos" className="data-[state=active]:bg-rose-50 data-[state=active]:text-rose-700">
                  <Video className="w-4 h-4 mr-2" />
                  Videos
                </TabsTrigger>
                <TabsTrigger value="share" className="data-[state=active]:bg-rose-50 data-[state=active]:text-rose-700">
                  <Share2 className="w-4 h-4 mr-2" />
                  Share
                </TabsTrigger>
                <TabsTrigger value="kiosk" className="data-[state=active]:bg-rose-50 data-[state=active]:text-rose-700">
                  <Monitor className="w-4 h-4 mr-2" />
                  Kiosk
                </TabsTrigger>
                <TabsTrigger value="settings" className="data-[state=active]:bg-rose-50 data-[state=active]:text-rose-700">
                  <Settings className="w-4 h-4 mr-2" />
                  Settings
                </TabsTrigger>
              </TabsList>

              {/* Videos Tab */}
              <TabsContent value="videos">
                <VideoGallery 
                  videos={videos || []} 
                  wedding={wedding} 
                  isLoading={videosLoading}
                />
              </TabsContent>

              {/* Share Tab */}
              <TabsContent value="share">
                <div className="mb-6">
                  <Card>
                    <CardContent className="pt-6">
                      <div className="flex items-center justify-between">
                        <div>
                          <h3 className="font-semibold text-gray-800 mb-1">Table Tent Card</h3>
                             <p className="text-sm text-gray-600">Download a printable card for your event table</p>
                        </div>
                        <TooltipWrapper content="Generate a printable table tent card with QR code for your event tables">
                          <Button
                            onClick={() => navigate(createPageUrl('TableTentCard') + `?code=${wedding.wedding_code}`)}
                            className="bg-teal-600 hover:bg-teal-700"
                          >
                            <Download className="w-4 h-4 mr-2" />
                            Create Card
                          </Button>
                        </TooltipWrapper>
                      </div>
                    </CardContent>
                  </Card>
                </div>

                <div className="mb-6">
                  <Card>
                    <CardHeader>
                      <CardTitle className="flex items-center gap-2">
                        <Video className="w-5 h-5 text-teal-500" />
                        Client Gallery Access
                      </CardTitle>
                      <CardDescription>
                        Share this secure link with your client to view their video gallery
                      </CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-4">
                      <div className="p-4 bg-gray-50 rounded-lg">
                        <div className="flex items-center gap-2">
                          <input
                            type="text"
                            value={`${window.location.origin}${createPageUrl('Dashboard')}?access=${wedding.wedding_code}`}
                            readOnly
                            className="flex-1 bg-white border rounded-lg px-3 py-2 text-sm text-gray-600"
                          />
                          <TooltipWrapper content={copied ? "Link copied!" : "Copy client gallery access link"}>
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => {
                                const clientLink = `${window.location.origin}${createPageUrl('Dashboard')}?access=${wedding.wedding_code}`;
                                navigator.clipboard.writeText(clientLink);
                                setCopied(true);
                                setTimeout(() => setCopied(false), 2000);
                              }}
                              className="flex-shrink-0"
                            >
                              {copied ? (
                                <Check className="w-4 h-4 text-green-500" />
                              ) : (
                                <Copy className="w-4 h-4" />
                              )}
                            </Button>
                          </TooltipWrapper>
                        </div>
                      </div>
                      <p className="text-sm text-gray-600">
                        Your client can use this link to securely access and view all uploaded videos for their event.
                      </p>
                    </CardContent>
                  </Card>
                </div>

                <div className="grid md:grid-cols-2 gap-6">
                  <Card>
                    <CardHeader>
                      <CardTitle className="flex items-center gap-2">
                        <QrCode className="w-5 h-5 text-teal-500" />
                        QR Code
                      </CardTitle>
                      <CardDescription>
                        Your guests can use this code to upload their messages directly from their cell phones. Download and display at the event or print on tent cards or invitations.
                      </CardDescription>
                    </CardHeader>
                    <CardContent className="flex justify-center">
                      <QRCodeDisplay url={guestUploadUrl} code={wedding.wedding_code} />
                    </CardContent>
                  </Card>

                  <Card>
                    <CardHeader>
                      <CardTitle className="flex items-center gap-2">
                        <Share2 className="w-5 h-5 text-teal-500" />
                        Share Link
                      </CardTitle>
                      <CardDescription>
                        Copy and share this link with your guests
                      </CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-4">
                      <div className="p-4 bg-gray-50 rounded-lg">
                        <div className="flex items-center gap-2 mb-2">
                          <span className="text-sm text-gray-500">Event Code:</span>
                          <span className="text-lg font-bold text-teal-600">{wedding.wedding_code}</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <input
                            type="text"
                            value={guestUploadUrl}
                            readOnly
                            className="flex-1 bg-white border rounded-lg px-3 py-2 text-sm text-gray-600"
                          />
                          <TooltipWrapper content={copied ? "Link copied!" : "Copy guest upload link to clipboard"}>
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={copyLink}
                              className="flex-shrink-0"
                            >
                              {copied ? (
                                <Check className="w-4 h-4 text-green-500" />
                              ) : (
                                <Copy className="w-4 h-4" />
                              )}
                            </Button>
                          </TooltipWrapper>
                        </div>
                      </div>

                      {wedding.personal_message && (
                        <div className="p-4 bg-rose-50 rounded-lg">
                          <div className="flex items-start gap-2">
                            <MessageSquare className="w-4 h-4 text-rose-500 mt-1" />
                            <div>
                              <span className="text-sm font-medium text-rose-700">Personal Message:</span>
                              <p className="text-gray-700 mt-1">{wedding.personal_message}</p>
                            </div>
                          </div>
                        </div>
                      )}

                      <TooltipWrapper content="See what your guests will see when they upload videos">
                        <Link 
                          to={`${createPageUrl('GuestUpload')}?code=${wedding.wedding_code}`}
                          target="_blank"
                          className="inline-flex items-center gap-2 text-teal-600 hover:text-teal-700"
                        >
                          <ExternalLink className="w-4 h-4" />
                          Preview guest upload page
                        </Link>
                      </TooltipWrapper>
                    </CardContent>
                  </Card>
                </div>
              </TabsContent>

              {/* Kiosk Tab */}
              <TabsContent value="kiosk">
                <div className="space-y-6">
                  <Card>
                    <CardHeader>
                      <CardTitle className="flex items-center gap-2">
                        <Monitor className="w-5 h-5 text-teal-500" />
                        Kiosk Mode
                      </CardTitle>
                      <CardDescription>
                        Set up a dedicated tablet at your venue so guests can record video messages without
                        needing their own phone. Videos save locally on the tablet and upload to the cloud
                        automatically whenever WiFi is available.
                      </CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-4">

                      {/* Kiosk URL */}
                      <div className="p-4 bg-gray-50 rounded-lg space-y-4">
                        <div>
                          <p className="text-sm font-medium text-gray-700 mb-1">Step 1 — Open this URL on your tablet</p>
                          <p className="text-xs text-gray-500 mb-2">
                            Use Android + Fully Kiosk Browser (free on Google Play) or iPad + Guided Access to lock the tablet to this screen.
                          </p>
                          <div className="flex items-center gap-2">
                            <input
                              type="text"
                              readOnly
                              value={`${window.location.origin}${createPageUrl('KioskSplash')}?mode=kiosk&code=${wedding.wedding_code}`}
                              className="flex-1 bg-white border rounded-lg px-3 py-2 text-sm text-gray-600 font-mono"
                            />
                            <TooltipWrapper content="Copy kiosk URL to clipboard">
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => {
                                  const url = `${window.location.origin}${createPageUrl('KioskSplash')}?mode=kiosk&code=${wedding.wedding_code}`;
                                  navigator.clipboard.writeText(url);
                                }}
                                className="flex-shrink-0"
                              >
                                <Copy className="w-4 h-4" />
                              </Button>
                            </TooltipWrapper>
                          </div>
                        </div>

                        <div>
                          <p className="text-sm font-medium text-gray-700 mb-1">Your event code</p>
                          <span className="text-2xl font-bold text-teal-600 font-mono tracking-widest">
                            {wedding.wedding_code}
                          </span>
                          <p className="text-xs text-gray-500 mt-1">
                            This code is already embedded in the kiosk URL above. You'll also need it
                            for the Bulk Upload page if you want to manually sync videos after the event.
                          </p>
                        </div>
                      </div>

                      {/* Step 2 */}
                      <div className="p-4 bg-teal-50 rounded-lg">
                        <p className="text-sm font-medium text-teal-800 mb-1">Step 2 — During the event</p>
                        <p className="text-sm text-teal-700">
                          Guests tap the screen and record their message. Videos save instantly to the tablet.
                          If the venue has WiFi, they'll upload to the cloud automatically in the background —
                          no action needed. If there's no WiFi, they'll queue and upload when connectivity returns.
                        </p>
                      </div>

                      {/* Step 3 */}
                      <div className="p-4 bg-amber-50 rounded-lg">
                        <p className="text-sm font-medium text-amber-800 mb-1">Step 3 — After the event (if needed)</p>
                        <p className="text-sm text-amber-700 mb-3">
                          If any videos didn't upload automatically (e.g. no WiFi at the venue), use the
                          Bulk Upload page to send them to the cloud before returning the tablet.
                        </p>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => navigate(createPageUrl('BulkUpload'))}
                          className="border-amber-300 text-amber-700 hover:bg-amber-100"
                        >
                          <Upload className="w-4 h-4 mr-2" />
                          Go to Bulk Upload
                        </Button>
                      </div>

                      {/* Hardware recommendation */}
                      <div className="p-4 bg-blue-50 rounded-lg">
                        <p className="text-sm font-medium text-blue-800 mb-1">Recommended hardware</p>
                        <p className="text-sm text-blue-700">
                          Any Android tablet + <strong>Fully Kiosk Browser</strong> (free on Google Play).
                          Point it at the kiosk URL above, enable "Start on Boot" and "Prevent Sleep",
                          and the tablet is ready. No developer account or App Store needed.
                        </p>
                      </div>

                    </CardContent>
                  </Card>
                </div>
              </TabsContent>

              {/* Settings Tab */}
              <TabsContent value="settings">
                <Card>
                  <CardHeader>
                    <CardTitle className="text-red-600 flex items-center gap-2">
                      <Trash2 className="w-5 h-5" />
                      Danger Zone
                    </CardTitle>
                    <CardDescription>
                      These actions are irreversible. Please proceed with caution.
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    <div className="flex items-center justify-between p-4 border border-red-200 rounded-lg bg-red-50">
                      <div>
                        <h4 className="font-medium text-gray-800">Delete Event</h4>
                        <p className="text-sm text-gray-600">
                          This will permanently delete your event and all associated videos.
                        </p>
                      </div>
                      <TooltipWrapper content="Permanently delete your event page and all uploaded videos. This cannot be undone.">
                        <Button
                          variant="destructive"
                          onClick={() => {
                            if (confirm('Are you sure you want to delete your event? This action cannot be undone.')) {
                              deleteWeddingMutation.mutate();
                            }
                          }}
                          disabled={deleteWeddingMutation.isPending}
                        >
                          {deleteWeddingMutation.isPending ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          ) : (
                            <>
                              <Trash2 className="w-4 h-4 mr-2" />
                              Delete Event
                            </>
                          )}
                        </Button>
                      </TooltipWrapper>
                    </div>
                  </CardContent>
                </Card>
              </TabsContent>
            </Tabs>
          )}
        </motion.div>

        {/* Image Cropper */}
        {imageToCrop && (
          <ImageCropper
            open={cropperOpen}
            onClose={() => {
              setCropperOpen(false);
              setImageToCrop(null);
            }}
            imageSrc={imageToCrop}
            onCropComplete={handleCropComplete}
          />
        )}


        </div>
        </div>
        );
        }