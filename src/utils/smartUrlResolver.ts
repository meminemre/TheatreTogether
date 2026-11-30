/**
 * Smart URL Resolver & Streaming Provider Classifier
 *
 * Shared across Browser (MediaQueueModal, CinemaScreen, youtube.ts) and Server (seriesExtractor.ts).
 * Detects popular series/movie streaming portals & video embed hosts, strips common ad-delivery
 * query parameters / redirect wrappers, and decides when to route through the server Proxy Stream
 * sanitizer before rendering on the 3D IMAX cinema screen.
 */

import { matchUBlockFilter } from './ublockEngine';

export type SmartUrlKind =
  | 'empty'
  | 'invalid'
  | 'youtube'
  | 'direct_stream'
  | 'known_streaming_site'
  | 'generic_web';

export interface SmartUrlClassification {
  kind: SmartUrlKind;
  normalizedUrl: string;
  cleanedUrl: string;
  host: string;
  providerName: string;
  isKnownStreamingSite: boolean;
  shouldProxySanitize: boolean;
  strippedParamsCount: number;
  isAdBlocked: boolean;
  blockedHost?: string;
  summary: string;
}

interface StreamingProviderRule {
  pattern: RegExp;
  name: string;
  alwaysSanitizeProxy: boolean;
}

/**
 * Known movie, series, anime, and video-hosting platforms whose streams commonly inject
 * pre-roll/mid-roll ads, VAST tags, or Referer/CORS locks.
 */
const KNOWN_STREAMING_PROVIDERS: readonly StreamingProviderRule[] = [
  { pattern: /(^|\.)vidmoly\./i, name: 'Vidmoly', alwaysSanitizeProxy: true },
  { pattern: /(^|\.)molystream\./i, name: 'Vidmoly', alwaysSanitizeProxy: true },
  { pattern: /(^|\.)closeload\./i, name: 'CloseLoad', alwaysSanitizeProxy: true },
  { pattern: /(^|\.)ok\.ru$/i, name: 'OK.ru Video', alwaysSanitizeProxy: true },
  { pattern: /(^|\.)(vk\.com|vkvideo\.ru)$/i, name: 'VK Video', alwaysSanitizeProxy: true },
  { pattern: /(^|\.)sibnet\./i, name: 'Sibnet', alwaysSanitizeProxy: true },
  { pattern: /(^|\.)filemoon\./i, name: 'Filemoon', alwaysSanitizeProxy: true },
  { pattern: /(^|\.)streamwish\./i, name: 'StreamWish', alwaysSanitizeProxy: true },
  { pattern: /(^|\.)streamtape\./i, name: 'Streamtape', alwaysSanitizeProxy: true },
  { pattern: /(^|\.)dood(stream|watch|cdn)?\./i, name: 'DoodStream', alwaysSanitizeProxy: true },
  { pattern: /(^|\.)mixdrop\./i, name: 'Mixdrop', alwaysSanitizeProxy: true },
  { pattern: /(^|\.)upstream\./i, name: 'Upstream', alwaysSanitizeProxy: true },
  { pattern: /(^|\.)voe\.sx$/i, name: 'VOE', alwaysSanitizeProxy: true },
  { pattern: /(^|\.)uqload\./i, name: 'Uqload', alwaysSanitizeProxy: true },
  { pattern: /(^|\.)mp4upload\./i, name: 'MP4Upload', alwaysSanitizeProxy: true },
  { pattern: /(^|\.)lulustream\./i, name: 'LuluStream', alwaysSanitizeProxy: true },
  { pattern: /(^|\.)vidhide\./i, name: 'VidHide', alwaysSanitizeProxy: true },
  { pattern: /(^|\.)rapidvid\.|rapidrame\./i, name: 'RapidVid', alwaysSanitizeProxy: true },
  { pattern: /(^|\.)vidframe\./i, name: 'VidFrame', alwaysSanitizeProxy: true },
  { pattern: /(^|\.)mail\.ru$/i, name: 'Mail.ru Video', alwaysSanitizeProxy: true },
  { pattern: /(^|\.)rutube\.ru$/i, name: 'Rutube', alwaysSanitizeProxy: true },
  { pattern: /(^|\.)vimeo\.com$/i, name: 'Vimeo', alwaysSanitizeProxy: false },
  { pattern: /(^|\.)(dailymotion\.com|dai\.ly)$/i, name: 'Dailymotion', alwaysSanitizeProxy: true },
  // Popular series / movie / anime portal signatures
  { pattern: /dizibox|dizipal|dizilla|dizigom|diziyou|dizipub|dizimag|dizist|diziwatch|sezonlukdizi|yabancidizi|hdfilmcehennemi|filmmodu|jetfilmizle|fullhdfilmizlesene|filmizlesene|sinewix|hdfilmizle|turkanime|anizm|tranime|aniwatch|hianime|gogoanime|9anime|fmovies|soap2day|lookmovie|flixhq|sflix|pluto\.tv|tubitv\.com/i, name: 'Dizi / Film Akış Sitesi', alwaysSanitizeProxy: true }
];

