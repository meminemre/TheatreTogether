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

/**
 * Direct CORS-enabled MP4 stream map (Google Cloud Storage global CDN with Access-Control-Allow-Origin: *)
 * Enables 100% native WebGL <videoTexture> rendering on the 3D IMAX screen mesh with zero DOM/iframe floating.
 */
export const DIRECT_CORS_VIDEO_STREAMS: Record<string, string> = {
  eRsGyueVLvQ: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/Sintel.mp4',
  'aqz-KE-bpKQ': 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/BigBuckBunny.mp4',
  R6MlUcmOul8: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/TearsOfSteel.mp4',
  cWGEvYd8y_c: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/WhatCarCanYouGetForAGrand.mp4'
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

export function isDirectMediaUrl(input?: string): boolean {
  if (!input) return false;
  const trimmed = input.trim();
  return /^https?:\/\/.+\.(mp4|webm|m3u8|ogg)(\?.*)?$/i.test(trimmed);
}

/**
 * Returns an immediate CORS-enabled direct video stream URL if one is known synchronously.
 */
export function getImmediateDirectStreamUrl(videoId?: string, rawUrl?: string): string | null {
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

const resolvedStreamCache = new Map<string, string | null>();

/**
 * Attempts to resolve a YouTube videoId or direct URL to a CORS-enabled HTML5 <video> stream
 * (via built-in CDN map or public Piped/Invidious progressive MP4 streams) for WebGL <videoTexture>.
 * Returns null if only standard YouTube IFrame playback is available.
 */
export async function resolveDirectVideoStream(
  videoId?: string,
  rawUrl?: string
): Promise<string | null> {
  const immediate = getImmediateDirectStreamUrl(videoId, rawUrl);
  if (immediate) return immediate;

  const cleanId = videoId?.trim() || '';
  if (!/^[a-zA-Z0-9_-]{11}$/.test(cleanId)) {
    return null;
  }

  if (resolvedStreamCache.has(cleanId)) {
    return resolvedStreamCache.get(cleanId) ?? null;
  }

  const pipedEndpoints = [
    `https://pipedapi.kavin.rocks/streams/${cleanId}`,
    `https://pipedapi.tokhmi.xyz/streams/${cleanId}`
  ];

  for (const endpoint of pipedEndpoints) {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 1800);
      const res = await fetch(endpoint, { signal: controller.signal });
      clearTimeout(timeoutId);
      if (!res.ok) continue;
      const data = await res.json();
      if (Array.isArray(data?.videoStreams)) {
        const progressiveMp4 = data.videoStreams.find(
          (s: any) =>
            s?.url &&
            s?.videoOnly === false &&
            (String(s?.mimeType || '').includes('mp4') || String(s?.format || '').includes('MPEG_4'))
        );
        if (progressiveMp4?.url) {
          resolvedStreamCache.set(cleanId, String(progressiveMp4.url));
          return String(progressiveMp4.url);
        }
      }
    } catch {
      // Ignore and try next or fallback to iframe
    }
  }

  resolvedStreamCache.set(cleanId, null);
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

export function buildYouTubeEmbedUrl(
  videoId: string,
  startTime: number = 0,
  autoPlay: boolean = true
): string {
  const startParam = Math.max(0, Math.floor(startTime));
  const autoplayParam = autoPlay ? 1 : 0;
  return `https://www.youtube.com/embed/${videoId}?autoplay=${autoplayParam}&start=${startParam}&enablejsapi=1&controls=0&rel=0&modestbranding=1&playsinline=1`;
}


