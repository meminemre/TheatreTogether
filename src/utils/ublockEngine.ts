/**
 * Open-Source uBlock Origin / EasyList / Peter Lowe Filter Engine
 * Runs in both Browser (zero-GC, <0.1ms lookups) and Node.js (lightweight metadata sanitizer).
 * Strictly blocks video ads, VAST/VPAID ad servers, SSAI HLS ad segments, trackers, and pop-unders.
 */

export interface UBlockShieldSettings {
  enabled: boolean;
  blockPopups: boolean;
  preferAdFreeDirectStream: boolean;
  interactiveEmbedUnlocked: boolean;
}

export interface UBlockShieldSnapshot extends UBlockShieldSettings {
  blockedCount: number;
  blockedAds: number;
  blockedPopups: number;
  strippedHlsSegments: number;
  lastBlockedHost: string | null;
  activeEngineLabel: string;
  activeEngineMode: 'webgl_direct' | 'webgl_hls' | 'youtube_nocookie' | 'shielded_embed';
}

const STORAGE_KEY = 'theatretogether_ublock_shield_v1';

/**
 * Curated open-source uBlock Origin / EasyList / EasyPrivacy / Peter Lowe / TR-AdFilters
 * standard filter syntax rules (`||domain^`, `$popup`, path patterns).
 */
export const UBLOCK_ORIGIN_FILTER_RULES: readonly string[] = [
  // Core Video & Web Ad Networks (uBlock Origin + EasyList)
  '||doubleclick.net^',
  '||googlesyndication.com^',
  '||googleadservices.com^',
  '||adservice.google.com^',
  '||google-analytics.com^',
  '||googletagmanager.com^',
  '||imasdk.googleapis.com^',
  '||pagead2.googlesyndication.com^',
  '||tpc.googlesyndication.com^',
  '||youtube.com/api/stats/ads^',
  '||youtube.com/pagead/^',
  '||youtube.com/ptracking^',
  '||youtube.com/get_midroll_^',
  '||googlevideo.com/videoplayback?*oad=^',
  '||adnxs.com^',
  '||adsrvr.org^',
  '||amazon-adsystem.com^',
  '||criteo.com^',
  '||criteo.net^',
  '||outbrain.com^',
  '||taboola.com^',
  '||rubiconproject.com^',
  '||pubmatic.com^',
  '||openx.net^',
  '||casalemedia.com^',
  '||indexww.com^',
  '||smartadserver.com^',
  '||teads.tv^',
  '||spotxchange.com^',
  '||spotx.tv^',
  '||springserve.com^',
  '||freewheel.tv^',
  '||fwmrm.net^',
  '||innovid.com^',
  '||moatads.com^',
  '||doubleverify.com^',
  '||adsafeprotected.com^',
  '||scorecardresearch.com^',
  '||quantserve.com^',
  '||bidswitch.net^',
  '||33across.com^',
  '||yieldmo.com^',
  '||adform.net^',
  '||adroll.com^',
  '||sharethrough.com^',
  '||lijit.com^',
  '||sovrn.com^',
  '||triplelift.com^',
  '||media.net^',
  '||revcontent.com^',
  '||zedo.com^',
  '||undertone.com^',

  // Aggressive Movie / Series Streaming Pop-Under, Redirect & Overlay Networks (uBO Annoyances + TR Filters)
  '||popads.net^$popup',
  '||popcash.net^$popup',
  '||propellerads.com^$popup',
  '||propellerclick.com^$popup',
  '||onclickalgo.com^$popup',
  '||onclickmax.com^$popup',
  '||onclkds.com^$popup',
  '||adsterra.com^$popup',
  '||highrevenuegate.com^$popup',
  '||topcreativeformat.com^$popup',
  '||profitablegatecpm.com^$popup',
  '||effectivegatecpm.com^$popup',
  '||exoclick.com^$popup',
  '||exosrv.com^$popup',
  '||realsrv.com^$popup',
  '||juicyads.com^$popup',
  '||trafficjunky.net^$popup',
  '||trafficstars.com^$popup',
  '||clickadu.com^$popup',
  '||clickaine.com^$popup',
  '||hilltopads.net^$popup',
  '||ad-maven.com^$popup',
  '||admaven.com^$popup',
  '||mgid.com^',
  '||adskeeper.co.uk^',
  '||adskeeper.com^',
  '||adblade.com^',
  '||a-ads.com^',
  '||coinzilla.com^',
  '||monetag.com^$popup',
  '||alwingulla.com^$popup',
  '||acscdn.com^$popup',
  '||whos.amung.us^',
  '||histats.com^',
  '||mc.yandex.ru^',
  '||yandex.ru/ads^',
  '||reklamstore.com^',
  '||admatic.com.tr^',
  '||wordego.com^',
  '||virgul.com^',
  '||adhood.com^',
  '||medyanetads.com^',
  '||gemius.pl^',
  '||betsson^$popup',
  '||1xbet^$popup',
  '||mostbet^$popup',
  '||melbet^$popup',
  '||betconstruct^$popup',
  '||pushame.com^$popup',
  '||notifpush.com^$popup',
  '||izooto.com^$popup',
  '||onesignal.com^',
  '||tsyndicate.com^$popup',
  '||tsyndicate.net^$popup',
  '||syndication.realsrv.com^',
  '||bidgear.com^',
  '||galaksion.com^$popup',
  '||evadav.com^$popup',
  '||richpush.co^$popup',
  '||rollerads.com^$popup',
  '||pushground.com^$popup',
  '||adcash.com^$popup',
  '||ufpcdn.com^$popup',
  '||betteradsystem.com^$popup',
  '||a.magsrv.com^',
  '||magsrv.com^',
  '||dtscout.com^',
  '||crwdcntrl.net^',
  '||bluekai.com^',
  '||tapad.com^',
  '||hotjar.com^',
  '||clarity.ms^',
  '||facebook.net/en_US/fbevents.js^',
  '||connect.facebook.net^'
];

