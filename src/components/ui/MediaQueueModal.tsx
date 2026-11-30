import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  X,
  Play,
  Pause,
  SkipForward,
  Plus,
  Tv,
  Film,
  Link as LinkIcon,
  CheckCircle2,
  ShieldAlert,
  RefreshCw,
  Volume2,
  VolumeX,
  Subtitles,
  Languages,
  Sparkles,
  Activity,
  Sun,
  Speaker,
  Sliders,
  DoorOpen,
  ShieldCheck,
  ShieldOff,
  Loader2,
  MousePointerClick,
  Server
} from 'lucide-react';
import {
  CinemaState,
  QueueItem,
  QueueControlMode,
  BoothControlState,
  DrcPreset,
  SurroundSoundMode,
  MediaPlayExtra,
  MediaAlternativeSource
} from '../../types/cinema';
import { theaterSurroundSound } from '../../audio/theaterSurroundSound';
import { PRESET_VIDEOS, resolveUniversalMediaInput } from '../../utils/youtube';
import { classifyStreamingUrl } from '../../utils/smartUrlResolver';
import { ublockShield, UBlockShieldSnapshot } from '../../utils/ublockEngine';
import { RADIAL_EMOJI_OPTIONS } from './EmojiReactionRadialMenu';
import {
  localYouTubeMediaController,
  CaptionTrackOption,
  AudioTrackOption,
  PlaybackQualityOption,
  ProxyStreamMode
} from '../3d/CinemaScreen';

interface MediaQueueModalProps {
  isOpen: boolean;
  onClose: () => void;
  cinemaState: CinemaState;
  queue: QueueItem[];
  queueControlMode?: QueueControlMode;
  isStaff?: boolean;
  videoVolume?: number;
  onChangeVideoVolume?: (volume: number) => void;
  boothState?: BoothControlState;
  onUpdateBoothState?: (updates: Partial<BoothControlState>) => void;
  onResyncVideo?: () => void;
  onSeekVideo?: (targetSeconds: number) => void;
  onPlayVideo: (videoId: string, title: string, url: string, extra?: MediaPlayExtra) => void;
  onAddToQueue: (videoId: string, title: string, url: string, extra?: MediaPlayExtra) => void;
  onSkipVideo: () => void;
  onTogglePlayback: () => void;
  onSendReaction: (emoji: string) => void;
  onSetBreak?: (payload: {
    mode: 'video_timestamp' | 'clock_time' | 'immediate';
    targetVideoSeconds?: number;
    targetClockTime?: string;
    durationMinutes: number;
    reason?: string;
  }) => void;
  onClearBreak?: () => void;
}

