export interface PresetVideo {
  id: string;
  title: string;
  category: string;
  videoId: string;
  url: string;
  duration?: number;
  thumbnail?: string;
}

export const PRESET_VIDEOS: PresetVideo[] = [
  {
    id: 'preset-sintel',
    title: 'Sintel - Third Open Movie by Blender Foundation',
    category: 'Cinema Feature',
    videoId: 'eRsGyueVLvQ',
    url: 'https://www.youtube.com/watch?v=eRsGyueVLvQ',
    duration: 888
  },
  {
    id: 'preset-bbb',
    title: 'Big Buck Bunny (4K 60fps Blender Open Movie)',
    category: 'Cinema Feature',
    videoId: 'aqz-KE-bpKQ',
    url: 'https://www.youtube.com/watch?v=aqz-KE-bpKQ',
    duration: 635
  },
  {
    id: 'preset-tos',
    title: 'Tears of Steel - Blender Open Sci-Fi Short Film (4K)',
    category: 'Sci-Fi Feature',
    videoId: 'R6MlUcmOul8',
    url: 'https://www.youtube.com/watch?v=R6MlUcmOul8',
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
    duration: 602
  },
  {
    id: 'preset-gmod',
    title: 'Classic GMod Animation: The Idiots of Garry\'s Mod',
    category: 'GMod Classic',
    videoId: '93tK31YpZfU',
    url: 'https://www.youtube.com/watch?v=93tK31YpZfU',
    duration: 461
  }
];

/**
 * Rock-solid YouTube video ID parser supporting:
 * - youtube.com/watch?v=ID
 * - youtu.be/ID
 * - youtube.com/embed/ID
 * - youtube.com/shorts/ID
 * - youtube.com/live/ID
 * - raw 11-character IDs
 */
export function extractYouTubeId(urlOrId: string): string | null {
  if (!urlOrId) return null;
  const trimmed = urlOrId.trim();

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

