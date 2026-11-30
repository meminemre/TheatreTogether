/**
 * Sync Watch-Style Multi-Hop Series & Movie Auto-Discovery Engine (Server-Side)
 *
 * Automatically inspects a pasted movie/series webpage, strips uBlock Origin ad/popup hosts,
 * discovers embedded video players (iframes, data-embed/data-src player tabs, base64 embeds,
 * JSON-LD VideoObject, og:video), follows up to 2 nested player hops safely, unpacks
 * obfuscated JWPlayer/Video.js/PlayerJS configs (pure string unpacker — zero eval),
 * extracts clean .m3u8 / .mp4 streams + .vtt subtitles, and signs short-lived HMAC tokens
 * for the lightweight CORS/Referer streaming bridge.
 */

import crypto from 'crypto';
import dns from 'dns/promises';
import net from 'net';
import { matchUBlockFilter, stripAdsFromM3u8Manifest } from './ublockEngine';
import {
  classifyStreamingUrl,
  isAdDeliveryEndpoint,
  sanitizeStreamingUrl
} from './smartUrlResolver';
import type {
  MediaAlternativeSource,
  MediaSourceType,
  MediaSubtitleTrack
} from '../types/cinema';

// Ephemeral per-boot HMAC key (never hardcoded, never written to disk)
const STREAM_PROXY_HMAC_KEY = crypto.randomBytes(32);
const STREAM_TOKEN_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours

export interface SignedStreamTokenPayload {
  u: string; // Target media URL
  r?: string; // Optional Referer header for player-locked CDNs
  exp: number; // Expiry timestamp (ms)
}

export function createSignedProxyUrl(targetUrl: string, referer?: string): string {
  const payload: SignedStreamTokenPayload = {
    u: targetUrl,
    r: referer && /^https?:\/\//i.test(referer) ? referer : undefined,
    exp: Date.now() + STREAM_TOKEN_TTL_MS
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', STREAM_PROXY_HMAC_KEY)
    .update(encoded)
    .digest('base64url');
  return `/api/media/stream-proxy?token=${encoded}.${sig}`;
}

export function verifySignedProxyToken(token: string): SignedStreamTokenPayload | null {
  if (!token || typeof token !== 'string' || token.length > 4096) return null;
  const dotIdx = token.lastIndexOf('.');
  if (dotIdx <= 0) return null;
  const encoded = token.slice(0, dotIdx);
  const sig = token.slice(dotIdx + 1);

  const expectedSig = crypto
    .createHmac('sha256', STREAM_PROXY_HMAC_KEY)
    .update(encoded)
    .digest('base64url');

  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf8')
    ) as SignedStreamTokenPayload;
    if (!parsed || typeof parsed.u !== 'string' || typeof parsed.exp !== 'number') {
      return null;
    }
    if (Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

/**
 * Checks whether an IPv4 or IPv6 literal belongs to loopback, private, link-local,
 * carrier-grade NAT, multicast, or cloud metadata ranges.
 */
export function isPrivateOrReservedIp(ipRaw: string): boolean {
  const ip = ipRaw.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!ip) return true;

  // Handle IPv4-mapped IPv6 addresses like ::ffff:127.0.0.1
  if (ip.startsWith('::ffff:')) {
    return isPrivateOrReservedIp(ip.slice(7));
  }

  const ver = net.isIP(ip);
  if (ver === 4) {
    const parts = ip.split('.').map(Number);
    if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
      return true;
    }
    const [a, b] = parts;
    if (a === 0) return true; // 0.0.0.0/8
    if (a === 10) return true; // 10.0.0.0/8
    if (a === 127) return true; // 127.0.0.0/8 loopback
    if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local / metadata
    if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
    if (a === 192 && b === 168) return true; // 192.168.0.0/16
    if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
    if (a === 192 && b === 0 && parts[2] === 0) return true;
    if (a === 198 && (b === 18 || b === 19)) return true; // Benchmarking
    if (a >= 224) return true; // Multicast & reserved
    return false;
  }

  if (ver === 6) {
    if (ip === '::' || ip === '::1') return true;
    if (ip.startsWith('fc') || ip.startsWith('fd')) return true; // Unique local
    if (ip.startsWith('fe8') || ip.startsWith('fe9') || ip.startsWith('fea') || ip.startsWith('feb')) {
      return true; // Link-local fe80::/10
    }
    if (ip.startsWith('ff')) return true; // Multicast
    return false;
  }

  return true;
}

export function isPrivateOrUnsafeHostname(hostname: string): boolean {
  const h = hostname.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!h || h === 'localhost' || h === '::1' || h === '0.0.0.0') return true;
  if (
    h.endsWith('.local') ||
    h.endsWith('.internal') ||
    h.endsWith('.localhost') ||
    h.endsWith('.arpa')
  ) {
    return true;
  }
  if (net.isIP(h) !== 0) {
    return isPrivateOrReservedIp(h);
  }
  return false;
}

/**
 * Validates that a URL is strictly http/https, has a public hostname, AND resolves via DNS
 * exclusively to public non-private IP addresses (mitigates SSRF & DNS rebinding).
 */
export async function assertPublicSafeUrl(rawUrl: string): Promise<URL> {
  const parsed = new URL(rawUrl);
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Yalnızca http ve https bağlantıları desteklenir.');
  }
  const host = parsed.hostname.replace(/^\[|\]$/g, '');
  if (isPrivateOrUnsafeHostname(host)) {
    throw new Error('Yerel veya özel ağ adreslerine erişim engellendi.');
  }

  if (net.isIP(host) === 0) {
    let records: Array<{ address: string; family: number }>;
    try {
      records = await dns.lookup(host, { all: true });
    } catch {
      throw new Error(`Alan adı çözümlenemedi (${host}).`);
    }
    if (!records || records.length === 0) {
      throw new Error(`Alan adı çözümlenemedi (${host}).`);
    }
    for (const rec of records) {
      if (isPrivateOrReservedIp(rec.address)) {
        throw new Error('Özel ağ IP adresine yönlendirme engellendi.');
      }
    }
  }

  return parsed;
}