// Compiled lookup structures (built once at module load — O(1) per lookup)
const BLOCKED_DOMAINS = new Set<string>();
const BLOCKED_DOMAIN_PATH_RULES: Array<{ domain: string; pathPrefix: string }> = [];
const BLOCKED_KEYWORD_DOMAINS: string[] = [];

for (const rawRule of UBLOCK_ORIGIN_FILTER_RULES) {
  const rule = rawRule.trim().toLowerCase();
  if (!rule || rule.startsWith('!')) continue;
  const cleaned = rule.replace(/\$[a-z0-9,_-]+$/i, '');
  if (cleaned.startsWith('||')) {
    const body = cleaned.slice(2).replace(/\^$/, '');
    const slashIdx = body.indexOf('/');
    if (slashIdx !== -1) {
      BLOCKED_DOMAIN_PATH_RULES.push({
        domain: body.slice(0, slashIdx),
        pathPrefix: body.slice(slashIdx)
      });
    } else if (body.includes('.')) {
      BLOCKED_DOMAINS.add(body);
    } else if (body.length >= 4) {
      BLOCKED_KEYWORD_DOMAINS.push(body);
    }
  }
}

// Fast URL path / query ad signatures (VAST, VPAID, pre-roll, mid-roll, pop-under scripts)
const AD_URL_PATTERNS: readonly RegExp[] = [
  /\/(vast|vpaid|vmap|preroll|midroll|postroll|adtag|adserver|adsystem|popunder|clickunder|banner_ads?)\b/i,
  /[?&](ad_type|ad_tag|vast_url|vpaid|adunit|ad_domain|oad|ctier=l|popunder)=/i,
  /\/(ads|adverts?|reklam|bahis|casino|popup|popads)\//i,
  /\.(doubleclick|googlesyndication|popads|exoclick|adsterra|propellerads)\./i,
  /(preroll|midroll|reklam|ad_segment|adchunk|bumper_ad|ssai[-_]?ad|dai[-_]?ad).*\.(ts|m4s|mp4|aac|m3u8)/i
];

