import React, { useRef, useEffect, useCallback, useState } from 'react';
import * as THREE from 'three';
import Hls from 'hls.js';
import { useFrame, useThree } from '@react-three/fiber';
import { SafeHtml as Html } from './SafeHtml';
import { BoothControlState, CinemaState, MutablePlayerTarget } from '../../types/cinema';
import { theaterSurroundSound } from '../../audio/theaterSurroundSound';
import {
  getImmediateDirectStreamUrl,
  isHlsStreamUrl,
  isYouTubeId,
  resolveDirectVideoStream,
  resolveMediaBridgeUrl
} from '../../utils/youtube';
import {
  matchUBlockFilter,
  stripAdsFromM3u8Manifest,
  ublockShield,
  UBlockShieldSnapshot
} from '../../utils/ublockEngine';
import {
  classifyStreamingUrl,
  isAdDeliveryEndpoint
} from '../../utils/smartUrlResolver';

/**
 * Custom hls.js Playlist Loader powered by the open-source uBlock Origin M3U8 Ad-Stripper.
 * Intercepts every .m3u8 manifest in the browser, strips SSAI ad pods & ad-domain segments
 * before decoding, and reports live blocked counts to the [U] Shield Strip.
 */
function createUBlockHlsPlaylistLoader(): any {
  const BaseLoader = (Hls.DefaultConfig as any).loader;
  return class UBlockHlsPlaylistLoader extends BaseLoader {
    load(context: any, config: any, callbacks: any) {
      const targetUrl = String(context?.url || '');
      const shieldState = ublockShield.getState();

      if (shieldState.enabled && targetUrl && !targetUrl.includes('/api/media/stream-proxy')) {
        const match = matchUBlockFilter(targetUrl);
        if (match.blocked || isAdDeliveryEndpoint(targetUrl)) {
          ublockShield.recordBlock('ad', 1, match.host || 'ad-endpoint');
          localYouTubeMediaController.recordProxySanitizedAds(1);
          callbacks?.onError?.({ code: 403, text: 'Blocked by uBlock Origin Filter' }, context, null);
          return;
        }
      }

      const wrappedCallbacks = {
        ...callbacks,
        onSuccess: (response: any, stats: any, ctx: any, networkDetails: any) => {
          // Track ad injectors stripped server-side by the Proxy Stream bridge
          try {
            const headerVal = networkDetails?.getResponseHeader?.('X-UBlock-Stripped');
            const serverStripped = Number(headerVal || 0);
            if (Number.isFinite(serverStripped) && serverStripped > 0) {
              localYouTubeMediaController.recordProxySanitizedAds(serverStripped);
              ublockShield.recordBlock('hls_segment', serverStripped, 'server-proxy');
            }
          } catch {}

          if (
            ublockShield.getState().enabled &&
            typeof response?.data === 'string' &&
            response.data.includes('#EXTM3U')
          ) {
            const { cleanedManifest, strippedCount, blockedHosts } = stripAdsFromM3u8Manifest(
              response.data,
              response.url || targetUrl
            );
            if (strippedCount > 0) {
              ublockShield.recordBlock('hls_segment', strippedCount, blockedHosts[0]);
              localYouTubeMediaController.recordProxySanitizedAds(strippedCount);
              response = { ...response, data: cleanedManifest };
            }
          }
          callbacks?.onSuccess?.(response, stats, ctx, networkDetails);
        }
      };

      super.load(context, config, wrappedCallbacks);
    }
  };
}

declare global {
  interface Window {
    YT?: any;
    onYouTubeIframeAPIReady?: () => void;
  }
}

export interface CaptionTrackOption {
  languageCode: string;
  languageName: string;
  isAutoTranslated?: boolean;
}

export interface AudioTrackOption {
  id: string;
  name: string;
  languageCode?: string;
  isDefault?: boolean;
}

export type PlaybackQualityOption = 'default' | 'hd1080' | 'hd720' | 'large';

export type ProxyStreamMode = 'auto' | 'always' | 'off';

const PROXY_MODE_STORAGE_KEY = 'theatretogether_proxy_stream_mode_v1';

export interface LocalPlaybackPreferencesState {
  ccEnabled: boolean;
  ccLanguage: string; // 'off' | 'tr' | 'en' | 'auto_tr' | 'auto_en' | etc.
  availableCaptions: CaptionTrackOption[];
  selectedAudioTrackId: string;
  availableAudioTracks: AudioTrackOption[];
  playbackQuality: PlaybackQualityOption;
  proxyStreamMode: ProxyStreamMode;
  isProxyStreamActive: boolean;
  proxyProviderName: string | null;
  proxySanitizedAdsCount: number;
}

class LocalYouTubeMediaController {
  private player: any = null;
  private videoEl: HTMLVideoElement | null = null;
  private listeners: Set<() => void> = new Set();
  private state: LocalPlaybackPreferencesState = {
    ccEnabled: false,
    ccLanguage: 'tr',
    availableCaptions: [
      { languageCode: 'tr', languageName: 'Turkish (Türkçe)' },
      { languageCode: 'en', languageName: 'English' },
      { languageCode: 'auto_tr', languageName: 'Auto-Translate → Turkish', isAutoTranslated: true },
      { languageCode: 'auto_en', languageName: 'Auto-Translate → English', isAutoTranslated: true }
    ],
    selectedAudioTrackId: 'original',
    availableAudioTracks: [
      { id: 'original', name: 'Original Audio Track', isDefault: true },
      { id: 'tr', name: 'Turkish Dub / Audio (Türkçe Dublaj)', languageCode: 'tr' },
      { id: 'en', name: 'English Dub / Audio', languageCode: 'en' }
    ],
    playbackQuality: 'default',
    proxyStreamMode: 'auto',
    isProxyStreamActive: false,
    proxyProviderName: null,
    proxySanitizedAdsCount: 0
  };

  constructor() {
    if (typeof window !== 'undefined' && window.localStorage) {
      try {
        const saved = window.localStorage.getItem(PROXY_MODE_STORAGE_KEY);
        if (saved === 'auto' || saved === 'always' || saved === 'off') {
          this.state.proxyStreamMode = saved;
        }
      } catch {}
    }
  }

  public setProxyStreamMode(mode: ProxyStreamMode) {
    if (this.state.proxyStreamMode === mode) return;
    this.state = {
      ...this.state,
      proxyStreamMode: mode
    };
    if (typeof window !== 'undefined' && window.localStorage) {
      try {
        window.localStorage.setItem(PROXY_MODE_STORAGE_KEY, mode);
      } catch {}
    }
    this.emitChange();
  }

  public shouldUseProxyForMedia(cinemaState: CinemaState): boolean {
    if (!cinemaState.proxyStreamUrl) return false;
    const mode = this.state.proxyStreamMode;
    if (mode === 'off') return false;
    if (mode === 'always') return true;
    // 'auto': proactively route known streaming sites & HLS playlists through server sanitizer
    if (cinemaState.preferProxyStream) return true;
    const classified = classifyStreamingUrl(cinemaState.url || cinemaState.videoId || '');
    return classified.shouldProxySanitize;
  }

  public updateProxyRuntimeState(updates: {
    isProxyStreamActive?: boolean;
    proxyProviderName?: string | null;
  }) {
    const nextActive = updates.isProxyStreamActive ?? this.state.isProxyStreamActive;
    const nextProvider =
      updates.proxyProviderName !== undefined
        ? updates.proxyProviderName
        : this.state.proxyProviderName;
    if (
      nextActive === this.state.isProxyStreamActive &&
      nextProvider === this.state.proxyProviderName
    ) {
      return;
    }
    this.state = {
      ...this.state,
      isProxyStreamActive: nextActive,
      proxyProviderName: nextProvider
    };
    this.emitChange();
  }

  public recordProxySanitizedAds(count: number) {
    if (!Number.isFinite(count) || count <= 0) return;
    this.state = {
      ...this.state,
      proxySanitizedAdsCount: this.state.proxySanitizedAdsCount + Math.floor(count)
    };
    this.emitChange();
  }

  public attachPlayer(playerInstance: any) {
    this.player = playerInstance;
    this.refreshAvailableTracks();
    this.applyAllPreferencesToPlayer();
  }

  public attachVideoElement(videoElement: HTMLVideoElement | null) {
    this.videoEl = videoElement;
  }

  public setPlaybackImmediately(playing: boolean) {
    if (this.videoEl && (this.videoEl.src || this.videoEl.readyState > 0)) {
      try {
        if (playing) {
          this.videoEl.play().catch(() => {});
        } else {
          this.videoEl.pause();
        }
      } catch {}
    }
    if (!this.player) return;
    try {
      if (playing) {
        this.player.playVideo?.();
      } else {
        this.player.pauseVideo?.();
      }
    } catch {}
  }

  public seekToImmediately(targetSeconds: number) {
    const cleanSec = Math.max(0, Number.isFinite(targetSeconds) ? targetSeconds : 0);
    if (this.videoEl && (this.videoEl.src || this.videoEl.readyState > 0)) {
      try {
        const dur = Number(this.videoEl.duration) || 0;
        this.videoEl.currentTime =
          dur > 5 ? Math.min(cleanSec, Math.max(0, dur - 0.25)) : cleanSec;
      } catch {}
    }
    if (this.player) {
      try {
        const dur = Number(this.player.getDuration?.()) || 0;
        const clamped = dur > 5 ? Math.min(cleanSec, Math.max(0, dur - 0.5)) : cleanSec;
        this.player.seekTo?.(clamped, true);
      } catch {}
    }
  }

