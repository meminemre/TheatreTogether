import {
  MediaAlternativeSource,
  MediaSourceType,
  MediaSubtitleTrack
} from '../types/cinema';
import { matchUBlockFilter, ublockShield } from './ublockEngine';
import { classifyStreamingUrl, sanitizeStreamingUrl } from './smartUrlResolver';

export interface PresetVideo {
  id: string;
  title: string;
  category: string;
  videoId: string;
  url: string;
  directStreamUrl?: string;
  duration?: number;
  thumbnail?: string;
}

export interface ResolvedExternalMedia {
  sourceType: MediaSourceType;
  videoId: string;
  title: string;
  url: string;
  resolvedStreamUrl?: string;
  proxyStreamUrl?: string;
  preferProxyStream?: boolean;
  detectedProvider?: string;
  embedUrl?: string;
  alternatives?: MediaAlternativeSource[];
  subtitles?: MediaSubtitleTrack[];
  detectionSummary?: string;
  blockedTrackersCount?: number;
}

/**
 * Direct CORS-enabled MP4 stream map (Google Cloud Storage global CDN with Access-Control-Allow-Origin: *)
 * Enables 100% native WebGL <videoTexture> rendering on the 3D IMAX screen mesh with zero DOM/iframe floating.
 */
export const DIRECT_CORS_VIDEO_STREAMS: Record<string, string> = {
  eRsGyueVLvQ: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/Sintel.mp4',
  'aqz-KE-bpKQ': 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/BigBuckBunny.mp4',
  R6MlUcmOul8: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/TearsOfSteel.mp4',
  cWGEvYd8y_c:
    'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/WhatCarCanYouGetForAGrand.mp4'
};

export const PRESET_VIDEOS: PresetVideo[] = [
  {
    id: 'preset-sintel',
    title: 'Sintel - Third Open Movie by Blender Foundation',
    category: 'Cinema Feature',
    videoId: 'eRsGyueVLvQ',
    url: 'https://www.youtube.com/watch?v=eRsGyueVLvQ',
    directStreamUrl: DIRECT_CORS_VIDEO_STREAMS['eRsGyueVLvQ'],
    duration: 888
  },
  {
    id: 'preset-bbb',
    title: 'Big Buck Bunny (4K 60fps Blender Open Movie)',
    category: 'Cinema Feature',
    videoId: 'aqz-KE-bpKQ',
    url: 'https://www.youtube.com/watch?v=aqz-KE-bpKQ',
    directStreamUrl: DIRECT_CORS_VIDEO_STREAMS['aqz-KE-bpKQ'],
    duration: 596
  },
  {
    id: 'preset-tos',
    title: 'Tears of Steel - Blender Open Sci-Fi Short Film (4K)',
    category: 'Sci-Fi Feature',
    videoId: 'R6MlUcmOul8',
    url: 'https://www.youtube.com/watch?v=R6MlUcmOul8',
    directStreamUrl: DIRECT_CORS_VIDEO_STREAMS['R6MlUcmOul8'],
    duration: 734
  },
  {
    id: 'preset-lofi',
    title: 'Lofi Girl - Relaxing Beats to Study/Chill to',
    category: 'Music & Ambience',
    videoId: 'jfKfPfyJRdk',
    url: 'https://www.youtube.com/watch?v=jfKfPfyJRdk',
    duration: 0 // Live stream
  },
  {
    id: 'preset-synth',
    title: 'Synthwave Radio - Retro 80s Chill Chillwave',
    category: 'Music & Ambience',
    videoId: 'L_LUpnjgPso',
    url: 'https://www.youtube.com/watch?v=L_LUpnjgPso',
    duration: 0
  },
  {
    id: 'preset-retro-intro',
    title: '1980s Retro Drive-In Movie Theater Intro & Countdowns',
    category: 'Vintage Cinema',
    videoId: 'cWGEvYd8y_c',
    url: 'https://www.youtube.com/watch?v=cWGEvYd8y_c',
    directStreamUrl: DIRECT_CORS_VIDEO_STREAMS['cWGEvYd8y_c'],
    duration: 567
  },
  {
    id: 'preset-gmod',
    title: "Classic GMod Animation: The Idiots of Garry's Mod",
    category: 'GMod Classic',
    videoId: '93tK31YpZfU',
    url: 'https://www.youtube.com/watch?v=93tK31YpZfU',
    duration: 461
  }
];