// Known safe primary video CDNs & embed hosts that must never be false-positive blocked
const SAFE_VIDEO_HOST_ALLOWLIST = new Set<string>([
  'youtube.com',
  'youtube-nocookie.com',
  'youtu.be',
  'vimeo.com',
  'player.vimeo.com',
  'dailymotion.com',
  'geo.dailymotion.com',
  'ok.ru',
  'vk.com',
  'vkvideo.ru',
  'my.mail.ru',
  'commondatastorage.googleapis.com',
  'pipedapi.kavin.rocks',
  'pipedapi.tokhmi.xyz',
  'pipedapi.adminforge.de',
  'pipedapi.darkness.services',
  'pipedapi.moomoo.me',
  'inv.nadeko.net',
  'invidious.nerdvpn.de',
  'yewtu.be',
  'vid.puffyan.us'
]);

function matchesDomainSet(hostname: string, set: Set<string>): boolean {
  let host = hostname.toLowerCase().replace(/^www\./, '');
  while (host) {
    if (set.has(host)) return true;
    const dot = host.indexOf('.');
    if (dot === -1) break;
    host = host.slice(dot + 1);
  }
  return false;
}

/**
 * Pure, stateless uBlock Origin URL check. Safe to call in both Browser and Node.js.
 */
export function matchUBlockFilter(rawUrl: string): {
  blocked: boolean;
  host: string;
  reason?: string;
} {
  if (!rawUrl || typeof rawUrl !== 'string') {
    return { blocked: false, host: '' };
  }

  let parsed: URL;
  try {
    parsed = new URL(rawUrl.startsWith('//') ? `https:${rawUrl}` : rawUrl);
  } catch {
    return { blocked: false, host: '' };
  }

  const host = parsed.hostname.toLowerCase();
  const fullPath = `${parsed.pathname}${parsed.search}`.toLowerCase();

  // Check explicit domain+path rules even for allowlisted hosts (e.g. youtube.com/pagead/)
  for (let i = 0; i < BLOCKED_DOMAIN_PATH_RULES.length; i++) {
    const rule = BLOCKED_DOMAIN_PATH_RULES[i];
    if (
      (host === rule.domain || host.endsWith(`.${rule.domain}`)) &&
      fullPath.includes(rule.pathPrefix)
    ) {
      return { blocked: true, host, reason: `uBO rule ||${rule.domain}${rule.pathPrefix}` };
    }
  }

  // Never false-positive block core safe video hosts
  if (matchesDomainSet(host, SAFE_VIDEO_HOST_ALLOWLIST)) {
    return { blocked: false, host };
  }

  // Exact/subdomain match against compiled uBlock Origin + EasyList domains
  if (matchesDomainSet(host, BLOCKED_DOMAINS)) {
    return { blocked: true, host, reason: `uBO domain ||${host}^` };
  }

  // Keyword domain match (e.g., gambling/bet pop-under domains)
  for (let i = 0; i < BLOCKED_KEYWORD_DOMAINS.length; i++) {
    if (host.includes(BLOCKED_KEYWORD_DOMAINS[i])) {
      return { blocked: true, host, reason: `uBO popup domain *${BLOCKED_KEYWORD_DOMAINS[i]}*` };
    }
  }

  // VAST / VPAID / pre-roll / ad-segment URL pattern matching
  for (let i = 0; i < AD_URL_PATTERNS.length; i++) {
    if (AD_URL_PATTERNS[i].test(rawUrl)) {
      return { blocked: true, host, reason: 'uBO video ad pattern' };
    }
  }

  return { blocked: false, host };
}

/**
 * Strips SSAI / stitched video ad pods and ad-domain segments from an HLS (.m3u8) playlist.
 * Handles:
 * - #EXT-X-DATERANGE SCTE-35 / interstitial ad blocks
 * - #EXT-X-CUE-OUT ... #EXT-X-CUE-IN ad insertion blocks
 * - #EXT-X-DISCONTINUITY blocks whose segment URLs match uBlock Origin ad filters
 * - Individual ad-domain or ad-named .ts / .m4s segments
 */