  public getPlaybackProgress(fallbackState?: CinemaState): {
    currentTime: number;
    duration: number;
  } {
    let cur = -1;
    let dur = 0;

    if (this.videoEl && (this.videoEl.src || this.videoEl.readyState > 0)) {
      try {
        const vCur = Number(this.videoEl.currentTime);
        const vDur = Number(this.videoEl.duration);
        if (Number.isFinite(vCur) && vCur >= 0) cur = vCur;
        if (Number.isFinite(vDur) && vDur > 0) dur = vDur;
      } catch {}
    } else if (this.player) {
      try {
        const pCur = Number(this.player.getCurrentTime?.());
        const pDur = Number(this.player.getDuration?.());
        if (Number.isFinite(pCur) && pCur >= 0) cur = pCur;
        if (Number.isFinite(pDur) && pDur > 0) dur = pDur;
      } catch {}
    }

    if (dur <= 0 && fallbackState?.duration && fallbackState.duration > 0) {
      dur = fallbackState.duration;
    }

    if (cur < 0 && fallbackState) {
      if (fallbackState.isPaused || !fallbackState.playing) {
        cur = Math.max(0, fallbackState.pausedAtElapsed || fallbackState.currentTime || 0);
      } else if (fallbackState.serverTime && fallbackState.clientReceivedAt) {
        const clockOffset = fallbackState.clientReceivedAt - fallbackState.serverTime;
        const estimatedServerNow = Date.now() - clockOffset;
        cur = Math.max(0, (estimatedServerNow - fallbackState.startedAt) / 1000);
      } else if (fallbackState.clientReceivedAt && typeof fallbackState.currentTime === 'number') {
        const delta = Math.max(0, (Date.now() - fallbackState.clientReceivedAt) / 1000);
        cur = Math.max(0, fallbackState.currentTime + delta);
      } else {
        cur = Math.max(0, (Date.now() - fallbackState.startedAt) / 1000);
      }
      if (dur > 5 && cur >= dur) {
        cur = cur % dur;
      }
    }

    return {
      currentTime: Math.max(0, cur),
      duration: Math.max(0, dur)
    };
  }

  public getState(): LocalPlaybackPreferencesState {
    return this.state;
  }

  public subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emitChange() {
    this.listeners.forEach((fn) => fn());
  }

  /**
   * Queries available caption tracks and multi-language dubbing/audio tracks from the active YouTube player.
   */
  public refreshAvailableTracks() {
    const p = this.player;
    if (!p) return;

    try {
      p.loadModule?.('captions');
      p.loadModule?.('cc');
    } catch {}

    // 1. Discover Caption Tracks from YouTube IFrame API
    const baseCaptions: CaptionTrackOption[] = [
      { languageCode: 'tr', languageName: 'Turkish (Türkçe)' },
      { languageCode: 'en', languageName: 'English' },
      { languageCode: 'de', languageName: 'German (Deutsch)' },
      { languageCode: 'es', languageName: 'Spanish (Español)' },
      { languageCode: 'fr', languageName: 'French (Français)' },
      { languageCode: 'ja', languageName: 'Japanese (日本語)' },
      { languageCode: 'auto_tr', languageName: 'Auto-Translate → Turkish', isAutoTranslated: true },
      { languageCode: 'auto_en', languageName: 'Auto-Translate → English', isAutoTranslated: true }
    ];

    try {
      const rawCapList =
        p.getOption?.('captions', 'tracklist') ||
        p.getOption?.('cc', 'tracklist') ||
        [];
      if (Array.isArray(rawCapList) && rawCapList.length > 0) {
        const seen = new Set(baseCaptions.map((c) => c.languageCode));
        rawCapList.forEach((track: any) => {
          const code = track?.languageCode || track?.language_code;
          const name = track?.languageName || track?.displayName || track?.name || code;
          if (code && !seen.has(code)) {
            seen.add(code);
            baseCaptions.unshift({
              languageCode: String(code),
              languageName: `${name} (Video Track)`
            });
          }
        });
      }
    } catch {}

    // 2. Discover Multi-Language Audio / Dubbing Tracks from YouTube IFrame API
    const baseAudioTracks: AudioTrackOption[] = [
      { id: 'original', name: 'Original Audio (Varsayılan)', isDefault: true },
      { id: 'tr', name: 'Turkish Dub / Audio (Türkçe Dublaj)', languageCode: 'tr' },
      { id: 'en', name: 'English Dub / Audio (İngilizce)', languageCode: 'en' },
      { id: 'es', name: 'Spanish Dub / Audio (Español)', languageCode: 'es' },
      { id: 'de', name: 'German Dub / Audio (Deutsch)', languageCode: 'de' }
    ];

    try {
      const rawAudioList =
        p.getOption?.('audioTrack', 'tracklist') ||
        p.getAvailableAudioTracks?.() ||
        [];
      if (Array.isArray(rawAudioList) && rawAudioList.length > 0) {
        const customTracks: AudioTrackOption[] = [
          { id: 'original', name: 'Original Audio (Varsayılan)', isDefault: true }
        ];
        rawAudioList.forEach((track: any, idx: number) => {
          const id = String(track?.id || track?.languageCode || `track-${idx}`);
          const label =
            track?.name ||
            track?.displayName ||
            track?.languageName ||
            track?.languageCode ||
            `Audio Track ${idx + 1}`;
          customTracks.push({
            id,
            name: String(label),
            languageCode: track?.languageCode,
            isDefault: Boolean(track?.isDefault)
          });
        });
        this.state = {
          ...this.state,
          availableCaptions: baseCaptions,
          availableAudioTracks: customTracks
        };
        this.emitChange();
        return;
      }
    } catch {}

    this.state = {
      ...this.state,
      availableCaptions: baseCaptions,
      availableAudioTracks: baseAudioTracks
    };
    this.emitChange();
  }

  public setCaptionsConfig(enabled: boolean, languageCode?: string) {
    const nextLang = languageCode ?? this.state.ccLanguage;
    const isOff = !enabled || nextLang === 'off';

    this.state = {
      ...this.state,
      ccEnabled: !isOff,
      ccLanguage: isOff ? this.state.ccLanguage : nextLang
    };
    this.applyCaptionsToPlayer();
    this.emitChange();
  }

  public setAudioTrack(trackId: string) {
    this.state = {
      ...this.state,
      selectedAudioTrackId: trackId
    };
    this.applyAudioTrackToPlayer();
    this.emitChange();
  }

  public setPlaybackQuality(quality: PlaybackQualityOption) {
    this.state = {
      ...this.state,
      playbackQuality: quality
    };
    this.applyQualityToPlayer();
    this.emitChange();
  }

  private applyCaptionsToPlayer() {
    const p = this.player;
    if (!p) return;

    try {
      if (!this.state.ccEnabled) {
        p.setOption?.('captions', 'track', {});
        p.setOption?.('cc', 'track', {});
        p.unloadModule?.('captions');
        p.unloadModule?.('cc');
        return;
      }

      p.loadModule?.('captions');
      p.loadModule?.('cc');

      const lang = this.state.ccLanguage;
      if (lang.startsWith('auto_')) {
        const targetLang = lang.replace('auto_', '');
        // Set base track + translationLanguage for YouTube auto-translate
        const trackList = p.getOption?.('captions', 'tracklist') || [];
        const baseTrack =
          Array.isArray(trackList) && trackList.length > 0
            ? trackList[0]
            : { languageCode: 'en' };
        p.setOption?.('captions', 'track', {
          ...baseTrack,
          translationLanguage: { languageCode: targetLang }
        });
      } else {
        p.setOption?.('captions', 'track', { languageCode: lang });
        p.setOption?.('cc', 'track', { languageCode: lang });
      }
    } catch {}
  }

  private applyAudioTrackToPlayer() {
    const p = this.player;
    if (!p) return;

    try {
      const trackId = this.state.selectedAudioTrackId;
      const trackList =
        p.getOption?.('audioTrack', 'tracklist') ||
        p.getAvailableAudioTracks?.() ||
        [];

      if (Array.isArray(trackList) && trackList.length > 0) {
        if (trackId === 'original') {
          const defTrack = trackList.find((t: any) => t?.isDefault) || trackList[0];
          if (defTrack) {
            p.setOption?.('audioTrack', 'track', defTrack);
            p.setAudioTrack?.(defTrack);
          }
        } else {
          const matched = trackList.find(
            (t: any) =>
              String(t?.id) === trackId ||
              String(t?.languageCode) === trackId ||
              String(t?.name || '')
                .toLowerCase()
                .includes(trackId.toLowerCase())
          );
          if (matched) {
            p.setOption?.('audioTrack', 'track', matched);
            p.setAudioTrack?.(matched);
          }
        }
      } else if (trackId !== 'original') {
        p.setOption?.('audioTrack', 'track', { languageCode: trackId, id: trackId });
      }
    } catch {}
  }

  private applyQualityToPlayer() {
    const p = this.player;
    if (!p) return;
    try {
      p.setPlaybackQuality?.(this.state.playbackQuality);
    } catch {}
  }

  public applyAllPreferencesToPlayer() {
    this.applyCaptionsToPlayer();
    this.applyAudioTrackToPlayer();
    this.applyQualityToPlayer();
  }
}

export const localYouTubeMediaController = new LocalYouTubeMediaController();

let ytApiPromise: Promise<any> | null = null;

function loadYouTubeIframeAPI(): Promise<any> {
  if (typeof window === 'undefined') return Promise.reject();
  if (window.YT && window.YT.Player) {
    return Promise.resolve(window.YT);
  }
  if (ytApiPromise) return ytApiPromise;

  ytApiPromise = new Promise((resolve) => {
    const existingScript = document.querySelector(
      'script[src="https://www.youtube.com/iframe_api"]'
    );
    const prevCallback = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      if (prevCallback) prevCallback();
      resolve(window.YT);
    };

    if (!existingScript) {
      const tag = document.createElement('script');
      tag.src = 'https://www.youtube.com/iframe_api';
      tag.async = true;
      document.head.appendChild(tag);
    } else if (window.YT && window.YT.Player) {
      resolve(window.YT);
    }

    const interval = setInterval(() => {
      if (window.YT && window.YT.Player) {
        clearInterval(interval);
        resolve(window.YT);
      }
    }, 80);
  });

  return ytApiPromise;
}