function formatMediaTimestamp(seconds: number, forceHours = false): string {
  const totalSec = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0));
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (hrs > 0 || forceHours) {
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function parseMediaTimestampInput(raw: string): number | null {
  const clean = raw.trim();
  if (!clean) return null;
  if (clean.includes(':')) {
    const parts = clean.split(':').map((p) => Number(p.trim()));
    if (parts.some((n) => !Number.isFinite(n) || n < 0)) return null;
    if (parts.length === 2) {
      return parts[0] * 60 + parts[1];
    }
    if (parts.length === 3) {
      return parts[0] * 3600 + parts[1] * 60 + parts[2];
    }
    return null;
  }
  const num = Number(clean);
  if (Number.isFinite(num) && num >= 0) {
    return num;
  }
  return null;
}

export const MediaQueueModal: React.FC<MediaQueueModalProps> = ({
  isOpen,
  onClose,
  cinemaState,
  queue,
  queueControlMode = 'public',
  isStaff = false,
  videoVolume = 1.0,
  onChangeVideoVolume,
  boothState,
  onUpdateBoothState,
  onResyncVideo,
  onSeekVideo,
  onPlayVideo,
  onAddToQueue,
  onSkipVideo,
  onTogglePlayback,
  onSendReaction,
  onSetBreak,
  onClearBreak
}) => {
  const [urlInput, setUrlInput] = useState('');
  const [isResolvingUrl, setIsResolvingUrl] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [shieldState, setShieldState] = useState<UBlockShieldSnapshot>(() =>
    ublockShield.getState()
  );
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    return ublockShield.subscribe(() => {
      setShieldState(ublockShield.getState());
    });
  }, []);

  // Intermission (Ara Verme) State
  const [breakMins, setBreakMins] = useState<number>(5);
  const [breakReason, setBreakReason] = useState<string>('Sinema Molası & Mısır Arası');
  const [breakMode, setBreakMode] = useState<'immediate' | 'video_timestamp' | 'clock_time'>('immediate');
  const [targetMinute, setTargetMinute] = useState<number>(10);
  const [targetClock, setTargetClock] = useState<string>('16:00');
  const [showIntermissionSection, setShowIntermissionSection] = useState<boolean>(false);

  // Local Playback Preferences (Client-Side Only via localYouTubeMediaController)
  const initialLocalPrefs = localYouTubeMediaController.getState();
  const [ccEnabled, setCcEnabled] = useState<boolean>(initialLocalPrefs.ccEnabled);
  const [ccLang, setCcLang] = useState<string>(initialLocalPrefs.ccLanguage);
  const [captionTracks, setCaptionTracks] = useState<CaptionTrackOption[]>(
    initialLocalPrefs.availableCaptions
  );
  const [audioTrackId, setAudioTrackId] = useState<string>(
    initialLocalPrefs.selectedAudioTrackId
  );
  const [audioTracks, setAudioTracks] = useState<AudioTrackOption[]>(
    initialLocalPrefs.availableAudioTracks
  );
  const [quality, setQuality] = useState<PlaybackQualityOption>(
    initialLocalPrefs.playbackQuality
  );
  const [proxyStreamMode, setProxyStreamMode] = useState<ProxyStreamMode>(
    initialLocalPrefs.proxyStreamMode
  );
  const [isProxyStreamActive, setIsProxyStreamActive] = useState<boolean>(
    initialLocalPrefs.isProxyStreamActive
  );
  const [proxyProviderName, setProxyProviderName] = useState<string | null>(
    initialLocalPrefs.proxyProviderName
  );
  const [proxySanitizedAdsCount, setProxySanitizedAdsCount] = useState<number>(
    initialLocalPrefs.proxySanitizedAdsCount
  );

  // Real-time Smart URL Resolver classification as the user types/pastes a streaming URL
  const liveSmartUrlInfo = useMemo(() => classifyStreamingUrl(urlInput), [urlInput]);

  const canModifyQueue = queueControlMode === 'public' || isStaff;

  // Live Timestamp & Interactive Seek / Scrubber State (Polled every 500ms while modal is open)
  const [liveCurrentTime, setLiveCurrentTime] = useState<number>(0);
  const [liveDuration, setLiveDuration] = useState<number>(cinemaState.duration || 0);
  const [isScrubbing, setIsScrubbing] = useState<boolean>(false);
  const [scrubPreviewTime, setScrubPreviewTime] = useState<number>(0);
  const isPointerDownRef = useRef<boolean>(false);
  const scrubPreviewRef = useRef<number>(0);
  const [hoverTimePreview, setHoverTimePreview] = useState<{
    seconds: number;
    percent: number;
  } | null>(null);
  const [isEditingJumpTime, setIsEditingJumpTime] = useState<boolean>(false);
  const [jumpTimeInput, setJumpTimeInput] = useState<string>('');
  const scrubberTrackRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen) {
      isPointerDownRef.current = false;
      setIsScrubbing(false);
      setHoverTimePreview(null);
      setIsEditingJumpTime(false);
      return;
    }

    const pollPlaybackProgress = () => {
      const progress = localYouTubeMediaController.getPlaybackProgress(cinemaState);
      if (!isPointerDownRef.current && !isScrubbing) {
        setLiveCurrentTime(progress.currentTime);
      }
      if (progress.duration > 0) {
        setLiveDuration(progress.duration);
      } else if (cinemaState.duration && cinemaState.duration > 0) {
        setLiveDuration(cinemaState.duration);
      }
    };

    pollPlaybackProgress();
    const interval = setInterval(pollPlaybackProgress, 500);
    return () => clearInterval(interval);
  }, [isOpen, cinemaState, isScrubbing]);

  useEffect(() => {
    if (isOpen) {
      setErrorMsg('');
      localYouTubeMediaController.refreshAvailableTracks();
      const st = localYouTubeMediaController.getState();
      setCcEnabled(st.ccEnabled);
      setCcLang(st.ccLanguage);
      setCaptionTracks([...st.availableCaptions]);
      setAudioTrackId(st.selectedAudioTrackId);
      setAudioTracks([...st.availableAudioTracks]);
      setQuality(st.playbackQuality);
      setProxyStreamMode(st.proxyStreamMode);
      setIsProxyStreamActive(st.isProxyStreamActive);
      setProxyProviderName(st.proxyProviderName);
      setProxySanitizedAdsCount(st.proxySanitizedAdsCount);
      setTimeout(() => {
        inputRef.current?.focus();
      }, 80);
    }
  }, [isOpen, cinemaState.videoId]);

  useEffect(() => {
    const unsubscribe = localYouTubeMediaController.subscribe(() => {
      const st = localYouTubeMediaController.getState();
      setCcEnabled(st.ccEnabled);
      setCcLang(st.ccLanguage);
      setCaptionTracks([...st.availableCaptions]);
      setAudioTrackId(st.selectedAudioTrackId);
      setAudioTracks([...st.availableAudioTracks]);
      setQuality(st.playbackQuality);
      setProxyStreamMode(st.proxyStreamMode);
      setIsProxyStreamActive(st.isProxyStreamActive);
      setProxyProviderName(st.proxyProviderName);
      setProxySanitizedAdsCount(st.proxySanitizedAdsCount);
    });
    return unsubscribe;
  }, []);

  if (!isOpen) return null;

  const effectiveDuration = Math.max(
    1,
    Math.floor(liveDuration > 0 ? liveDuration : Math.max(cinemaState.duration || 0, liveCurrentTime + 60, 600))
  );
  const displayedTime = isScrubbing
    ? scrubPreviewTime
    : Math.min(liveCurrentTime, effectiveDuration);
  const progressPercent = Math.max(
    0,
    Math.min(100, (displayedTime / effectiveDuration) * 100)
  );
  const showHoursFormat = effectiveDuration >= 3600;

  const commitSeekTo = (targetSec: number) => {
    isPointerDownRef.current = false;
    setIsScrubbing(false);
    if (!canModifyQueue) {
      triggerStaffOnlyBanner();
      return;
    }
    const clamped = Math.max(0, Math.min(effectiveDuration, Math.floor(targetSec)));
    setLiveCurrentTime(clamped);
    setScrubPreviewTime(clamped);
    scrubPreviewRef.current = clamped;
    if (onSeekVideo) {
      onSeekVideo(clamped);
    } else {
      localYouTubeMediaController.seekToImmediately(clamped);
    }
    setSuccessMsg(`Jumped to ${formatMediaTimestamp(clamped, showHoursFormat)}`);
    setTimeout(() => setSuccessMsg(''), 1800);
  };

  const handleJumpInputSubmit = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const parsed = parseMediaTimestampInput(jumpTimeInput);
    if (parsed === null) {
      setErrorMsg('Enter a valid time (MM:SS, HH:MM:SS, or seconds)');
      setTimeout(() => setErrorMsg(''), 2500);
      return;
    }
    setIsEditingJumpTime(false);
    setJumpTimeInput('');
    commitSeekTo(parsed);
  };

  const triggerStaffOnlyBanner = () => {
    setErrorMsg(
      'Queue Control Mode is set to Staff Only (Admin & Moderators). Regular users cannot add or skip videos.'
    );
    setTimeout(() => setErrorMsg(''), 4000);
  };

  const handlePlaySubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!canModifyQueue) {
      triggerStaffOnlyBanner();
      return;
    }
    if (!urlInput.trim() || isResolvingUrl) return;

    setIsResolvingUrl(true);
    setErrorMsg('');
    try {
      const resolved = await resolveUniversalMediaInput(urlInput, {
        forceProxyResolve: proxyStreamMode === 'always'
      });
      if (!resolved) {
        setErrorMsg(
          'Geçerli bir YouTube bağlantısı, .mp4/.m3u8 akışı veya dizi/film sayfa linki girin.'
        );
        setTimeout(() => setErrorMsg(''), 3500);
        return;
      }

      onPlayVideo(resolved.videoId, resolved.title, resolved.url, {
        sourceType: resolved.sourceType,
        resolvedStreamUrl: resolved.resolvedStreamUrl,
        proxyStreamUrl: resolved.proxyStreamUrl,
        preferProxyStream:
          proxyStreamMode === 'off'
            ? false
            : proxyStreamMode === 'always'
            ? true
            : resolved.preferProxyStream,
        detectedProvider: resolved.detectedProvider,
        embedUrl: resolved.embedUrl,
        alternatives: resolved.alternatives,
        subtitles: resolved.subtitles,
        detectionSummary: resolved.detectionSummary
      });
      setUrlInput('');
      setErrorMsg('');
      const blockedNote =
        resolved.blockedTrackersCount && resolved.blockedTrackersCount > 0
          ? ` (${resolved.blockedTrackersCount} reklam/izleyici temizlendi)`
          : '';
      const altNote =
        resolved.alternatives && resolved.alternatives.length > 1
          ? ` · ${resolved.alternatives.length} kaynak bulundu`
          : '';
      const proxyNote =
        resolved.proxyStreamUrl && proxyStreamMode !== 'off' && resolved.preferProxyStream
          ? ' · Proxy Temizleme aktif'
          : '';
      setSuccessMsg(
        resolved.sourceType === 'hls' || resolved.sourceType === 'direct'
          ? `Smart URL Resolver: Temiz 3B akış tüm salonda başlatıldı${proxyNote}${altNote}${blockedNote}`
          : resolved.sourceType === 'shielded_embed'
          ? `Smart URL Resolver: Gömülü oynatıcı kalkanla açıldı${altNote}${blockedNote}`
          : `Reklamsız YouTube akışı başlatıldı${blockedNote}`
      );
      setTimeout(() => {
        setSuccessMsg('');
        onClose();
      }, 1100);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Bağlantı çözümlenemedi, lütfen tekrar deneyin.'
      );
      setTimeout(() => setErrorMsg(''), 4000);
    } finally {
      setIsResolvingUrl(false);
    }
  };

  const handleQueueSubmit = async () => {
    if (!canModifyQueue) {
      triggerStaffOnlyBanner();
      return;
    }
    if (!urlInput.trim() || isResolvingUrl) return;

    setIsResolvingUrl(true);
    setErrorMsg('');
    try {
      const resolved = await resolveUniversalMediaInput(urlInput, {
        forceProxyResolve: proxyStreamMode === 'always'
      });
      if (!resolved) {
        setErrorMsg(
          'Geçerli bir YouTube bağlantısı, .mp4/.m3u8 akışı veya dizi/film sayfa linki girin.'
        );
        setTimeout(() => setErrorMsg(''), 3500);
        return;
      }

      onAddToQueue(resolved.videoId, resolved.title, resolved.url, {
        sourceType: resolved.sourceType,
        resolvedStreamUrl: resolved.resolvedStreamUrl,
        proxyStreamUrl: resolved.proxyStreamUrl,
        preferProxyStream:
          proxyStreamMode === 'off'
            ? false
            : proxyStreamMode === 'always'
            ? true
            : resolved.preferProxyStream,
        detectedProvider: resolved.detectedProvider,
        embedUrl: resolved.embedUrl,
        alternatives: resolved.alternatives,
        subtitles: resolved.subtitles,
        detectionSummary: resolved.detectionSummary
      });
      setUrlInput('');
      setErrorMsg('');
      setSuccessMsg(`Sıraya eklendi: ${resolved.title}`);
      setTimeout(() => setSuccessMsg(''), 2500);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Bağlantı çözümlenemedi, lütfen tekrar deneyin.'
      );
      setTimeout(() => setErrorMsg(''), 4000);
    } finally {
      setIsResolvingUrl(false);
    }
  };

  const handleSwitchAlternativeSource = (alt: MediaAlternativeSource) => {
    if (!canModifyQueue) {
      triggerStaffOnlyBanner();
      return;
    }
    onPlayVideo(alt.videoId, cinemaState.title, cinemaState.url, {
      sourceType: alt.sourceType,
      resolvedStreamUrl: alt.resolvedStreamUrl,
      proxyStreamUrl: alt.proxyStreamUrl,
      preferProxyStream: Boolean(alt.proxyStreamUrl && proxyStreamMode !== 'off'),
      detectedProvider: cinemaState.detectedProvider || alt.host,
      embedUrl: alt.embedUrl,
      alternatives: cinemaState.alternatives,
      subtitles: cinemaState.subtitles,
      detectionSummary: `Aktif kaynak: ${alt.label} (Tüm salonda senkronize)`
    });
    setSuccessMsg(`Kaynak değiştirildi: ${alt.label}`);
    setTimeout(() => setSuccessMsg(''), 2200);
  };

  const handleProxyStreamModeChange = (nextMode: ProxyStreamMode) => {
    localYouTubeMediaController.setProxyStreamMode(nextMode);
    setSuccessMsg(
      nextMode === 'auto'
        ? 'Proxy Akış Modu: Otomatik (Dizi/film siteleri sunucu üzerinden temizlenir)'
        : nextMode === 'always'
        ? 'Proxy Akış Modu: Her Zaman Aktif (Tüm harici akışlar temizlenir)'
        : 'Proxy Akış Modu: Doğrudan (Yalnızca CORS gerekirse proxy kullanılır)'
    );
    setTimeout(() => setSuccessMsg(''), 2400);
  };

  const handleSelectPreset = (preset: (typeof PRESET_VIDEOS)[0]) => {
    if (!canModifyQueue) {
      triggerStaffOnlyBanner();
      return;
    }
    onPlayVideo(preset.videoId, preset.title, preset.url);
    setSuccessMsg(`Playing: ${preset.title}`);
    setTimeout(() => {
      setSuccessMsg('');
      onClose();
    }, 800);
  };

  const handleTogglePlayClick = () => {
    if (!canModifyQueue) {
      triggerStaffOnlyBanner();
      return;
    }
    onTogglePlayback();
  };

  const handleSkipClick = () => {
    if (!canModifyQueue) {
      triggerStaffOnlyBanner();
      return;
    }
    onSkipVideo();
  };

  const handleToggleSubtitles = () => {
    const nextEnabled = !ccEnabled;
    localYouTubeMediaController.setCaptionsConfig(nextEnabled, ccLang);
    setSuccessMsg(
      nextEnabled
        ? `Subtitles (CC) enabled (${ccLang.toUpperCase()})`
        : 'Subtitles (CC) disabled'
    );
    setTimeout(() => setSuccessMsg(''), 1800);
  };

  const handleSubtitleLangChange = (newLang: string) => {
    localYouTubeMediaController.setCaptionsConfig(true, newLang);
    setSuccessMsg(`Subtitle language set to ${newLang.toUpperCase()}`);
    setTimeout(() => setSuccessMsg(''), 1800);
  };

  const handleAudioTrackChange = (trackId: string) => {
    localYouTubeMediaController.setAudioTrack(trackId);
    const found = audioTracks.find((t) => t.id === trackId);
    setSuccessMsg(`Audio track: ${found ? found.name : trackId}`);
    setTimeout(() => setSuccessMsg(''), 1800);
  };

  const handleQualityChange = (nextQuality: PlaybackQualityOption) => {
    localYouTubeMediaController.setPlaybackQuality(nextQuality);
    setSuccessMsg(
      `Video quality: ${
        nextQuality === 'hd1080'
          ? '1080p HD'
          : nextQuality === 'hd720'
          ? '720p HD'
          : 'Auto'
      }`
    );
    setTimeout(() => setSuccessMsg(''), 1800);
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs select-none"
    >
      <div
        className="relative w-full max-w-xl max-h-[88vh] flex flex-col rounded-[10px] bg-[#0c0c0e] border border-white/[0.08] text-[#f4f4f6] overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-white/[0.08] bg-[#141417]">
          <div className="flex items-center gap-2.5">
            <Tv className="w-4 h-4 text-[#38bdf8]" />
            <h2 className="text-sm font-semibold tracking-tight text-[#f4f4f6]">
              Medya, Projeksiyon & Salon Kontrol Menüsü
            </h2>
            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-white/[0.06] text-[#8e8e93]">
              [U]
            </span>
            <span className="px-2 py-0.5 rounded text-[10px] font-medium bg-white/[0.06] text-[#8e8e93]">
              {queueControlMode === 'public' ? 'Public' : 'Staff Only'}
            </span>
          </div>
          <button
            onClick={onClose}
            className="h-[32px] w-[32px] rounded-[8px] text-[#8e8e93] hover:text-[#f4f4f6] hover:bg-white/[0.06] flex items-center justify-center transition cursor-pointer"
            title="Close [ESC]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {!canModifyQueue && (
            <div className="p-3 rounded-[8px] bg-[#141417] border border-white/[0.08] flex items-start gap-2.5 text-xs text-[#8e8e93]">
              <ShieldAlert className="w-4 h-4 text-[#e50914] shrink-0 mt-0.5" />
              <div>
                <span className="font-semibold block text-[#f4f4f6]">
                  Staff Only Mode
                </span>
                <span>
                  Only Cinema Staff can add or skip videos right now.
                </span>
              </div>
            </div>
          )}

          {/* Universal Video / YouTube / Movie & Series Link Form */}
          <form onSubmit={handlePlaySubmit} className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <label className="block text-xs font-medium text-[#f4f4f6]">
                Smart URL Resolver · Dizi / Film Sayfası, YouTube veya Akış Linki
              </label>
              <span className="text-[11px] text-[#8e8e93] whitespace-nowrap">
                Oto-Ayıklama · Proxy Temizleme · Senkron
              </span>
            </div>
            <div className="relative">
              <LinkIcon className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-[#8e8e93]" />
              <input
                ref={inputRef}
                type="text"
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
                disabled={isResolvingUrl}
                placeholder="Dizi/film sayfası, Vidmoly/OK.ru, YouTube veya .m3u8/.mp4 linki yapıştırın"
                className="w-full h-[36px] pl-9 pr-3 rounded-[8px] bg-[#141417] border border-white/[0.08] text-[#f4f4f6] placeholder-[#8e8e93] text-xs focus:outline-none focus:border-white/25 transition disabled:opacity-60"
              />
            </div>

            {/* Real-Time Smart URL Resolver Detection Preview */}
            {liveSmartUrlInfo.kind !== 'empty' && (
              <div
                className={`px-3 py-2 rounded-[8px] border text-[11px] flex items-center justify-between gap-2 ${
                  liveSmartUrlInfo.isAdBlocked
                    ? 'bg-[#141417] border-[#e50914]/40 text-[#e50914]'
                    : liveSmartUrlInfo.isKnownStreamingSite
                    ? 'bg-[#141417] border-[#38bdf8]/35 text-[#f4f4f6]'
                    : 'bg-[#141417] border-white/[0.08] text-[#8e8e93]'
                }`}
              >
                <div className="flex items-center gap-1.5 min-w-0">
                  {liveSmartUrlInfo.isAdBlocked ? (
                    <ShieldAlert className="w-3.5 h-3.5 text-[#e50914] shrink-0" />
                  ) : (
                    <Server
                      className={`w-3.5 h-3.5 shrink-0 ${
                        liveSmartUrlInfo.shouldProxySanitize && proxyStreamMode !== 'off'
                          ? 'text-[#38bdf8]'
                          : 'text-emerald-400'
                      }`}
                    />
                  )}
                  <span className="truncate">{liveSmartUrlInfo.summary}</span>
                </div>
                {liveSmartUrlInfo.shouldProxySanitize &&
                  !liveSmartUrlInfo.isAdBlocked &&
                  proxyStreamMode !== 'off' && (
                    <span className="text-[10px] font-mono text-[#38bdf8] whitespace-nowrap shrink-0">
                      Proxy Modu
                    </span>
                  )}
              </div>
            )}

            {errorMsg && (
              <div className="p-2.5 rounded-[8px] bg-[#141417] border border-[#e50914]/40 text-xs text-[#e50914] flex items-center gap-2">
                <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}
            {successMsg && (
              <p className="text-xs font-medium text-[#f4f4f6] flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                {successMsg}
              </p>
            )}

            <div className="flex gap-2 pt-1">
              <button
                type="submit"
                disabled={isResolvingUrl}
                className="flex-1 h-[36px] px-4 rounded-[8px] bg-[#e50914] hover:bg-[#e50914]/90 text-white font-medium text-xs flex items-center justify-center gap-1.5 transition cursor-pointer disabled:opacity-60 whitespace-nowrap"
              >
                {isResolvingUrl ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Sayfadaki video & reklamsız akış bulunuyor...</span>
                  </>
                ) : (
                  <>
                    <Play className="w-3.5 h-3.5 fill-current" />
                    <span>Otomatik Bul ve Oynat</span>
                  </>
                )}
              </button>
              <button
                type="button"
                disabled={isResolvingUrl}
                onClick={handleQueueSubmit}
                className="flex-1 h-[36px] px-4 rounded-[8px] bg-[#141417] hover:bg-white/[0.08] text-[#f4f4f6] font-medium text-xs border border-white/[0.08] flex items-center justify-center gap-1.5 transition cursor-pointer disabled:opacity-60 whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Sıraya Ekle</span>
              </button>
            </div>
          </form>

          {/* ================================================================= */}
          {/* LOCAL PLAYBACK PREFERENCES (ONLY FOR YOU — ZERO SERVER OVERHEAD)  */}
          {/* ================================================================= */}
          <div className="p-3.5 rounded-[8px] bg-[#141417] border border-white/[0.08] space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#f4f4f6] flex items-center gap-1.5">
                <Subtitles className="w-3.5 h-3.5 text-[#38bdf8]" />
                <span>Local Playback Preferences (Only For You)</span>
              </span>
              <span className="text-[10px] font-mono text-[#8e8e93]">
                Client-Side IMAX Controls
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {/* 1. Subtitles (CC) Toggle & Language Selector */}
              <div className="p-2.5 rounded-[8px] bg-[#0c0c0e] border border-white/[0.06] space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-medium text-[#8e8e93] flex items-center gap-1">
                    <Subtitles className="w-3 h-3 text-[#38bdf8]" />
                    <span>Subtitles (CC)</span>
                  </span>
                  <button
                    type="button"
                    onClick={handleToggleSubtitles}
                    className={`px-2 py-0.5 rounded text-[10px] font-semibold transition cursor-pointer ${
                      ccEnabled
                        ? 'bg-[#e50914] text-white'
                        : 'bg-white/[0.08] text-[#8e8e93] hover:text-[#f4f4f6]'
                    }`}
                  >
                    {ccEnabled ? 'CC: ON' : 'CC: OFF'}
                  </button>
                </div>
                <select
                  value={ccLang}
                  onChange={(e) => handleSubtitleLangChange(e.target.value)}
                  className="w-full h-[28px] px-2 rounded bg-[#141417] border border-white/[0.08] text-[11px] text-[#f4f4f6] focus:outline-none focus:border-white/25 cursor-pointer"
                >
                  {captionTracks.map((track) => (
                    <option key={track.languageCode} value={track.languageCode}>
                      {track.languageName} ({track.languageCode.toUpperCase()})
                    </option>
                  ))}
                </select>
              </div>

              {/* 2. Multi-Language Audio Track / Dubbing Selector */}
              <div className="p-2.5 rounded-[8px] bg-[#0c0c0e] border border-white/[0.06] space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-medium text-[#8e8e93] flex items-center gap-1">
                    <Languages className="w-3 h-3 text-emerald-400" />
                    <span>Audio / Dubbing</span>
                  </span>
                  <span className="text-[9px] font-mono text-emerald-400">
                    {audioTracks.length > 1 ? `${audioTracks.length} Tracks` : 'Original'}
                  </span>
                </div>
                {audioTracks.length > 1 ? (
                  <select
                    value={audioTrackId}
                    onChange={(e) => handleAudioTrackChange(e.target.value)}
                    className="w-full h-[28px] px-2 rounded bg-[#141417] border border-white/[0.08] text-[11px] text-[#f4f4f6] focus:outline-none focus:border-white/25 cursor-pointer"
                  >
                    {audioTracks.map((track) => (
                      <option key={track.id} value={track.id}>
                        {track.name}
                      </option>
                    ))}
                  </select>
                ) : (
                  <div
                    className="h-[28px] px-2 rounded bg-[#141417]/70 border border-white/[0.05] text-[11px] text-[#8e8e93] flex items-center justify-between"
                    title="This YouTube video only provides a single original audio stream"
                  >
                    <span className="truncate">Original Audio</span>
                    <span className="text-[9px] font-mono text-zinc-500">Single</span>
                  </div>
                )}
              </div>

              {/* 3. Video Quality Selector */}
              <div className="p-2.5 rounded-[8px] bg-[#0c0c0e] border border-white/[0.06] space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-medium text-[#8e8e93] flex items-center gap-1">
                    <Sparkles className="w-3 h-3 text-amber-400" />
                    <span>Video Quality</span>
                  </span>
                  <span className="text-[9px] font-mono text-amber-400">IMAX 16:9</span>
                </div>
                <div className="grid grid-cols-3 gap-1">
                  {(
                    [
                      { id: 'default', label: 'Auto' },
                      { id: 'hd1080', label: '1080p' },
                      { id: 'hd720', label: '720p' }
                    ] as const
                  ).map((q) => (
                    <button
                      key={q.id}
                      type="button"
                      onClick={() => handleQualityChange(q.id)}
                      className={`h-[28px] rounded text-[10px] font-medium transition cursor-pointer ${
                        quality === q.id
                          ? 'bg-[#38bdf8] text-[#08070c] font-semibold'
                          : 'bg-[#141417] text-[#8e8e93] hover:text-[#f4f4f6] border border-white/[0.06]'
                      }`}
                    >
                      {q.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* 3b. Proxy Stream Mode (Server-Side Ad-Injector Sanitizer via localYouTubeMediaController) */}
            <div className="pt-2 border-t border-white/[0.06] flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs min-w-0">
                <Server
                  className={`w-3.5 h-3.5 shrink-0 ${
                    isProxyStreamActive ? 'text-[#38bdf8]' : 'text-[#8e8e93]'
                  }`}
                />
                <span className="text-[#f4f4f6] font-medium whitespace-nowrap">
                  Proxy Stream Mode
                </span>
                <span aria-hidden="true" className="text-[#8e8e93]">
                  ·
                </span>
                <span className="text-[11px] text-[#8e8e93] truncate tabular-nums">
                  {isProxyStreamActive
                    ? `Aktif (${proxyProviderName || cinemaState.detectedProvider || 'Akış Proxy'})${
                        proxySanitizedAdsCount > 0
                          ? ` · ${proxySanitizedAdsCount} reklam temizlendi`
                          : ''
                      }`
                    : proxyStreamMode === 'off'
                    ? 'Doğrudan Akış'
                    : 'Akış sitelerinde otomatik temizler'}
                </span>
              </div>
              <div className="flex items-center gap-1">
                {(
                  [
                    { id: 'auto', label: 'Otomatik' },
                    { id: 'always', label: 'Her Zaman' },
                    { id: 'off', label: 'Doğrudan' }
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => handleProxyStreamModeChange(opt.id)}
                    className={`h-[26px] px-2.5 rounded-[6px] text-[11px] font-medium border transition cursor-pointer whitespace-nowrap ${
                      proxyStreamMode === opt.id
                        ? 'bg-[#38bdf8]/15 border-[#38bdf8]/50 text-[#38bdf8]'
                        : 'bg-[#0c0c0e] border-white/[0.08] text-[#8e8e93] hover:text-[#f4f4f6]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* 4. 7.1 Surround Sound Dynamic Range Compressor (DRC Volume Normalizer) */}
            {boothState && onUpdateBoothState && (
              <div className="pt-2 border-t border-white/[0.06] flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs text-[#8e8e93]">
                  <Activity className="w-3.5 h-3.5 text-emerald-400" />
                  <span>7.1 Loudness Normalizer (Anti-Spike DRC)</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateBoothState({ drcEnabled: !boothState.drcEnabled })
                    }
                    className={`h-[26px] px-2.5 rounded text-[10px] font-semibold transition cursor-pointer ${
                      boothState.drcEnabled
                        ? 'bg-emerald-500 text-black'
                        : 'bg-[#0c0c0e] text-[#8e8e93] border border-white/[0.08]'
                    }`}
                  >
                    {boothState.drcEnabled ? 'DRC ON' : 'DRC OFF'}
                  </button>
                  <select
                    value={boothState.drcPreset}
                    onChange={(e) =>
                      onUpdateBoothState({
                        drcEnabled: true,
                        drcPreset: e.target.value as DrcPreset
                      })
                    }
                    className="h-[26px] px-2 rounded bg-[#0c0c0e] border border-white/[0.08] text-[10px] text-[#f4f4f6] focus:outline-none cursor-pointer"
                  >
                    <option value="cinema_reference">Cinema Reference (-22dB)</option>
                    <option value="night_normalize">Night Leveler (-28dB)</option>
                    <option value="max_limiter">Peak Brickwall (-15dB)</option>
                  </select>
                </div>
              </div>
            )}
          </div>

          {/* ================================================================= */}
          {/* PROJEKSİYON & SALON KONTROL PANELİ (ALL BOOTH CONTROLS IN [U])    */}
          {/* ================================================================= */}
          {boothState && onUpdateBoothState && (
            <div className="p-3.5 rounded-[8px] bg-[#141417] border border-sky-500/25 space-y-3.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[#f4f4f6] flex items-center gap-1.5">
                  <Sliders className="w-3.5 h-3.5 text-[#38bdf8]" />
                  <span>Projeksiyon & Salon Kontrol Paneli</span>
                </span>
                <span className="text-[10px] font-mono text-[#38bdf8]">
                  IMAX Booth Controls
                </span>
              </div>

              {/* 1. Salon Işık Modu (Auditorium Lighting Mode) */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-[#8e8e93] flex items-center gap-1.5 font-medium">
                    <Sun className="w-3.5 h-3.5 text-amber-400" />
                    <span>Salon Işık Modu</span>
                  </span>
                  <span className="font-mono text-[10px] text-[#38bdf8] uppercase">
                    {boothState.lightingOverride === 'auto'
                      ? 'Otomatik'
                      : boothState.lightingOverride === 'dim'
                      ? 'Film (Karart)'
                      : boothState.lightingOverride === 'intermission'
                      ? 'Loş (Mola)'
                      : 'Tam Aydınlık'}
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                  {(
                    [
                      { id: 'auto', label: 'OTO', sub: 'Otomatik' },
                      { id: 'dim', label: 'FİLM', sub: 'Karart' },
                      { id: 'intermission', label: 'LOŞ', sub: 'Mola Işığı' },
                      { id: 'bright', label: 'TAM', sub: 'Aydınlık' }
                    ] as const
                  ).map((mode) => {
                    const active = boothState.lightingOverride === mode.id;
                    return (
                      <button
                        key={mode.id}
                        type="button"
                        onClick={() => onUpdateBoothState({ lightingOverride: mode.id })}
                        className={`py-2 px-2.5 rounded-[6px] border text-left transition cursor-pointer ${
                          active
                            ? 'bg-[#38bdf8]/20 border-[#38bdf8] text-[#f4f4f6]'
                            : 'bg-[#0c0c0e] border-white/[0.06] text-[#8e8e93] hover:text-[#f4f4f6]'
                        }`}
                      >
                        <div className="text-xs font-semibold leading-none">{mode.label}</div>
                        <div className="text-[10px] text-[#8e8e93] mt-1">{mode.sub}</div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 2. LTCGI Ekran Yansıma Işığı (Screen Bounce GI) */}
              <div className="space-y-1.5 pt-2 border-t border-white/[0.06]">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-[#8e8e93] flex items-center gap-1.5 font-medium">
                    <Sparkles className="w-3.5 h-3.5 text-purple-400" />
                    <span>LTCGI Ekran Işığı Yansıması</span>
                  </span>
                  <span className="font-mono text-[11px] text-purple-300">
                    %{Math.round((boothState.ltcgiIntensity ?? 0.85) * 100)}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <div className="grid grid-cols-4 gap-1 flex-1">
                    {[
                      { val: 0.0, label: '%0' },
                      { val: 0.5, label: '%50' },
                      { val: 0.85, label: '%85' },
                      { val: 1.0, label: '%100' }
                    ].map((preset) => {
                      const isSelected =
                        Math.abs((boothState.ltcgiIntensity ?? 0.85) - preset.val) < 0.06;
                      return (
                        <button
                          key={preset.label}
                          type="button"
                          onClick={() => onUpdateBoothState({ ltcgiIntensity: preset.val })}
                          className={`h-[28px] rounded-[6px] text-[11px] font-medium border transition cursor-pointer ${
                            isSelected
                              ? 'bg-purple-500/25 border-purple-400 text-[#f4f4f6]'
                              : 'bg-[#0c0c0e] border-white/[0.06] text-[#8e8e93] hover:text-[#f4f4f6]'
                          }`}
                        >
                          {preset.label}
                        </button>
                      );
                    })}
                  </div>
                  <input
                    type="range"
                    min="0"
                    max="1"
                    step="0.05"
                    value={boothState.ltcgiIntensity ?? 0.85}
                    onChange={(e) =>
                      onUpdateBoothState({ ltcgiIntensity: parseFloat(e.target.value) })
                    }
                    className="w-28 h-1.5 bg-[#0c0c0e] rounded-lg appearance-none cursor-pointer accent-purple-400"
                  />
                </div>
              </div>

              {/* 3. IMAX Surround Ses Modu (2.0 / 5.1 / 7.1) & Hoparlör Testi */}
              <div className="space-y-1.5 pt-2 border-t border-white/[0.06]">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-[#8e8e93] flex items-center gap-1.5 font-medium">
                    <Speaker className="w-3.5 h-3.5 text-emerald-400" />
                    <span>IMAX Surround Ses Sistemi</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      theaterSurroundSound.playChannelTestTone();
                      setSuccessMsg('7.1 Surround hoparlör kalibrasyon testi başlatıldı');
                      setTimeout(() => setSuccessMsg(''), 2000);
                    }}
                    className="px-2 py-0.5 rounded bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/30 text-[10px] font-medium text-[#38bdf8] transition cursor-pointer"
                  >
                    Hoparlör Testi
                  </button>
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      { id: 'stereo' as SurroundSoundMode, label: '2.0 Stereo' },
                      { id: 'surround_5_1' as SurroundSoundMode, label: '5.1 Surround' },
                      { id: 'surround_7_1' as SurroundSoundMode, label: '7.1 IMAX' }
                    ]
                  ).map((aud) => {
                    const active = boothState.audioSurroundMode === aud.id;
                    return (
                      <button
                        key={aud.id}
                        type="button"
                        onClick={() => {
                          onUpdateBoothState({ audioSurroundMode: aud.id });
                          theaterSurroundSound.setSurroundMode(aud.id);
                        }}
                        className={`h-[30px] rounded-[6px] text-xs font-medium border transition cursor-pointer ${
                          active
                            ? 'bg-emerald-500/20 border-emerald-400 text-[#f4f4f6]'
                            : 'bg-[#0c0c0e] border-white/[0.06] text-[#8e8e93] hover:text-[#f4f4f6]'
                        }`}
                      >
                        {aud.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 4. Otomatik Video Geçişi & Salon Kapıları Modu */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2 border-t border-white/[0.06]">
                <button
                  type="button"
                  onClick={() =>
                    onUpdateBoothState({ autoPlayNext: !(boothState.autoPlayNext ?? true) })
                  }
                  className={`h-[34px] px-3 rounded-[6px] border text-xs font-medium flex items-center justify-between transition cursor-pointer ${
                    boothState.autoPlayNext ?? true
                      ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                      : 'bg-[#0c0c0e] border-white/[0.08] text-[#8e8e93]'
                  }`}
                >
                  <span>Kuyruk Oto-Geçiş</span>
                  <span className="font-mono text-[10px] font-bold">
                    {boothState.autoPlayNext ?? true ? 'AÇIK' : 'KAPALI'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    const nextDoors =
                      boothState.doorsMode === 'locked_open' ? 'auto' : 'locked_open';
                    onUpdateBoothState({ doorsMode: nextDoors, doorsLocked: false });
                  }}
                  className={`h-[34px] px-3 rounded-[6px] border text-xs font-medium flex items-center justify-between transition cursor-pointer ${
                    boothState.doorsMode === 'locked_open'
                      ? 'bg-sky-500/15 border-sky-500/40 text-sky-300'
                      : 'bg-[#0c0c0e] border-white/[0.08] text-[#f4f4f6]'
                  }`}
                >
                  <span className="flex items-center gap-1.5">
                    <DoorOpen className="w-3.5 h-3.5 text-[#38bdf8]" />
                    <span>Salon Kapıları</span>
                  </span>
                  <span className="font-mono text-[10px] text-[#38bdf8]">
                    {boothState.doorsMode === 'locked_open' ? 'SÜREKLİ AÇIK' : 'OTO SENSÖR'}
                  </span>
                </button>
              </div>
            </div>
          )}

          {/* Presets */}
          <div>
            <span className="block text-[11px] font-medium text-[#8e8e93] uppercase tracking-wider mb-2">
              Featured Reels
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {PRESET_VIDEOS.map((preset) => (
                <button
                  key={preset.videoId}
                  type="button"
                  onClick={() => handleSelectPreset(preset)}
                  className="p-2.5 rounded-[8px] bg-[#141417] hover:bg-white/[0.06] border border-white/[0.08] text-left transition cursor-pointer flex flex-col justify-between"
                >
                  <span className="text-xs font-medium text-[#f4f4f6] line-clamp-1 mb-1">
                    {preset.title}
                  </span>
                  <span className="text-[10px] text-[#8e8e93] flex items-center gap-1">
                    <Film className="w-3 h-3" />
                    <span>Select</span>
                  </span>
                </button>
              ))}
            </div>
          </div>

          {/* Now Playing */}
          <div className="p-3.5 rounded-[8px] bg-[#141417] border border-white/[0.08] space-y-2">
            <div className="flex items-center justify-between text-[11px] text-[#8e8e93]">
              <span className="uppercase tracking-wider font-medium">Now Playing</span>
              <span>Requested by {cinemaState.requestedBy}</span>
            </div>

            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0 flex-1">
                <h4 className="text-xs font-semibold text-[#f4f4f6] truncate">
                  {cinemaState.title || 'Screen Ready'}
                </h4>
                <p className="text-[11px] text-[#8e8e93] truncate font-mono">
                  {cinemaState.videoId ? `ID: ${cinemaState.videoId}` : 'Empty'}
                </p>
              </div>

              <div className="flex items-center gap-1.5">
                {onResyncVideo && (
                  <button
                    type="button"
                    onClick={() => {
                      isPointerDownRef.current = false;
                      setIsScrubbing(false);
                      onResyncVideo();
                      setSuccessMsg('Video canlı sunucu süresiyle senkronize edildi');
                      setTimeout(() => setSuccessMsg(''), 2000);
                    }}
                    className="h-[36px] px-2.5 rounded-[8px] bg-[#0c0c0e] border border-white/[0.08] text-[#f4f4f6] hover:bg-white/[0.06] flex items-center gap-1.5 text-xs font-medium transition cursor-pointer"
                    title="Videoyu Canlı Süreye Senkronize Et [R]"
                  >
                    <RefreshCw className="w-3.5 h-3.5 text-[#10b981]" />
                    <span>Resync</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleTogglePlayClick}
                  className="h-[36px] w-[36px] rounded-[8px] bg-white text-[#0c0c0e] flex items-center justify-center transition cursor-pointer"
                  title={cinemaState.playing ? 'Pause' : 'Play'}
                >
                  {cinemaState.playing ? (
                    <Pause className="w-3.5 h-3.5 fill-current" />
                  ) : (
                    <Play className="w-3.5 h-3.5 fill-current" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={handleSkipClick}
                  className="h-[36px] w-[36px] rounded-[8px] bg-[#0c0c0e] border border-white/[0.08] text-[#f4f4f6] hover:bg-white/[0.06] flex items-center justify-center transition cursor-pointer"
                  title="Skip"
                >
                  <SkipForward className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Linear / Apple-TV Style Live Timestamp & Interactive Scrubber Bar */}
            <div className="pt-2.5 mt-1 border-t border-white/[0.06] space-y-2">
              {/* Top Row: Live Elapsed / Duration Display + [-10s] [+10s] & Clickable MM:SS Jump Input */}
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-1.5 font-mono text-xs tabular-nums">
                  <span className="text-[#f4f4f6] font-semibold">
                    {formatMediaTimestamp(displayedTime, showHoursFormat)}
                  </span>
                  <span className="text-[#8e8e93]">/</span>
                  <span className="text-[#8e8e93]">
                    {liveDuration > 0 || (cinemaState.duration && cinemaState.duration > 0)
                      ? formatMediaTimestamp(effectiveDuration, showHoursFormat)
                      : '--:--'}
                  </span>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => commitSeekTo(displayedTime - 10)}
                    disabled={!canModifyQueue}
                    className="h-[26px] px-2 rounded-[6px] bg-[#0c0c0e] hover:bg-white/[0.08] border border-white/[0.08] text-[11px] font-mono text-[#f4f4f6] transition cursor-pointer disabled:opacity-40"
                    title="Rewind 10 seconds"
                  >
                    -10s
                  </button>
                  <button
                    type="button"
                    onClick={() => commitSeekTo(displayedTime + 10)}
                    disabled={!canModifyQueue}
                    className="h-[26px] px-2 rounded-[6px] bg-[#0c0c0e] hover:bg-white/[0.08] border border-white/[0.08] text-[11px] font-mono text-[#f4f4f6] transition cursor-pointer disabled:opacity-40"
                    title="Forward 10 seconds"
                  >
                    +10s
                  </button>

                  {isEditingJumpTime ? (
                    <form
                      onSubmit={handleJumpInputSubmit}
                      className="flex items-center gap-1"
                    >
                      <input
                        type="text"
                        autoFocus
                        value={jumpTimeInput}
                        onChange={(e) => setJumpTimeInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Escape') {
                            e.stopPropagation();
                            setIsEditingJumpTime(false);
                          }
                        }}
                        placeholder="MM:SS"
                        className="w-[68px] h-[26px] px-2 rounded-[6px] bg-[#0c0c0e] border border-[#38bdf8]/60 text-[11px] font-mono text-[#f4f4f6] placeholder-[#8e8e93] focus:outline-none"
                      />
                      <button
                        type="submit"
                        className="h-[26px] px-2 rounded-[6px] bg-[#38bdf8] text-[#08070c] text-[10px] font-semibold cursor-pointer"
                      >
                        Go
                      </button>
                    </form>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        if (!canModifyQueue) {
                          triggerStaffOnlyBanner();
                          return;
                        }
                        setJumpTimeInput(formatMediaTimestamp(displayedTime, showHoursFormat));
                        setIsEditingJumpTime(true);
                      }}
                      className="h-[26px] px-2 rounded-[6px] bg-[#0c0c0e] hover:bg-white/[0.08] border border-white/[0.08] text-[11px] font-mono text-[#8e8e93] hover:text-[#f4f4f6] transition cursor-pointer"
                      title="Click to type exact MM:SS timestamp"
                    >
                      Jump MM:SS
                    </button>
                  )}
                </div>
              </div>

              {/* Interactive Range Scrubber with Glowing Progress Fill & Hover Time Preview */}
              <div
                ref={scrubberTrackRef}
                onMouseMove={(e) => {
                  const rect = scrubberTrackRef.current?.getBoundingClientRect();
                  if (!rect || rect.width <= 0) return;
                  const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
                  setHoverTimePreview({
                    seconds: Math.floor(ratio * effectiveDuration),
                    percent: ratio * 100
                  });
                }}
                onMouseLeave={() => setHoverTimePreview(null)}
                className="relative h-6 flex items-center group"
              >
                {hoverTimePreview && (
                  <div
                    style={{
                      left: `${Math.max(6, Math.min(94, hoverTimePreview.percent))}%`
                    }}
                    className="absolute -top-6 -translate-x-1/2 px-1.5 py-0.5 rounded bg-[#0c0c0e] border border-white/[0.14] text-[10px] font-mono text-[#f4f4f6] pointer-events-none shadow-md whitespace-nowrap z-10"
                  >
                    {formatMediaTimestamp(hoverTimePreview.seconds, showHoursFormat)}
                  </div>
                )}

                {/* Track Background & Glowing Progress Fill */}
                <div className="relative w-full h-1.5 group-hover:h-2 rounded-full bg-[#0c0c0e] border border-white/[0.08] overflow-hidden transition-all pointer-events-none">
                  <div
                    style={{ width: `${progressPercent}%` }}
                    className="h-full rounded-full bg-gradient-to-r from-[#e50914] to-[#38bdf8] shadow-[0_0_10px_rgba(56,189,248,0.55)]"
                  />
                </div>

                {/* Native Range Input Overlay for Smooth Drag & Release Scrubbing */}
                <input
                  type="range"
                  min={0}
                  max={effectiveDuration}
                  step={1}
                  value={Math.floor(displayedTime)}
                  disabled={!canModifyQueue}
                  onPointerDown={() => {
                    isPointerDownRef.current = true;
                    setIsScrubbing(true);
                    setScrubPreviewTime(displayedTime);
                    scrubPreviewRef.current = displayedTime;
                  }}
                  onChange={(e) => {
                    const nextVal = Number(e.target.value);
                    setScrubPreviewTime(nextVal);
                    scrubPreviewRef.current = nextVal;
                    if (isPointerDownRef.current) {
                      setIsScrubbing(true);
                    } else {
                      commitSeekTo(nextVal);
                    }
                  }}
                  onPointerUp={(e) => {
                    if (!isPointerDownRef.current && !isScrubbing) return;
                    const finalVal = Number((e.target as HTMLInputElement).value);
                    commitSeekTo(finalVal);
                  }}
                  onPointerCancel={() => {
                    if (isPointerDownRef.current || isScrubbing) {
                      commitSeekTo(scrubPreviewRef.current);
                    }
                  }}
                  onBlur={() => {
                    if (isPointerDownRef.current || isScrubbing) {
                      commitSeekTo(scrubPreviewRef.current);
                    }
                  }}
                  onKeyUp={(e) => {
                    if (
                      e.key === 'ArrowLeft' ||
                      e.key === 'ArrowRight' ||
                      e.key === 'Home' ||
                      e.key === 'End'
                    ) {
                      const finalVal = Number((e.target as HTMLInputElement).value);
                      setIsScrubbing(false);
                      commitSeekTo(finalVal);
                    }
                  }}
                  aria-label="Seek video timeline"
                  className="absolute inset-0 w-full h-full opacity-0 cursor-pointer disabled:cursor-not-allowed"
                />

                {/* Visible Scrubber Thumb Dot */}
                <div
                  style={{ left: `calc(${progressPercent}% - 6px)` }}
                  className="absolute w-3 h-3 rounded-full bg-white border border-[#38bdf8] shadow-[0_0_8px_rgba(56,189,248,0.85)] pointer-events-none transition-transform group-hover:scale-125"
                />
              </div>
            </div>

            {/* Compact uBlock Origin Ad & Pop-up Shield Strip */}
            <div className="pt-2.5 mt-2 border-t border-white/[0.06] space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-1.5 min-w-0">
                  {shieldState.enabled ? (
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  ) : (
                    <ShieldOff className="w-3.5 h-3.5 text-[#8e8e93] shrink-0" />
                  )}
                  <span className="font-semibold text-[#f4f4f6] whitespace-nowrap">
                    uBlock Kalkanı
                  </span>
                  <span aria-hidden="true" className="text-[#8e8e93]">
                    ·
                  </span>
                  <span className="text-[#8e8e93] truncate">
                    {shieldState.activeEngineLabel}
                  </span>
                </div>
                <div className="flex items-center gap-1.5 text-[11px] font-mono tabular-nums text-[#8e8e93] whitespace-nowrap">
                  <span className={shieldState.enabled ? 'text-emerald-400 font-medium' : ''}>
                    {shieldState.blockedCount} engellendi
                  </span>
                  {shieldState.lastBlockedHost && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="truncate max-w-[130px]" title={shieldState.lastBlockedHost}>
                        {shieldState.lastBlockedHost}
                      </span>
                    </>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => ublockShield.updateSettings({ enabled: !shieldState.enabled })}
                  className={`h-[28px] px-2.5 rounded-[6px] text-[11px] font-medium border transition cursor-pointer whitespace-nowrap shrink-0 ${
                    shieldState.enabled
                      ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                      : 'bg-[#0c0c0e] border-white/[0.08] text-[#8e8e93] hover:text-[#f4f4f6]'
                  }`}
                >
                  uBlock Filtre: {shieldState.enabled ? 'Açık' : 'Kapalı'}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    ublockShield.updateSettings({ blockPopups: !shieldState.blockPopups })
                  }
                  className={`h-[28px] px-2.5 rounded-[6px] text-[11px] font-medium border transition cursor-pointer whitespace-nowrap shrink-0 ${
                    shieldState.blockPopups && shieldState.enabled
                      ? 'bg-[#38bdf8]/15 border-[#38bdf8]/40 text-[#38bdf8]'
                      : 'bg-[#0c0c0e] border-white/[0.08] text-[#8e8e93] hover:text-[#f4f4f6]'
                  }`}
                >
                  Pop-up Kalkanı: {shieldState.blockPopups ? 'Açık' : 'Kapalı'}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    ublockShield.updateSettings({
                      preferAdFreeDirectStream: !shieldState.preferAdFreeDirectStream
                    })
                  }
                  className={`h-[28px] px-2.5 rounded-[6px] text-[11px] font-medium border transition cursor-pointer whitespace-nowrap shrink-0 ${
                    shieldState.preferAdFreeDirectStream
                      ? 'bg-white/[0.10] border-white/[0.18] text-[#f4f4f6]'
                      : 'bg-[#0c0c0e] border-white/[0.08] text-[#8e8e93] hover:text-[#f4f4f6]'
                  }`}
                >
                  Doğrudan Akış: {shieldState.preferAdFreeDirectStream ? 'Açık' : 'Kapalı'}
                </button>
                {shieldState.activeEngineMode === 'shielded_embed' && (
                  <button
                    type="button"
                    onClick={() =>
                      ublockShield.updateSettings({
                        interactiveEmbedUnlocked: !shieldState.interactiveEmbedUnlocked
                      })
                    }
                    className={`h-[28px] px-2.5 rounded-[6px] text-[11px] font-medium border transition cursor-pointer flex items-center gap-1 whitespace-nowrap shrink-0 ${
                      shieldState.interactiveEmbedUnlocked
                        ? 'bg-amber-500/20 border-amber-400/50 text-amber-200'
                        : 'bg-[#0c0c0e] border-white/[0.08] text-[#8e8e93] hover:text-[#f4f4f6]'
                    }`}
                    title="Gömülü dizi/film oynatıcısında Oynat/Bölüm butonlarına tıklamak için açın (pop-up engelleme aktif kalır)"
                  >
                    <MousePointerClick className="w-3 h-3" />
                    <span>
                      Oynatıcı Tıklama: {shieldState.interactiveEmbedUnlocked ? 'Açık' : 'Kilitli'}
                    </span>
                  </button>
                )}
              </div>

              {/* Sync Watch Discovery Info & Room-Synced Alternative Sources Switcher */}
              {(cinemaState.detectionSummary ||
                (cinemaState.alternatives && cinemaState.alternatives.length > 1)) && (
                <div className="pt-2 border-t border-white/[0.06] space-y-2">
                  {cinemaState.detectionSummary && (
                    <p className="text-[11px] text-[#8e8e93] leading-snug">
                      <span className="text-[#38bdf8] font-medium">Sync Watch</span>
                      <span aria-hidden="true"> · </span>
                      <span>{cinemaState.detectionSummary}</span>
                    </p>
                  )}

                  {cinemaState.alternatives && cinemaState.alternatives.length > 1 && (
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-[11px] text-[#8e8e93]">
                        <span className="font-medium text-[#f4f4f6]">
                          Bulunan Kaynaklar ({cinemaState.alternatives.length})
                        </span>
                        <span>Seçim tüm salonda senkronize değişir</span>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {cinemaState.alternatives.map((alt) => {
                          const isSelected =
                            (alt.resolvedStreamUrl &&
                              cinemaState.resolvedStreamUrl === alt.resolvedStreamUrl) ||
                            (alt.embedUrl &&
                              cinemaState.sourceType === 'shielded_embed' &&
                              cinemaState.embedUrl === alt.embedUrl) ||
                            (alt.sourceType === 'youtube' && cinemaState.videoId === alt.videoId);
                          return (
                            <button
                              key={alt.id}
                              type="button"
                              disabled={!canModifyQueue}
                              onClick={() => handleSwitchAlternativeSource(alt)}
                              className={`h-[28px] px-2.5 rounded-[6px] text-[11px] font-medium border transition cursor-pointer whitespace-nowrap disabled:opacity-40 ${
                                isSelected
                                  ? 'bg-[#38bdf8]/15 border-[#38bdf8]/50 text-[#38bdf8]'
                                  : 'bg-[#0c0c0e] border-white/[0.08] text-[#8e8e93] hover:text-[#f4f4f6] hover:bg-white/[0.06]'
                              }`}
                              title={`${alt.label} (${alt.host})`}
                            >
                              {alt.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Local Main Video Volume Slider inside Queue Modal */}
            {onChangeVideoVolume && (
              <div className="pt-2 mt-2 border-t border-white/[0.06] flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-xs text-[#8e8e93]">
                  <button
                    type="button"
                    onClick={() => onChangeVideoVolume(videoVolume > 0.01 ? 0 : 0.85)}
                    className="text-[#f4f4f6] hover:text-[#e50914] transition cursor-pointer"
                  >
                    {videoVolume <= 0.01 ? (
                      <VolumeX className="w-3.5 h-3.5 text-[#e50914]" />
                    ) : (
                      <Volume2 className="w-3.5 h-3.5 text-[#10b981]" />
                    )}
                  </button>
                  <span>Ana Video Sesi (Kişisel)</span>
                </div>
                <div className="flex items-center gap-2 flex-1 max-w-[200px]">
                  <input
                    type="range"
                    min="0"
                    max="1"
                    step="0.01"
                    value={videoVolume}
                    onChange={(e) => onChangeVideoVolume(Number(e.target.value))}
                    className="w-full h-1.5 bg-[#0c0c0e] rounded-lg appearance-none cursor-pointer accent-[#e50914]"
                  />
                  <span className="text-[11px] font-mono text-[#f4f4f6] w-9 text-right">
                    {Math.round(videoVolume * 100)}%
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* Intermission & Break Section (Ara Verme / Mola Ekle) */}
          <div className="p-3 rounded-[8px] bg-[#141417] border border-white/[0.08] space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="text-base">🍿</span>
                <div>
                  <span className="text-xs font-semibold text-[#f4f4f6]">
                    Sinema Molası & Ara Verme (Intermission)
                  </span>
                  <p className="text-[10px] text-[#8e8e93]">
                    {cinemaState.scheduledBreak?.isActive
                      ? 'Şu anda mola devrede! Video duraklatıldı.'
                      : 'Salona ara ver, video duraklasın ve geri sayım başlasın.'}
                  </p>
                </div>
              </div>
              {cinemaState.scheduledBreak?.isActive ? (
                <button
                  type="button"
                  onClick={() => onClearBreak?.()}
                  className="px-3 py-1.5 rounded-[6px] bg-emerald-600 hover:bg-emerald-500 text-white font-medium text-xs transition cursor-pointer"
                >
                  Arayı Bitir ve Devam Et
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowIntermissionSection((prev) => !prev)}
                  className="px-2.5 py-1 rounded-[6px] bg-white/[0.08] hover:bg-white/[0.14] text-[#f4f4f6] text-xs font-medium transition cursor-pointer"
                >
                  {showIntermissionSection ? 'Kapat' : '+ Mola Ekle / Başlat'}
                </button>
              )}
            </div>

            {/* If break is active, show status badge */}
            {cinemaState.scheduledBreak?.isActive && (
              <div className="p-2.5 rounded-[6px] bg-amber-500/15 border border-amber-500/30 flex items-center justify-between text-xs text-amber-200">
                <div className="flex items-center gap-2">
                  <span className="font-semibold">{cinemaState.scheduledBreak.reason}</span>
                  <span className="text-[11px] text-amber-300 font-mono">
                    ({cinemaState.scheduledBreak.durationMinutes} dk)
                  </span>
                </div>
                <span className="text-[10px] font-mono text-amber-300">Başlatan: {cinemaState.scheduledBreak.scheduledBy}</span>
              </div>
            )}

            {/* Intermission config form when open and not currently active */}
            {!cinemaState.scheduledBreak?.isActive && showIntermissionSection && (
              <div className="pt-2 border-t border-white/[0.06] space-y-2">
                {/* Quick preset minute buttons */}
                <div className="flex items-center gap-1.5 flex-wrap">
                  {[1, 3, 5, 10, 15].map((mins) => (
                    <button
                      key={mins}
                      type="button"
                      onClick={() => setBreakMins(mins)}
                      className={`px-2.5 py-1 rounded-[6px] text-xs font-medium transition cursor-pointer ${
                        breakMins === mins
                          ? 'bg-[#e50914] text-white'
                          : 'bg-[#0c0c0e] border border-white/[0.08] text-[#8e8e93] hover:text-[#f4f4f6]'
                      }`}
                    >
                      {mins} Dakika
                    </button>
                  ))}
                  <div className="flex items-center gap-1 ml-auto">
                    <span className="text-[10px] text-[#8e8e93]">Özel dk:</span>
                    <input
                      type="number"
                      min="1"
                      max="60"
                      value={breakMins}
                      onChange={(e) => setBreakMins(Math.max(1, Math.min(60, Number(e.target.value) || 1)))}
                      className="w-12 h-6 px-1.5 rounded bg-[#0c0c0e] border border-white/[0.08] text-xs text-[#f4f4f6] text-center"
                    />
                  </div>
                </div>

                {/* Reason & Mode */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div>
                    <span className="block text-[10px] text-[#8e8e93] mb-1">Mola Açıklaması / Sebep</span>
                    <input
                      type="text"
                      value={breakReason}
                      onChange={(e) => setBreakReason(e.target.value)}
                      placeholder="Mısır & İçecek Molası"
                      className="w-full h-[32px] px-2.5 rounded-[6px] bg-[#0c0c0e] border border-white/[0.08] text-xs text-[#f4f4f6] placeholder-[#8e8e93]/50 focus:outline-none focus:border-white/20"
                    />
                  </div>
                  <div>
                    <span className="block text-[10px] text-[#8e8e93] mb-1">Zamanlama Türü</span>
                    <select
                      value={breakMode}
                      onChange={(e: any) => setBreakMode(e.target.value)}
                      className="w-full h-[32px] px-2.5 rounded-[6px] bg-[#0c0c0e] border border-white/[0.08] text-xs text-[#f4f4f6] focus:outline-none focus:border-white/20"
                    >
                      <option value="immediate">Hemen Şimdi Başlat</option>
                      <option value="video_timestamp">Video Dakikasında Başlat</option>
                      <option value="clock_time">Saat Belirle (HH:MM)</option>
                    </select>
                  </div>
                </div>

                {breakMode === 'video_timestamp' && (
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] text-[#8e8e93]">Video Hangi Dakikada Dursun?</span>
                    <input
                      type="number"
                      min="1"
                      value={targetMinute}
                      onChange={(e) => setTargetMinute(Math.max(1, Number(e.target.value) || 1))}
                      className="w-16 h-7 px-2 rounded bg-[#0c0c0e] border border-white/[0.08] text-xs text-[#f4f4f6]"
                    />
                    <span className="text-[11px] text-[#8e8e93]">. dakikada</span>
                  </div>
                )}

                {breakMode === 'clock_time' && (
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] text-[#8e8e93]">Saat Kaçta Başlasın?</span>
                    <input
                      type="time"
                      value={targetClock}
                      onChange={(e) => setTargetClock(e.target.value)}
                      className="h-7 px-2 rounded bg-[#0c0c0e] border border-white/[0.08] text-xs text-[#f4f4f6]"
                    />
                  </div>
                )}

                <div className="pt-1 flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      if (!onSetBreak) return;
                      onSetBreak({
                        mode: breakMode,
                        durationMinutes: breakMins,
                        reason: breakReason,
                        targetVideoSeconds: breakMode === 'video_timestamp' ? targetMinute * 60 : undefined,
                        targetClockTime: breakMode === 'clock_time' ? targetClock : undefined
                      });
                      setShowIntermissionSection(false);
                      setSuccessMsg(`Ara verme ayarlandı (${breakMins} dk)`);
                      setTimeout(() => setSuccessMsg(''), 3000);
                    }}
                    className="px-4 py-1.5 rounded-[6px] bg-[#e50914] hover:bg-[#b80710] text-white font-medium text-xs transition cursor-pointer flex items-center gap-1.5"
                  >
                    <span>🍿 Molayı Başlat / Planla ({breakMins} dk)</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Queue List */}
          <div>
            <span className="block text-[11px] font-medium text-[#8e8e93] uppercase tracking-wider mb-2">
              Up Next ({queue.length})
            </span>

            {queue.length === 0 ? (
              <p className="text-xs text-[#8e8e93] p-3 rounded-[8px] bg-[#141417] text-center border border-white/[0.06]">
                Queue is empty.
              </p>
            ) : (
              <div className="space-y-1.5 max-h-36 overflow-y-auto">
                {queue.map((item, idx) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between p-2.5 rounded-[8px] bg-[#141417] border border-white/[0.06] text-xs"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="w-5 h-5 rounded bg-[#0c0c0e] border border-white/[0.08] flex items-center justify-center font-mono text-[10px] text-[#8e8e93] shrink-0">
                        {idx + 1}
                      </span>
                      <span className="font-medium text-[#f4f4f6] truncate">
                        {item.title}
                      </span>
                    </div>
                    <span className="text-[10px] text-[#8e8e93] shrink-0 ml-2">
                      {item.addedBy}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Quick Emotes */}
          <div>
            <span className="block text-[11px] font-medium text-[#8e8e93] uppercase tracking-wider mb-2">
              Quick Emotes
            </span>
            <div className="grid grid-cols-4 sm:grid-cols-8 gap-1.5">
              {RADIAL_EMOJI_OPTIONS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    onSendReaction(item.id);
                    onClose();
                  }}
                  title={item.label}
                  className="h-[36px] rounded-[8px] bg-[#141417] hover:bg-white/[0.08] border border-white/[0.08] flex items-center justify-center text-sm transition cursor-pointer"
                >
                  {item.emoji}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