export function stripAdsFromM3u8Manifest(
  manifestText: string,
  baseUrl: string
): { cleanedManifest: string; strippedCount: number; blockedHosts: string[] } {
  if (!manifestText || !manifestText.includes('#EXTM3U')) {
    return { cleanedManifest: manifestText, strippedCount: 0, blockedHosts: [] };
  }

  const lines = manifestText.split(/\r?\n/);
  const output: string[] = [];
  const blockedHosts: string[] = [];
  let strippedCount = 0;
  let insideCueOutAd = false;
  let pendingExtinfLine: string | null = null;
  let pendingByterangeLine: string | null = null;

  const resolveSegmentUrl = (line: string): string => {
    try {
      return new URL(line, baseUrl).href;
    } catch {
      return line;
    }
  };

  for (let i = 0; i < lines.length; i++) {
    const rawLine = lines[i];
    const line = rawLine.trim();

    if (!line) continue;

    // 1. Detect SCTE-35 / Cue-Out Ad Pod boundaries
    if (/^#EXT-X-CUE-OUT\b/i.test(line) || /^#EXT-X-OATCLS-SCTE35\b/i.test(line)) {
      insideCueOutAd = true;
      strippedCount++;
      pendingExtinfLine = null;
      pendingByterangeLine = null;
      continue;
    }

    if (/^#EXT-X-CUE-IN\b/i.test(line)) {
      insideCueOutAd = false;
      continue;
    }

    if (insideCueOutAd) {
      if (!line.startsWith('#')) {
        strippedCount++;
      }
      continue;
    }

    // 2. Strip Apple/SSAI interstitial ad DateRange tags
    if (
      /^#EXT-X-DATERANGE:/i.test(line) &&
      /(com\.apple\.hls\.interstitial|SCTE35-OUT|X-AD-|AD-BREAK|PREROLL|MIDROLL)/i.test(line)
    ) {
      strippedCount++;
      continue;
    }

    // 3. Buffer EXTINF / BYTERANGE so if the immediately following segment URL is an ad, both are removed cleanly
    if (line.startsWith('#EXTINF:')) {
      pendingExtinfLine = rawLine;
      continue;
    }

    if (line.startsWith('#EXT-X-BYTERANGE:')) {
      pendingByterangeLine = rawLine;
      continue;
    }

    // 4. Check segment/variant URI lines against uBlock Origin rules
    if (!line.startsWith('#')) {
      const resolvedUrl = resolveSegmentUrl(line);
      const match = matchUBlockFilter(resolvedUrl);
      if (match.blocked) {
        strippedCount++;
        if (match.host) blockedHosts.push(match.host);
        pendingExtinfLine = null;
        pendingByterangeLine = null;
        // Also remove immediately preceding orphan #EXT-X-DISCONTINUITY if it only introduced this ad
        if (output.length > 0 && output[output.length - 1].trim() === '#EXT-X-DISCONTINUITY') {
          output.pop();
        }
        continue;
      }

      if (pendingExtinfLine !== null) {
        output.push(pendingExtinfLine);
        pendingExtinfLine = null;
      }
      if (pendingByterangeLine !== null) {
        output.push(pendingByterangeLine);
        pendingByterangeLine = null;
      }
      output.push(rawLine);
      continue;
    }

    // Flush any pending tags before other HLS directives
    if (pendingExtinfLine !== null) {
      output.push(pendingExtinfLine);
      pendingExtinfLine = null;
    }
    if (pendingByterangeLine !== null) {
      output.push(pendingByterangeLine);
      pendingByterangeLine = null;
    }
    output.push(rawLine);
  }

  return {
    cleanedManifest: output.join('\n'),
    strippedCount,
    blockedHosts
  };
}

/**
 * Reactive Browser-Side uBlock Origin Shield State Controller.
 * Persists user toggles in localStorage and broadcasts live blocked telemetry to the [U] Media Menu.
 */
class UBlockShieldController {
  private listeners = new Set<() => void>();
  private state: UBlockShieldSnapshot = {
    enabled: true,
    blockPopups: true,
    preferAdFreeDirectStream: true,
    interactiveEmbedUnlocked: false,
    blockedCount: 0,
    blockedAds: 0,
    blockedPopups: 0,
    strippedHlsSegments: 0,
    lastBlockedHost: null,
    activeEngineLabel: 'WebGL Doğrudan Akış',
    activeEngineMode: 'webgl_direct'
  };