// Massive Floor-to-Ceiling Curved IMAX Screen at Z = -25.96, Elevated Center Y = 7.5m
// Width = 20.8m, Height = 11.7m (Exact 16:9 aspect ratio; Bottom Y = 1.65m, Top Y = 13.35m)
const SCREEN_WIDTH = 20.8;
const SCREEN_HEIGHT = 11.7;
const SCREEN_POS: [number, number, number] = [0, 7.5, -25.96];

// Exact 3D CSS Matrix Distance Factor so 1280x720 px fills 20.8m x 11.7m 100% edge-to-edge:
// 1280 * (6.5 / 400) = 20.8m, 720 * (6.5 / 400) = 11.7m
const SCREEN_CSS_PX_WIDTH = 1280;
const SCREEN_CSS_PX_HEIGHT = 720;
const SCREEN_DISTANCE_FACTOR = (SCREEN_WIDTH * 400) / SCREEN_CSS_PX_WIDTH; // 6.5

// Concave IMAX curvature parameters (Radius = 34m, arc angle = 0.61 rad)
const IMAX_CURVE_RADIUS = 34.0;
const IMAX_ARC_ANGLE = 0.61;

const SCREEN_BACKING_GEO = new THREE.BoxGeometry(SCREEN_WIDTH + 0.9, SCREEN_HEIGHT + 0.7, 0.24);
const SCREEN_BACKING_MAT = new THREE.MeshLambertMaterial({ color: '#040406' });
const ACOUSTIC_MATTE_FRAME_MAT = new THREE.MeshStandardMaterial({
  color: '#09090d',
  roughness: 0.92,
  metalness: 0.08
});

// Hardware Depth-Buffer Alpha Cutout Shader:
// Punches a transparent (alpha = 0.0) window into the WebGL canvas ONLY where the screen passes
// hardware depth testing, so any 3D prop (walls, doors, seats, beds, stairs, avatars) in front
// of the screen retains alpha = 1.0 and pixel-perfectly occludes the CSS3D video behind the canvas.
const SCREEN_CUTOUT_MAT = new THREE.ShaderMaterial({
  vertexShader: `
    void main() {
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    void main() {
      gl_FragColor = vec4(0.0, 0.0, 0.0, 0.0);
    }
  `,
  blending: THREE.CustomBlending,
  blendEquation: THREE.AddEquation,
  blendEquationAlpha: THREE.AddEquation,
  blendSrc: THREE.ZeroFactor,
  blendDst: THREE.ZeroFactor,
  blendSrcAlpha: THREE.ZeroFactor,
  blendDstAlpha: THREE.ZeroFactor,
  depthTest: true,
  depthWrite: true,
  transparent: true,
  side: THREE.FrontSide
});

// Concave cylindrical top & bottom acoustic masking borders for true curved IMAX depth perception
const CURVED_BORDER_GEO = new THREE.CylinderGeometry(
  IMAX_CURVE_RADIUS,
  IMAX_CURVE_RADIUS,
  0.65,
  40,
  1,
  true,
  Math.PI - IMAX_ARC_ANGLE / 2,
  IMAX_ARC_ANGLE
);