const DEFAULT_BROWSER_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36';

/**
 * Performs an SSRF-hardened, uBlock-checked fetch with manual redirect validation
 * so every redirect target is verified before connecting.
 */
export async function safeFetchWithRedirects(
  initialUrl: string,
  options: {
    referer?: string;
    range?: string;
    accept?: string;
    timeoutMs?: number;
    maxRedirects?: number;
    blockAds?: boolean;
  } = {}
): Promise<{ response: Response; finalUrl: string }> {
  const maxRedirects = options.maxRedirects ?? 4;
  const timeoutMs = options.timeoutMs ?? 4500;
  let currentUrl = initialUrl;

  for (let hop = 0; hop <= maxRedirects; hop++) {
    const parsed = await assertPublicSafeUrl(currentUrl);
    if (options.blockAds !== false) {
      const adCheck = matchUBlockFilter(parsed.href);
      if (adCheck.blocked) {
        throw new Error(`uBlock Kalkanı bu reklam adresini engelledi (${adCheck.host}).`);
      }
    }

    const headers: Record<string, string> = {
      'User-Agent': DEFAULT_BROWSER_UA,
      Accept:
        options.accept ||
        'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      'Accept-Language': 'tr-TR,tr;q=0.9,en-US;q=0.8,en;q=0.7'
    };
    if (options.referer) {
      headers.Referer = options.referer;
      try {
        headers.Origin = new URL(options.referer).origin;
      } catch {}
    }
    if (options.range) {
      headers.Range = options.range;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    let response: Response;
    try {
      response = await fetch(parsed.href, {
        method: 'GET',
        redirect: 'manual',
        signal: controller.signal,
        headers
      });
    } finally {
      clearTimeout(timer);
    }

    if (
      response.status >= 300 &&
      response.status < 400 &&
      response.headers.get('location')
    ) {
      const loc = response.headers.get('location')!;
      try {
        await response.body?.cancel();
      } catch {}
      currentUrl = new URL(loc, parsed.href).href;
      continue;
    }

    return { response, finalUrl: parsed.href };
  }

  throw new Error('Çok fazla yönlendirme tespit edildi.');
}

async function readTextBounded(response: Response, maxBytes: number): Promise<string> {
  if (!response.body) return '';
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  while (totalBytes < maxBytes) {
    const { done, value } = await reader.read();
    if (done || !value) break;
    chunks.push(value);
    totalBytes += value.byteLength;
  }
  try {
    await reader.cancel();
  } catch {}
  return Buffer.concat(chunks.map((c) => Buffer.from(c))).toString('utf8');
}

function decodeHtmlEntities(text: string): string {
  return text
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#0*39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/\\\//g, '/')
    .replace(/\\u0026/gi, '&')
    .replace(/\\u002f/gi, '/')
    .replace(/\\u003d/gi, '=')
    .replace(/\\u003f/gi, '?')
    .replace(/\\x2f/gi, '/')
    .replace(/\\x3a/gi, ':')
    .replace(/\\x3f/gi, '?')
    .replace(/\\x3d/gi, '=')
    .replace(/\\x26/gi, '&')
    .trim();
}

function cleanMediaTitle(raw: string, fallbackHost: string): string {
  let t = decodeHtmlEntities(raw).replace(/\s+/g, ' ').trim();
  // Strip common SEO suffix clutter from movie/series sites
  t = t
    .replace(/\s*[-|–—•]\s*(?:full\s*hd|hd\s*izle|türkçe\s*dublaj|altyazılı\s*izle|izle|watch\s*online|free\s*stream|dizi\s*izle|film\s*izle).*$/i, '')
    .trim();
  if (!t || t.length < 2) return `${fallbackHost} Yayını`;
  return t.slice(0, 96);
}

/**
 * 100% safe, zero-eval Dean Edwards P.A.C.K.E.R unpacker.
 * Many movie/series embed players (Vidmoly, Filemoon, Streamwish, CloseLoad, etc.)
 * wrap their JWPlayer `.m3u8` URL in `eval(function(p,a,c,k,e,d){...}('...',radix,count,'dict'.split('|')))`.
 * This performs purely arithmetic dictionary token substitution — never executes JS.
 */
function toBaseRadix(num: number, radix: number): string {
  const alphabet = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';
  if (radix <= 36) return num.toString(radix);
  if (num === 0) return '0';
  let n = num;
  let out = '';
  while (n > 0) {
    out = alphabet[n % radix] + out;
    n = Math.floor(n / radix);
  }
  return out;
}

export function unpackDeanEdwardsPacker(sourceText: string): string[] {
  const unpacked: string[] = [];
  const packerRegex =
    /eval\(function\(p,a,c,k,e,[dr]\)\{[\s\S]{10,260}?\}\(\s*(['"])((?:\\.|(?!\1)[\s\S]){20,120000}?)\1\s*,\s*(\d{1,2})\s*,\s*(\d{1,4})\s*,\s*(['"])((?:\\.|(?!\5)[\s\S]){5,60000}?)\5\.split\(['"]\|['"]\)/gi;

  let match: RegExpExecArray | null;
  let guard = 0;
  while ((match = packerRegex.exec(sourceText)) !== null && guard < 6) {
    guard++;
    const payload = match[2]
      .replace(/\\'/g, "'")
      .replace(/\\"/g, '"')
      .replace(/\\\\/g, '\\');
    const radix = Math.max(2, Math.min(62, Number(match[3]) || 36));
    const count = Math.min(4000, Number(match[4]) || 0);
    const dict = match[6].split('|');

    const map = new Map<string, string>();
    for (let i = 0; i < count && i < dict.length; i++) {
      const val = dict[i];
      if (val) {
        map.set(toBaseRadix(i, radix), val);
      }
    }

    const decoded = payload.replace(/\b[0-9a-zA-Z]+\b/g, (token) => map.get(token) ?? token);
    unpacked.push(decoded);
  }
  return unpacked;
}

/**
 * Safely decodes base64 literals inside `atob("...")`, `data-embed`, or quoted base64 strings
 * that decode to `http://`, `https://`, or `<iframe`.
 */
function extractDecodedBase64Snippets(text: string): string[] {
  const snippets: string[] = [];
  const b64Regex =
    /(?:atob\(\s*["']|["'])(aHR0c[A-Za-z0-9+/=_-]{12,600}|PGlmcmFt[A-Za-z0-9+/=_-]{12,800})["']/g;
  let m: RegExpExecArray | null;
  let count = 0;
  while ((m = b64Regex.exec(text)) !== null && count < 20) {
    count++;
    try {
      const normalized = m[1].replace(/-/g, '+').replace(/_/g, '/');
      const decoded = Buffer.from(normalized, 'base64').toString('utf8');
      if (decoded.includes('http://') || decoded.includes('https://') || decoded.includes('<iframe')) {
        snippets.push(decoded);
      }
    } catch {}
  }
  return snippets;
}

interface ExtractedStreamCandidate {
  url: string;
  isHls: boolean;
  score: number;
  host: string;
  referer: string;
  label: string;
}

interface ExtractedEmbedCandidate {
  url: string;
  score: number;
  host: string;
  label: string;
  youtubeId?: string;
}

interface PageArtifacts {
  title?: string;
  streams: ExtractedStreamCandidate[];
  embeds: ExtractedEmbedCandidate[];
  subtitles: MediaSubtitleTrack[];
  blockedTrackersCount: number;
  blockedSampleHost?: string;
}

function scoreStreamUrl(url: string, isHls: boolean): number {
  const lower = url.toLowerCase();
  let score = isHls ? 90 : 65;

  if (/master\.m3u8|index\.m3u8|playlist\.m3u8|manifest\.m3u8/i.test(lower)) score += 25;
  if (/1080|720|hd|high/i.test(lower)) score += 10;
  if (/trailer|teaser|fragman|intro|logo|promo|bumper|preview|sample|spinner|loading/i.test(lower)) {
    score -= 60;
  }
  if (/vast|vpaid|preroll|midroll|advert|reklam|doubleclick/i.test(lower)) {
    score -= 200;
  }
  return score;
}

function scoreEmbedUrl(candidateUrl: string, pageHost: string, contextHint: string = ''): number {
  try {
    const u = new URL(candidateUrl);
    const h = u.hostname.toLowerCase();
    const full = `${candidateUrl} ${contextHint}`.toLowerCase();
    let score = 0;

    if (
      /(vidmoly|closeload|ok\.ru|vk\.com|vkvideo|sibnet|filemoon|streamwish|streamtape|dood|mixdrop|upstream|mail\.ru|rutube|vimeo\.com|dailymotion|voe\.sx|uqload|mp4upload|lulustream|vidhide|vtube|vidoza|fembed|molystream|hdvid|rapidrame|rapidvid|fireplayer|plusplayer|trstx|supervideo|dropload|goodstream|player\.|embed\.|play\.)/i.test(
        h
      )
    ) {
      score += 65;
    }
    if (/youtube(?:-nocookie)?\.com\/embed\//i.test(candidateUrl)) {
      score += 45;
    }
    if (/\/(embed|videoembed|player|e\/|v\/|iframe|watch|video|play|stream|frame)/i.test(u.pathname)) {
      score += 30;
    }
    if (/(altyaz|dublaj|kaynak|server|part|player|izle|hd|1080|720)/i.test(contextHint)) {
      score += 18;
    }
    if (h !== pageHost && !h.endsWith(`.${pageHost}`)) score += 12;
    if (
      /(captcha|recaptcha|hcaptcha|disqus|facebook\.com\/plugins|platform\.twitter|instagram\.com\/embed|comment|chat|widget|banner|promo|share|like\.php|analytics|pixel|doubleclick|googlesyndication|cloudflare\.com\/cdn-cgi)/i.test(
        full
      )
    ) {
      score -= 150;
    }
    return score;
  } catch {
    return -150;
  }
}

function extractYouTubeEmbedId(url: string): string | undefined {
  const m = url.match(
    /(?:youtube(?:-nocookie)?\.com\/embed\/|youtu\.be\/)([a-zA-Z0-9_-]{11})/i
  );
  return m?.[1];
}

function friendlyHostLabel(hostname: string, fallbackHint?: string): string {
  const clean = hostname.replace(/^www\./i, '').toLowerCase();
  const knownMap: Array<[RegExp, string]> = [
    [/vidmoly|moly/i, 'Vidmoly'],
    [/closeload/i, 'CloseLoad'],
    [/ok\.ru/i, 'OK.ru'],
    [/vk\.com|vkvideo/i, 'VK Video'],
    [/sibnet/i, 'Sibnet'],
    [/filemoon/i, 'Filemoon'],
    [/streamwish/i, 'StreamWish'],
    [/vimeo/i, 'Vimeo'],
    [/dailymotion/i, 'Dailymotion'],
    [/rutube/i, 'Rutube'],
    [/mail\.ru/i, 'Mail.ru'],
    [/vidframe/i, 'VidFrame'],
    [/rapidvid|rapidrame/i, 'RapidVid'],
    [/youtube/i, 'YouTube']
  ];
  for (const [re, name] of knownMap) {
    if (re.test(clean)) {
      return fallbackHint ? `${name} (${fallbackHint})` : name;
    }
  }
  const shortHost = clean.split('.').slice(-2).join('.') || clean;
  return fallbackHint ? `${shortHost} (${fallbackHint})` : shortHost;
}

function extractArtifactsFromHtml(
  html: string,
  baseUrl: string,
  pageHost: string
): PageArtifacts {
  let blockedTrackersCount = 0;
  let blockedSampleHost: string | undefined;

  // 1. Page title
  const ogTitle =
    html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']{2,160})["']/i)?.[1] ||
    html.match(/<meta[^>]+content=["']([^"']{2,160})["'][^>]+property=["']og:title["']/i)?.[1];
  const titleTag = html.match(/<title[^>]*>([^<]{2,160})<\/title>/i)?.[1];
  const h1Tag = html.match(/<h1[^>]*>([^<]{2,120})<\/h1>/i)?.[1];
  const rawTitle = ogTitle || h1Tag || titleTag;
  const title = rawTitle ? cleanMediaTitle(rawTitle, pageHost) : undefined;

  // 2. Count uBlock-matched ad/tracker scripts
  const scriptSrcRegex = /<script[^>]+src=["']([^"']+)["']/gi;
  let sm: RegExpExecArray | null;
  while ((sm = scriptSrcRegex.exec(html)) !== null) {
    try {
      const abs = new URL(decodeHtmlEntities(sm[1]), baseUrl).href;
      const check = matchUBlockFilter(abs);
      if (check.blocked) {
        blockedTrackersCount++;
        if (!blockedSampleHost && check.host) blockedSampleHost = check.host;
      }
    } catch {}
  }

  // Expand safe obfuscation layers (Dean Edwards P.A.C.K.E.R + Base64 snippets + URL-decoded blobs)
  const unpackedBlobs = unpackDeanEdwardsPacker(html);
  const base64Blobs = extractDecodedBase64Snippets(html);
  const combinedSearchSpace = [html, ...unpackedBlobs, ...base64Blobs].join('\n');

  // 3. Extract direct .m3u8 / .mp4 / .webm streams (including JWPlayer / VideoJS / HTML5 <source> / JSON-LD)
  const streamMap = new Map<string, ExtractedStreamCandidate>();

  const registerStream = (rawCandidate: string, hintLabel = '') => {
    const cleaned = decodeHtmlEntities(rawCandidate).replace(/\\+$/, '');
    if (!cleaned || cleaned.length > 1400) return;
    let absUrl: string;
    try {
      absUrl = new URL(cleaned, baseUrl).href;
    } catch {
      return;
    }
    if (!absUrl.startsWith('http://') && !absUrl.startsWith('https://')) return;
    const check = matchUBlockFilter(absUrl);
    if (check.blocked || isAdDeliveryEndpoint(absUrl)) {
      blockedTrackersCount++;
      if (!blockedSampleHost && check.host) blockedSampleHost = check.host;
      return;
    }
    const { cleanedUrl: sanitizedStreamUrl, strippedParamsCount } = sanitizeStreamingUrl(absUrl);
    if (strippedParamsCount > 0) {
      blockedTrackersCount += strippedParamsCount;
    }
    absUrl = sanitizedStreamUrl;
    if (isPrivateOrUnsafeHostname(new URL(absUrl).hostname)) return;

    const isHls = /\.m3u8(\?|#|$)/i.test(absUrl) || /\/hls\/|\/manifest|master\.txt/i.test(absUrl);
    const score = scoreStreamUrl(absUrl, isHls);
    if (score < 0) return;

    const host = new URL(absUrl).hostname.replace(/^www\./i, '').toLowerCase();
    const existing = streamMap.get(absUrl);
    if (!existing || score > existing.score) {
      streamMap.set(absUrl, {
        url: absUrl,
        isHls,
        score,
        host,
        referer: baseUrl,
        label: hintLabel || `${isHls ? 'HLS Akışı' : 'MP4 Akışı'} · ${friendlyHostLabel(host)}`
      });
    }
  };

  // 3a. Generic regex for explicit .m3u8 / .mp4 / .webm URLs (including JSON escaped)
  const directUrlRegex =
    /(https?:\\?\/\\?\/[^\s"'<>`\\]+\.(?:m3u8|mp4|webm)(?:\?[^\s"'<>`\\]*)?)/gi;
  let stm: RegExpExecArray | null;
  while ((stm = directUrlRegex.exec(combinedSearchSpace)) !== null) {
    registerStream(stm[1]);
  }

  // 3b. PlayerJS / JWPlayer / Video.js / Plyr / Clappr config keys (`file:`, `hls:`, `source:`, `src:`)
  const playerKeyRegex =
    /(?:["']?(?:file|hls|hlsUrl|manifest|stream|streamUrl|videoUrl|contentUrl|src)["']?\s*[:=]\s*["'])((?:https?:\\?\/\\?\/|\/)[^"'\s<>\\]{8,900}(?:\.(?:m3u8|mp4|webm)|\/manifest|\/playlist)[^"'\s<>\\]*)["']/gi;
  let pkm: RegExpExecArray | null;
  while ((pkm = playerKeyRegex.exec(combinedSearchSpace)) !== null) {
    registerStream(pkm[1]);
  }

  // 3c. HTML5 <video src> and <source src>
  const videoTagRegex =
    /<(?:video|source)[^>]+src=["']([^"']+)["'][^>]*>/gi;
  let vtm: RegExpExecArray | null;
  while ((vtm = videoTagRegex.exec(combinedSearchSpace)) !== null) {
    const src = decodeHtmlEntities(vtm[1]);
    if (/\.(m3u8|mp4|webm)(\?|$)/i.test(src) || /video|stream|play/i.test(src)) {
      registerStream(src, 'HTML5 Doğrudan Video');
    }
  }

  // 3d. og:video / og:video:secure_url
  const ogVideoRegex =
    /<meta[^>]+property=["']og:video(?::url|:secure_url)?["'][^>]+content=["']([^"']+)["']/gi;
  let ogm: RegExpExecArray | null;
  while ((ogm = ogVideoRegex.exec(html)) !== null) {
    const candidate = decodeHtmlEntities(ogm[1]);
    if (/\.(m3u8|mp4|webm)(\?|$)/i.test(candidate)) {
      registerStream(candidate, 'OG Video Akışı');
    }
  }

  // 4. Extract .vtt subtitle tracks (<track> & JWPlayer tracks)
  const subtitleMap = new Map<string, MediaSubtitleTrack>();
  const registerSubtitle = (rawUrl: string, label = 'Altyazı', lang = 'tr') => {
    const cleaned = decodeHtmlEntities(rawUrl);
    if (!cleaned || !/\.vtt(\?|$)/i.test(cleaned)) return;
    try {
      const abs = new URL(cleaned, baseUrl).href;
      if (!abs.startsWith('http://') && !abs.startsWith('https://')) return;
      if (matchUBlockFilter(abs).blocked) return;
      if (!subtitleMap.has(abs)) {
        subtitleMap.set(abs, {
          url: createSignedProxyUrl(abs, baseUrl),
          label: label.slice(0, 32),
          lang: lang.slice(0, 12)
        });
      }
    } catch {}
  };

  const trackTagRegex = /<track[^>]+src=["']([^"']+\.vtt[^"']*)["'][^>]*>/gi;
  let trm: RegExpExecArray | null;
  while ((trm = trackTagRegex.exec(combinedSearchSpace)) !== null) {
    const tag = trm[0];
    const label = tag.match(/label=["']([^"']+)["']/i)?.[1] || 'Altyazı';
    const lang = tag.match(/srclang=["']([^"']+)["']/i)?.[1] || 'tr';
    registerSubtitle(trm[1], label, lang);
  }

  const jwTrackRegex =
    /\{[^{}]{0,220}?(?:file|src)["']?\s*:\s*["']([^"']+\.vtt[^"']*)["'][^{}]{0,220}?\}/gi;
  let jwm: RegExpExecArray | null;
  while ((jwm = jwTrackRegex.exec(combinedSearchSpace)) !== null) {
    const label = jwm[0].match(/label["']?\s*:\s*["']([^"']+)["']/i)?.[1] || 'Türkçe Altyazı';
    const lang = /eng|en\b/i.test(label) ? 'en' : 'tr';
    registerSubtitle(jwm[1], label, lang);
  }

  // 5. Extract & rank all player iframe / data-embed / switcher candidates
  const embedMap = new Map<string, ExtractedEmbedCandidate>();
  const registerEmbed = (rawSrc: string, contextHint = '') => {
    const cleaned = decodeHtmlEntities(rawSrc);
    if (
      !cleaned ||
      cleaned.startsWith('javascript:') ||
      cleaned.startsWith('about:') ||
      cleaned.startsWith('data:') ||
      cleaned.length > 1200
    ) {
      return;
    }
    let abs: string;
    try {
      abs = new URL(cleaned, baseUrl).href;
    } catch {
      return;
    }
    if (!abs.startsWith('http://') && !abs.startsWith('https://')) return;
    if (abs === baseUrl) return;

    const check = matchUBlockFilter(abs);
    if (check.blocked || isAdDeliveryEndpoint(abs)) {
      blockedTrackersCount++;
      if (!blockedSampleHost && check.host) blockedSampleHost = check.host;
      return;
    }
    const { cleanedUrl: sanitizedEmbedUrl, strippedParamsCount: embedStripped } =
      sanitizeStreamingUrl(abs);
    if (embedStripped > 0) {
      blockedTrackersCount += embedStripped;
    }
    abs = sanitizedEmbedUrl;
    const parsedHost = new URL(abs).hostname.replace(/^www\./i, '').toLowerCase();
    if (isPrivateOrUnsafeHostname(parsedHost)) return;

    // If the embed src is actually a direct stream URL, register it as a stream!
    if (/\.(m3u8|mp4|webm)(\?|$)/i.test(abs)) {
      registerStream(abs, contextHint);
      return;
    }

    const score = scoreEmbedUrl(abs, pageHost, contextHint);
    if (score < 0) return;

    const youtubeId = extractYouTubeEmbedId(abs);
    const cleanHint = contextHint
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 28);
    const label = friendlyHostLabel(parsedHost, cleanHint || undefined);

    const existing = embedMap.get(abs);
    if (!existing || score > existing.score) {
      embedMap.set(abs, {
        url: abs,
        score,
        host: parsedHost,
        label,
        youtubeId
      });
    }
  };

  // 5a. Standard & lazy-loaded <iframe> elements
  const iframeRegex =
    /<iframe[^>]+(?:src|data-src|data-lazy-src|data-litespeed-src|data-frame-src)=["']([^"']+)["'][^>]*>/gi;
  let im: RegExpExecArray | null;
  while ((im = iframeRegex.exec(combinedSearchSpace)) !== null) {
    registerEmbed(im[1], im[0]);
  }

  // 5b. Series/Movie player switcher buttons / tabs / options (data-embed, data-iframe, data-video, data-player, data-url)
  const switcherAttrRegex =
    /<(?:button|li|a|div|span|option)[^>]+(?:data-embed|data-iframe|data-video|data-player|data-frame|data-source|data-src|data-url|data-link)=["']([^"']+)["'][^>]*>([^<]{0,40})/gi;
  let swm: RegExpExecArray | null;
  while ((swm = switcherAttrRegex.exec(combinedSearchSpace)) !== null) {
    const val = swm[1].trim();
    const labelText = swm[2]?.trim() || '';
    if (/^(https?:)?\/\//i.test(val)) {
      registerEmbed(val, labelText);
    } else if (/^aHR0c/i.test(val)) {
      try {
        const dec = Buffer.from(val, 'base64').toString('utf8');
        if (/^https?:\/\//i.test(dec)) registerEmbed(dec, labelText);
      } catch {}
    }
  }

  // 5c. JSON-LD VideoObject embedUrl / contentUrl
  const jsonLdEmbedRegex =
    /"(?:embedUrl|playerUrl|iframeUrl)"\s*:\s*"(https?:\\?\/\\?\/[^"]+)"/gi;
  let jlm: RegExpExecArray | null;
  while ((jlm = jsonLdEmbedRegex.exec(combinedSearchSpace)) !== null) {
    registerEmbed(jlm[1], 'Video Player');
  }

  const streams = Array.from(streamMap.values()).sort((a, b) => b.score - a.score);
  const embeds = Array.from(embedMap.values()).sort((a, b) => b.score - a.score);

  return {
    title,
    streams,
    embeds,
    subtitles: Array.from(subtitleMap.values()).slice(0, 6),
    blockedTrackersCount,
    blockedSampleHost
  };
}

export interface SeriesDiscoveryResult {
  sourceType: MediaSourceType;
  videoId: string;
  title: string;
  url: string;
  resolvedStreamUrl?: string;
  proxyStreamUrl?: string;
  preferProxyStream: boolean;
  detectedProvider: string;
  embedUrl?: string;
  alternatives: MediaAlternativeSource[];
  subtitles: MediaSubtitleTrack[];
  blockedTrackersCount: number;
  blockedSampleHost?: string;
  detectionSummary: string;
}

/**
 * Full Sync Watch-grade multi-hop auto-discovery pipeline:
 * - Hop 1: Inspects series/movie webpage HTML, extracts title, streams, subtitles & all player embeds.
 * - Hop 2: Automatically inspects up to 3 top-ranked player embeds in parallel (with Referer) to
 *   pull out the clean ad-free .m3u8 / .mp4 stream directly from JWPlayer / Vidmoly / CloseLoad / etc.
 * - Hop 3: If a Hop 2 wrapper contains a nested inner player iframe, inspects 1 more hop safely.
 * - Signs HMAC-authenticated `/api/media/stream-proxy` URLs so Referer/CORS-locked CDNs and known
 *   streaming sites are sanitized server-side before delivery to the 3D WebGL screen in 100% sync!
 */
export async function discoverSeriesMedia(rawUrl: string): Promise<SeriesDiscoveryResult> {
  const { cleanedUrl: initialCleanedUrl, strippedParamsCount: initialStripped } =
    sanitizeStreamingUrl(rawUrl);
  const parsedInitial = await assertPublicSafeUrl(initialCleanedUrl);
  const normalizedUrl = parsedInitial.href;
  const pageHost = parsedInitial.hostname.replace(/^www\./i, '').toLowerCase();
  const classification = classifyStreamingUrl(normalizedUrl);
  const detectedProvider = classification.providerName || friendlyHostLabel(pageHost);

  const initialAdCheck = matchUBlockFilter(normalizedUrl);
  if (initialAdCheck.blocked) {
    throw new Error(`uBlock Origin filtresi bu reklam bağlantısını engelledi (${initialAdCheck.host}).`);
  }

  let title = `${pageHost} Yayını`;
  let totalBlocked = initialStripped;
  let sampleBlockedHost: string | undefined;
  const discoveredStreams: ExtractedStreamCandidate[] = [];
  const discoveredEmbeds: ExtractedEmbedCandidate[] = [];
  const discoveredSubtitles: MediaSubtitleTrack[] = [];
  let maxDepthReached = 1;

  const mergeSubtitles = (subs: MediaSubtitleTrack[]) => {
    for (const s of subs) {
      if (!discoveredSubtitles.some((x) => x.url === s.url)) {
        discoveredSubtitles.push(s);
      }
    }
  };

  try {
    // === HOP 1: Fetch main episode / movie page ===
    const { response, finalUrl } = await safeFetchWithRedirects(normalizedUrl, {
      timeoutMs: 4500,
      maxRedirects: 4
    });

    const contentType = String(response.headers.get('content-type') || '').toLowerCase();

    // Direct stream URL redirected immediately
    if (
      contentType.includes('mpegurl') ||
      contentType.includes('video/') ||
      /\.(m3u8|mp4|webm)(\?.*)?$/i.test(finalUrl)
    ) {
      const isHls = contentType.includes('mpegurl') || /\.m3u8(\?.*)?$/i.test(finalUrl);
      const { cleanedUrl: cleanFinalUrl, strippedParamsCount: finalStripped } =
        sanitizeStreamingUrl(finalUrl);
      totalBlocked += finalStripped;
      const proxyUrl = createSignedProxyUrl(cleanFinalUrl, normalizedUrl);
      let fileTitle = title;
      try {
        const lastSeg = decodeURIComponent(
          new URL(cleanFinalUrl).pathname.split('/').filter(Boolean).pop() || ''
        );
        if (lastSeg) fileTitle = lastSeg.slice(0, 64);
      } catch {}
      const preferProxy = isHls || classification.shouldProxySanitize;
      return {
        sourceType: isHls ? 'hls' : 'direct',
        videoId: cleanFinalUrl,
        title: fileTitle,
        url: normalizedUrl,
        resolvedStreamUrl: cleanFinalUrl,
        proxyStreamUrl: proxyUrl,
        preferProxyStream: preferProxy,
        detectedProvider,
        alternatives: [
          {
            id: 'alt-direct-0',
            label: isHls ? 'HLS Proxy Temiz Akış' : 'MP4 Proxy Temiz Akış',
            host: pageHost,
            sourceType: isHls ? 'hls' : 'direct',
            videoId: cleanFinalUrl,
            resolvedStreamUrl: cleanFinalUrl,
            proxyStreamUrl: proxyUrl,
            adFree: true
          }
        ],
        subtitles: [],
        blockedTrackersCount: totalBlocked,
        detectionSummary: isHls
          ? `${detectedProvider} · Sunucu Proxy reklam temizleyici hazır`
          : `${detectedProvider} · Temiz video akışı hazır`
      };
    }

    if (response.ok) {
      const html1 = await readTextBounded(response, 640 * 1024);
      const hop1 = extractArtifactsFromHtml(html1, finalUrl, pageHost);
      if (hop1.title) title = hop1.title;
      totalBlocked += hop1.blockedTrackersCount;
      if (!sampleBlockedHost && hop1.blockedSampleHost) sampleBlockedHost = hop1.blockedSampleHost;
      discoveredStreams.push(...hop1.streams);
      discoveredEmbeds.push(...hop1.embeds);
      mergeSubtitles(hop1.subtitles);

      // === HOP 2: Follow up to 3 top-ranked non-YouTube player iframes in parallel ===
      const hop2Targets = hop1.embeds
        .filter((e) => !e.youtubeId)
        .slice(0, 3);

      if (hop2Targets.length > 0 && discoveredStreams.length === 0) {
        maxDepthReached = 2;
        const hop2Results = await Promise.allSettled(
          hop2Targets.map(async (embed) => {
            const { response: r2, finalUrl: f2 } = await safeFetchWithRedirects(embed.url, {
              referer: finalUrl,
              timeoutMs: 3200,
              maxRedirects: 3
            });
            const ct2 = String(r2.headers.get('content-type') || '').toLowerCase();
            if (ct2.includes('mpegurl') || ct2.includes('video/')) {
              const isHls = ct2.includes('mpegurl') || /\.m3u8(\?|$)/i.test(f2);
              return {
                embed,
                finalUrl: f2,
                artifacts: {
                  streams: [
                    {
                      url: f2,
                      isHls,
                      score: 110,
                      host: embed.host,
                      referer: finalUrl,
                      label: `${isHls ? 'HLS' : 'MP4'} · ${embed.label}`
                    }
                  ],
                  embeds: [] as ExtractedEmbedCandidate[],
                  subtitles: [] as MediaSubtitleTrack[],
                  blockedTrackersCount: 0
                }
              };
            }
            if (!r2.ok) return null;
            const html2 = await readTextBounded(r2, 384 * 1024);
            const art2 = extractArtifactsFromHtml(html2, f2, embed.host);
            return { embed, finalUrl: f2, artifacts: art2 };
          })
        );

        const hop3Candidates: Array<{ url: string; referer: string; host: string; label: string }> = [];

        for (const res of hop2Results) {
          if (res.status !== 'fulfilled' || !res.value) continue;
          const { embed, finalUrl: f2, artifacts: art2 } = res.value;
          totalBlocked += art2.blockedTrackersCount;
          if (!sampleBlockedHost && art2.blockedSampleHost) {
            sampleBlockedHost = art2.blockedSampleHost;
          }
          for (const st of art2.streams) {
            discoveredStreams.push({
              ...st,
              label: `${st.isHls ? 'HLS' : 'MP4'} · ${embed.label}`
            });
          }
          mergeSubtitles(art2.subtitles);
          for (const nested of art2.embeds) {
            if (!discoveredEmbeds.some((e) => e.url === nested.url)) {
              discoveredEmbeds.push(nested);
            }
            if (!nested.youtubeId && hop3Candidates.length < 2) {
              hop3Candidates.push({
                url: nested.url,
                referer: f2,
                host: nested.host,
                label: nested.label
              });
            }
          }
        }

        // === HOP 3: One final safe hop if Hop 2 was a player wrapper iframe ===
        if (discoveredStreams.length === 0 && hop3Candidates.length > 0) {
          maxDepthReached = 3;
          const hop3Results = await Promise.allSettled(
            hop3Candidates.map(async (target) => {
              const { response: r3, finalUrl: f3 } = await safeFetchWithRedirects(target.url, {
                referer: target.referer,
                timeoutMs: 2600,
                maxRedirects: 2
              });
              if (!r3.ok) return null;
              const html3 = await readTextBounded(r3, 256 * 1024);
              const art3 = extractArtifactsFromHtml(html3, f3, target.host);
              return { target, artifacts: art3 };
            })
          );

          for (const res of hop3Results) {
            if (res.status !== 'fulfilled' || !res.value) continue;
            const { target, artifacts: art3 } = res.value;
            totalBlocked += art3.blockedTrackersCount;
            for (const st of art3.streams) {
              discoveredStreams.push({
                ...st,
                label: `${st.isHls ? 'HLS' : 'MP4'} · ${target.label}`
              });
            }
            mergeSubtitles(art3.subtitles);
          }
        }
      }
    }
  } catch {
    // Graceful fallback if target site uses strict Cloudflare / bot-wall
  }

  // Deduplicate & sort streams + embeds
  const uniqueStreams: ExtractedStreamCandidate[] = [];
  const seenStreamUrls = new Set<string>();
  for (const st of discoveredStreams.sort((a, b) => b.score - a.score)) {
    if (!seenStreamUrls.has(st.url)) {
      seenStreamUrls.add(st.url);
      uniqueStreams.push(st);
    }
  }

  const uniqueEmbeds: ExtractedEmbedCandidate[] = [];
  const seenEmbedUrls = new Set<string>();
  for (const em of discoveredEmbeds.sort((a, b) => b.score - a.score)) {
    if (!seenEmbedUrls.has(em.url)) {
      seenEmbedUrls.add(em.url);
      uniqueEmbeds.push(em);
    }
  }

  // Build unified alternatives list (direct ad-free streams first, then clean embed mirrors)
  const alternatives: MediaAlternativeSource[] = [];
  for (let i = 0; i < Math.min(uniqueStreams.length, 4); i++) {
    const st = uniqueStreams[i];
    alternatives.push({
      id: `stream-${i}`,
      label: st.label,
      host: st.host,
      sourceType: st.isHls ? 'hls' : 'direct',
      videoId: st.url,
      resolvedStreamUrl: st.url,
      proxyStreamUrl: createSignedProxyUrl(st.url, st.referer),
      embedUrl: uniqueEmbeds[0]?.url || normalizedUrl,
      adFree: true
    });
  }

  for (let i = 0; i < Math.min(uniqueEmbeds.length, 6 - alternatives.length); i++) {
    const em = uniqueEmbeds[i];
    if (em.youtubeId) {
      alternatives.push({
        id: `yt-${i}`,
        label: `YouTube (${em.youtubeId})`,
        host: 'youtube-nocookie.com',
        sourceType: 'youtube',
        videoId: em.youtubeId,
        adFree: true
      });
    } else {
      alternatives.push({
        id: `embed-${i}`,
        label: `${em.label} (Oynatıcı)`,
        host: em.host,
        sourceType: 'shielded_embed',
        videoId: `ext:${em.url}`,
        embedUrl: em.url,
        adFree: true
      });
    }
  }

  const blockedSuffix =
    totalBlocked > 0 ? ` · ${totalBlocked} reklam/izleyici temizlendi` : '';

  // Select primary source
  if (uniqueStreams.length > 0) {
    const best = uniqueStreams[0];
    const primaryAlt = alternatives[0];
    const shouldRouteViaProxy =
      classification.shouldProxySanitize || best.isHls || maxDepthReached > 1;
    return {
      sourceType: best.isHls ? 'hls' : 'direct',
      videoId: best.url,
      title,
      url: normalizedUrl,
      resolvedStreamUrl: best.url,
      proxyStreamUrl: primaryAlt?.proxyStreamUrl || createSignedProxyUrl(best.url, best.referer),
      preferProxyStream: shouldRouteViaProxy,
      detectedProvider,
      embedUrl: uniqueEmbeds[0]?.url || normalizedUrl,
      alternatives,
      subtitles: discoveredSubtitles,
      blockedTrackersCount: totalBlocked,
      blockedSampleHost: sampleBlockedHost,
      detectionSummary: `${detectedProvider} · ${maxDepthReached}. katmandan ${
        shouldRouteViaProxy ? 'Proxy temizlemeli ' : 'reklamsız '
      }${best.isHls ? 'HLS' : 'MP4'} akışı bulundu${blockedSuffix}`
    };
  }

  // If a YouTube embed was discovered inside the page, play via our ad-free YouTube engine
  const ytEmbed = uniqueEmbeds.find((e) => e.youtubeId);
  if (ytEmbed && ytEmbed.youtubeId) {
    return {
      sourceType: 'youtube',
      videoId: ytEmbed.youtubeId,
      title,
      url: normalizedUrl,
      preferProxyStream: false,
      detectedProvider: 'YouTube',
      alternatives,
      subtitles: discoveredSubtitles,
      blockedTrackersCount: totalBlocked,
      blockedSampleHost: sampleBlockedHost,
      detectionSummary: `Sayfa içi YouTube oynatıcısı bulundu${blockedSuffix}`
    };
  }

  // Best clean inner player iframe fallback (strictly sandboxed against pop-ups!)
  const bestEmbed = uniqueEmbeds[0];
  const finalEmbedUrl = bestEmbed?.url || normalizedUrl;
  return {
    sourceType: 'shielded_embed',
    videoId: `ext:${finalEmbedUrl}`,
    title,
    url: normalizedUrl,
    preferProxyStream: false,
    detectedProvider: bestEmbed ? bestEmbed.label : detectedProvider,
    embedUrl: finalEmbedUrl,
    alternatives,
    subtitles: discoveredSubtitles,
    blockedTrackersCount: totalBlocked,
    blockedSampleHost: sampleBlockedHost,
    detectionSummary: bestEmbed
      ? `Gömülü oynatıcı bulundu (${bestEmbed.label}) · Pop-up kalkanı aktif${blockedSuffix}`
      : `Kalkanlı oynatıcı hazır (${pageHost})${blockedSuffix}`
  };
}

/**
 * Rewrites an HLS (.m3u8) manifest:
 * 1. Strips all SSAI / cue-out / uBlock Origin ad segments.
 * 2. Rewrites every remaining URI (segments, sub-playlists, EXT-X-KEY URI, EXT-X-MAP URI)
 *    to our signed `/api/media/stream-proxy` route so browser WebGL playback has zero CORS/Referer errors.
 */
export function rewriteAndSanitizeM3u8ForProxy(
  manifestText: string,
  baseUrl: string,
  referer?: string
): { rewrittenManifest: string; strippedCount: number } {
  const { cleanedManifest, strippedCount } = stripAdsFromM3u8Manifest(manifestText, baseUrl);
  const lines = cleanedManifest.split(/\r?\n/);
  const out: string[] = [];

  const signRelativeOrAbsolute = (rawUri: string): string => {
    try {
      const abs = new URL(rawUri, baseUrl).href;
      if (!abs.startsWith('http://') && !abs.startsWith('https://')) return rawUri;
      return createSignedProxyUrl(abs, referer || baseUrl);
    } catch {
      return rawUri;
    }
  };

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;

    if (trimmed.startsWith('#')) {
      // Rewrite URI="..." attributes inside #EXT-X-KEY, #EXT-X-MAP, #EXT-X-MEDIA
      if (/URI="([^"]+)"/i.test(trimmed)) {
        out.push(
          trimmed.replace(/URI="([^"]+)"/gi, (_full, innerUri) => {
            return `URI="${signRelativeOrAbsolute(innerUri)}"`;
          })
        );
      } else {
        out.push(trimmed);
      }
      continue;
    }

    // Media segment or variant playlist URI line
    out.push(signRelativeOrAbsolute(trimmed));
  }

  return {
    rewrittenManifest: out.join('\n'),
    strippedCount
  };
}