// Query parameters commonly injected by ad networks, VAST/VPAID players, pop-under scripts, and trackers
const AD_INJECTOR_QUERY_PARAMS = new Set<string>([
  'vast',
  'vast_url',
  'vasturl',
  'vpaid',
  'vmap',
  'ad_tag',
  'adtag',
  'adtagurl',
  'ad_url',
  'adurl',
  'ad_type',
  'adunit',
  'ad_domain',
  'preroll',
  'midroll',
  'postroll',
  'popunder',
  'clickunder',
  'pop_url',
  'pop',
  'oad',
  'ads',
  'ad_break',
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_term',
  'utm_content',
  'fbclid',
  'gclid',
  'yclid',
  'mc_cid',
  'mc_eid',
  'ref_ad'
]);

const STREAMING_AD_ENDPOINT_PATTERNS: readonly RegExp[] = [
  /\/(vast|vpaid|vmap|preroll|midroll|postroll|adtag|adserver|adsystem|popunder|clickunder|ad_pod|adbreak|dai-ad|ssai-ad)\b/i,
  /[?&](vast|vast_url|vpaid|vmap|adtag|ad_tag|adtagurl|preroll|midroll|popunder)=/i,
  /\.(xml|vast)(\?.*)?$/i
];

/**
 * Checks whether a URL points to an ad-delivery / VAST / VPAID / tracker endpoint.
 */
export function isAdDeliveryEndpoint(rawUrl: string): boolean {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  if (matchUBlockFilter(rawUrl).blocked) return true;
  for (let i = 0; i < STREAMING_AD_ENDPOINT_PATTERNS.length; i++) {
    if (STREAMING_AD_ENDPOINT_PATTERNS[i].test(rawUrl)) {
      return true;
    }
  }
  return false;
}

/**
 * Strips common ad-injector, VAST/VPAID, pop-under, and tracking query parameters from a URL.
 */
export function sanitizeStreamingUrl(rawUrl: string): {
  cleanedUrl: string;
  strippedParamsCount: number;
} {
  if (!rawUrl || typeof rawUrl !== 'string') {
    return { cleanedUrl: rawUrl, strippedParamsCount: 0 };
  }
  try {
    const parsed = new URL(/^https?:\/\//i.test(rawUrl.trim()) ? rawUrl.trim() : `https://${rawUrl.trim()}`);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return { cleanedUrl: rawUrl.trim(), strippedParamsCount: 0 };
    }

    let strippedParamsCount = 0;
    const keysToDelete: string[] = [];
    parsed.searchParams.forEach((value, key) => {
      const lowerKey = key.toLowerCase();
      if (AD_INJECTOR_QUERY_PARAMS.has(lowerKey)) {
        keysToDelete.push(key);
      } else if (
        /^https?:\/\//i.test(value) &&
        isAdDeliveryEndpoint(value)
      ) {
        // Strip embedded VAST/ad URLs passed under arbitrary query keys
        keysToDelete.push(key);
      }
    });

    for (const k of keysToDelete) {
      parsed.searchParams.delete(k);
      strippedParamsCount++;
    }

    return {
      cleanedUrl: parsed.href,
      strippedParamsCount
    };
  } catch {
    return { cleanedUrl: rawUrl.trim(), strippedParamsCount: 0 };
  }
}

/**
 * Real-time Smart URL Resolver classifier used both in the MediaQueueModal UI
 * and in the server-side stream sanitization pipeline.
 */