export function isHlsStreamUrl(input?: string): boolean {
  if (!input) return false;
  const trimmed = input.trim();
  return /^https?:\/\/.+\.m3u8(\?.*|#.*)?$/i.test(trimmed);
}

export function isDirectMediaUrl(input?: string): boolean {
  if (!input) return false;
  const trimmed = input.trim();
  return /^https?:\/\/.+\.(mp4|webm|m3u8|ogg)(\?.*|#.*)?$/i.test(trimmed);
}

export function isHttpUrl(input?: string): boolean {
  if (!input) return false;
  const trimmed = input.trim();
  try {
    const parsed = new URL(/^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`);
    return (
      (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
      parsed.hostname.includes('.')
    );
  } catch {
    return false;
  }
}

export function isYouTubeId(id?: string): boolean {
  return Boolean(id && /^[a-zA-Z0-9_-]{11}$/.test(id.trim()));
}

export function getMediaApiBase(): string {
  return (
    import.meta.env.VITE_SOCKET_SERVER_URL ||
    import.meta.env.VITE_SOCKET_URL ||
    ''
  ).replace(/\/$/, '');
}

/**
 * Resolves a server-signed `/api/media/stream-proxy?token=...` URL against the configured
 * backend origin so split Vercel + Render deployments work seamlessly.
 */
export function resolveMediaBridgeUrl(proxyStreamUrl?: string): string | null {
  if (!proxyStreamUrl || typeof proxyStreamUrl !== 'string') return null;
  const trimmed = proxyStreamUrl.trim();
  if (!trimmed) return null;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (trimmed.startsWith('/api/media/stream-proxy?token=')) {
    const base = getMediaApiBase();
    return base ? `${base}${trimmed}` : trimmed;
  }
  return null;
}

/**
 * Returns an immediate CORS-enabled direct video stream URL if one is known synchronously.
 */
export function getImmediateDirectStreamUrl(
  videoId?: string,
  rawUrl?: string,
  resolvedStreamUrl?: string,
  proxyStreamUrl?: string
): string | null {
  if (resolvedStreamUrl && /^https?:\/\//i.test(resolvedStreamUrl.trim())) {
    return resolvedStreamUrl.trim();
  }
  const bridged = resolveMediaBridgeUrl(proxyStreamUrl);
  if (bridged) return bridged;
  if (rawUrl && isDirectMediaUrl(rawUrl)) {
    return rawUrl.trim();
  }
  if (videoId && isDirectMediaUrl(videoId)) {
    return videoId.trim();
  }
  const cleanId = videoId?.trim() || '';
  if (cleanId && DIRECT_CORS_VIDEO_STREAMS[cleanId]) {
    return DIRECT_CORS_VIDEO_STREAMS[cleanId];
  }
  return null;
}

// Bounded LRU cache (max 60 entries) so browser memory stays flat across long cinema sessions
const MAX_STREAM_CACHE = 60;
const resolvedStreamCache = new Map<string, { url: string | null; isHls: boolean; cachedAt: number }>();

function setStreamCache(key: string, value: { url: string | null; isHls: boolean }) {
  if (resolvedStreamCache.size >= MAX_STREAM_CACHE) {
    const firstKey = resolvedStreamCache.keys().next().value;
    if (firstKey) resolvedStreamCache.delete(firstKey);
  }
  resolvedStreamCache.set(key, { ...value, cachedAt: Date.now() });
}

interface ResolvedStreamResult {
  url: string | null;
  isHls: boolean;
}

// Multi-node open-source ad-free Piped & Invidious instances (client-side raced fetch — zero server load)
const PIPED_API_NODES = [
  'https://pipedapi.kavin.rocks',
  'https://pipedapi.tokhmi.xyz',
  'https://pipedapi.adminforge.de',
  'https://pipedapi.darkness.services'
];

const INVIDIOUS_API_NODES = [
  'https://inv.nadeko.net',
  'https://invidious.nerdvpn.de',
  'https://yewtu.be'
];

async function fetchPipedAdFreeStream(
  nodeBase: string,
  videoId: string
): Promise<ResolvedStreamResult> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 2400);
  try {
    const res = await fetch(`${nodeBase}/streams/${videoId}`, {
      signal: controller.signal,
      headers: { Accept: 'application/json' }
    });
    clearTimeout(timeoutId);
    if (!res.ok) throw new Error('Piped HTTP error');
    const data = await res.json();

    // 1. Prefer ad-free HLS manifest (adaptive 720p/1080p with synced audio)
    if (typeof data?.hls === 'string' && data.hls.startsWith('http')) {
      if (!matchUBlockFilter(data.hls).blocked) {
        return { url: data.hls, isHls: true };
      }
    }

    // 2. Fallback to muxed progressive MP4 (video + audio together)
    if (Array.isArray(data?.videoStreams)) {
      const candidates = data.videoStreams.filter(
        (s: any) =>
          s?.url &&
          s?.videoOnly === false &&
          (String(s?.mimeType || '').includes('mp4') ||
            String(s?.format || '').includes('MPEG_4')) &&
          !matchUBlockFilter(String(s.url)).blocked
      );
      if (candidates.length > 0) {
        // Pick 720p or highest available progressive MP4
        candidates.sort((a: any, b: any) => {
          const qa = parseInt(String(a?.quality || '0'), 10) || 0;
          const qb = parseInt(String(b?.quality || '0'), 10) || 0;
          return qb - qa;
        });
        return { url: String(candidates[0].url), isHls: false };
      }
    }
    throw new Error('No playable stream in Piped response');
  } catch (err) {
    clearTimeout(timeoutId);
    throw err;
  }
}

async function fetchInvidiousAdFreeStream(
  nodeBase: string,
  videoId: string
): Promise<ResolvedStreamResult> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 2400);
  try {
    const res = await fetch(
      `${nodeBase}/api/v1/videos/${videoId}?fields=formatStreams,hlsUrl`,
      {
        signal: controller.signal,
        headers: { Accept: 'application/json' }
      }
    );
    clearTimeout(timeoutId);
    if (!res.ok) throw new Error('Invidious HTTP error');
    const data = await res.json();

    if (typeof data?.hlsUrl === 'string' && data.hlsUrl.startsWith('http')) {
      return { url: data.hlsUrl, isHls: true };
    }

    if (Array.isArray(data?.formatStreams) && data.formatStreams.length > 0) {
      const mp4Streams = data.formatStreams.filter(
        (s: any) =>
          s?.url &&
          String(s?.container || s?.type || '').toLowerCase().includes('mp4') &&
          !matchUBlockFilter(String(s.url)).blocked
      );
      if (mp4Streams.length > 0) {
        mp4Streams.sort((a: any, b: any) => {
          const qa = parseInt(String(a?.qualityLabel || '0'), 10) || 0;
          const qb = parseInt(String(b?.qualityLabel || '0'), 10) || 0;
          return qb - qa;
        });
        return { url: String(mp4Streams[0].url), isHls: false };
      }
    }
    throw new Error('No playable stream in Invidious response');
  } catch (err) {
    clearTimeout(timeoutId);
    throw err;
  }
}

/**
 * Resolves a YouTube videoId or direct URL to an ad-free HTML5/HLS <videoTexture> stream
 * directly from the browser using raced open-source Piped + Invidious nodes (zero server load).
 */
export async function resolveDirectVideoStream(
  videoId?: string,
  rawUrl?: string,
  resolvedStreamUrl?: string
): Promise<string | null> {
  const immediate = getImmediateDirectStreamUrl(videoId, rawUrl, resolvedStreamUrl);
  if (immediate) return immediate;

  // Respect user toggle in [U] uBlock Shield Strip
  if (!ublockShield.getState().preferAdFreeDirectStream) {
    return null;
  }

  const cleanId = videoId?.trim() || '';
  if (!isYouTubeId(cleanId)) {
    return null;
  }

  const cached = resolvedStreamCache.get(cleanId);
  if (cached && Date.now() - cached.cachedAt < 10 * 60 * 1000) {
    return cached.url;
  }

  // Race Piped + Invidious nodes in parallel so the fastest healthy ad-free node wins within ~2.4s
  const attempts: Promise<ResolvedStreamResult>[] = [
    ...PIPED_API_NODES.map((node) => fetchPipedAdFreeStream(node, cleanId)),
    ...INVIDIOUS_API_NODES.map((node) => fetchInvidiousAdFreeStream(node, cleanId))
  ];

  try {
    const winner = await Promise.any(attempts);
    if (winner?.url) {
      setStreamCache(cleanId, winner);
      return winner.url;
    }
  } catch {
    // All public nodes unavailable or rate-limited — fallback cleanly to youtube-nocookie.com
  }

  setStreamCache(cleanId, { url: null, isHls: false });
  return null;
}

/**
 * Rock-solid YouTube video ID parser supporting:
 * - youtube.com/watch?v=ID
 * - youtu.be/ID
 * - youtube.com/embed/ID
 * - youtube.com/shorts/ID
 * - youtube.com/live/ID
 * - direct .mp4 / .webm / .m3u8 URLs
 * - raw 11-character IDs
 */
export function extractYouTubeId(urlOrId: string): string | null {
  if (!urlOrId) return null;
  const trimmed = urlOrId.trim();

  if (isDirectMediaUrl(trimmed)) {
    return trimmed;
  }

  // Direct 11-character YouTube ID
  if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) {
    return trimmed;
  }

  try {
    const normalized = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    const parsed = new URL(normalized);
    const host = parsed.hostname.replace(/^www\./i, '').toLowerCase();

    if (host === 'youtu.be') {
      const id = parsed.pathname.split('/').filter(Boolean)[0];
      if (id && /^[a-zA-Z0-9_-]{11}$/.test(id)) return id;
    }

    if (host.endsWith('youtube.com') || host.endsWith('youtube-nocookie.com')) {
      const vParam = parsed.searchParams.get('v');
      if (vParam && /^[a-zA-Z0-9_-]{11}$/.test(vParam)) return vParam;

      const segments = parsed.pathname.split('/').filter(Boolean);
      const markerIdx = segments.findIndex((s) =>
        ['embed', 'shorts', 'v', 'live', 'e'].includes(s.toLowerCase())
      );
      if (markerIdx !== -1 && segments[markerIdx + 1]) {
        const candidate = segments[markerIdx + 1].slice(0, 11);
        if (/^[a-zA-Z0-9_-]{11}$/.test(candidate)) return candidate;
      }
    }
  } catch {
    // Fallback regex below
  }

  const regExp =
    /(?:youtube(?:-nocookie)?\.com\/(?:[^/\n\s]+\/\S+\/|(?:v|e(?:mbed)?|shorts|live)\/|\S*?[?&]v=)|youtu\.be\/)([a-zA-Z0-9_-]{11})/;
  const match = trimmed.match(regExp);

  return match && match[1] ? match[1] : null;
}

/**
 * Attempts synchronous client-side transform for well-known non-YouTube video platforms
 * (Vimeo, Dailymotion, OK.ru, Rutube) without hitting the server at all.
 */
export function tryFastClientEmbedTransform(rawUrl: string): ResolvedExternalMedia | null {
  try {
    const normalized = /^https?:\/\//i.test(rawUrl.trim())
      ? rawUrl.trim()
      : `https://${rawUrl.trim()}`;
    const parsed = new URL(normalized);
    const host = parsed.hostname.replace(/^www\./i, '').toLowerCase();

    // Vimeo
    if (host === 'vimeo.com' || host === 'player.vimeo.com') {
      const match = parsed.pathname.match(/\/(?:video\/)?(\d{5,12})/);
      if (match?.[1]) {
        return {
          sourceType: 'shielded_embed',
          videoId: `vimeo:${match[1]}`,
          title: `Vimeo Video #${match[1]}`,
          url: normalized,
          embedUrl: `https://player.vimeo.com/video/${match[1]}?autoplay=1&dnt=1`
        };
      }
    }

    // Dailymotion
    if (host === 'dailymotion.com' || host === 'dai.ly' || host === 'geo.dailymotion.com') {
      const match =
        parsed.pathname.match(/\/video\/([a-zA-Z0-9]+)/) ||
        (host === 'dai.ly' ? parsed.pathname.match(/\/([a-zA-Z0-9]+)/) : null);
      const vid = match?.[1] || parsed.searchParams.get('video');
      if (vid) {
        return {
          sourceType: 'shielded_embed',
          videoId: `dm:${vid}`,
          title: `Dailymotion [${vid}]`,
          url: normalized,
          embedUrl: `https://geo.dailymotion.com/player.html?video=${vid}&mute=0`
        };
      }
    }

    // OK.ru (Odnoklassniki — popular movie/series embed host)
    if (host === 'ok.ru' || host === 'm.ok.ru') {
      const match = parsed.pathname.match(/\/(?:video|videoembed)\/(\d{6,16})/);
      if (match?.[1]) {
        return {
          sourceType: 'shielded_embed',
          videoId: `okru:${match[1]}`,
          title: `OK.ru Video #${match[1]}`,
          url: normalized,
          embedUrl: `https://ok.ru/videoembed/${match[1]}?autoplay=1`
        };
      }
    }
  } catch {
    return null;
  }
  return null;
}

/**
 * Smart Universal Media Resolver for YouTube, direct MP4/M3U8 streams, and popular Movie/Series sites.
 * Strips ad-delivery parameters client-side and routes streaming sites / HLS streams through
 * `/api/media/resolve` so the server can sanitize ad injectors and issue a signed Proxy Stream URL.
 */
export async function resolveUniversalMediaInput(
  rawInput: string,
  options?: { forceProxyResolve?: boolean }
): Promise<ResolvedExternalMedia | null> {
  const trimmed = rawInput.trim();
  if (!trimmed) return null;

  const classification = classifyStreamingUrl(trimmed);
  if (classification.isAdBlocked && ublockShield.getState().enabled) {
    ublockShield.recordBlock('ad', 1, classification.blockedHost);
    throw new Error(
      `uBlock Kalkanı bu reklam/zararlı bağlantıyı engelledi (${classification.blockedHost || classification.host}).`
    );
  }

  const { cleanedUrl, strippedParamsCount } = sanitizeStreamingUrl(trimmed);
  if (strippedParamsCount > 0) {
    ublockShield.recordBlock('ad', strippedParamsCount, classification.host || 'url-param');
  }

  // 1. Direct HLS (.m3u8) or MP4 / WebM stream
  if (isDirectMediaUrl(cleanedUrl)) {
    const isHls = isHlsStreamUrl(cleanedUrl);
    const shouldResolveViaProxy = Boolean(
      options?.forceProxyResolve || classification.shouldProxySanitize
    );

    if (shouldResolveViaProxy) {
      const apiBase = getMediaApiBase();
      try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 7000);
        const res = await fetch(`${apiBase}/api/media/resolve`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url: cleanedUrl }),
          signal: controller.signal
        });
        clearTimeout(timeoutId);
        if (res.ok) {
          const data = await res.json();
          if (data?.sourceType) {
            return {
              sourceType: data.sourceType as MediaSourceType,
              videoId: String(data.videoId || cleanedUrl),
              title: String(data.title || (isHls ? 'HLS Temiz Akış' : 'Doğrudan Video Akışı')),
              url: cleanedUrl,
              resolvedStreamUrl: data.resolvedStreamUrl || cleanedUrl,
              proxyStreamUrl: data.proxyStreamUrl || undefined,
              preferProxyStream: Boolean(data.preferProxyStream ?? true),
              detectedProvider: String(data.detectedProvider || classification.providerName),
              embedUrl: data.embedUrl || undefined,
              alternatives: Array.isArray(data.alternatives) ? data.alternatives : undefined,
              subtitles: Array.isArray(data.subtitles) ? data.subtitles : undefined,
              detectionSummary:
                typeof data.detectionSummary === 'string'
                  ? data.detectionSummary
                  : `${classification.providerName} · Sunucu Proxy reklam temizleme aktif`,
              blockedTrackersCount:
                Number(data.blockedTrackersCount || 0) + strippedParamsCount
            };
          }
        }
      } catch {
        // Fall through to direct stream playback
      }
    }

    let label = isHls ? 'HLS Canlı/Film Akışı' : 'Doğrudan Video Akışı';
    try {
      const u = new URL(cleanedUrl);
      const lastSegment = decodeURIComponent(u.pathname.split('/').filter(Boolean).pop() || '');
      if (lastSegment) label = lastSegment.slice(0, 64);
    } catch {}
    return {
      sourceType: isHls ? 'hls' : 'direct',
      videoId: cleanedUrl,
      title: label,
      url: cleanedUrl,
      resolvedStreamUrl: cleanedUrl,
      preferProxyStream: false,
      detectedProvider: classification.providerName,
      blockedTrackersCount: strippedParamsCount,
      detectionSummary: `${classification.providerName} · Doğrudan WebGL akışı`
    };
  }

  // 2. YouTube URL or 11-char ID
  const ytId = extractYouTubeId(cleanedUrl);
  if (ytId && isYouTubeId(ytId)) {
    return {
      sourceType: 'youtube',
      videoId: ytId,
      title: `YouTube [${ytId}]`,
      url: `https://www.youtube.com/watch?v=${ytId}`,
      preferProxyStream: false,
      detectedProvider: 'YouTube',
      blockedTrackersCount: strippedParamsCount
    };
  }

  // 3. Validate generic HTTP(S) movie / series link
  if (!isHttpUrl(cleanedUrl)) {
    return null;
  }

  const normalizedUrl = /^https?:\/\//i.test(cleanedUrl) ? cleanedUrl : `https://${cleanedUrl}`;

  // Reject outright ad/pop-under links via uBlock Origin filter engine
  const filterCheck = matchUBlockFilter(normalizedUrl);
  if (ublockShield.getState().enabled && filterCheck.blocked) {
    ublockShield.recordBlock('ad', 1, filterCheck.host);
    throw new Error(`uBlock Kalkanı bu reklam/zararlı bağlantıyı engelledi (${filterCheck.host}).`);
  }

  // 4. Instant client-side known embed platform transform (only when not forcing deep proxy parse)
  if (!options?.forceProxyResolve) {
    const fastEmbed = tryFastClientEmbedTransform(normalizedUrl);
    if (fastEmbed) {
      return {
        ...fastEmbed,
        detectedProvider: classification.providerName,
        preferProxyStream: false,
        blockedTrackersCount: strippedParamsCount,
        detectionSummary: `${classification.providerName} · Kalkanlı senkron oynatıcı hazır`
      };
    }
  }

  // 5. Sync Watch-style multi-hop server discovery (extracts clean .m3u8/.mp4, subtitles & player mirrors)
  const apiBase = getMediaApiBase();

  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 9500);
    const res = await fetch(`${apiBase}/api/media/resolve`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: normalizedUrl }),
      signal: controller.signal
    });
    clearTimeout(timeoutId);

    if (res.ok) {
      const data = await res.json();
      if (data?.blockedTrackersCount && data.blockedTrackersCount > 0) {
        ublockShield.recordBlock('ad', Number(data.blockedTrackersCount), data.blockedSampleHost);
      }
      if (data?.sourceType) {
        return {
          sourceType: data.sourceType as MediaSourceType,
          videoId: String(data.videoId || normalizedUrl),
          title: String(data.title || 'Dizi / Film Yayını'),
          url: normalizedUrl,
          resolvedStreamUrl: data.resolvedStreamUrl || undefined,
          proxyStreamUrl: data.proxyStreamUrl || undefined,
          preferProxyStream: Boolean(
            data.preferProxyStream ?? (options?.forceProxyResolve || classification.shouldProxySanitize)
          ),
          detectedProvider: String(data.detectedProvider || classification.providerName),
          embedUrl: data.embedUrl || undefined,
          alternatives: Array.isArray(data.alternatives) ? data.alternatives : undefined,
          subtitles: Array.isArray(data.subtitles) ? data.subtitles : undefined,
          detectionSummary:
            typeof data.detectionSummary === 'string' ? data.detectionSummary : undefined,
          blockedTrackersCount: Number(data.blockedTrackersCount || 0) + strippedParamsCount
        };
      }
    } else if (res.status === 400 || res.status === 403) {
      const errJson = await res.json().catch(() => null);
      if (errJson?.error) {
        throw new Error(String(errJson.error));
      }
    }
  } catch (err) {
    if (err instanceof Error && err.message.includes('uBlock')) {
      throw err;
    }
    // Graceful fallback to strict popup-blocked sandboxed embed of the URL
  }

  let fallbackHost = 'Harici Sayfa';
  try {
    fallbackHost = new URL(normalizedUrl).hostname.replace(/^www\./, '');
  } catch {}

  return {
    sourceType: 'shielded_embed',
    videoId: `ext:${normalizedUrl}`,
    title: `${fallbackHost} (Kalkanlı Oynatıcı)`,
    url: normalizedUrl,
    preferProxyStream: false,
    detectedProvider: classification.providerName || fallbackHost,
    embedUrl: normalizedUrl,
    blockedTrackersCount: strippedParamsCount,
    detectionSummary: `Kalkanlı gömülü oynatıcı hazır (${fallbackHost})`
  };
}

export function buildYouTubeEmbedUrl(
  videoId: string,
  startTime: number = 0,
  autoPlay: boolean = true
): string {
  const startParam = Math.max(0, Math.floor(startTime));
  const autoplayParam = autoPlay ? 1 : 0;
  return `https://www.youtube-nocookie.com/embed/${videoId}?autoplay=${autoplayParam}&start=${startParam}&enablejsapi=1&controls=0&rel=0&modestbranding=1&iv_load_policy=3&playsinline=1`;
}