  constructor() {
    this.loadPersistedSettings();
  }

  private loadPersistedSettings() {
    if (typeof window === 'undefined' || !window.localStorage) return;
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (typeof parsed.enabled === 'boolean') this.state.enabled = parsed.enabled;
      if (typeof parsed.blockPopups === 'boolean') this.state.blockPopups = parsed.blockPopups;
      if (typeof parsed.preferAdFreeDirectStream === 'boolean') {
        this.state.preferAdFreeDirectStream = parsed.preferAdFreeDirectStream;
      }
    } catch {
      // Ignore malformed storage
    }
  }

  private persistSettings() {
    if (typeof window === 'undefined' || !window.localStorage) return;
    try {
      const payload: Partial<UBlockShieldSettings> = {
        enabled: this.state.enabled,
        blockPopups: this.state.blockPopups,
        preferAdFreeDirectStream: this.state.preferAdFreeDirectStream
      };
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore quota errors
    }
  }

  private emit() {
    this.listeners.forEach((fn) => fn());
  }

  public getState(): UBlockShieldSnapshot {
    return this.state;
  }

  public subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public updateSettings(updates: Partial<UBlockShieldSettings>) {
    this.state = {
      ...this.state,
      ...updates
    };
    this.persistSettings();
    this.emit();
  }

  public setActiveEngine(
    mode: UBlockShieldSnapshot['activeEngineMode'],
    label: string
  ) {
    if (this.state.activeEngineMode === mode && this.state.activeEngineLabel === label) {
      return;
    }
    this.state = {
      ...this.state,
      activeEngineMode: mode,
      activeEngineLabel: label
    };
    this.emit();
  }

  public recordBlock(
    kind: 'ad' | 'popup' | 'hls_segment',
    count: number = 1,
    host?: string
  ) {
    if (count <= 0) return;
    this.state = {
      ...this.state,
      blockedCount: this.state.blockedCount + count,
      blockedAds: this.state.blockedAds + (kind === 'ad' ? count : 0),
      blockedPopups: this.state.blockedPopups + (kind === 'popup' ? count : 0),
      strippedHlsSegments:
        this.state.strippedHlsSegments + (kind === 'hls_segment' ? count : 0),
      lastBlockedHost: host || this.state.lastBlockedHost
    };
    this.emit();
  }

  public checkUrl(url: string): boolean {
    if (!this.state.enabled) return false;
    const result = matchUBlockFilter(url);
    if (result.blocked) {
      this.recordBlock('ad', 1, result.host);
      return true;
    }
    return false;
  }
}

export const ublockShield = new UBlockShieldController();

let popupGuardInstalled = false;

/**
 * Installs a lightweight browser-side popup guard that intercepts ad pop-unders / redirects
 * when the uBlock Pop-up Shield is enabled, while allowing legitimate app navigation.
 */
export function installBrowserPopupGuard(): () => void {
  if (typeof window === 'undefined' || popupGuardInstalled) {
    return () => {};
  }
  popupGuardInstalled = true;
  const originalOpen = window.open.bind(window);

  window.open = ((url?: string | URL, target?: string, features?: string) => {
    const st = ublockShield.getState();
    const urlStr = url ? String(url) : '';
    if (st.enabled && st.blockPopups) {
      // Allow Firebase / Google OAuth popup flows; block ad pop-ups and unknown external pop-unders
      const isAuthPopup =
        urlStr.includes('accounts.google.com') ||
        urlStr.includes('firebaseapp.com/__/auth');
      if (!isAuthPopup) {
        let host = 'popup';
        try {
          if (urlStr) host = new URL(urlStr, window.location.origin).hostname;
        } catch {}
        ublockShield.recordBlock('popup', 1, host);
        return null;
      }
    }
    return originalOpen(url, target, features);
  }) as typeof window.open;

  return () => {
    window.open = originalOpen;
    popupGuardInstalled = false;
  };
}