export function classifyStreamingUrl(rawInput: string): SmartUrlClassification {
  const trimmed = (rawInput || '').trim();
  if (!trimmed) {
    return {
      kind: 'empty',
      normalizedUrl: '',
      cleanedUrl: '',
      host: '',
      providerName: '',
      isKnownStreamingSite: false,
      shouldProxySanitize: false,
      strippedParamsCount: 0,
      isAdBlocked: false,
      summary: ''
    };
  }

  // Raw 11-char YouTube ID
  if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) {
    const ytUrl = `https://www.youtube.com/watch?v=${trimmed}`;
    return {
      kind: 'youtube',
      normalizedUrl: ytUrl,
      cleanedUrl: ytUrl,
      host: 'youtube.com',
      providerName: 'YouTube',
      isKnownStreamingSite: false,
      shouldProxySanitize: false,
      strippedParamsCount: 0,
      isAdBlocked: false,
      summary: 'YouTube video ID algılandı · Reklamsız doğrudan akış aranır'
    };
  }

  let parsed: URL;
  try {
    const normalized = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    parsed = new URL(normalized);
    if (
      (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') ||
      !parsed.hostname.includes('.')
    ) {
      throw new Error('Invalid URL');
    }
  } catch {
    return {
      kind: 'invalid',
      normalizedUrl: trimmed,
      cleanedUrl: trimmed,
      host: '',
      providerName: '',
      isKnownStreamingSite: false,
      shouldProxySanitize: false,
      strippedParamsCount: 0,
      isAdBlocked: false,
      summary: 'Geçerli bir video, YouTube veya dizi/film sayfası bağlantısı girin'
    };
  }

  const normalizedUrl = parsed.href;
  const host = parsed.hostname.replace(/^www\./i, '').toLowerCase();

  // Check uBlock Origin ad/pop-under blocklist first
  const adCheck = matchUBlockFilter(normalizedUrl);
  if (adCheck.blocked) {
    return {
      kind: 'invalid',
      normalizedUrl,
      cleanedUrl: normalizedUrl,
      host,
      providerName: host,
      isKnownStreamingSite: false,
      shouldProxySanitize: false,
      strippedParamsCount: 0,
      isAdBlocked: true,
      blockedHost: adCheck.host || host,
      summary: `uBlock Kalkanı reklam/zararlı bağlantıyı engelledi (${adCheck.host || host})`
    };
  }

  const { cleanedUrl, strippedParamsCount } = sanitizeStreamingUrl(normalizedUrl);
  const cleanedSuffix =
    strippedParamsCount > 0 ? ` · ${strippedParamsCount} reklam parametresi temizlendi` : '';

  // YouTube
  if (
    host === 'youtu.be' ||
    host === 'youtube.com' ||
    host.endsWith('.youtube.com') ||
    host === 'youtube-nocookie.com' ||
    host.endsWith('.youtube-nocookie.com')
  ) {
    return {
      kind: 'youtube',
      normalizedUrl,
      cleanedUrl,
      host,
      providerName: 'YouTube',
      isKnownStreamingSite: false,
      shouldProxySanitize: false,
      strippedParamsCount,
      isAdBlocked: false,
      summary: `YouTube algılandı · Reklamsız doğrudan akış + No-Cookie koruması${cleanedSuffix}`
    };
  }

  // Direct .m3u8 / .mp4 / .webm stream
  if (/^https?:\/\/.+\.(m3u8|mp4|webm|ogg)(\?.*|#.*)?$/i.test(cleanedUrl)) {
    const isHls = /\.m3u8(\?.*|#.*)?$/i.test(cleanedUrl);
    const isGoogleSampleCdn = host.includes('commondatastorage.googleapis.com');
    const shouldProxySanitize = isHls || !isGoogleSampleCdn;
    return {
      kind: 'direct_stream',
      normalizedUrl,
      cleanedUrl,
      host,
      providerName: isHls ? 'HLS (.m3u8) Akışı' : 'Doğrudan Video Akışı',
      isKnownStreamingSite: shouldProxySanitize,
      shouldProxySanitize,
      strippedParamsCount,
      isAdBlocked: false,
      summary: shouldProxySanitize
        ? `${isHls ? 'HLS (.m3u8)' : 'MP4/WebM'} algılandı · Sunucu Proxy reklam temizleyici ile senkron oynatılır${cleanedSuffix}`
        : `Doğrudan 3B WebGL akışı hazır${cleanedSuffix}`
    };
  }

  // Known movie/series streaming sites & embed providers
  for (let i = 0; i < KNOWN_STREAMING_PROVIDERS.length; i++) {
    const rule = KNOWN_STREAMING_PROVIDERS[i];
    if (rule.pattern.test(host)) {
      return {
        kind: 'known_streaming_site',
        normalizedUrl,
        cleanedUrl,
        host,
        providerName: rule.name,
        isKnownStreamingSite: true,
        shouldProxySanitize: rule.alwaysSanitizeProxy,
        strippedParamsCount,
        isAdBlocked: false,
        summary: `${rule.name} algılandı · Sunucu Proxy ile reklam enjektörleri temizlenip senkronize edilir${cleanedSuffix}`
      };
    }
  }

  // Heuristic detection for generic series/movie episode URLs by path keywords
  const pathLower = parsed.pathname.toLowerCase();
  const looksLikeEpisodePath =
    /\/(dizi|film|bolum|sezon|izle|watch|episode|season|series|movie|anime|embed|player|video|stream)\b/i.test(
      pathLower
    ) || /-(bolum|izle|sezon|episode|watch|hd)\b/i.test(pathLower);

  if (looksLikeEpisodePath) {
    return {
      kind: 'known_streaming_site',
      normalizedUrl,
      cleanedUrl,
      host,
      providerName: `${host} (Dizi/Film)`,
      isKnownStreamingSite: true,
      shouldProxySanitize: true,
      strippedParamsCount,
      isAdBlocked: false,
      summary: `Dizi/film bölümü algılandı (${host}) · Akış ayıklanıp Proxy ile reklamsız sunulur${cleanedSuffix}`
    };
  }

  return {
    kind: 'generic_web',
    normalizedUrl,
    cleanedUrl,
    host,
    providerName: host,
    isKnownStreamingSite: false,
    shouldProxySanitize: true,
    strippedParamsCount,
    isAdBlocked: false,
    summary: `Harici sayfa (${host}) · Gömülü oynatıcı ve temiz akış otomatik aranacak${cleanedSuffix}`
  };
}