// Custom Vertex-Color GI Floor & Wall Wash Plane for Quest / Mobile / Low-Power GPUs
function createQuestCustomGIMeshGeometry(): THREE.PlaneGeometry {
  const geo = new THREE.PlaneGeometry(26, 22, 12, 10);
  const count = geo.attributes.position.count;
  const colors = new Float32Array(count * 3);
  const posAttr = geo.attributes.position;

  for (let i = 0; i < count; i++) {
    const x = posAttr.getX(i);
    const y = posAttr.getY(i);
    const distFromScreen = Math.max(0, Math.min(1, (y + 11) / 22));
    const radialFalloff = Math.max(0, 1 - Math.abs(x) / 14);
    const weight = Math.pow(distFromScreen, 1.45) * radialFalloff;
    colors[i * 3] = weight;
    colors[i * 3 + 1] = weight;
    colors[i * 3 + 2] = weight;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geo;
}

const QUEST_CUSTOM_GI_GEO = createQuestCustomGIMeshGeometry();

// Dynamic palette LUT for 6Hz LTCGI screen color sampling based on videoId & playback timestamp
const LTCGI_SCENE_PALETTES: THREE.Color[][] = [
  [
    new THREE.Color('#38bdf8'),
    new THREE.Color('#f43f5e'),
    new THREE.Color('#a855f7'),
    new THREE.Color('#f59e0b'),
    new THREE.Color('#06b6d4'),
    new THREE.Color('#ec4899')
  ],
  [
    new THREE.Color('#60a5fa'),
    new THREE.Color('#34d399'),
    new THREE.Color('#fbbf24'),
    new THREE.Color('#818cf8'),
    new THREE.Color('#f87171'),
    new THREE.Color('#2dd4bf')
  ]
];

interface CinemaScreenProps {
  cinemaState: CinemaState;
  selfId?: string;
  playersRef?: React.MutableRefObject<Record<string, MutablePlayerTarget>>;
  screenPortalRef?: React.RefObject<HTMLDivElement | null>;
  isWatchOnlyMode?: boolean;
  masterVolume?: number;
  videoVolume?: number;
  antiTrollProtection?: boolean;
  isServerSynced?: boolean;
  resyncTrigger?: number;
  boothState?: BoothControlState;
  doorsOpenAmountRef?: React.MutableRefObject<number>;
  isLowPowerDevice?: boolean;
  onVideoDuration?: (videoId: string, duration: number) => void;
  onVideoEnded?: (videoId: string) => void;
  onLtcgiColorSample?: (color: THREE.Color, intensity: number) => void;
}

export const CinemaScreen: React.FC<CinemaScreenProps> = ({
  cinemaState,
  selfId = '',
  playersRef,
  screenPortalRef,
  isWatchOnlyMode = false,
  masterVolume = 1.0,
  videoVolume = 1.0,
  antiTrollProtection = true,
  isServerSynced = true,
  resyncTrigger = 0,
  boothState,
  doorsOpenAmountRef,
  isLowPowerDevice = false,
  onVideoDuration,
  onVideoEnded,
  onLtcgiColorSample
}) => {
  const { camera } = useThree();
  const screenOuterWrapperRef = useRef<HTMLDivElement>(null);
  const playerContainerRef = useRef<HTMLDivElement>(null);
  const ytPlayerRef = useRef<any>(null);
  const isPlayerReadyRef = useRef<boolean>(false);
  const loadedVideoIdRef = useRef<string>('');
  const lastLoadOrSeekAtRef = useRef<number>(0);
  const cinemaStateRef = useRef<CinemaState>(cinemaState);
  const volumeRef = useRef<number>(100);
  const masterVolumeRef = useRef<number>(masterVolume);
  const videoVolumeRef = useRef<number>(videoVolume);
  const antiTrollRef = useRef<boolean>(antiTrollProtection);
  const softRampStartAtRef = useRef<number>(0);
  const lastVisibleStateRef = useRef<boolean>(true);
  const lastZoneCheckTimeRef = useRef<number>(0);
  const needsUserGestureUnmuteRef = useRef<boolean>(false);
  const camDirRef = useRef<THREE.Vector3>(new THREE.Vector3());

  // Offscreen in-memory HTML5 <video> element for true WebGL <videoTexture> rendering (MP4 + HLS.js)
  const [videoElement] = useState<HTMLVideoElement>(() => {
    const el = document.createElement('video');
    el.crossOrigin = 'anonymous';
    el.playsInline = true;
    el.preload = 'auto';
    el.loop = false;
    el.setAttribute('playsinline', 'true');
    el.setAttribute('webkit-playsinline', 'true');
    el.setAttribute('crossorigin', 'anonymous');
    return el;
  });

  // Explicit managed Three.js VideoTexture with proper sRGB colorSpace and unmount disposal
  const [videoTexture] = useState<THREE.VideoTexture>(() => {
    const tex = new THREE.VideoTexture(videoElement);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.generateMipmaps = false;
    return tex;
  });

  useEffect(() => {
    return () => {
      videoTexture.dispose();
    };
  }, [videoTexture]);

  const hlsInstanceRef = useRef<Hls | null>(null);
  const [shieldSnapshot, setShieldSnapshot] = useState<UBlockShieldSnapshot>(() =>
    ublockShield.getState()
  );
  const [proxyStreamMode, setProxyStreamMode] = useState<ProxyStreamMode>(
    () => localYouTubeMediaController.getState().proxyStreamMode
  );

  useEffect(() => {
    return ublockShield.subscribe(() => {
      setShieldSnapshot(ublockShield.getState());
    });
  }, []);

  useEffect(() => {
    return localYouTubeMediaController.subscribe(() => {
      setProxyStreamMode(localYouTubeMediaController.getState().proxyStreamMode);
    });
  }, []);

  const [streamFallbackEmbedUrl, setStreamFallbackEmbedUrl] = useState<string | null>(null);
  const usedProxyFallbackRef = useRef<boolean>(false);
  const shieldedIframeRef = useRef<HTMLIFrameElement | null>(null);

  const rawShieldedEmbedCandidate =
    (cinemaState.sourceType === 'shielded_embed' && (cinemaState.embedUrl || cinemaState.url)) ||
    streamFallbackEmbedUrl ||
    null;
  const shieldedEmbedUrl =
    rawShieldedEmbedCandidate && /^https?:\/\//i.test(rawShieldedEmbedCandidate)
      ? rawShieldedEmbedCandidate
      : null;
  const isExternalShieldedEmbed = Boolean(shieldedEmbedUrl);

  const [directStreamUrl, setDirectStreamUrl] = useState<string | null>(() =>
    cinemaState.sourceType === 'shielded_embed'
      ? null
      : getImmediateDirectStreamUrl(
          cinemaState.videoId,
          cinemaState.url,
          cinemaState.resolvedStreamUrl,
          cinemaState.proxyStreamUrl
        )
  );
  const directStreamUrlRef = useRef<string | null>(directStreamUrl);
  directStreamUrlRef.current = directStreamUrl;
  const loadedDirectSrcRef = useRef<string>('');

  // 6 Hz LTCGI Screen-Bounce Color Sampling Refs (Pure Screen Bounce — Zero Projector Beam)
  const lastLtcgiSampleAtRef = useRef<number>(0);
  const targetLtcgiColorRef = useRef<THREE.Color>(new THREE.Color('#38bdf8'));
  const currentLtcgiColorRef = useRef<THREE.Color>(new THREE.Color('#38bdf8'));
  const ltcgiCenterLightRef = useRef<THREE.PointLight>(null);
  const ltcgiBedGlowMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const curvedRimGlowMatRef = useRef<THREE.MeshBasicMaterial>(null);

  cinemaStateRef.current = cinemaState;
  masterVolumeRef.current = Math.max(0, Math.min(1, masterVolume));
  videoVolumeRef.current = Math.max(0, Math.min(1, videoVolume));
  antiTrollRef.current = antiTrollProtection;

  const lastAppliedEffVolRef = useRef<number>(-1);
  const onVideoDurationRef = useRef(onVideoDuration);
  const onVideoEndedRef = useRef(onVideoEnded);
  const onLtcgiColorSampleRef = useRef(onLtcgiColorSample);
  onVideoDurationRef.current = onVideoDuration;
  onVideoEndedRef.current = onVideoEnded;
  onLtcgiColorSampleRef.current = onLtcgiColorSample;

  /**
   * Computes the normalized YouTube playback volume (0 to 100):
   * Inside cinema hall: 100% of user setting
   * Outside in the lobby: smoothly decreases down to 10%
   */
  const getEffectiveYouTubeVolume = useCallback(() => {
    const baseUserVol = THREE.MathUtils.clamp(
      Math.round(100 * (videoVolumeRef.current ?? 1.0) * (masterVolumeRef.current ?? 1.0)),
      0,
      100
    );

    // Spatial factor: 1.0 (100%) in hall, gradually dropping to 0.10 (10%) across the lobby
    const spatialFactor = THREE.MathUtils.clamp((volumeRef.current ?? 100) / 100, 0.10, 1.0);
    const finalVol = Math.round(baseUserVol * spatialFactor);

    if (baseUserVol > 0) {
      return Math.max(1, finalVol);
    }
    return 0;
  }, []);

  const sanitizeEmbedVideoId = useCallback((vid?: string): string => {
    if (!vid || !vid.trim()) {
      return 'eRsGyueVLvQ';
    }
    return vid.trim();
  }, []);

  const computeTargetSeconds = useCallback((state: CinemaState): number => {
    let rawElapsed = 0;
    if (state.isPaused || !state.playing) {
      rawElapsed = Math.max(0, state.pausedAtElapsed || state.currentTime || 0);
    } else if (state.serverTime && state.clientReceivedAt) {
      // Calculate live ongoing elapsed time directly from startedAt using clock offset
      const clockOffset = state.clientReceivedAt - state.serverTime;
      const estimatedServerNow = Date.now() - clockOffset;
      rawElapsed = Math.max(0, (estimatedServerNow - state.startedAt) / 1000);
    } else if (state.clientReceivedAt && typeof state.currentTime === 'number') {
      const localDeltaSec = Math.max(0, (Date.now() - state.clientReceivedAt) / 1000);
      rawElapsed = Math.max(0, state.currentTime + localDeltaSec);
    } else if (state.serverTime) {
      rawElapsed = Math.max(0, (state.serverTime - state.startedAt) / 1000);
    } else {
      rawElapsed = Math.max(0, (Date.now() - state.startedAt) / 1000);
    }

    if (state.duration && state.duration > 5 && rawElapsed >= state.duration) {
      return rawElapsed % state.duration;
    }
    return rawElapsed;
  }, []);

  // Reset stream fallback whenever media item changes
  useEffect(() => {
    setStreamFallbackEmbedUrl(null);
    usedProxyFallbackRef.current = false;
  }, [
    cinemaState.videoId,
    cinemaState.url,
    cinemaState.resolvedStreamUrl,
    cinemaState.proxyStreamUrl
  ]);

  // Resolve direct or server-sanitized Proxy Stream URL when media state or Proxy Stream Mode changes
  useEffect(() => {
    let cancelled = false;

    if (cinemaState.sourceType === 'shielded_embed' || streamFallbackEmbedUrl) {
      setDirectStreamUrl(null);
      localYouTubeMediaController.updateProxyRuntimeState({
        isProxyStreamActive: false,
        proxyProviderName: cinemaState.detectedProvider || null
      });
      ublockShield.setActiveEngine('shielded_embed', 'Pop-up Korumalı Kalkanlı Oynatıcı');
      return;
    }

    const bridgeUrl = resolveMediaBridgeUrl(cinemaState.proxyStreamUrl);
    const shouldRouteThroughProxy = Boolean(
      bridgeUrl && localYouTubeMediaController.shouldUseProxyForMedia(cinemaState)
    );

    // Proactive Proxy Stream Mode: route known streaming sites through the server sanitizer
    // before delivery to the 3D cinema screen so ad injectors are removed upstream!
    if (shouldRouteThroughProxy && bridgeUrl) {
      usedProxyFallbackRef.current = true;
      setDirectStreamUrl(bridgeUrl);
      const hlsMode =
        cinemaState.sourceType === 'hls' ||
        isHlsStreamUrl(cinemaState.resolvedStreamUrl) ||
        isHlsStreamUrl(cinemaState.url);
      const providerLabel =
        cinemaState.detectedProvider ||
        classifyStreamingUrl(cinemaState.url || cinemaState.videoId).providerName ||
        'Akış Proxy';
      localYouTubeMediaController.updateProxyRuntimeState({
        isProxyStreamActive: true,
        proxyProviderName: providerLabel
      });
      ublockShield.setActiveEngine(
        hlsMode ? 'webgl_hls' : 'webgl_direct',
        hlsMode
          ? `Proxy Akış Modu · ${providerLabel} (HLS Temizleyici)`
          : `Proxy Akış Modu · ${providerLabel} (Sunucu Temizleyici)`
      );
      return;
    }

    const immediate = getImmediateDirectStreamUrl(
      cinemaState.videoId,
      cinemaState.url,
      cinemaState.resolvedStreamUrl,
      cinemaState.proxyStreamUrl
    );
    if (immediate) {
      setDirectStreamUrl(immediate);
      const isUsingBridge = immediate.includes('/api/media/stream-proxy');
      const hlsMode =
        cinemaState.sourceType === 'hls' ||
        isHlsStreamUrl(immediate) ||
        isHlsStreamUrl(cinemaState.resolvedStreamUrl);
      localYouTubeMediaController.updateProxyRuntimeState({
        isProxyStreamActive: isUsingBridge,
        proxyProviderName: cinemaState.detectedProvider || null
      });
      ublockShield.setActiveEngine(
        hlsMode ? 'webgl_hls' : 'webgl_direct',
        isUsingBridge
          ? 'Proxy Akış Modu (Sunucu Reklam Temizleyici)'
          : hlsMode
          ? 'WebGL HLS (m3u8) Reklamsız Senkron Akış'
          : 'WebGL Doğrudan Reklamsız Akış'
      );
      return;
    }

    localYouTubeMediaController.updateProxyRuntimeState({
      isProxyStreamActive: false,
      proxyProviderName: cinemaState.detectedProvider || null
    });

    if (!shieldSnapshot.preferAdFreeDirectStream) {
      setDirectStreamUrl(null);
      ublockShield.setActiveEngine('youtube_nocookie', 'YouTube No-Cookie (Korumalı)');
      return;
    }

    setDirectStreamUrl(null);
    ublockShield.setActiveEngine('youtube_nocookie', 'YouTube No-Cookie (Reklamsız Akış Aranıyor)');

    resolveDirectVideoStream(
      cinemaState.videoId,
      cinemaState.url,
      cinemaState.resolvedStreamUrl
    ).then((resolved) => {
      if (cancelled) return;
      if (resolved) {
        setDirectStreamUrl(resolved);
        const hlsMode = isHlsStreamUrl(resolved);
        ublockShield.setActiveEngine(
          hlsMode ? 'webgl_hls' : 'webgl_direct',
          hlsMode ? 'WebGL HLS (m3u8) Reklamsız Akış' : 'WebGL Doğrudan Reklamsız Akış'
        );
      } else {
        ublockShield.setActiveEngine('youtube_nocookie', 'YouTube No-Cookie (Korumalı)');
      }
    });

    return () => {
      cancelled = true;
    };
  }, [
    cinemaState.videoId,
    cinemaState.url,
    cinemaState.sourceType,
    cinemaState.resolvedStreamUrl,
    cinemaState.proxyStreamUrl,
    cinemaState.preferProxyStream,
    cinemaState.detectedProvider,
    isExternalShieldedEmbed,
    streamFallbackEmbedUrl,
    shieldSnapshot.preferAdFreeDirectStream,
    proxyStreamMode
  ]);

  const destroyHlsInstance = useCallback(() => {
    if (hlsInstanceRef.current) {
      try {
        hlsInstanceRef.current.destroy();
      } catch {}
      hlsInstanceRef.current = null;
    }
  }, []);

  // Helper: Attempts our signed CORS/Referer Proxy Stream bridge before falling back to shielded embed
  const handleDirectStreamFailure = useCallback(() => {
    const st = cinemaStateRef.current;
    destroyHlsInstance();
    loadedDirectSrcRef.current = '';

    const bridgeUrl = resolveMediaBridgeUrl(st.proxyStreamUrl);
    if (bridgeUrl && !usedProxyFallbackRef.current && directStreamUrlRef.current !== bridgeUrl) {
      usedProxyFallbackRef.current = true;
      const hlsMode = st.sourceType === 'hls' || isHlsStreamUrl(st.resolvedStreamUrl);
      localYouTubeMediaController.updateProxyRuntimeState({
        isProxyStreamActive: true,
        proxyProviderName: st.detectedProvider || 'Proxy Akış Köprüsü'
      });
      ublockShield.setActiveEngine(
        hlsMode ? 'webgl_hls' : 'webgl_direct',
        hlsMode ? 'Proxy Akış Modu (HLS/CORS Temizleyici)' : 'Proxy Akış Modu (CORS Temizleyici)'
      );
      setDirectStreamUrl(bridgeUrl);
      return;
    }

    localYouTubeMediaController.updateProxyRuntimeState({
      isProxyStreamActive: false,
      proxyProviderName: st.detectedProvider || null
    });
    localYouTubeMediaController.attachVideoElement(null);
    try {
      videoElement.pause();
      videoElement.removeAttribute('src');
      videoElement.load();
    } catch {}
    if (!isYouTubeId(st.videoId) && (st.embedUrl || st.url)) {
      setStreamFallbackEmbedUrl(st.embedUrl || st.url);
    }
    setDirectStreamUrl(null);
  }, [videoElement, destroyHlsInstance]);

  // Attach offscreen HTMLVideoElement to LocalYouTubeMediaController & bind lifecycle listeners
  useEffect(() => {
    const handleLoadedMetadata = () => {
      if (!directStreamUrlRef.current) return;
      const dur = Number(videoElement.duration) || 0;
      if (dur > 5 && Number.isFinite(dur) && onVideoDurationRef.current) {
        onVideoDurationRef.current(cinemaStateRef.current.videoId, dur);
      }
      const st = cinemaStateRef.current;
      const targetSec = computeTargetSeconds(st);
      const clampedSec = dur > 5 && Number.isFinite(dur) ? targetSec % dur : targetSec;
      try {
        if (Math.abs(videoElement.currentTime - clampedSec) > 1.0) {
          videoElement.currentTime = Math.max(0, clampedSec);
        }
        const effVol = getEffectiveYouTubeVolume();
        videoElement.volume = THREE.MathUtils.clamp(effVol / 100, 0, 1);
        videoElement.muted = effVol === 0;
        if (!st.isPaused && st.playing && !st.scheduledBreak?.isActive) {
          videoElement.play().catch(() => {});
        } else {
          videoElement.pause();
        }
      } catch {}
    };

    const handleEnded = () => {
      if (!directStreamUrlRef.current) return;
      if (onVideoEndedRef.current) {
        onVideoEndedRef.current(cinemaStateRef.current.videoId);
      }
    };

    const handleError = () => {
      if (!directStreamUrlRef.current) return;
      handleDirectStreamFailure();
    };

    videoElement.addEventListener('loadedmetadata', handleLoadedMetadata);
    videoElement.addEventListener('ended', handleEnded);
    videoElement.addEventListener('error', handleError);

    return () => {
      destroyHlsInstance();
      localYouTubeMediaController.attachVideoElement(null);
      videoElement.removeEventListener('loadedmetadata', handleLoadedMetadata);
      videoElement.removeEventListener('ended', handleEnded);
      videoElement.removeEventListener('error', handleError);
      try {
        videoElement.pause();
        videoElement.removeAttribute('src');
        videoElement.load();
      } catch {}
    };
  }, [
    videoElement,
    destroyHlsInstance,
    computeTargetSeconds,
    getEffectiveYouTubeVolume,
    handleDirectStreamFailure
  ]);

  // Sync offscreen HTMLVideoElement (MP4 / WebM or HLS.js .m3u8 with uBlock Ad-Stripper)
  useEffect(() => {
    if (!directStreamUrl) {
      destroyHlsInstance();
      localYouTubeMediaController.attachVideoElement(null);
      if (loadedDirectSrcRef.current || videoElement.getAttribute('src')) {
        loadedDirectSrcRef.current = '';
        try {
          videoElement.pause();
          videoElement.muted = true;
          videoElement.removeAttribute('src');
          videoElement.load();
        } catch {}
      }
      return;
    }

    localYouTubeMediaController.attachVideoElement(videoElement);

    // Pause & mute fallback YouTube player if it was active
    if (ytPlayerRef.current && isPlayerReadyRef.current) {
      try {
        ytPlayerRef.current.pauseVideo?.();
        ytPlayerRef.current.mute?.();
      } catch {}
    }

    const isActive = Boolean(
      cinemaState.playing && !cinemaState.isPaused && !cinemaState.scheduledBreak?.isActive
    );
    const targetSec = computeTargetSeconds(cinemaState);
    const effVol = getEffectiveYouTubeVolume();

    try {
      if (loadedDirectSrcRef.current !== directStreamUrl) {
        destroyHlsInstance();
        loadedDirectSrcRef.current = directStreamUrl;
        theaterSurroundSound.notifyVideoTransition(cinemaState.videoId);

        const useHls =
          cinemaState.sourceType === 'hls' ||
          isHlsStreamUrl(directStreamUrl) ||
          (directStreamUrl.includes('/api/media/stream-proxy') &&
            isHlsStreamUrl(cinemaState.resolvedStreamUrl));
        if (useHls && Hls.isSupported()) {
          const hls = new Hls({
            enableWorker: true,
            lowLatencyMode: false,
            capLevelToPlayerSize: true,
            maxBufferLength: isLowPowerDevice ? 12 : 20,
            maxMaxBufferLength: isLowPowerDevice ? 24 : 40,
            backBufferLength: 10,
            pLoader: createUBlockHlsPlaylistLoader()
          });
          hlsInstanceRef.current = hls;
          hls.loadSource(directStreamUrl);
          hls.attachMedia(videoElement);
          hls.on(Hls.Events.MANIFEST_PARSED, () => {
            if (isActive) {
              videoElement.play().catch(() => {});
            }
          });
          hls.on(Hls.Events.ERROR, (_evt, data) => {
            if (data?.fatal) {
              if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
                hls.recoverMediaError();
              } else {
                handleDirectStreamFailure();
              }
            }
          });
        } else {
          videoElement.src = directStreamUrl;
          videoElement.load();
        }
      }

      videoElement.volume = THREE.MathUtils.clamp(effVol / 100, 0, 1);
      videoElement.muted = effVol === 0;

      const dur = Number(videoElement.duration) || cinemaState.duration || 0;
      const clampedTarget = dur > 5 && Number.isFinite(dur) ? targetSec % dur : targetSec;
      if (
        videoElement.readyState >= 1 &&
        Math.abs(videoElement.currentTime - clampedTarget) > 2.2
      ) {
        videoElement.currentTime = Math.max(0, clampedTarget);
      }

      if (isActive) {
        if (videoElement.paused) {
          videoElement.play().catch(() => {});
        }
      } else {
        if (!videoElement.paused) {
          videoElement.pause();
        }
      }
    } catch {}
  }, [
    directStreamUrl,
    cinemaState,
    videoElement,
    isLowPowerDevice,
    destroyHlsInstance,
    computeTargetSeconds,
    getEffectiveYouTubeVolume
  ]);

  const syncPlayerWithServer = useCallback(
    (forceManualResync: boolean = false) => {
      const state = cinemaStateRef.current;
      const targetSeconds = computeTargetSeconds(state);

      // Primary path: sync offscreen HTMLVideoElement when direct stream is active
      if (directStreamUrlRef.current) {
        try {
          const effVol = getEffectiveYouTubeVolume();
          videoElement.volume = THREE.MathUtils.clamp(effVol / 100, 0, 1);
          videoElement.muted = effVol === 0;
          const dur = Number(videoElement.duration) || state.duration || 0;
          const clampedTarget = dur > 5 ? targetSeconds % dur : targetSeconds;
          if (
            forceManualResync ||
            Math.abs(videoElement.currentTime - clampedTarget) > 2.2
          ) {
            if (videoElement.readyState >= 1) {
              videoElement.currentTime = Math.max(0, clampedTarget);
            }
          }
          if (state.isPaused || !state.playing || state.scheduledBreak?.isActive) {
            videoElement.pause();
          } else if (videoElement.paused) {
            videoElement.play().catch(() => {});
          }
        } catch {}
        return;
      }

      const player = ytPlayerRef.current;
      if (!player || !isPlayerReadyRef.current) return;

      const now = Date.now();
      const timeSinceLastLoadOrSeek = now - lastLoadOrSeekAtRef.current;

      try {
        const targetVol = getEffectiveYouTubeVolume();
        if (typeof player.setVolume === 'function') {
          player.setVolume(targetVol);
        }

        if (forceManualResync && typeof player.unMute === 'function' && targetVol > 0) {
          player.unMute();
          needsUserGestureUnmuteRef.current = false;
        }

        const cleanVid = sanitizeEmbedVideoId(state.videoId);
        if (cleanVid && cleanVid !== loadedVideoIdRef.current) {
          loadedVideoIdRef.current = cleanVid;
          lastLoadOrSeekAtRef.current = now;
          softRampStartAtRef.current = now;
          theaterSurroundSound.notifyVideoTransition(cleanVid);
          player.loadVideoById({
            videoId: cleanVid,
            startSeconds: Math.max(0, Math.floor(targetSeconds))
          });
          if (state.isPaused || !state.playing || state.scheduledBreak?.isActive) {
            player.pauseVideo?.();
            setTimeout(() => {
              try {
                if (
                  cinemaStateRef.current.isPaused ||
                  !cinemaStateRef.current.playing ||
                  cinemaStateRef.current.scheduledBreak?.isActive
                ) {
                  player.pauseVideo?.();
                }
              } catch {}
            }, 350);
          }
          return;
        }

        const playerState =
          typeof player.getPlayerState === 'function' ? player.getPlayerState() : -1;

        if (typeof player.getCurrentTime === 'function') {
          const curTime = Number(player.getCurrentTime()) || 0;
          const dur = Number(player.getDuration?.()) || state.duration || 0;
          const clampedTarget =
            dur > 5 ? Math.min(targetSeconds, Math.max(0, dur - 0.5)) : targetSeconds;
          const drift = Math.abs(curTime - clampedTarget);
          if (forceManualResync || (drift > 2.0 && timeSinceLastLoadOrSeek > 450)) {
            lastLoadOrSeekAtRef.current = now;
            player.seekTo(clampedTarget, true);
          }
        }

        if (state.isPaused || !state.playing || state.scheduledBreak?.isActive) {
          if (typeof player.pauseVideo === 'function') {
            player.pauseVideo();
          }
        } else {
          const isPausedOrCued = playerState === 2 || playerState === 5;
          const isUnstartedAndReady = playerState === -1 && timeSinceLastLoadOrSeek > 1200;
          if (
            isPausedOrCued ||
            isUnstartedAndReady ||
            (forceManualResync && playerState !== 1)
          ) {
            if (typeof player.playVideo === 'function') {
              player.playVideo();
            }
          }
        }
      } catch {}
    },
    [computeTargetSeconds, getEffectiveYouTubeVolume, sanitizeEmbedVideoId, videoElement]
  );

  /**
   * 60 FPS useFrame Loop:
   * 1. Zero-lag frustum visibility & 7.1 Surround Sound / DynamicsCompressorNode / 350Hz Lobby Muffle update
   * 2. 6 Hz (166ms) LTCGI Screen-Bounce Color Sampling + smooth frame-rate independent lerping
   * 3. Quest/Mobile Custom Vertex GI floor & wall wash updates
   */
  useFrame((_, rawDelta) => {
    const delta = Math.min(rawDelta, 0.05);
    const now = performance.now();

    const isVideoActive = Boolean(
      cinemaStateRef.current.playing &&
        !cinemaStateRef.current.isPaused &&
        !cinemaStateRef.current.scheduledBreak?.isActive
    );

    const ltcgiUserScale = boothState?.ltcgiIntensity ?? 0.85;

    // 1. 6 Hz (166ms) Dynamic LTCGI Color Sampling from active video timestamp & harmonic palette
    if (now - lastLtcgiSampleAtRef.current >= 166) {
      lastLtcgiSampleAtRef.current = now;
      if (isVideoActive) {
        const videoElapsed = computeTargetSeconds(cinemaStateRef.current);
        const paletteIdx =
          (cinemaStateRef.current.videoId.charCodeAt(0) || 0) % LTCGI_SCENE_PALETTES.length;
        const palette = LTCGI_SCENE_PALETTES[paletteIdx];
        const cyclePos = (videoElapsed * 0.38) % palette.length;
        const idx0 = Math.floor(cyclePos);
        const idx1 = (idx0 + 1) % palette.length;
        const frac = cyclePos - idx0;
        targetLtcgiColorRef.current.copy(palette[idx0]).lerp(palette[idx1], frac);
      } else {
        targetLtcgiColorRef.current.set('#fde68a');
      }
    }

    // Smoothly interpolate current LTCGI bounce color at 60 FPS
    const colorLerpFactor = 1 - Math.exp(-4.5 * delta);
    currentLtcgiColorRef.current.lerp(targetLtcgiColorRef.current, colorLerpFactor);

    const effectiveBounceIntensity = isVideoActive
      ? 28.0 * ltcgiUserScale
      : 5.5 * ltcgiUserScale;

    if (!isLowPowerDevice) {
      if (ltcgiCenterLightRef.current) {
        ltcgiCenterLightRef.current.color.copy(currentLtcgiColorRef.current);
        ltcgiCenterLightRef.current.intensity = THREE.MathUtils.lerp(
          ltcgiCenterLightRef.current.intensity,
          effectiveBounceIntensity,
          colorLerpFactor
        );
      }
    }

    if (ltcgiBedGlowMatRef.current) {
      ltcgiBedGlowMatRef.current.color.copy(currentLtcgiColorRef.current);
      ltcgiBedGlowMatRef.current.opacity = isVideoActive
        ? (isLowPowerDevice ? 0.24 : 0.16) * ltcgiUserScale
        : 0.04 * ltcgiUserScale;
    }

    if (curvedRimGlowMatRef.current) {
      curvedRimGlowMatRef.current.color.copy(currentLtcgiColorRef.current);
      curvedRimGlowMatRef.current.opacity = isVideoActive
        ? 0.22 * ltcgiUserScale
        : 0.05 * ltcgiUserScale;
    }

    onLtcgiColorSampleRef.current?.(currentLtcgiColorRef.current, effectiveBounceIntensity);

    // 2. Listener Position & Spatial Volume Check (smooth 30ms throttling)
    if (now - lastZoneCheckTimeRef.current < 30) return;
    lastZoneCheckTimeRef.current = now;

    const localTarget =
      playersRef?.current?.['__local__'] ||
      (selfId && playersRef?.current ? playersRef.current[selfId] : undefined);
    const px = isWatchOnlyMode ? 0 : localTarget ? localTarget.targetPos.x : camera.position.x;
    const py = isWatchOnlyMode ? 3.0 : localTarget ? localTarget.targetPos.y : camera.position.y;
    const pz = isWatchOnlyMode ? -15 : localTarget ? localTarget.targetPos.z : camera.position.z;
    const pPos: [number, number, number] = [px, py, pz];

    camera.getWorldDirection(camDirRef.current);
    const isLookingTowardScreen = camDirRef.current.z < 0.75;
    // Hide screen ONLY when player is in the Grand Lobby behind the solid center wall (Z > 0.65 and |X| < 7.4)
    const isBehindLobbyCenterWall =
      !isWatchOnlyMode &&
      pz > 0.65 &&
      py < 5.5 &&
      Math.abs(px) < 7.4;
    const shouldShowScreen =
      isWatchOnlyMode || (!isBehindLobbyCenterWall && isLookingTowardScreen);

    if (shouldShowScreen !== lastVisibleStateRef.current) {
      lastVisibleStateRef.current = shouldShowScreen;
      if (screenOuterWrapperRef.current) {
        // Opacity only — never use visibility: hidden so browsers never freeze/suspend postMessage audio commands to the YouTube iframe
        screenOuterWrapperRef.current.style.opacity = shouldShowScreen ? '1' : '0';
      }
    }

    const doorsOpenAmount = doorsOpenAmountRef?.current ?? 0.0;
    const targetVol = theaterSurroundSound.updateListenerFrame(
      camera,
      pPos,
      isVideoActive,
      masterVolumeRef.current,
      videoVolumeRef.current,
      doorsOpenAmount,
      isWatchOnlyMode
    );

    volumeRef.current = targetVol;
    const effVol = getEffectiveYouTubeVolume();

    if (directStreamUrlRef.current) {
      try {
        videoElement.volume = THREE.MathUtils.clamp(effVol / 100, 0, 1);
        videoElement.muted = effVol === 0;
        if (!isVideoActive && !videoElement.paused) {
          videoElement.pause();
        }
      } catch {}
      return;
    }

    if (effVol !== lastAppliedEffVolRef.current) {
      lastAppliedEffVolRef.current = effVol;
      const player = ytPlayerRef.current;
      if (player && isPlayerReadyRef.current) {
        try {
          player.setVolume?.(effVol);
          if (effVol > 0 && player.isMuted?.()) {
            player.unMute?.();
          }
        } catch {}
      }
    }

    // Ensure active video is never stuck muted when effective volume > 0
    if (isVideoActive && ytPlayerRef.current && isPlayerReadyRef.current) {
      try {
        const effVol = getEffectiveYouTubeVolume();
        if (effVol > 0 && ytPlayerRef.current.isMuted?.()) {
          ytPlayerRef.current.unMute?.();
          ytPlayerRef.current.setVolume?.(effVol);
        }
      } catch {}
    }

    // Strict Pause Enforcement: If cinemaState is paused or in a break, prevent YouTube from auto-playing
    if (!isVideoActive && ytPlayerRef.current && isPlayerReadyRef.current) {
      try {
        const pState = ytPlayerRef.current.getPlayerState?.();
        if (pState === 1 || pState === 3) {
          ytPlayerRef.current.pauseVideo?.();
        }
      } catch {}
    }
  });

  // Update surround sound mode and DynamicsCompressorNode configuration when boothState changes
  useEffect(() => {
    if (boothState?.audioSurroundMode) {
      theaterSurroundSound.setSurroundMode(boothState.audioSurroundMode);
    }
    if (boothState) {
      theaterSurroundSound.setDrcConfig(
        boothState.drcEnabled ?? true,
        boothState.drcPreset ?? 'cinema_reference'
      );
    }
  }, [boothState?.audioSurroundMode, boothState?.drcEnabled, boothState?.drcPreset, boothState]);

  // Immediately update YouTube or HTML5 video volume when Master Volume, Video Volume, or Anti-Troll setting changes
  useEffect(() => {
    const effectiveVol = getEffectiveYouTubeVolume();
    if (directStreamUrlRef.current) {
      try {
        videoElement.volume = THREE.MathUtils.clamp(effectiveVol / 100, 0, 1);
        videoElement.muted = effectiveVol === 0;
      } catch {}
      return;
    }
    const player = ytPlayerRef.current;
    if (!player || !isPlayerReadyRef.current) return;
    try {
      player.setVolume?.(effectiveVol);
      if (effectiveVol === 0) {
        player.mute?.();
      } else {
        player.unMute?.();
      }
    } catch {}
  }, [masterVolume, videoVolume, antiTrollProtection, getEffectiveYouTubeVolume, videoElement]);

  // Unlock unmuted playback on any user interaction
  useEffect(() => {
    const unlockYouTubeAudio = () => {
      const targetVol = getEffectiveYouTubeVolume();
      if (directStreamUrlRef.current) {
        try {
          videoElement.volume = THREE.MathUtils.clamp(targetVol / 100, 0, 1);
          videoElement.muted = targetVol === 0;
          const st = cinemaStateRef.current;
          if (!st.isPaused && st.playing && !st.scheduledBreak?.isActive && videoElement.paused) {
            videoElement.play().catch(() => {});
          }
        } catch {}
        return;
      }

      const player = ytPlayerRef.current;
      if (!player || !isPlayerReadyRef.current) return;

      try {
        if (targetVol > 0 && typeof player.unMute === 'function') {
          player.unMute();
        }
        if (typeof player.setVolume === 'function') {
          player.setVolume(targetVol);
        }
        needsUserGestureUnmuteRef.current = false;
      } catch {}
    };

    window.addEventListener('pointerdown', unlockYouTubeAudio, { passive: true });
    window.addEventListener('keydown', unlockYouTubeAudio, { passive: true });
    window.addEventListener('click', unlockYouTubeAudio, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', unlockYouTubeAudio);
      window.removeEventListener('keydown', unlockYouTubeAudio);
      window.removeEventListener('click', unlockYouTubeAudio);
    };
  }, [getEffectiveYouTubeVolume, videoElement]);

  // Load privacy-hardened YouTube No-Cookie IFrame API ONLY when neither directStreamUrl nor shieldedEmbedUrl is active
  const isFallbackYouTubeMode = !directStreamUrl && !shieldedEmbedUrl && isYouTubeId(sanitizeEmbedVideoId(cinemaState.videoId));
  useEffect(() => {
    if (!isFallbackYouTubeMode) {
      if (ytPlayerRef.current) {
        try {
          ytPlayerRef.current.destroy?.();
        } catch {}
        ytPlayerRef.current = null;
        isPlayerReadyRef.current = false;
      }
      return;
    }

    let isCancelled = false;
    let pollTimer: ReturnType<typeof setTimeout> | null = null;

    const initPlayerWhenContainerReady = (YT: any) => {
      if (isCancelled || ytPlayerRef.current) return;
      const container = playerContainerRef.current;
      if (!container) {
        pollTimer = setTimeout(() => initPlayerWhenContainerReady(YT), 40);
        return;
      }

      const initialState = cinemaStateRef.current;
      const initialVid = sanitizeEmbedVideoId(initialState.videoId);
      const initialStart = Math.max(0, Math.floor(computeTargetSeconds(initialState)));
      loadedVideoIdRef.current = initialVid;
      lastLoadOrSeekAtRef.current = Date.now();
      softRampStartAtRef.current = Date.now();
      theaterSurroundSound.notifyVideoTransition(initialVid);

      container.innerHTML = '';
      const mountEl = document.createElement('div');
      mountEl.style.width = '100%';
      mountEl.style.height = '100%';
      mountEl.style.margin = '0';
      mountEl.style.padding = '0';
      mountEl.style.display = 'block';
      container.appendChild(mountEl);

      ytPlayerRef.current = new YT.Player(mountEl, {
        host: 'https://www.youtube-nocookie.com',
        width: '100%',
        height: '100%',
        videoId: initialVid,
        playerVars: {
          autoplay: 1,
          mute: 0,
          controls: 0,
          rel: 0,
          modestbranding: 1,
          iv_load_policy: 3,
          fs: 0,
          disablekb: 1,
          playsinline: 1,
          enablejsapi: 1,
          cc_load_policy: 0,
          start: initialStart,
          origin: window.location.origin
        },
        events: {
          onReady: (event: any) => {
            if (isCancelled) return;
            isPlayerReadyRef.current = true;
            lastLoadOrSeekAtRef.current = Date.now();
            const p = event.target;
            ytPlayerRef.current = p;
            localYouTubeMediaController.attachPlayer(p);

            try {
              const iframeEl = p.getIframe?.();
              if (iframeEl) {
                iframeEl.style.width = '100%';
                iframeEl.style.height = '100%';
                iframeEl.style.margin = '0';
                iframeEl.style.padding = '0';
                iframeEl.style.border = '0';
                iframeEl.style.display = 'block';
                iframeEl.setAttribute(
                  'allow',
                  'microphone; camera; autoplay; encrypted-media; picture-in-picture'
                );
              }
            } catch {}

            const state = cinemaStateRef.current;
            const cleanTargetVid = sanitizeEmbedVideoId(state.videoId);
            const targetVol = getEffectiveYouTubeVolume();
            const targetSec = Math.max(0, Math.floor(computeTargetSeconds(state)));

            try {
              if (cleanTargetVid && cleanTargetVid !== loadedVideoIdRef.current) {
                loadedVideoIdRef.current = cleanTargetVid;
                lastLoadOrSeekAtRef.current = Date.now();
                softRampStartAtRef.current = Date.now();
                theaterSurroundSound.notifyVideoTransition(cleanTargetVid);
                p.loadVideoById({
                  videoId: cleanTargetVid,
                  startSeconds: targetSec
                });
              }

              p.setVolume?.(targetVol);
              if (targetVol > 0) {
                p.unMute?.();
              } else {
                p.mute?.();
              }

              if (!state.isPaused && state.playing && !state.scheduledBreak?.isActive) {
                p.playVideo?.();
              } else {
                p.pauseVideo?.();
              }

              setTimeout(() => {
                if (isCancelled || !isPlayerReadyRef.current) return;
                try {
                  const st = cinemaStateRef.current;
                  if (st.isPaused || !st.playing || st.scheduledBreak?.isActive) {
                    p.pauseVideo?.();
                    return;
                  }
                  const effVol = getEffectiveYouTubeVolume();
                  if (effVol > 0) {
                    p.unMute?.();
                    p.setVolume?.(effVol);
                  }
                  const currentPState = p.getPlayerState?.();
                  const dur = Number(p.getDuration?.()) || 0;
                  const curTime = Number(p.getCurrentTime?.()) || 0;
                  if (dur > 5 && (curTime >= dur - 1 || currentPState === 0)) {
                    const wrappedSec =
                      Math.floor(computeTargetSeconds(st)) % Math.max(1, Math.floor(dur));
                    p.seekTo?.(wrappedSec, true);
                    p.playVideo?.();
                  } else if (currentPState === -1 || currentPState === 2 || currentPState === 5) {
                    p.playVideo?.();
                  }
                } catch {}
              }, 700);
            } catch {}
          },
          onStateChange: (event: any) => {
            if (isCancelled) return;
            const p = event.target;
            isPlayerReadyRef.current = true;
            ytPlayerRef.current = p;
            localYouTubeMediaController.attachPlayer(p);
            const YTState = window.YT?.PlayerState;

            if (event.data === (YTState ? YTState.PLAYING : 1)) {
              try {
                const st = cinemaStateRef.current;
                if (st.isPaused || !st.playing || st.scheduledBreak?.isActive) {
                  p.pauseVideo?.();
                  return;
                }

                const targetVol = getEffectiveYouTubeVolume();
                p.setVolume?.(targetVol);
                if (targetVol > 0) {
                  p.unMute?.();
                }

                // Refresh available Caption (CC) and Audio/Dubbing tracks for the active video
                localYouTubeMediaController.refreshAvailableTracks();
                localYouTubeMediaController.applyAllPreferencesToPlayer();

                const dur = Number(p.getDuration?.()) || 0;
                if (dur > 5 && onVideoDurationRef.current) {
                  onVideoDurationRef.current(cinemaStateRef.current.videoId, dur);
                }
              } catch {}
            }

            if (event.data === (YTState ? YTState.ENDED : 0)) {
              const timeSinceLoad = Date.now() - lastLoadOrSeekAtRef.current;
              const dur = Number(p.getDuration?.()) || 0;
              // If video ended immediately upon load because startSeconds exceeded duration, wrap to valid timestamp
              if (timeSinceLoad <= 4000 && dur > 5) {
                try {
                  const wrappedSec =
                    Math.floor(computeTargetSeconds(cinemaStateRef.current)) %
                    Math.max(1, Math.floor(dur));
                  lastLoadOrSeekAtRef.current = Date.now();
                  p.seekTo?.(wrappedSec, true);
                  if (!cinemaStateRef.current.isPaused && cinemaStateRef.current.playing) {
                    p.playVideo?.();
                  }
                } catch {}
                return;
              }
              if (timeSinceLoad > 4000 && onVideoEndedRef.current) {
                onVideoEndedRef.current(cinemaStateRef.current.videoId);
              }
            }
          },
          onError: () => {
            if (isCancelled) return;
            // Automatically recover if a video is age-restricted or embed-disabled (error 101 / 150)
            try {
              const p = ytPlayerRef.current;
              if (p && loadedVideoIdRef.current !== 'eRsGyueVLvQ') {
                loadedVideoIdRef.current = 'eRsGyueVLvQ';
                lastLoadOrSeekAtRef.current = Date.now();
                p.loadVideoById({ videoId: 'eRsGyueVLvQ', startSeconds: 0 });
              }
            } catch {}
          }
        }
      });
    };

    loadYouTubeIframeAPI().then((YT) => {
      initPlayerWhenContainerReady(YT);
    });

    return () => {
      isCancelled = true;
      if (pollTimer) clearTimeout(pollTimer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isFallbackYouTubeMode]);

  // Handle videoId changes or play/pause updates without destroying the YT.Player instance
  useEffect(() => {
    if (directStreamUrl || shieldedEmbedUrl) return;
    const player = ytPlayerRef.current;
    if (!player || !isPlayerReadyRef.current) return;

    const targetSec = Math.max(0, Math.floor(computeTargetSeconds(cinemaState)));
    const cleanVid = sanitizeEmbedVideoId(cinemaState.videoId);

    if (cleanVid && cleanVid !== loadedVideoIdRef.current) {
      loadedVideoIdRef.current = cleanVid;
      lastLoadOrSeekAtRef.current = Date.now();
      softRampStartAtRef.current = Date.now();
      theaterSurroundSound.notifyVideoTransition(cleanVid);
      try {
        player.loadVideoById({
          videoId: cleanVid,
          startSeconds: targetSec
        });
        const targetVol = getEffectiveYouTubeVolume();
        player.setVolume?.(targetVol);
        if (targetVol > 0) {
          player.unMute?.();
        }
        if (cinemaState.isPaused || !cinemaState.playing || cinemaState.scheduledBreak?.isActive) {
          player.pauseVideo?.();
          setTimeout(() => {
            try {
              if (
                cinemaStateRef.current.isPaused ||
                !cinemaStateRef.current.playing ||
                cinemaStateRef.current.scheduledBreak?.isActive
              ) {
                player.pauseVideo?.();
              }
            } catch {}
          }, 400);
        } else {
          setTimeout(() => {
            if (!isPlayerReadyRef.current || loadedVideoIdRef.current !== cleanVid) {
              return;
            }
            try {
              const effVol = getEffectiveYouTubeVolume();
              if (effVol > 0) {
                player.unMute?.();
                player.setVolume?.(effVol);
              }
              const pState = player.getPlayerState?.();
              if (
                !cinemaStateRef.current.isPaused &&
                cinemaStateRef.current.playing &&
                (pState === -1 || pState === 2 || pState === 5)
              ) {
                player.playVideo?.();
              }
            } catch {}
          }, 900);
        }
      } catch {}
    } else {
      syncPlayerWithServer(false);
    }
  }, [
    directStreamUrl,
    cinemaState,
    computeTargetSeconds,
    getEffectiveYouTubeVolume,
    sanitizeEmbedVideoId,
    syncPlayerWithServer
  ]);

  useEffect(() => {
    if (resyncTrigger > 0) {
      syncPlayerWithServer(true);
    }
  }, [resyncTrigger, syncPlayerWithServer]);

  // Sync Watch postMessage playback bridge for supported shielded embeds (Vimeo / Dailymotion)
  useEffect(() => {
    if (!shieldedEmbedUrl || !shieldedIframeRef.current?.contentWindow) return;
    const win = shieldedIframeRef.current.contentWindow;
    const isActive = Boolean(
      cinemaState.playing && !cinemaState.isPaused && !cinemaState.scheduledBreak?.isActive
    );
    const targetSec = Math.max(0, Math.floor(computeTargetSeconds(cinemaState)));
    try {
      const host = new URL(shieldedEmbedUrl).hostname.toLowerCase();
      if (host.includes('vimeo.com')) {
        win.postMessage(JSON.stringify({ method: 'setCurrentTime', value: targetSec }), 'https://player.vimeo.com');
        win.postMessage(JSON.stringify({ method: isActive ? 'play' : 'pause' }), 'https://player.vimeo.com');
      } else if (host.includes('dailymotion.com')) {
        win.postMessage({ command: 'seek', parameters: [targetSec] }, 'https://geo.dailymotion.com');
        win.postMessage({ command: isActive ? 'play' : 'pause' }, 'https://geo.dailymotion.com');
      }
    } catch {}
  }, [
    shieldedEmbedUrl,
    cinemaState.playing,
    cinemaState.isPaused,
    cinemaState.startedAt,
    cinemaState.pausedAtElapsed,
    cinemaState.scheduledBreak?.isActive,
    resyncTrigger,
    computeTargetSeconds
  ]);

  return (
    <group>
      {/* 1. Matte Black Acoustic Backing Wall Behind Screen Frame at Z = -26.0 */}
      <mesh
        position={[0, 7.5, -26.0]}
        geometry={SCREEN_BACKING_GEO}
        material={SCREEN_BACKING_MAT}
      />

      {/* Concave Upper & Lower Curved IMAX Acoustic Masking Borders (Cleanly framing Y = 1.65..13.35) */}
      <mesh
        position={[0, 13.68, 8.0]}
        geometry={CURVED_BORDER_GEO}
        material={ACOUSTIC_MATTE_FRAME_MAT}
      >
        <meshStandardMaterial color="#09090d" roughness={0.9} metalness={0.1} side={THREE.DoubleSide} />
      </mesh>
      <mesh
        position={[0, 1.32, 8.0]}
        geometry={CURVED_BORDER_GEO}
        material={ACOUSTIC_MATTE_FRAME_MAT}
      >
        <meshStandardMaterial color="#09090d" roughness={0.9} metalness={0.1} side={THREE.DoubleSide} />
      </mesh>

      {/* Curved IMAX Side Acoustic Wing Baffles */}
      <mesh
        position={[-11.15, 7.5, -25.45]}
        rotation={[0, 0.28, 0]}
        material={ACOUSTIC_MATTE_FRAME_MAT}
      >
        <boxGeometry args={[1.45, 12.6, 0.32]} />
      </mesh>
      <mesh
        position={[11.15, 7.5, -25.45]}
        rotation={[0, -0.28, 0]}
        material={ACOUSTIC_MATTE_FRAME_MAT}
      >
        <boxGeometry args={[1.45, 12.6, 0.32]} />
      </mesh>

      {/* Subtle Curved IMAX Rim Glow Strip Along Bottom Stage Lip */}
      <mesh position={[0, 0.78, -25.55]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[20.8, 0.75]} />
        <meshBasicMaterial
          ref={curvedRimGlowMatRef}
          color="#38bdf8"
          transparent
          opacity={0.18}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </mesh>

      {/* 2. Custom Vertex-Color GI Floor & Bed Bounce Wash */}
      <mesh
        position={[0, 0.03, -15.5]}
        rotation={[-Math.PI / 2, 0, 0]}
        geometry={QUEST_CUSTOM_GI_GEO}
      >
        <meshBasicMaterial
          ref={ltcgiBedGlowMatRef}
          vertexColors
          color="#38bdf8"
          transparent
          opacity={0.16}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </mesh>

      {/* 3. Single Central Screen-Bounce PointLight (Maximum 2 dynamic lights total in auditorium) */}
      {!isLowPowerDevice && (
        <pointLight
          ref={ltcgiCenterLightRef}
          position={[0, 6.2, -22.0]}
          intensity={cinemaState.playing ? 24 : 5}
          distance={26}
          decay={1.6}
          color="#38bdf8"
        />
      )}

      {/* 4. 3D IMAX Screen at Z = -25.72: WebGL <videoTexture> (MP4/HLS) OR Shielded Sandboxed Embed / YT No-Cookie */}
      <group position={[0, 7.5, -25.80]}>
        {directStreamUrl ? (
          <mesh position={[0, 0, 0.08]}>
            <planeGeometry args={[SCREEN_WIDTH, SCREEN_HEIGHT]} />
            <meshBasicMaterial map={videoTexture} toneMapped={false} />
          </mesh>
        ) : (
          <>
            <mesh position={[0, 0, 0.08]} renderOrder={9999} material={SCREEN_CUTOUT_MAT}>
              <planeGeometry args={[SCREEN_WIDTH, SCREEN_HEIGHT]} />
            </mesh>

            <Html
              transform
              zIndexRange={[1, 0]}
              fullScreenMode={isWatchOnlyMode}
              portal={screenPortalRef as React.RefObject<HTMLElement | null>}
              position={[0, 0, 0.08]}
              rotation={[0, 0, 0]}
              distanceFactor={SCREEN_DISTANCE_FACTOR}
              pointerEvents={
                shieldedEmbedUrl && shieldSnapshot.interactiveEmbedUnlocked ? 'auto' : 'none'
              }
              style={{
                width: `${SCREEN_CSS_PX_WIDTH}px`,
                height: `${SCREEN_CSS_PX_HEIGHT}px`,
                margin: 0,
                padding: 0,
                backgroundColor: '#000000',
                overflow: 'hidden',
                pointerEvents:
                  shieldedEmbedUrl && shieldSnapshot.interactiveEmbedUnlocked ? 'auto' : 'none'
              }}
            >
              <div
                ref={screenOuterWrapperRef}
                style={{
                  width: '100%',
                  height: '100%',
                  margin: 0,
                  padding: 0,
                  backgroundColor: '#000000',
                  overflow: 'hidden',
                  pointerEvents:
                    shieldedEmbedUrl && shieldSnapshot.interactiveEmbedUnlocked ? 'auto' : 'none'
                }}
              >
                {shieldedEmbedUrl ? (
                  <iframe
                    ref={shieldedIframeRef}
                    key={`${shieldedEmbedUrl}-${shieldSnapshot.blockPopups ? 'shield' : 'open'}`}
                    src={shieldedEmbedUrl}
                    title={cinemaState.title || 'Shielded Cinema Player'}
                    referrerPolicy="no-referrer"
                    allow="autoplay; fullscreen; encrypted-media; picture-in-picture"
                    sandbox={
                      shieldSnapshot.enabled && shieldSnapshot.blockPopups
                        ? 'allow-scripts allow-same-origin allow-presentation allow-forms'
                        : undefined
                    }
                    style={{
                      width: '100%',
                      height: '100%',
                      margin: 0,
                      padding: 0,
                      border: 0,
                      display: 'block',
                      backgroundColor: '#000000',
                      pointerEvents: shieldSnapshot.interactiveEmbedUnlocked ? 'auto' : 'none'
                    }}
                  />
                ) : (
                  <div
                    ref={playerContainerRef}
                    style={{
                      width: '100%',
                      height: '100%',
                      margin: 0,
                      padding: 0,
                      border: 0,
                      pointerEvents: 'none'
                    }}
                  />
                )}
              </div>
            </Html>
          </>
        )}
      </group>
    </group>
  );
};

