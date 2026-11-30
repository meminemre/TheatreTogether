import express from 'express';
import http from 'http';
import { Server, type Socket } from 'socket.io';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { Readable } from 'stream';
import {
  createShuffledOkeyDeck,
  decodeOkeyTile,
  analyzeRackHand,
  checkTileLayOffOrOkeySwap,
  isTilePlayableOnTableMelds,
  computeRoundScores,
  sortRackTiles
} from './src/utils/okey101Engine';
import {
  discoverSeriesMedia,
  rewriteAndSanitizeM3u8ForProxy,
  safeFetchWithRedirects,
  verifySignedProxyToken,
  type SeriesDiscoveryResult
} from './src/utils/seriesExtractor';
import type {
  OkeyTableState,
  OkeySeatState,
  OkeyTableMeld,
  OkeySoundType,
  AvatarConfig,
  MediaSourceType,
  MediaAlternativeSource,
  MediaSubtitleTrack
} from './src/types/cinema';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const isDevCommand = process.env.npm_lifecycle_event === 'dev';
const hasBuiltDist = fs.existsSync(path.resolve(__dirname, 'dist', 'index.html'));
const isProd = !isDevCommand && (process.env.NODE_ENV === 'production' || hasBuiltDist);
const PORT = Number(process.env.PORT) || 3000;

function sanitizeAvatarConfig(raw: any, fallbackColor: string): AvatarConfig {
  if (!raw || typeof raw !== 'object') {
    return {
      characterType: 'custom',
      gender: 'male',
      presetId: undefined,
      archetype: 'street_hoodie',
      outfitStyle: '#f4f4f6',
      skinTone: '#fcd34d',
      skinColor: '#fcd34d',
      outfitColor: fallbackColor,
      accentColor: '#f4f4f6',
      hairStyle: 'textured_quiff',
      hairColor: '#1e293b',
      headwear: 'none',
      eyewear: 'retro_3d_glasses',
      backBling: 'none',
      expression: 'retro_3d_glasses'
    };
  }
  return {
    characterType: raw.characterType === 'preset' ? 'preset' : 'custom',
    gender: raw.gender === 'female' ? 'female' : 'male',
    presetId: raw.presetId ? (String(raw.presetId).slice(0, 24) as any) : undefined,
    archetype: String(raw.archetype || 'street_hoodie').slice(0, 24) as any,
    outfitStyle: String(raw.outfitStyle || raw.accentColor || '#f4f4f6').slice(0, 24),
    skinTone: String(raw.skinTone || raw.skinColor || '#fcd34d').slice(0, 12),
    skinColor: String(raw.skinColor || raw.skinTone || '#fcd34d').slice(0, 12),
    outfitColor: String(raw.outfitColor || fallbackColor).slice(0, 12),
    accentColor: String(raw.accentColor || raw.outfitStyle || '#f4f4f6').slice(0, 12),
    hairStyle: String(raw.hairStyle || 'textured_quiff').slice(0, 24) as any,
    hairColor: String(raw.hairColor || '#1e293b').slice(0, 12),
    headwear: String(raw.headwear || 'none').slice(0, 24) as any,
    eyewear: String(raw.eyewear || raw.expression || 'none').slice(0, 24) as any,
    backBling: String(raw.backBling || 'none').slice(0, 24) as any,
    expression: String(raw.expression || raw.eyewear || 'happy').slice(0, 24)
  };
}

type UserRole = 'admin' | 'moderator' | 'user';
type AuthAccessMode = 'open_access' | 'strict_whitelist';
type QueueControlMode = 'public' | 'staff_only';
type CinemaLightingMode = 'auto' | 'cinema_dim' | 'concert_mode' | 'maintenance';

interface ServerSettings {
  authMode: AuthAccessMode;
  queueControlMode: QueueControlMode;
  whitelistedIdentifiers: string[];
  lightingMode?: CinemaLightingMode;
}

interface UserAccountRecord {
  uid: string;
  username: string;
  email: string;
  password: string;
  role: UserRole;
  color: string;
  createdAt: number;
}

interface PlayerState {
  id: string;
  uid: string;
  username: string;
  color: string;
  role: UserRole;
  universityDomain: string;
  isMutedChat: boolean;
  isMutedVoice: boolean;
  isSelfMuted?: boolean;
  isBanned: boolean;
  avatarConfig?: any;
  position: [number, number, number];
  rotation: number;
  isWalking?: boolean;
  isSitting: boolean;
  isBed?: boolean;
  seatId?: string;
  activeEmote?: string | null;
  zone: 'Lobby' | 'Corridor' | 'Theater';
  lastActionTime: number;
}

interface ScheduledBreakState {
  id: string;
  mode: 'video_timestamp' | 'clock_time' | 'immediate';
  targetVideoSeconds?: number;
  targetClockTime?: string; // "HH:MM"
  durationMinutes: number;
  reason: string;
  scheduledBy: string;
  isActive: boolean;
  breakStartedAt?: number;
  breakEndsAt?: number;
}

interface CinemaState {
  videoId: string;
  title: string;
  url: string;
  sourceType?: MediaSourceType;
  resolvedStreamUrl?: string;
  proxyStreamUrl?: string;
  preferProxyStream?: boolean;
  detectedProvider?: string;
  embedUrl?: string;
  alternatives?: MediaAlternativeSource[];
  subtitles?: MediaSubtitleTrack[];
  detectionSummary?: string;
  duration: number;
  playing: boolean;
  isPaused: boolean;
  currentTime: number;
  pausedAtElapsed: number;
  startedAt: number;
  serverTime?: number;
  requestedBy: string;
  requestedByColor: string;
  scheduledBreak?: ScheduledBreakState | null;
}

interface ChatMessage {
  id: string;
  senderId: string;
  username: string;
  color: string;
  role?: UserRole;
  text: string;
  timestamp: number;
}

interface QueueItem {
  id: string;
  videoId: string;
  title: string;
  url: string;
  sourceType?: MediaSourceType;
  resolvedStreamUrl?: string;
  proxyStreamUrl?: string;
  preferProxyStream?: boolean;
  detectedProvider?: string;
  embedUrl?: string;
  alternatives?: MediaAlternativeSource[];
  subtitles?: MediaSubtitleTrack[];
  detectionSummary?: string;
  duration?: number;
  addedBy: string;
  addedByColor: string;
}

interface AuditLogItem {
  id: string;
  actorUid: string;
  actorUsername: string;
  actorRole: UserRole;
  actionType:
    | 'join'
    | 'leave'
    | 'mute_chat'
    | 'mute_voice'
    | 'kick_ban'
    | 'role_change'
    | 'media_control'
    | 'scheduled_break'
    | 'settings_change'
    | 'lighting_change'
    | 'ban'
    | 'unban'
    | 'password_change';
  targetUsername: string;
  details: string;
  timestamp: number;
}

interface RegisteredUserRecord {
  uid: string;
  username: string;
  emailDomain: string;
  role: UserRole;
  color: string;
  isMutedChat: boolean;
  isMutedVoice: boolean;
  isBanned: boolean;
  ip?: string;
  lastSeenAt: number;
}

interface BannedRecord {
  id: string;
  uid?: string;
  ip?: string;
  username: string;
  reason: string;
  bannedBy: string;
  bannedByUid: string;
  bannedAt: number;
}

const KNOWN_DURATIONS: Record<string, number> = {
  'aqz-KE-bpKQ': 596,
  'qIcTM8WXFjk': 254,
  'cWGEvYd8y_c': 567,
  'R6MlUcmOul8': 734,
  'eRsGyueVLvQ': 888,
  '93tK31YpZfU': 461
};

const BOOTSTRAPPED_ADMIN_EMAIL = (process.env.ADMIN_EMAIL || 'admin@example.com')
  .trim()
  .toLowerCase();

async function startServer() {
  const app = express();
  const allowedOrigin = process.env.CORS_ORIGIN
    ? process.env.CORS_ORIGIN.includes(',')
      ? process.env.CORS_ORIGIN.split(',').map((o) => o.trim())
      : process.env.CORS_ORIGIN.trim()
    : '*';

  app.use((req, res, next) => {
    const requestOrigin = req.headers.origin;
    if (allowedOrigin === '*') {
      res.setHeader('Access-Control-Allow-Origin', '*');
    } else if (Array.isArray(allowedOrigin)) {
      if (requestOrigin && allowedOrigin.includes(requestOrigin)) {
        res.setHeader('Access-Control-Allow-Origin', requestOrigin);
      } else if (allowedOrigin[0]) {
        res.setHeader('Access-Control-Allow-Origin', allowedOrigin[0]);
      }
    } else {
      res.setHeader('Access-Control-Allow-Origin', allowedOrigin);
    }
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  app.use(express.json());
  const server = http.createServer(app);

  const io = new Server(server, {
    cors: {
      origin: allowedOrigin,
      methods: ['GET', 'POST']
    }
  });

  const players = new Map<string, PlayerState>();
  const registeredUsers = new Map<string, RegisteredUserRecord>();
  const userAccounts = new Map<string, UserAccountRecord>(); // key: lowercase username
  const auditLogs: AuditLogItem[] = [];

  // Global Server Configuration (Auth Mode, Queue Control Mode & Cinema Lighting)
  let serverSettings: ServerSettings = {
    authMode: 'open_access',
    queueControlMode: 'public',
    whitelistedIdentifiers: ['admin', BOOTSTRAPPED_ADMIN_EMAIL],
    lightingMode: 'auto'
  };

  // Shared Auditorium Booth & Lighting State (Synchronized across all clients in the room)
  let sharedBoothState: {
    lightingOverride: 'auto' | 'dim' | 'intermission' | 'bright';
    ltcgiIntensity: number;
    doorsMode: 'auto' | 'locked_open';
    autoPlayNext: boolean;
  } = {
    lightingOverride: 'auto',
    ltcgiIntensity: 0.85,
    doorsMode: 'auto',
    autoPlayNext: true
  };

  // ===========================================================================
  // AUTHORITATIVE TURKISH OKEY 101 (YÜZBİR OKEY) TABLE STATE & AI BOT ENGINE
  // ===========================================================================
  const OKEY_BOT_PROFILES = [
    { name: 'Bot Ahmet', color: '#38bdf8', presetId: 'steve' },
    { name: 'Bot Zeynep', color: '#f43f5e', presetId: 'alex' },
    { name: 'Bot Can', color: '#10b981', presetId: 'noob' },
    { name: 'Bot Elif', color: '#a855f7', presetId: 'cyber' }
  ];

  let okeyDeck: number[] = [];
  let okeyBotTimer: ReturnType<typeof setTimeout> | null = null;

  function makeEmptyOkeySeat(idx: number): OkeySeatState {
    return {
      seatIndex: idx,
      playerId: null,
      username: null,
      color: '#10b981',
      isBot: false,
      rackTileIds: [],
      discards: [],
      hasOpened: false,
      openMode: 'none',
      openedPoints: 0,
      penaltyScore: 0,
      totalScore: 0
    };
  }

  function createEmptyOkeySeats(): [OkeySeatState, OkeySeatState, OkeySeatState, OkeySeatState] {
    return [
      makeEmptyOkeySeat(0),
      makeEmptyOkeySeat(1),
      makeEmptyOkeySeat(2),
      makeEmptyOkeySeat(3)
    ];
  }

  let okeyTableState: OkeyTableState = {
    status: 'waiting',
    roundNumber: 0,
    dealerSeat: 0,
    indicatorTileId: 0,
    deckCount: 0,
    currentTurnSeat: 0,
    turnPhase: 'waiting',
    lastDiscardTileId: null,
    lastDiscardSeat: null,
    mustUseTakenTileId: null,
    seats: createEmptyOkeySeats(),
    tableMelds: [],
    lastActionText: 'Okey 101 Masası hazır — Oturmak için sandalyeye yaklaşıp [E] tuşuna basın.',
    lastRoundResult: null,
    updatedAt: Date.now()
  };

  function emitOkeyState(soundType?: OkeySoundType) {
    okeyTableState.updatedAt = Date.now();
    io.emit('okey:state_updated', okeyTableState);
    if (soundType) {
      io.emit('okey:sound', { type: soundType });
    }
  }

  function clearBotsIfNoHumansSeated() {
    const hasHuman = okeyTableState.seats.some((s) => s.playerId && !s.isBot);
    if (!hasHuman) {
      if (okeyBotTimer) {
        clearTimeout(okeyBotTimer);
        okeyBotTimer = null;
      }
      okeyTableState = {
        status: 'waiting',
        roundNumber: 0,
        dealerSeat: 0,
        indicatorTileId: 0,
        deckCount: 0,
        currentTurnSeat: 0,
        turnPhase: 'waiting',
        lastDiscardTileId: null,
        lastDiscardSeat: null,
        mustUseTakenTileId: null,
        seats: createEmptyOkeySeats(),
        tableMelds: [],
        lastActionText: 'Okey 101 Masası hazır — Oturmak için sandalyeye yaklaşıp [E] tuşuna basın.',
        lastRoundResult: null,
        updatedAt: Date.now()
      };
    }
  }

  function startNewOkeyRound(starterSeatIdx?: number) {
    if (okeyBotTimer) {
      clearTimeout(okeyBotTimer);
      okeyBotTimer = null;
    }

    const allSeated = okeyTableState.seats.every((s) => Boolean(s.playerId));
    if (!allSeated) return;

    const { deck: fullDeck, indicatorTileId } = createShuffledOkeyDeck();

    const startSeat =
      typeof starterSeatIdx === 'number'
        ? starterSeatIdx % 4
        : okeyTableState.roundNumber % 4;

    // Deal 22 tiles to starter, 21 tiles to the other 3 seats
    for (let s = 0; s < 4; s++) {
      const count = s === startSeat ? 22 : 21;
      const hand = fullDeck.splice(0, count);
      const seat = okeyTableState.seats[s];
      seat.rackTileIds = sortRackTiles(hand, indicatorTileId, 'series');
      seat.discards = [];
      seat.hasOpened = false;
      seat.openMode = 'none';
      seat.openedPoints = 0;
      seat.penaltyScore = 0;
      seat.openedThisTurn = false;
    }

    okeyDeck = fullDeck;
    okeyTableState.status = 'playing';
    okeyTableState.roundNumber += 1;
    okeyTableState.dealerSeat = (startSeat + 3) % 4;
    okeyTableState.indicatorTileId = indicatorTileId;
    okeyTableState.deckCount = okeyDeck.length;
    okeyTableState.currentTurnSeat = startSeat;
    okeyTableState.turnPhase = 'need_discard';
    okeyTableState.lastDiscardTileId = null;
    okeyTableState.lastDiscardSeat = null;
    okeyTableState.mustUseTakenTileId = null;
    okeyTableState.tableMelds = [];
    okeyTableState.lastRoundResult = null;
    okeyTableState.lastActionText = `El #${okeyTableState.roundNumber} başladı! ${
      okeyTableState.seats[startSeat].username || 'Oyuncu'
    } 22 taşla başlıyor (Taş atacak).`;

    emitOkeyState('shuffle_rattle');
    scheduleBotTurnIfNeeded();
  }

  function finishOkeyRound(
    winnerSeatIndex: number | null,
    finishType: 'normal' | 'elden' | 'okey_discard' | 'deck_empty',
    winningTileId: number | null = null
  ) {
    if (okeyBotTimer) {
      clearTimeout(okeyBotTimer);
      okeyBotTimer = null;
    }

    const effectiveWinner = winnerSeatIndex ?? 0;
    const deltas = computeRoundScores(okeyTableState, effectiveWinner, finishType);

    for (let s = 0; s < 4; s++) {
      okeyTableState.seats[s].totalScore += deltas[s];
    }

    const winnerName =
      winnerSeatIndex !== null
        ? okeyTableState.seats[winnerSeatIndex]?.username || 'Oyuncu'
        : 'Berabere';

    const reasonMap: Record<typeof finishType, string> = {
      normal: `${winnerName} elini bitirdi!`,
      elden: `${winnerName} ELDEN BİTTİ! (Rakiplere 2x ceza)`,
      okey_discard: `${winnerName} OKEY ATARAK BİTTİ! (Rakiplere 2x ceza)`,
      deck_empty: 'Ortadaki taşlar bitti! El tamamlandı.'
    };

    okeyTableState.status = 'round_over';
    okeyTableState.turnPhase = 'round_over';
    okeyTableState.lastRoundResult = {
      winnerSeat: effectiveWinner,
      winnerUsername: winnerName,
      finishType,
      winningTileId,
      scoreDeltas: deltas,
      summaryText: reasonMap[finishType]
    };
    okeyTableState.lastActionText = reasonMap[finishType];

    emitOkeyState('meld_open');
  }

  function performSeatOpenMelds(seatIndex: number, mode: 'series' | 'pairs'): boolean {
    const seat = okeyTableState.seats[seatIndex];
    if (!seat || okeyTableState.status !== 'playing') return false;
    if (okeyTableState.currentTurnSeat !== seatIndex || okeyTableState.turnPhase !== 'need_discard') {
      return false;
    }

    const analysis = analyzeRackHand(seat.rackTileIds, okeyTableState.indicatorTileId);

    if (mode === 'series') {
      if (seat.openMode === 'pairs') return false;
      const minRequired = seat.hasOpened ? 1 : 101;
      if (analysis.seriesMelds.length === 0) return false;
      if (!seat.hasOpened && analysis.seriesTotalPoints < minRequired) return false;

      const meldedIds = new Set<number>();
      analysis.seriesMelds.forEach((m) => m.orderedTileIds.forEach((id) => meldedIds.add(id)));

      // Never allow opening all remaining tiles leaving 0 tiles to discard (must keep at least 1 tile to discard)
      if (seat.rackTileIds.length - meldedIds.size < 1) {
        if (analysis.seriesMelds.length <= 1) return false;
      }

      const wasUnopened = !seat.hasOpened;
      const newMelds: OkeyTableMeld[] = analysis.seriesMelds.map((m, idx) => ({
        id: `meld-${Date.now()}-${seatIndex}-${idx}`,
        ownerSeat: seatIndex,
        type: m.type || 'run',
        tileIds: m.orderedTileIds,
        points: m.points
      }));

      okeyTableState.tableMelds.push(...newMelds);
      seat.rackTileIds = seat.rackTileIds.filter((id) => !meldedIds.has(id));
      seat.hasOpened = true;
      seat.openMode = 'series';
      seat.openedPoints += analysis.seriesTotalPoints;
      if (wasUnopened) seat.openedThisTurn = true;

      if (
        okeyTableState.mustUseTakenTileId !== null &&
        meldedIds.has(okeyTableState.mustUseTakenTileId)
      ) {
        okeyTableState.mustUseTakenTileId = null;
      }

      okeyTableState.lastActionText = wasUnopened
        ? `${seat.username} ${analysis.seriesTotalPoints} sayı ile seri el açtı!`
        : `${seat.username} masaya yeni per açtı (+${analysis.seriesTotalPoints} sayı).`;

      emitOkeyState('meld_open');
      return true;
    } else {
      // Pairs mode
      if (seat.openMode === 'series') return false;
      if (!seat.hasOpened && analysis.pairCount < 5) return false;
      if (analysis.pairMelds.length === 0) return false;

      const meldedIds = new Set<number>();
      analysis.pairMelds.forEach((pair) => pair.orderedTileIds.forEach((id) => meldedIds.add(id)));
      if (seat.rackTileIds.length - meldedIds.size < 1) return false;

      const wasUnopened = !seat.hasOpened;
      const newMelds: OkeyTableMeld[] = analysis.pairMelds.map((pair, idx) => ({
        id: `pair-${Date.now()}-${seatIndex}-${idx}`,
        ownerSeat: seatIndex,
        type: 'pair',
        tileIds: pair.orderedTileIds,
        points: pair.points
      }));

      okeyTableState.tableMelds.push(...newMelds);
      seat.rackTileIds = seat.rackTileIds.filter((id) => !meldedIds.has(id));
      seat.hasOpened = true;
      seat.openMode = 'pairs';
      seat.openedPoints += analysis.pairCount;
      if (wasUnopened) seat.openedThisTurn = true;

      if (
        okeyTableState.mustUseTakenTileId !== null &&
        meldedIds.has(okeyTableState.mustUseTakenTileId)
      ) {
        okeyTableState.mustUseTakenTileId = null;
      }

      okeyTableState.lastActionText = `${seat.username} ${analysis.pairCount} çift ile el açtı!`;
      emitOkeyState('meld_open');
      return true;
    }
  }

  function performSeatDiscard(seatIndex: number, tileId: number, wasEldenTurn: boolean = false): boolean {
    const seat = okeyTableState.seats[seatIndex];
    if (!seat || okeyTableState.status !== 'playing') return false;
    if (okeyTableState.currentTurnSeat !== seatIndex || okeyTableState.turnPhase !== 'need_discard') {
      return false;
    }

    const idxInRack = seat.rackTileIds.indexOf(tileId);
    if (idxInRack === -1) return false;

    // If player took from discard (Yandan Aldı) and didn't use that tile in a meld:
    if (okeyTableState.mustUseTakenTileId !== null) {
      seat.penaltyScore += 101;
      okeyTableState.mustUseTakenTileId = null;
    }

    // Remove tile from rack and push to seat's discard pile
    seat.rackTileIds.splice(idxInRack, 1);
    seat.discards.push(tileId);
    okeyTableState.lastDiscardTileId = tileId;
    okeyTableState.lastDiscardSeat = seatIndex;

    const decoded = decodeOkeyTile(tileId, okeyTableState.indicatorTileId);

    // Check if player just emptied their rack (WON THE ROUND!)
    if (seat.rackTileIds.length === 0) {
      const finishType = decoded.isRealOkey
        ? 'okey_discard'
        : wasEldenTurn || seat.openedThisTurn
        ? 'elden'
        : 'normal';
      emitOkeyState('discard_slap');
      finishOkeyRound(seatIndex, finishType, tileId);
      return true;
    }

    seat.openedThisTurn = false;

    // Check İşlek Taş penalty (+101 penalty if discarded tile fits an existing table meld or is Real Okey)
    let penaltyNote = '';
    if (decoded.isRealOkey) {
      seat.penaltyScore += 101;
      penaltyNote = ' (Okey attığı için +101 ceza!)';
    } else if (
      okeyTableState.tableMelds.length > 0 &&
      isTilePlayableOnTableMelds(tileId, okeyTableState.tableMelds, okeyTableState.indicatorTileId)
    ) {
      seat.penaltyScore += 101;
      penaltyNote = ' (İşlek taş attığı için +101 ceza!)';
    }

    // Check if deck is empty
    if (okeyDeck.length === 0) {
      emitOkeyState('discard_slap');
      finishOkeyRound(null, 'deck_empty');
      return true;
    }

    // Advance turn counter-clockwise: 0 -> 1 -> 2 -> 3 -> 0
    const nextSeat = (seatIndex + 1) % 4;
    okeyTableState.currentTurnSeat = nextSeat;
    okeyTableState.turnPhase = 'need_draw';
    okeyTableState.lastActionText = `${seat.username} taş attı${penaltyNote}. Sıra: ${
      okeyTableState.seats[nextSeat].username || `Koltuk ${nextSeat + 1}`
    }`;

    emitOkeyState('discard_slap');
    scheduleBotTurnIfNeeded();
    return true;
  }

  function scheduleBotTurnIfNeeded() {
    if (okeyBotTimer) {
      clearTimeout(okeyBotTimer);
      okeyBotTimer = null;
    }
    if (okeyTableState.status !== 'playing') return;

    const currentSeat = okeyTableState.seats[okeyTableState.currentTurnSeat];
    if (!currentSeat || !currentSeat.isBot) return;

    okeyBotTimer = setTimeout(() => {
      if (okeyTableState.status !== 'playing') return;
      const seatIdx = okeyTableState.currentTurnSeat;
      const botSeat = okeyTableState.seats[seatIdx];
      if (!botSeat || !botSeat.isBot) return;

      // Step 1: If bot needs to draw, draw from deck
      if (okeyTableState.turnPhase === 'need_draw') {
        if (okeyDeck.length === 0) {
          finishOkeyRound(null, 'deck_empty');
          return;
        }
        const drawnTile = okeyDeck.shift()!;
        botSeat.rackTileIds.push(drawnTile);
        okeyTableState.deckCount = okeyDeck.length;
        okeyTableState.turnPhase = 'need_discard';
        okeyTableState.lastActionText = `${botSeat.username} ortadan taş çekti.`;
        emitOkeyState('draw_clack');

        // Schedule Step 2 (Open melds & discard) after short human-like pause
        scheduleBotTurnIfNeeded();
        return;
      }

      // Step 2: Bot is in 'need_discard' phase
      const hadOpenedBefore = botSeat.hasOpened;
      const analysis = analyzeRackHand(botSeat.rackTileIds, okeyTableState.indicatorTileId);

      if (!botSeat.hasOpened) {
        if (analysis.canOpenSeries) {
          performSeatOpenMelds(seatIdx, 'series');
        } else if (analysis.canOpenPairs) {
          performSeatOpenMelds(seatIdx, 'pairs');
        }
      } else if (botSeat.openMode === 'series' && analysis.seriesMelds.length > 0) {
        performSeatOpenMelds(seatIdx, 'series');
      }

      // If bot has opened in series mode, try laying off tiles onto table melds (keeping at least 1 tile to discard)
      if (botSeat.hasOpened && botSeat.openMode === 'series' && botSeat.rackTileIds.length > 1) {
        for (const tId of [...botSeat.rackTileIds]) {
          if (botSeat.rackTileIds.length <= 1) break;
          for (const meld of okeyTableState.tableMelds) {
            const res = checkTileLayOffOrOkeySwap(tId, meld, okeyTableState.indicatorTileId);
            if (res.canLayOff && res.newTileIds) {
              meld.tileIds = res.newTileIds;
              if (res.newPoints) meld.points = res.newPoints;
              const idx = botSeat.rackTileIds.indexOf(tId);
              if (idx !== -1) botSeat.rackTileIds.splice(idx, 1);
              if (res.swappedOkeyTileId !== undefined) {
                botSeat.rackTileIds.push(res.swappedOkeyTileId);
              }
              break;
            }
          }
        }
      }

      // Pick best tile to discard (prefer unmelded, non-Okey, non-playable tile)
      const postAnalysis = analyzeRackHand(botSeat.rackTileIds, okeyTableState.indicatorTileId);
      const candidates =
        postAnalysis.unmeldedSeriesTileIds.length > 0
          ? postAnalysis.unmeldedSeriesTileIds
          : botSeat.rackTileIds;

      // Sort candidates so non-okey, non-playable tiles come first
      const sortedCandidates = [...candidates].sort((a, b) => {
        const da = decodeOkeyTile(a, okeyTableState.indicatorTileId);
        const db = decodeOkeyTile(b, okeyTableState.indicatorTileId);
        if (da.isRealOkey !== db.isRealOkey) return da.isRealOkey ? 1 : -1;
        const pa = isTilePlayableOnTableMelds(a, okeyTableState.tableMelds, okeyTableState.indicatorTileId);
        const pb = isTilePlayableOnTableMelds(b, okeyTableState.tableMelds, okeyTableState.indicatorTileId);
        if (pa !== pb) return pa ? 1 : -1;
        return db.effectiveNumber - da.effectiveNumber;
      });

      const discardTile = sortedCandidates[0] ?? botSeat.rackTileIds[0];
      const wasEldenTurn = !hadOpenedBefore && botSeat.hasOpened && botSeat.rackTileIds.length === 1;
      performSeatDiscard(seatIdx, discardTile, wasEldenTurn);
    }, 850);
  }

  function removePlayerFromOkeySeats(socketId: string) {
    let changed = false;
    for (const seat of okeyTableState.seats) {
      if (seat.playerId === socketId) {
        if (okeyTableState.status === 'playing') {
          // Convert mid-game disconnected human seat to AI bot so the other 3 players aren't disrupted
          const profile = OKEY_BOT_PROFILES[seat.seatIndex % OKEY_BOT_PROFILES.length];
          seat.playerId = `bot-seat-${seat.seatIndex}`;
          seat.username = `${profile.name} (Oto)`;
          seat.isBot = true;
          seat.avatarConfig = sanitizeAvatarConfig(
            { characterType: 'preset', presetId: profile.presetId, outfitColor: profile.color },
            profile.color
          );
          okeyTableState.lastActionText = `Oyuncu ayrıldı — ${seat.username} koltuğu devraldı.`;
          changed = true;
        } else {
          seat.playerId = null;
          seat.username = null;
          seat.isBot = false;
          seat.rackTileIds = [];
          seat.discards = [];
          seat.hasOpened = false;
          seat.openMode = 'none';
          seat.openedPoints = 0;
          changed = true;
        }
      }
    }
    if (changed) {
      clearBotsIfNoHumansSeated();
      emitOkeyState();
      scheduleBotTurnIfNeeded();
    }
  }

  // Persistent storage for admin credentials and bans
  const DATA_DIR = path.resolve(__dirname, '.data');
  if (!fs.existsSync(DATA_DIR)) {
    try {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    } catch {}
  }
  const ADMIN_CREDS_FILE = path.resolve(DATA_DIR, 'admin_credentials.json');
  const BANS_FILE = path.resolve(DATA_DIR, 'bans.json');

  let currentAdminPassword = 'admin';
  try {
    if (fs.existsSync(ADMIN_CREDS_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(ADMIN_CREDS_FILE, 'utf-8'));
      if (parsed?.password) {
        currentAdminPassword = String(parsed.password);
      }
    }
  } catch {}

  function saveAdminPassword(newPass: string) {
    currentAdminPassword = newPass;
    const adminAcc = userAccounts.get('admin');
    if (adminAcc) adminAcc.password = newPass;
    try {
      fs.writeFileSync(
        ADMIN_CREDS_FILE,
        JSON.stringify({ username: 'admin', password: newPass, updatedAt: Date.now() }, null, 2)
      );
    } catch {}
  }

  const bannedRecords = new Map<string, BannedRecord>(); // key: id
  const bannedIPs = new Set<string>();
  const bannedUIDs = new Set<string>();

  function loadBans() {
    try {
      if (fs.existsSync(BANS_FILE)) {
        const list: BannedRecord[] = JSON.parse(fs.readFileSync(BANS_FILE, 'utf-8'));
        if (Array.isArray(list)) {
          list.forEach((item) => {
            bannedRecords.set(item.id, item);
            if (item.ip) bannedIPs.add(item.ip.trim());
            if (item.uid) bannedUIDs.add(item.uid.trim());
          });
        }
      }
    } catch {}
  }
  loadBans();

  function saveBans() {
    try {
      const list = Array.from(bannedRecords.values());
      fs.writeFileSync(BANS_FILE, JSON.stringify(list, null, 2));
    } catch {}
  }

  function getClientIp(socket: Socket): string {
    const forwarded = socket.handshake.headers['x-forwarded-for'];
    const raw = typeof forwarded === 'string' ? forwarded.split(',')[0].trim() : socket.handshake.address || '';
    return raw.replace(/^::ffff:/, '').trim() || '127.0.0.1';
  }

  // ===========================================================================
  // SEED DEFAULT ADMIN ACCOUNT ON STARTUP (Username: admin / Password: admin)
  // ===========================================================================
  const defaultAdminUid = 'user_admin';
  userAccounts.set('admin', {
    uid: defaultAdminUid,
    username: 'admin',
    email: 'admin@theatretogether.app',
    password: currentAdminPassword,
    role: 'admin',
    color: '#ef4444',
    createdAt: Date.now()
  });

  registeredUsers.set(defaultAdminUid, {
    uid: defaultAdminUid,
    username: 'admin',
    emailDomain: 'theatretogether.app',
    role: 'admin',
    color: '#ef4444',
    isMutedChat: false,
    isMutedVoice: false,
    isBanned: false,
    lastSeenAt: Date.now()
  });

  function findAccountByIdentifier(identifier: string): UserAccountRecord | undefined {
    const clean = identifier.trim().toLowerCase();
    if (!clean) return undefined;
    if (userAccounts.has(clean)) {
      return userAccounts.get(clean);
    }
    for (const acc of userAccounts.values()) {
      if (acc.email.toLowerCase() === clean || acc.uid.toLowerCase() === clean) {
        return acc;
      }
    }
    return undefined;
  }

  function extractDomain(emailOrIdentifier: string): string {
    const clean = (emailOrIdentifier || '').trim().toLowerCase();
    if (clean.includes('@')) {
      const parts = clean.split('@');
      return parts[1]?.slice(0, 64) || 'theatretogether.app';
    }
    return 'theatretogether.app';
  }

  function addAuditLog(entry: Omit<AuditLogItem, 'id' | 'timestamp'>) {
    const item: AuditLogItem = {
      ...entry,
      id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: Date.now()
    };
    auditLogs.unshift(item);
    if (auditLogs.length > 250) {
      auditLogs.pop();
    }
    broadcastAdminSync();
  }

  function broadcastAdminSync() {
    const activePlayers = Array.from(players.values());
    const allRegistered = Array.from(registeredUsers.values()).sort(
      (a, b) => b.lastSeenAt - a.lastSeenAt
    );
    const allBans = Array.from(bannedRecords.values()).sort((a, b) => b.bannedAt - a.bannedAt);

    players.forEach((p, sockId) => {
      if (p.role === 'admin') {
        io.to(sockId).emit('admin:sync_data', {
          registeredUsers: allRegistered,
          auditLogs: auditLogs.slice(0, 120),
          activePlayers,
          serverSettings,
          bannedRecords: allBans
        });
      } else if (p.role === 'moderator') {
        io.to(sockId).emit('admin:sync_data', {
          registeredUsers: allRegistered,
          auditLogs: [],
          activePlayers,
          serverSettings,
          bannedRecords: allBans
        });
      }
    });
  }

  // ===========================================================================
  // REST API ENDPOINTS FOR AUTHENTICATION, PASSWORD CHANGE & SERVER SETTINGS
  // ===========================================================================

  app.get('/api/server-config', (_req, res) => {
    res.json({
      serverSettings
    });
  });

  // ===========================================================================
  // SYNC WATCH-STYLE MULTI-HOP SERIES/MOVIE DISCOVERY + AD-FREE STREAM BRIDGE
  // SSRF/DNS-Hardened · Zero-Eval Unpacker · uBlock Origin HLS Ad Stripper
  // HMAC-Signed Stream Tokens · Bounded Cache & Concurrency Cap (Low RAM/CPU)
  // ===========================================================================
  interface MediaResolveCacheEntry {
    cachedAt: number;
    payload: SeriesDiscoveryResult;
  }
  const mediaResolveCache = new Map<string, MediaResolveCacheEntry>();
  const MEDIA_CACHE_TTL_MS = 10 * 60 * 1000;
  const MEDIA_CACHE_MAX_ENTRIES = 100;

  const isSafeClientMediaUrl = (raw?: string): boolean => {
    if (!raw || typeof raw !== 'string') return false;
    const trimmed = raw.trim();
    if (trimmed.startsWith('/api/media/stream-proxy?token=')) return true;
    return /^https?:\/\//i.test(trimmed);
  };

  const sanitizeMediaAlternatives = (raw: unknown): MediaAlternativeSource[] | undefined => {
    if (!Array.isArray(raw) || raw.length === 0) return undefined;
    const clean: MediaAlternativeSource[] = [];
    for (const item of raw.slice(0, 6)) {
      if (!item || typeof item !== 'object') continue;
      const obj = item as Record<string, unknown>;
      const sourceType = obj.sourceType as MediaSourceType;
      if (!['youtube', 'direct', 'hls', 'shielded_embed'].includes(sourceType)) continue;
      clean.push({
        id: String(obj.id || `alt-${clean.length}`).slice(0, 48),
        label: String(obj.label || 'Kaynak').slice(0, 64),
        host: String(obj.host || '').slice(0, 64),
        sourceType,
        videoId: String(obj.videoId || '').slice(0, 1200),
        resolvedStreamUrl: isSafeClientMediaUrl(String(obj.resolvedStreamUrl || ''))
          ? String(obj.resolvedStreamUrl).slice(0, 1400)
          : undefined,
        proxyStreamUrl: isSafeClientMediaUrl(String(obj.proxyStreamUrl || ''))
          ? String(obj.proxyStreamUrl).slice(0, 2048)
          : undefined,
        embedUrl: isSafeClientMediaUrl(String(obj.embedUrl || ''))
          ? String(obj.embedUrl).slice(0, 1400)
          : undefined,
        adFree: Boolean(obj.adFree)
      });
    }
    return clean.length > 0 ? clean : undefined;
  };

  const sanitizeMediaSubtitles = (raw: unknown): MediaSubtitleTrack[] | undefined => {
    if (!Array.isArray(raw) || raw.length === 0) return undefined;
    const clean: MediaSubtitleTrack[] = [];
    for (const item of raw.slice(0, 6)) {
      if (!item || typeof item !== 'object') continue;
      const obj = item as Record<string, unknown>;
      const url = String(obj.url || '');
      if (!isSafeClientMediaUrl(url)) continue;
      clean.push({
        url: url.slice(0, 2048),
        label: String(obj.label || 'Altyazı').slice(0, 40),
        lang: String(obj.lang || 'tr').slice(0, 12)
      });
    }
    return clean.length > 0 ? clean : undefined;
  };

  app.post('/api/media/resolve', async (req, res) => {
    const rawUrl = String(req.body?.url || '').trim();
    if (!rawUrl || rawUrl.length > 2048) {
      res.status(400).json({ error: 'Geçerli bir video veya dizi/film sayfası bağlantısı girin.' });
      return;
    }

    let parsedUrl: URL;
    try {
      parsedUrl = new URL(/^https?:\/\//i.test(rawUrl) ? rawUrl : `https://${rawUrl}`);
    } catch {
      res.status(400).json({ error: 'Geçersiz URL biçimi.' });
      return;
    }

    if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
      res.status(400).json({ error: 'Yalnızca http ve https bağlantıları desteklenir.' });
      return;
    }

    const normalizedUrl = parsedUrl.href;
    const cached = mediaResolveCache.get(normalizedUrl);
    if (cached && Date.now() - cached.cachedAt < MEDIA_CACHE_TTL_MS) {
      res.json(cached.payload);
      return;
    }

    try {
      const payload = await discoverSeriesMedia(normalizedUrl);
      if (mediaResolveCache.size >= MEDIA_CACHE_MAX_ENTRIES) {
        const oldestKey = mediaResolveCache.keys().next().value;
        if (oldestKey) mediaResolveCache.delete(oldestKey);
      }
      mediaResolveCache.set(normalizedUrl, { cachedAt: Date.now(), payload });
      res.json(payload);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Bağlantı çözümlenemedi.';
      const status = msg.includes('özel ağ') || msg.includes('engellendi') ? 403 : 400;
      res.status(status).json({ error: msg });
    }
  });

  // Lightweight HMAC-Signed CORS/Referer HLS & Media Passthrough Bridge (Zero Full-File Buffering)
  let activeMediaProxies = 0;
  const MAX_CONCURRENT_MEDIA_PROXIES = 24;

  app.get('/api/media/stream-proxy', async (req, res) => {
    const token = String(req.query.token || '').trim();
    const verified = verifySignedProxyToken(token);
    if (!verified) {
      res.status(403).json({ error: 'Geçersiz veya süresi dolmuş akış anahtarı.' });
      return;
    }

    if (activeMediaProxies >= MAX_CONCURRENT_MEDIA_PROXIES) {
      res.status(503).json({ error: 'Akış köprüsü yoğun, lütfen tekrar deneyin.' });
      return;
    }

    activeMediaProxies++;
    let released = false;
    const releaseSlot = () => {
      if (!released) {
        released = true;
        activeMediaProxies = Math.max(0, activeMediaProxies - 1);
      }
    };

    try {
      const { response: upstream, finalUrl } = await safeFetchWithRedirects(verified.u, {
        referer: verified.r,
        range: typeof req.headers.range === 'string' ? req.headers.range : undefined,
        accept: '*/*',
        timeoutMs: 12000,
        maxRedirects: 4,
        blockAds: true
      });

      if (!upstream.ok && upstream.status !== 206) {
        try {
          await upstream.body?.cancel();
        } catch {}
        releaseSlot();
        res.status(upstream.status >= 400 && upstream.status < 600 ? upstream.status : 502).end();
        return;
      }

      const contentType = String(upstream.headers.get('content-type') || '').toLowerCase();

      // Reject HTML or JS pages so the proxy never acts as a generic web page proxy
      if (
        contentType.includes('text/html') ||
        contentType.includes('application/javascript') ||
        contentType.includes('text/javascript')
      ) {
        try {
          await upstream.body?.cancel();
        } catch {}
        releaseSlot();
        res.status(415).json({ error: 'Desteklenmeyen medya içerik türü.' });
        return;
      }

      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader(
        'Access-Control-Expose-Headers',
        'Content-Length, Content-Range, Accept-Ranges, X-UBlock-Stripped'
      );
      res.setHeader('Cache-Control', 'private, max-age=30');

      const looksLikeM3u8 =
        contentType.includes('mpegurl') ||
        /\.m3u8(\?.*|#.*)?$/i.test(finalUrl) ||
        /\.m3u8(\?.*|#.*)?$/i.test(verified.u);

      if (looksLikeM3u8) {
        const reader = upstream.body?.getReader();
        const chunks: Uint8Array[] = [];
        let totalBytes = 0;
        const MAX_MANIFEST_BYTES = 512 * 1024;
        if (reader) {
          while (totalBytes < MAX_MANIFEST_BYTES) {
            const { done, value } = await reader.read();
            if (done || !value) break;
            chunks.push(value);
            totalBytes += value.byteLength;
          }
          try {
            await reader.cancel();
          } catch {}
        }
        const rawManifest = Buffer.concat(chunks.map((c) => Buffer.from(c))).toString('utf8');
        if (!rawManifest.includes('#EXTM3U')) {
          releaseSlot();
          res.status(415).json({ error: 'Geçerli HLS oynatma listesi bulunamadı.' });
          return;
        }
        const { rewrittenManifest, strippedCount } = rewriteAndSanitizeM3u8ForProxy(
          rawManifest,
          finalUrl,
          verified.r
        );
        res.setHeader('Content-Type', 'application/vnd.apple.mpegurl; charset=utf-8');
        if (strippedCount > 0) {
          res.setHeader('X-UBlock-Stripped', String(strippedCount));
        }
        releaseSlot();
        res.status(200).send(rewrittenManifest);
        return;
      }

      // Direct passthrough stream for video/audio/TS/M4S/VTT/Key chunks (zero RAM buffering)
      res.status(upstream.status);
      if (contentType) res.setHeader('Content-Type', contentType);
      const contentLength = upstream.headers.get('content-length');
      if (contentLength) res.setHeader('Content-Length', contentLength);
      const contentRange = upstream.headers.get('content-range');
      if (contentRange) res.setHeader('Content-Range', contentRange);
      const acceptRanges = upstream.headers.get('accept-ranges');
      if (acceptRanges) res.setHeader('Accept-Ranges', acceptRanges);

      if (!upstream.body) {
        releaseSlot();
        res.end();
        return;
      }

      const nodeStream = Readable.fromWeb(upstream.body as any);
      req.on('close', () => {
        nodeStream.destroy();
        releaseSlot();
      });
      nodeStream.on('end', releaseSlot);
      nodeStream.on('error', () => {
        releaseSlot();
        if (!res.headersSent) res.status(502).end();
        else res.end();
      });
      nodeStream.pipe(res);
    } catch {
      releaseSlot();
      if (!res.headersSent) {
        res.status(502).json({ error: 'Medya akışı aktarılamadı.' });
      }
    }
  });

  app.post('/api/auth/login', (req, res) => {
    const { identifier, password, desiredUsername, color } = req.body || {};
    const rawId = String(identifier || desiredUsername || '').trim();
    const rawPass = String(password ?? '');

    if (rawId.length < 2) {
      res.status(400).json({
        error: 'Please enter a valid username or email address (at least 2 characters).'
      });
      return;
    }

    const cleanKey = rawId.toLowerCase();
    const existingAcc = findAccountByIdentifier(cleanKey);

    // 1. Existing Account Login (e.g. default 'admin' / 'admin' or returning user)
    if (existingAcc) {
      // If account has a non-empty password, verify it
      if (existingAcc.password && existingAcc.password !== rawPass) {
        res.status(401).json({
          error:
            existingAcc.username === 'admin'
              ? 'Invalid password for admin account. (Default is admin / admin unless changed).'
              : 'Incorrect password for this username/email.'
        });
        return;
      }

      const reg = registeredUsers.get(existingAcc.uid);
      if (reg?.isBanned) {
        res.status(403).json({
          error: 'This account has been banned from the cinema server.'
        });
        return;
      }

      const displayUsername =
        desiredUsername && String(desiredUsername).trim().length >= 2 && existingAcc.username !== 'admin'
          ? String(desiredUsername).trim().slice(0, 24)
          : existingAcc.username;

      res.json({
        uid: existingAcc.uid,
        username: displayUsername,
        email: existingAcc.email,
        role: reg?.role || existingAcc.role,
        universityDomain: extractDomain(existingAcc.email)
      });
      return;
    }

    // 2. New User Registration / Login Check against Server Auth Mode
    if (serverSettings.authMode === 'strict_whitelist') {
      const isWhitelisted = serverSettings.whitelistedIdentifiers.some(
        (w) => w.trim().toLowerCase() === cleanKey
      );
      if (!isWhitelisted && cleanKey !== BOOTSTRAPPED_ADMIN_EMAIL) {
        res.status(403).json({
          error:
            'Server is currently in Strict Admin-Only / Whitelist Login mode. Please sign in as admin or ask an administrator to whitelist your username/email.'
        });
        return;
      }
    }

    // Create new account in Open Access (or Whitelisted) mode
    const isBootstrapAdmin = cleanKey === BOOTSTRAPPED_ADMIN_EMAIL;
    const assignedRole: UserRole = isBootstrapAdmin ? 'admin' : 'user';
    const cleanUsername = (
      desiredUsername && String(desiredUsername).trim().length >= 2
        ? String(desiredUsername).trim()
        : rawId.includes('@')
        ? rawId.split('@')[0]
        : rawId
    ).slice(0, 24);
    const emailStr = rawId.includes('@') ? rawId : `${cleanUsername.toLowerCase()}@theatretogether.app`;
    const newUid = `user_${cleanUsername.toLowerCase().replace(/[^a-z0-9]/g, '_')}_${Math.random()
      .toString(36)
      .slice(2, 6)}`;

    const newAcc: UserAccountRecord = {
      uid: newUid,
      username: cleanUsername,
      email: emailStr,
      password: rawPass || 'player',
      role: assignedRole,
      color: color || '#3b82f6',
      createdAt: Date.now()
    };

    userAccounts.set(cleanUsername.toLowerCase(), newAcc);
    if (rawId.includes('@')) {
      userAccounts.set(cleanKey, newAcc);
    }

    registeredUsers.set(newUid, {
      uid: newUid,
      username: cleanUsername,
      emailDomain: extractDomain(emailStr),
      role: assignedRole,
      color: color || '#3b82f6',
      isMutedChat: false,
      isMutedVoice: false,
      isBanned: false,
      lastSeenAt: Date.now()
    });

    res.json({
      uid: newUid,
      username: cleanUsername,
      email: emailStr,
      role: assignedRole,
      universityDomain: extractDomain(emailStr)
    });
  });

  app.post('/api/auth/change-password', (req, res) => {
    const { uid, username, currentPassword, newPassword } = req.body || {};
    const cleanNew = String(newPassword || '').trim();
    if (cleanNew.length < 3) {
      res.status(400).json({
        error: 'New password must be at least 3 characters long.'
      });
      return;
    }

    let account =
      (uid && findAccountByIdentifier(String(uid))) ||
      (username && findAccountByIdentifier(String(username)));

    if (!account && username) {
      // Create an account record on the fly if the user joined via quick guest/Google session
      const cleanName = String(username).trim().slice(0, 24);
      account = {
        uid: String(uid || `user_${cleanName.toLowerCase()}`),
        username: cleanName,
        email: `${cleanName.toLowerCase()}@theatretogether.app`,
        password: cleanNew,
        role: 'user',
        color: '#3b82f6',
        createdAt: Date.now()
      };
      userAccounts.set(cleanName.toLowerCase(), account);
    } else if (account) {
      if (
        account.password &&
        currentPassword !== undefined &&
        currentPassword !== '' &&
        account.password !== String(currentPassword)
      ) {
        res.status(401).json({
          error: 'Current password does not match.'
        });
        return;
      }
      account.password = cleanNew;
      if (account.username === 'admin' || account.uid === defaultAdminUid) {
        saveAdminPassword(cleanNew);
      }
    }

    if (account) {
      addAuditLog({
        actorUid: account.uid,
        actorUsername: account.username,
        actorRole: account.role,
        actionType: 'password_change',
        targetUsername: account.username,
        details: `Updated account password`
      });
    }

    res.json({
      success: true,
      message: 'Password updated successfully!'
    });
  });

  // Dedicated /admin Login Endpoint
  app.post('/api/admin/login', (req, res) => {
    const { username, password } = req.body || {};
    const cleanUser = String(username || '').trim().toLowerCase();
    const cleanPass = String(password ?? '');

    if (cleanUser !== 'admin') {
      res.status(401).json({ error: 'Geçersiz admin kullanıcı adı.' });
      return;
    }

    if (cleanPass !== currentAdminPassword) {
      res.status(401).json({ error: 'Hatalı admin şifresi! (Değiştirilmediyse varsayılan: admin)' });
      return;
    }

    res.json({
      success: true,
      uid: defaultAdminUid,
      username: 'admin',
      role: 'admin',
      email: 'admin@theatretogether.app',
      token: `admin_${Date.now()}`
    });
  });

  // Dedicated /admin Change Password Endpoint
  app.post('/api/admin/change-password', (req, res) => {
    const { currentPassword, newPassword } = req.body || {};
    const cleanNew = String(newPassword || '').trim();

    if (cleanNew.length < 3) {
      res.status(400).json({ error: 'Yeni şifre en az 3 karakter olmalıdır.' });
      return;
    }

    if (currentPassword !== undefined && String(currentPassword) !== currentAdminPassword) {
      res.status(401).json({ error: 'Mevcut şifre hatalı!' });
      return;
    }

    saveAdminPassword(cleanNew);

    addAuditLog({
      actorUid: defaultAdminUid,
      actorUsername: 'admin',
      actorRole: 'admin',
      actionType: 'password_change',
      targetUsername: 'admin',
      details: 'Admin şifresi başarıyla değiştirildi'
    });

    res.json({ success: true, message: 'Admin şifresi başarıyla değiştirildi!' });
  });

  // BanManager REST Endpoints
  app.get('/api/admin/bans', (_req, res) => {
    res.json({
      bans: Array.from(bannedRecords.values()).sort((a, b) => b.bannedAt - a.bannedAt)
    });
  });

  app.post('/api/admin/ban', (req, res) => {
    const { uid, ip, username, reason, actorUsername } = req.body || {};
    const cleanUid = String(uid || '').trim();
    const cleanIp = String(ip || '').trim();
    const cleanName = String(username || cleanUid || cleanIp || 'Banned User').trim().slice(0, 32);
    const cleanReason = String(reason || 'Admin tarafından yasaklandı').trim().slice(0, 160);

    if (!cleanUid && !cleanIp) {
      res.status(400).json({ error: 'Yasaklamak için en az bir UID veya IP adresi girilmelidir.' });
      return;
    }

    if (cleanUid === defaultAdminUid || cleanName.toLowerCase() === 'admin') {
      res.status(400).json({ error: 'Admin hesabı yasaklanamaz.' });
      return;
    }

    const banId = `ban_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const banRecord: BannedRecord = {
      id: banId,
      uid: cleanUid || undefined,
      ip: cleanIp || undefined,
      username: cleanName,
      reason: cleanReason,
      bannedBy: actorUsername || 'admin',
      bannedByUid: defaultAdminUid,
      bannedAt: Date.now()
    };

    bannedRecords.set(banId, banRecord);
    if (cleanIp) bannedIPs.add(cleanIp);
    if (cleanUid) {
      bannedUIDs.add(cleanUid);
      const reg = registeredUsers.get(cleanUid);
      if (reg) reg.isBanned = true;
    }
    saveBans();

    // Kick matching connected players
    players.forEach((p, sockId) => {
      const pSock = io.sockets.sockets.get(sockId);
      const pIp = pSock ? getClientIp(pSock) : '';
      if ((cleanUid && p.uid === cleanUid) || (cleanIp && pIp === cleanIp)) {
        pSock?.emit('mod:kicked', { reason: cleanReason });
        players.delete(sockId);
        io.emit('player:left', { id: sockId });
        pSock?.disconnect(true);
      }
    });

    io.emit('admin:bans_updated', Array.from(bannedRecords.values()));
    broadcastAdminSync();

    addAuditLog({
      actorUid: defaultAdminUid,
      actorUsername: actorUsername || 'admin',
      actorRole: 'admin',
      actionType: 'ban',
      targetUsername: cleanName,
      details: `Yasaklandı: ${cleanName} (UID: ${cleanUid || 'Yok'}, IP: ${cleanIp || 'Yok'}) - Sebep: ${cleanReason}`
    });

    res.json({ success: true, ban: banRecord });
  });

  app.post('/api/admin/unban', (req, res) => {
    const { banId, uid, ip, actorUsername } = req.body || {};
    let targetBan: BannedRecord | undefined;

    if (banId && bannedRecords.has(String(banId))) {
      targetBan = bannedRecords.get(String(banId));
    } else {
      for (const b of bannedRecords.values()) {
        if ((uid && b.uid === String(uid).trim()) || (ip && b.ip === String(ip).trim())) {
          targetBan = b;
          break;
        }
      }
    }

    if (targetBan) {
      bannedRecords.delete(targetBan.id);
      if (targetBan.ip) bannedIPs.delete(targetBan.ip);
      if (targetBan.uid) {
        bannedUIDs.delete(targetBan.uid);
        const reg = registeredUsers.get(targetBan.uid);
        if (reg) reg.isBanned = false;
      }
    }
    if (uid) {
      bannedUIDs.delete(String(uid).trim());
      const reg = registeredUsers.get(String(uid).trim());
      if (reg) reg.isBanned = false;
    }
    if (ip) {
      bannedIPs.delete(String(ip).trim());
    }
    saveBans();

    io.emit('admin:bans_updated', Array.from(bannedRecords.values()));
    broadcastAdminSync();

    addAuditLog({
      actorUid: defaultAdminUid,
      actorUsername: actorUsername || 'admin',
      actorRole: 'admin',
      actionType: 'unban',
      targetUsername: targetBan?.username || String(uid || ip || 'User'),
      details: `Yasak kaldırıldı (UID: ${uid || targetBan?.uid || 'Yok'}, IP: ${ip || targetBan?.ip || 'Yok'})`
    });

    res.json({ success: true, message: 'Yasak başarıyla kaldırıldı.' });
  });

  // Default initial video: Sintel (matches CinemaScreen & Control Menu 100%)
  let cinemaState: CinemaState = {
    videoId: 'eRsGyueVLvQ',
    title: 'Sintel - Third Open Movie by Blender Foundation',
    url: 'https://www.youtube.com/watch?v=eRsGyueVLvQ',
    duration: 888,
    playing: true,
    isPaused: false,
    currentTime: 0,
    pausedAtElapsed: 0,
    startedAt: Date.now(),
    requestedBy: 'Cinema Projectionist',
    requestedByColor: '#ef4444',
    scheduledBreak: null
  };

  const videoQueue: QueueItem[] = [
    {
      id: 'q-default-1',
      videoId: 'aqz-KE-bpKQ',
      title: 'Big Buck Bunny (4K 60fps Blender Open Movie)',
      url: 'https://www.youtube.com/watch?v=aqz-KE-bpKQ',
      duration: 596,
      addedBy: 'Cinema Bot',
      addedByColor: '#ec4899'
    },
    {
      id: 'q-default-2',
      videoId: 'cWGEvYd8y_c',
      title: '1980s Retro Drive-In Movie Theater Intro & Countdowns',
      url: 'https://www.youtube.com/watch?v=cWGEvYd8y_c',
      duration: 567,
      addedBy: 'Cinema Bot',
      addedByColor: '#8b5cf6'
    }
  ];

  const chatMessages: ChatMessage[] = [];

  function getCalculatedCinemaTime(): number {
    if (cinemaState.isPaused || !cinemaState.playing) {
      return cinemaState.pausedAtElapsed;
    }
    return Math.max(0, (Date.now() - cinemaState.startedAt) / 1000);
  }

  function getSyncedCinemaState(): CinemaState {
    return {
      ...cinemaState,
      currentTime: getCalculatedCinemaTime(),
      serverTime: Date.now()
    };
  }

  function pauseCinemaVideoForBreak() {
    const elapsed = getCalculatedCinemaTime();
    cinemaState.playing = false;
    cinemaState.isPaused = true;
    cinemaState.pausedAtElapsed = elapsed;
    cinemaState.currentTime = elapsed;
  }

  function resumeCinemaVideoAfterBreak() {
    const elapsed = cinemaState.pausedAtElapsed || cinemaState.currentTime || 0;
    cinemaState.playing = true;
    cinemaState.isPaused = false;
    cinemaState.startedAt = Date.now() - elapsed * 1000;
  }

  let lastAdvanceAt = 0;

  function advanceToNextVideo(forceSkip: boolean = false): void {
    const now = Date.now();
    if (!forceSkip && now - lastAdvanceAt < 4000) {
      return;
    }
    lastAdvanceAt = now;

    if (videoQueue.length > 0) {
      const nextVideo = videoQueue.shift()!;
      const dur = nextVideo.duration || KNOWN_DURATIONS[nextVideo.videoId] || 0;
      cinemaState = {
        videoId: nextVideo.videoId,
        title: nextVideo.title,
        url: nextVideo.url,
        sourceType: nextVideo.sourceType,
        resolvedStreamUrl: nextVideo.resolvedStreamUrl,
        proxyStreamUrl: nextVideo.proxyStreamUrl,
        preferProxyStream: nextVideo.preferProxyStream,
        detectedProvider: nextVideo.detectedProvider,
        embedUrl: nextVideo.embedUrl,
        alternatives: nextVideo.alternatives,
        subtitles: nextVideo.subtitles,
        detectionSummary: nextVideo.detectionSummary,
        duration: dur,
        playing: true,
        isPaused: false,
        currentTime: 0,
        pausedAtElapsed: 0,
        startedAt: now,
        serverTime: now,
        requestedBy: nextVideo.addedBy,
        requestedByColor: nextVideo.addedByColor,
        scheduledBreak: cinemaState.scheduledBreak
      };
      io.emit('video:updated', { cinemaState: getSyncedCinemaState() });
      io.emit('queue:updated', videoQueue);
    } else if (cinemaState.duration > 0 || forceSkip) {
      cinemaState.startedAt = now;
      cinemaState.currentTime = 0;
      cinemaState.pausedAtElapsed = 0;
      cinemaState.isPaused = false;
      cinemaState.playing = true;
      cinemaState.serverTime = now;
      io.emit('video:updated', { cinemaState: getSyncedCinemaState() });
    }
  }

  // Server-side queue progression & Scheduled Break trigger loop
  setInterval(() => {
    const now = Date.now();
    const sb = cinemaState.scheduledBreak;

    if (sb) {
      if (sb.isActive && sb.breakEndsAt && now >= sb.breakEndsAt) {
        cinemaState.scheduledBreak = null;
        resumeCinemaVideoAfterBreak();
        io.emit('video:updated', { cinemaState: getSyncedCinemaState() });

        const resumeMsg: ChatMessage = {
          id: `brk-end-${now}`,
          senderId: 'system',
          username: 'Intermission Bell',
          color: '#10b981',
          text: '🎬 Scheduled intermission has ended! Resuming movie playback.',
          timestamp: now
        };
        chatMessages.push(resumeMsg);
        io.emit('chat:new_message', resumeMsg);
      } else if (!sb.isActive) {
        let shouldTrigger = false;
        if (
          sb.mode === 'video_timestamp' &&
          typeof sb.targetVideoSeconds === 'number' &&
          cinemaState.playing &&
          !cinemaState.isPaused
        ) {
          const currentSec = getCalculatedCinemaTime();
          if (currentSec >= sb.targetVideoSeconds) {
            shouldTrigger = true;
          }
        } else if (sb.mode === 'clock_time' && sb.targetClockTime) {
          const d = new Date(now);
          const hh = String(d.getHours()).padStart(2, '0');
          const mm = String(d.getMinutes()).padStart(2, '0');
          if (`${hh}:${mm}` === sb.targetClockTime) {
            shouldTrigger = true;
          }
        }

        if (shouldTrigger) {
          sb.isActive = true;
          sb.breakStartedAt = now;
          sb.breakEndsAt = now + sb.durationMinutes * 60 * 1000;
          pauseCinemaVideoForBreak();
          io.emit('video:updated', { cinemaState: getSyncedCinemaState() });

          const breakMsg: ChatMessage = {
            id: `brk-start-${now}`,
            senderId: 'system',
            username: 'Intermission Bell',
            color: '#f59e0b',
            text: `🍿 Intermission Break started (${sb.durationMinutes} min): ${sb.reason}`,
            timestamp: now
          };
          chatMessages.push(breakMsg);
          io.emit('chat:new_message', breakMsg);
        }
      }
    }

    if (!cinemaState.isPaused && cinemaState.playing && cinemaState.duration > 0) {
      const targetSeconds = (now - cinemaState.startedAt) / 1000;
      if (targetSeconds >= cinemaState.duration) {
        advanceToNextVideo(false);
      }
    }
  }, 1000);

  // Ghost Avatar Sweeper: Periodically purge any dead or duplicate sockets (newest connection wins)
  setInterval(() => {
    const seenUids = new Set<string>();

    for (const [pId, p] of Array.from(players.entries()).reverse()) {
      const sock = io.sockets.sockets.get(pId);
      const isDead = !sock || !sock.connected;
      const isDuplicate = Boolean(p.uid) && seenUids.has(p.uid!);

      if (isDead || isDuplicate) {
        players.delete(pId);
        io.emit('player:left', { id: pId });
        if (sock && sock.connected) {
          sock.disconnect(true);
        }
      } else {
        if (p.uid) seenUids.add(p.uid);
      }
    }
  }, 5000);

  function getZone(z: number): 'Lobby' | 'Corridor' | 'Theater' {
    if (z >= 0.2) return 'Lobby';
    if (z <= -4.0) return 'Theater';
    return 'Corridor';
  }

  function isStaff(player?: PlayerState): boolean {
    return !!player && (player.role === 'admin' || player.role === 'moderator');
  }

  function canControlMedia(player?: PlayerState): boolean {
    if (serverSettings.queueControlMode === 'public') return true;
    return isStaff(player);
  }

  io.on('connection', (socket: Socket) => {
    // Send initial server settings & auditorium booth lighting state on socket connect
    socket.emit('server:settings_updated', serverSettings);
    socket.emit('booth:state_updated', sharedBoothState);

    // 1. User joins or seamlessly reconnects to cinema
    socket.on(
      'player:join',
      (data: {
        uid?: string;
        email?: string;
        role?: UserRole;
        universityDomain?: string;
        username: string;
        color: string;
        avatarConfig?: any;
        position?: [number, number, number];
        rotation?: number;
        isSitting?: boolean;
        isBed?: boolean;
        seatId?: string;
        isSelfMuted?: boolean;
        isReconnect?: boolean;
      }) => {
        const username = (data.username || `Player_${socket.id.slice(0, 4)}`).trim().slice(0, 24);
        const matchedAcc = data.uid ? findAccountByIdentifier(data.uid) : undefined;
        const uid = (data.uid || matchedAcc?.uid || `guest_${socket.id}`).trim().slice(0, 128);
        const cleanEmail = (data.email || matchedAcc?.email || '').trim().toLowerCase();
        const color = data.color || '#3b82f6';
        const emailDomain = (data.universityDomain || extractDomain(cleanEmail || username)).slice(0, 64);

        const clientIp = getClientIp(socket);
        const existingRecord = registeredUsers.get(uid);
        const isIpBanned = bannedIPs.has(clientIp);
        const isUidBanned = bannedUIDs.has(uid) || (existingRecord && existingRecord.isBanned);

        if (isIpBanned || isUidBanned) {
          const matchingBan = Array.from(bannedRecords.values()).find(
            (b) => (b.uid && b.uid === uid) || (b.ip && b.ip === clientIp)
          );
          socket.emit('mod:kicked', {
            reason:
              matchingBan?.reason ||
              'Your account or IP address has been banned from this cinema server by an administrator.'
          });
          socket.disconnect(true);
          return;
        }

        // Authoritative server role resolution
        let role: UserRole = 'user';
        if (
          username.toLowerCase() === 'admin' ||
          uid === defaultAdminUid ||
          cleanEmail === BOOTSTRAPPED_ADMIN_EMAIL ||
          matchedAcc?.role === 'admin'
        ) {
          role = 'admin';
        } else if (existingRecord) {
          role = existingRecord.role;
        } else if (matchedAcc) {
          role = matchedAcc.role;
        } else if (data.role === 'admin' || data.role === 'moderator') {
          role = data.role;
        }

        const isMutedChat = existingRecord ? existingRecord.isMutedChat : false;
        const isMutedVoice = existingRecord ? existingRecord.isMutedVoice : false;

        const userRecord: RegisteredUserRecord = {
          uid,
          username,
          emailDomain,
          role,
          color,
          isMutedChat,
          isMutedVoice,
          isBanned: false,
          ip: clientIp,
          lastSeenAt: Date.now()
        };
        registeredUsers.set(uid, userRecord);

        const avatarConfig = sanitizeAvatarConfig(data.avatarConfig, color);

        // Anti-Duplication: Purge any existing session with the same socket ID or same UID
        let stalePlayerPos: [number, number, number] | null = null;
        let stalePlayerRot: number | null = null;
        let stalePlayerSitting = false;
        let stalePlayerSeatId: string | undefined = undefined;

        for (const [existingSockId, existingPlayer] of Array.from(players.entries())) {
          const isSameSocket = existingSockId === socket.id;
          const isSameUid = Boolean(uid && existingPlayer.uid && existingPlayer.uid === uid);

          if (isSameSocket || isSameUid) {
            stalePlayerPos = existingPlayer.position;
            stalePlayerRot = existingPlayer.rotation;
            stalePlayerSitting = existingPlayer.isSitting;
            stalePlayerSeatId = existingPlayer.seatId;

            players.delete(existingSockId);
            socket.broadcast.emit('player:left', { id: existingSockId });

            if (existingSockId !== socket.id) {
              const oldSock = io.sockets.sockets.get(existingSockId);
              if (oldSock) {
                oldSock.disconnect(true);
              }
            }
          }
        }

        const hasValidCachedPos =
          Array.isArray(data.position) &&
          data.position.length === 3 &&
          data.position.every((n) => typeof n === 'number' && Number.isFinite(n));

        // Spawn on the unobstructed central red velvet runner in front of the main entrance (or resume stale position)
        const spawnPos: [number, number, number] = hasValidCachedPos
          ? [data.position![0], data.position![1], data.position![2]]
          : stalePlayerPos
          ? [stalePlayerPos[0], stalePlayerPos[1], stalePlayerPos[2]]
          : [(Math.random() - 0.5) * 1.8, 0, 18.5 + (Math.random() - 0.5) * 1.5];

        const spawnRot =
          typeof data.rotation === 'number' && Number.isFinite(data.rotation)
            ? data.rotation
            : stalePlayerRot !== null
            ? stalePlayerRot
            : 0;
        const isSitting = !!data.isSitting && !!data.seatId
          ? true
          : stalePlayerSitting && stalePlayerSeatId
          ? true
          : false;
        const seatId = isSitting ? (data.seatId || stalePlayerSeatId) : undefined;
        const isBed = isSitting && seatId ? seatId.startsWith('bed-') : false;

        const newPlayer: PlayerState = {
          id: socket.id,
          uid,
          username,
          color,
          role,
          universityDomain: emailDomain,
          isMutedChat,
          isMutedVoice,
          isSelfMuted: !!data.isSelfMuted,
          isBanned: false,
          avatarConfig,
          position: spawnPos,
          rotation: spawnRot,
          isWalking: false,
          isSitting,
          isBed,
          seatId,
          activeEmote: null,
          zone: getZone(spawnPos[2]),
          lastActionTime: Date.now()
        };

        players.set(socket.id, newPlayer);

        socket.emit('init', {
          selfId: socket.id,
          selfRole: role,
          players: Array.from(players.values()),
          cinemaState: getSyncedCinemaState(),
          queue: videoQueue,
          chatMessages: chatMessages.slice(-50),
          serverSettings,
          boothState: sharedBoothState,
          okeyState: okeyTableState
        });

        socket.broadcast.emit('player:joined', newPlayer);

        if (!data.isReconnect) {
          addAuditLog({
            actorUid: uid,
            actorUsername: username,
            actorRole: role,
            actionType: 'join',
            targetUsername: username,
            details: `Joined server as ${role.toUpperCase()}`
          });
        } else {
          broadcastAdminSync();
        }
      }
    );

    // 1b. Real-time avatar & custom username update synchronization
    socket.on(
      'player:update_avatar',
      (data: { avatarConfig: any; username?: string }) => {
        const player = players.get(socket.id);
        if (!player) return;

        if (data.username && typeof data.username === 'string') {
          const cleanName = data.username.trim().slice(0, 24);
          if (cleanName.length >= 2) {
            player.username = cleanName;
            const reg = registeredUsers.get(player.uid);
            if (reg) reg.username = cleanName;
            io.emit('player:username_updated', {
              id: socket.id,
              username: player.username
            });
          }
        }

        if (data.avatarConfig) {
          player.avatarConfig = sanitizeAvatarConfig(data.avatarConfig, player.color);
          if (player.avatarConfig.outfitColor) {
            player.color = player.avatarConfig.outfitColor;
            const reg = registeredUsers.get(player.uid);
            if (reg) reg.color = player.color;
          }
        }

        io.emit('player:avatar_updated', {
          id: socket.id,
          username: player.username,
          avatarConfig: player.avatarConfig,
          color: player.color
        });
        broadcastAdminSync();
      }
    );

    socket.on('player:update_username', (data: { username?: string }) => {
      const player = players.get(socket.id);
      if (!player || !data?.username) return;
      const cleanName = String(data.username).trim().slice(0, 24);
      if (cleanName.length >= 2) {
        player.username = cleanName;
        const reg = registeredUsers.get(player.uid);
        if (reg) reg.username = cleanName;
        io.emit('player:username_updated', {
          id: socket.id,
          username: player.username
        });
        broadcastAdminSync();
      }
    });

    // 1c. Real-time self-microphone mute state synchronization
    socket.on('player:voice_state', (data: { isSelfMuted?: boolean }) => {
      const player = players.get(socket.id);
      if (!player) return;
      player.isSelfMuted = !!data?.isSelfMuted;
      io.emit('player:voice_state_updated', {
        id: socket.id,
        isSelfMuted: player.isSelfMuted
      });
    });

    // 2. Real-time player movement & rotation (automatically clears activeEmote on walk/sit)
    socket.on(
      'player:move',
      (data: {
        position: [number, number, number];
        rotation: number;
        isWalking?: boolean;
        isSitting: boolean;
        isBed?: boolean;
        seatId?: string;
      }) => {
        const player = players.get(socket.id);
        if (!player) return;

        player.position = data.position;
        player.rotation = data.rotation;
        player.isWalking = !!data.isWalking;
        player.isSitting = data.isSitting;
        player.isBed = data.isSitting ? (!!data.isBed || Boolean(data.seatId?.startsWith('bed-'))) : false;
        player.seatId = data.seatId;
        player.zone = getZone(data.position[2]);
        player.lastActionTime = Date.now();

        if (player.isWalking && player.activeEmote) {
          player.activeEmote = null;
          io.emit('player-emote', { id: socket.id, emoteName: null });
        }

        // Auto-sync Okey 101 seat when sitting on or standing up from 'okey-seat-0..3'
        if (player.isSitting && player.seatId && player.seatId.startsWith('okey-seat-')) {
          const idx = Number(player.seatId.replace('okey-seat-', ''));
          if (idx >= 0 && idx <= 3) {
            const targetSeat = okeyTableState.seats[idx];
            if (targetSeat && (!targetSeat.playerId || targetSeat.isBot || targetSeat.playerId === socket.id)) {
              // Remove player from any other Okey seat first
              okeyTableState.seats.forEach((s) => {
                if (s.playerId === socket.id && s.seatIndex !== idx) {
                  s.playerId = null;
                  s.username = null;
                  s.isBot = false;
                }
              });
              targetSeat.playerId = socket.id;
              targetSeat.username = player.username;
              targetSeat.color = player.color;
              targetSeat.isBot = false;
              targetSeat.avatarConfig = player.avatarConfig;
              emitOkeyState();

              if (
                okeyTableState.status === 'waiting' &&
                okeyTableState.seats.every((s) => Boolean(s.playerId))
              ) {
                startNewOkeyRound(0);
              } else {
                scheduleBotTurnIfNeeded();
              }
            }
          }
        } else if (!player.isSitting || !player.seatId?.startsWith('okey-seat-')) {
          const wasSeatedAtOkey = okeyTableState.seats.some((s) => s.playerId === socket.id);
          if (wasSeatedAtOkey) {
            removePlayerFromOkeySeats(socket.id);
          }
        }

        socket.broadcast.emit('player:moved', {
          id: socket.id,
          position: player.position,
          rotation: player.rotation,
          isWalking: player.isWalking,
          isSitting: player.isSitting,
          isBed: player.isBed,
          seatId: player.seatId,
          activeEmote: player.activeEmote,
          zone: player.zone
        });
      }
    );

    // =========================================================================
    // 2b. TURKISH OKEY 101 (YÜZBİR OKEY) MULTIPLAYER & ANTI-GRIEFING HANDLERS
    // =========================================================================
    socket.on('okey:sit', (data: { seatIndex: number }) => {
      const player = players.get(socket.id);
      if (!player) return;
      const idx = Number(data?.seatIndex);
      if (!Number.isInteger(idx) || idx < 0 || idx > 3) return;

      const seat = okeyTableState.seats[idx];
      if (!seat) return;
      // Only allow sitting if seat is empty, occupied by a bot, or already held by this socket
      if (seat.playerId && !seat.isBot && seat.playerId !== socket.id) return;

      okeyTableState.seats.forEach((s) => {
        if (s.playerId === socket.id && s.seatIndex !== idx) {
          s.playerId = null;
          s.username = null;
          s.isBot = false;
        }
      });

      seat.playerId = socket.id;
      seat.username = player.username;
      seat.color = player.color;
      seat.isBot = false;
      seat.avatarConfig = player.avatarConfig;
      okeyTableState.lastActionText = `${player.username} Okey 101 masasına oturdu (Koltuk ${idx + 1}).`;
      emitOkeyState('draw_clack');

      if (
        okeyTableState.status === 'waiting' &&
        okeyTableState.seats.every((s) => Boolean(s.playerId))
      ) {
        startNewOkeyRound(0);
      } else {
        scheduleBotTurnIfNeeded();
      }
    });

    socket.on('okey:leave', () => {
      removePlayerFromOkeySeats(socket.id);
    });

    socket.on('okey:fill_bots', () => {
      // Strictly require caller to be seated at the Okey table
      const callerSeat = okeyTableState.seats.find((s) => s.playerId === socket.id);
      if (!callerSeat) return;

      okeyTableState.seats.forEach((seat, idx) => {
        if (!seat.playerId) {
          const profile = OKEY_BOT_PROFILES[idx % OKEY_BOT_PROFILES.length];
          seat.playerId = `bot-seat-${idx}`;
          seat.username = profile.name;
          seat.color = profile.color;
          seat.isBot = true;
          seat.avatarConfig = sanitizeAvatarConfig(
            {
              characterType: 'preset',
              presetId: profile.presetId,
              outfitColor: profile.color
            },
            profile.color
          );
        }
      });

      startNewOkeyRound(callerSeat.seatIndex);
    });

    socket.on('okey:start_round', () => {
      const callerSeat = okeyTableState.seats.find((s) => s.playerId === socket.id);
      if (!callerSeat) return;
      if (!okeyTableState.seats.every((s) => Boolean(s.playerId))) return;
      startNewOkeyRound((okeyTableState.roundNumber + 1) % 4);
    });

    socket.on('okey:reorder_rack', (data: { rackTileIds: number[] }) => {
      const callerSeat = okeyTableState.seats.find((s) => s.playerId === socket.id);
      if (!callerSeat || !Array.isArray(data?.rackTileIds)) return;

      // Verify identical multiset of tile IDs so client cannot forge tiles
      if (data.rackTileIds.length !== callerSeat.rackTileIds.length) return;
      const currentSorted = [...callerSeat.rackTileIds].sort((a, b) => a - b);
      const nextSorted = [...data.rackTileIds].sort((a, b) => a - b);
      for (let i = 0; i < currentSorted.length; i++) {
        if (currentSorted[i] !== nextSorted[i]) return;
      }

      callerSeat.rackTileIds = [...data.rackTileIds];
      emitOkeyState();
    });

    socket.on('okey:draw_deck', () => {
      if (okeyTableState.status !== 'playing') return;
      const turnSeat = okeyTableState.seats[okeyTableState.currentTurnSeat];
      // Strict anti-griefing check: ONLY the seated active turn player can draw
      if (!turnSeat || turnSeat.playerId !== socket.id) return;
      if (okeyTableState.turnPhase !== 'need_draw') return;

      if (okeyDeck.length === 0) {
        finishOkeyRound(null, 'deck_empty');
        return;
      }

      const drawnTile = okeyDeck.shift()!;
      turnSeat.rackTileIds.push(drawnTile);
      okeyTableState.deckCount = okeyDeck.length;
      okeyTableState.turnPhase = 'need_discard';
      okeyTableState.mustUseTakenTileId = null;
      okeyTableState.lastActionText = `${turnSeat.username} ortadan taş çekti.`;

      emitOkeyState('draw_clack');
    });

    socket.on('okey:take_discard', () => {
      if (okeyTableState.status !== 'playing') return;
      const turnSeat = okeyTableState.seats[okeyTableState.currentTurnSeat];
      if (!turnSeat || turnSeat.playerId !== socket.id) return;
      if (okeyTableState.turnPhase !== 'need_draw') return;
      if (
        okeyTableState.lastDiscardTileId === null ||
        okeyTableState.lastDiscardSeat === null
      ) {
        return;
      }

      const takenTile = okeyTableState.lastDiscardTileId;
      const prevSeat = okeyTableState.seats[okeyTableState.lastDiscardSeat];

      // Verify player can legally open with this tile (or has already opened)
      const testHand = [...turnSeat.rackTileIds, takenTile];
      const testAnalysis = analyzeRackHand(testHand, okeyTableState.indicatorTileId);
      const canLegallyUse =
        turnSeat.hasOpened || testAnalysis.canOpenSeries || testAnalysis.canOpenPairs;

      if (!canLegallyUse) {
        turnSeat.penaltyScore += 101;
        okeyTableState.lastActionText = `${turnSeat.username} yandan taşı açacak eli olmadan çekmek istedi (+101 ceza)!`;
        emitOkeyState();
        return;
      }

      if (prevSeat && prevSeat.discards.length > 0) {
        prevSeat.discards.pop();
      }

      turnSeat.rackTileIds.push(takenTile);
      okeyTableState.lastDiscardTileId =
        prevSeat && prevSeat.discards.length > 0
          ? prevSeat.discards[prevSeat.discards.length - 1]
          : null;
      okeyTableState.turnPhase = 'need_discard';
      okeyTableState.mustUseTakenTileId = turnSeat.hasOpened ? null : takenTile;
      okeyTableState.lastActionText = `${turnSeat.username} yandan atılan taşı aldı!`;

      emitOkeyState('draw_clack');
    });

    socket.on('okey:open_melds', (data: { mode: 'series' | 'pairs' }) => {
      if (okeyTableState.status !== 'playing') return;
      const turnSeat = okeyTableState.seats[okeyTableState.currentTurnSeat];
      if (!turnSeat || turnSeat.playerId !== socket.id) return;

      const mode = data?.mode === 'pairs' ? 'pairs' : 'series';
      const ok = performSeatOpenMelds(turnSeat.seatIndex, mode);
      if (!ok && !turnSeat.hasOpened) {
        turnSeat.penaltyScore += 101;
        okeyTableState.lastActionText = `${turnSeat.username} geçersiz el açma denemesi yaptı (+101 ceza)!`;
        emitOkeyState();
      }
    });

    socket.on('okey:lay_off', (data: { tileId: number; meldId: string }) => {
      if (okeyTableState.status !== 'playing') return;
      const turnSeat = okeyTableState.seats[okeyTableState.currentTurnSeat];
      if (!turnSeat || turnSeat.playerId !== socket.id) return;
      if (okeyTableState.turnPhase !== 'need_discard' || !turnSeat.hasOpened) return;
      if (turnSeat.openMode === 'pairs') return; // Pairs openers cannot lay off onto series melds
      if (turnSeat.rackTileIds.length <= 1) return; // Must keep 1 tile to discard

      const tileId = Number(data?.tileId);
      const meld = okeyTableState.tableMelds.find((m) => m.id === data?.meldId);
      if (!meld || !turnSeat.rackTileIds.includes(tileId)) return;

      const check = checkTileLayOffOrOkeySwap(tileId, meld, okeyTableState.indicatorTileId);
      if (!check.canLayOff || !check.newTileIds) return;

      meld.tileIds = check.newTileIds;
      if (check.newPoints) meld.points = check.newPoints;
      const idx = turnSeat.rackTileIds.indexOf(tileId);
      if (idx !== -1) turnSeat.rackTileIds.splice(idx, 1);

      if (check.swappedOkeyTileId !== undefined) {
        turnSeat.rackTileIds.push(check.swappedOkeyTileId);
        okeyTableState.lastActionText = `${turnSeat.username} yerdeki Okey'i gerçek taşıyla değiştirdi!`;
      } else {
        okeyTableState.lastActionText = `${turnSeat.username} yerdeki pere taş işledi.`;
      }

      emitOkeyState('draw_clack');
    });

    socket.on('okey:discard', (data: { tileId: number }) => {
      if (okeyTableState.status !== 'playing') return;
      const turnSeat = okeyTableState.seats[okeyTableState.currentTurnSeat];
      if (!turnSeat || turnSeat.playerId !== socket.id) return;

      const tileId = Number(data?.tileId);
      performSeatDiscard(turnSeat.seatIndex, tileId, false);
    });

    // 3. Video state & playback synchronization (Enforces Queue Control Mode)
    socket.on(
      'video:set',
      (data: {
        videoId: string;
        title: string;
        url: string;
        sourceType?: MediaSourceType;
        resolvedStreamUrl?: string;
        proxyStreamUrl?: string;
        preferProxyStream?: boolean;
        detectedProvider?: string;
        embedUrl?: string;
        alternatives?: MediaAlternativeSource[];
        subtitles?: MediaSubtitleTrack[];
        detectionSummary?: string;
        duration?: number;
      }) => {
        const player = players.get(socket.id);
        if (!player) return;

        if (!canControlMedia(player)) {
          socket.emit('permission:denied', {
            message:
              'Queue Control Mode is currently set to Staff Only (Admins & Moderators). Regular users cannot change or play videos.'
          });
          return;
        }

        const username = player.username;
        const color = player.color;
        const dur = data.duration || KNOWN_DURATIONS[data.videoId] || 0;

        const now = Date.now();
        lastAdvanceAt = now;
        cinemaState = {
          videoId: String(data.videoId || '').slice(0, 1200),
          title: String(data.title || 'Custom Video').slice(0, 120),
          url: isSafeClientMediaUrl(data.url) ? data.url.slice(0, 2048) : '',
          sourceType: data.sourceType,
          resolvedStreamUrl: isSafeClientMediaUrl(data.resolvedStreamUrl)
            ? data.resolvedStreamUrl?.slice(0, 1400)
            : undefined,
          proxyStreamUrl: isSafeClientMediaUrl(data.proxyStreamUrl)
            ? data.proxyStreamUrl?.slice(0, 2048)
            : undefined,
          preferProxyStream: Boolean(data.preferProxyStream),
          detectedProvider: data.detectedProvider
            ? String(data.detectedProvider).slice(0, 64)
            : undefined,
          embedUrl: isSafeClientMediaUrl(data.embedUrl)
            ? data.embedUrl?.slice(0, 1400)
            : undefined,
          alternatives: sanitizeMediaAlternatives(data.alternatives),
          subtitles: sanitizeMediaSubtitles(data.subtitles),
          detectionSummary: data.detectionSummary
            ? String(data.detectionSummary).slice(0, 140)
            : undefined,
          duration: dur,
          playing: true,
          isPaused: false,
          currentTime: 0,
          pausedAtElapsed: 0,
          startedAt: now,
          serverTime: now,
          requestedBy: username,
          requestedByColor: color,
          scheduledBreak: cinemaState.scheduledBreak
        };

        io.emit('video:updated', { cinemaState: getSyncedCinemaState() });

        if (isStaff(player)) {
          addAuditLog({
            actorUid: player.uid,
            actorUsername: player.username,
            actorRole: player.role,
            actionType: 'media_control',
            targetUsername: cinemaState.title,
            details: `Loaded video "${cinemaState.title}" (${data.videoId})`
          });
        }

        const videoMsg: ChatMessage = {
          id: `vid-${Date.now()}`,
          senderId: 'system',
          username: 'Projector',
          color: '#f59e0b',
          text: `Now Playing: "${cinemaState.title}" requested by ${username}.`,
          timestamp: Date.now()
        };
        chatMessages.push(videoMsg);
        io.emit('chat:new_message', videoMsg);
      }
    );

    socket.on('video:duration', (data: { videoId: string; duration: number }) => {
      if (
        data.videoId === cinemaState.videoId &&
        typeof data.duration === 'number' &&
        data.duration > 5
      ) {
        const cleanDur = Math.ceil(data.duration);
        if (cinemaState.duration === 0 || Math.abs(cinemaState.duration - cleanDur) > 2) {
          cinemaState.duration = cleanDur;
          KNOWN_DURATIONS[data.videoId] = cleanDur;
        }
      }
    });

    socket.on('video:request_sync', () => {
      socket.emit('video:sync', { cinemaState: getSyncedCinemaState() });
    });

    socket.on('video:ended', (data: { videoId: string }) => {
      if (data.videoId === cinemaState.videoId) {
        const elapsed = getCalculatedCinemaTime();
        const minRequiredElapsed =
          cinemaState.duration > 10 ? Math.max(5, cinemaState.duration - 6) : 5;
        if (elapsed >= minRequiredElapsed) {
          advanceToNextVideo(false);
        }
      }
    });

    socket.on('video:playback', (data: { playing: boolean; currentTime?: number }) => {
      const player = players.get(socket.id);
      if (!player) return;

      if (!canControlMedia(player)) {
        socket.emit('permission:denied', {
          message:
            'Queue Control Mode is set to Staff Only (Admins & Moderators). Only staff can pause or resume playback.'
        });
        return;
      }

      const now = Date.now();
      const elapsed =
        typeof data.currentTime === 'number' ? data.currentTime : getCalculatedCinemaTime();

      if (data.playing) {
        cinemaState.playing = true;
        cinemaState.isPaused = false;
        cinemaState.pausedAtElapsed = elapsed;
        cinemaState.currentTime = elapsed;
        cinemaState.startedAt = now - elapsed * 1000;
      } else {
        cinemaState.playing = false;
        cinemaState.isPaused = true;
        cinemaState.pausedAtElapsed = elapsed;
        cinemaState.currentTime = elapsed;
      }
      cinemaState.serverTime = now;

      io.emit('video:updated', { cinemaState: getSyncedCinemaState() });

      if (isStaff(player)) {
        addAuditLog({
          actorUid: player.uid,
          actorUsername: player.username,
          actorRole: player.role,
          actionType: 'media_control',
          targetUsername: cinemaState.title,
          details: `${data.playing ? 'Resumed' : 'Paused'} video at ${Math.floor(elapsed)}s`
        });
      }
    });

    const handleMediaSeek = (data: { targetSeconds?: number; currentTime?: number }) => {
      const player = players.get(socket.id);
      if (!canControlMedia(player)) {
        socket.emit('permission:denied', {
          message: 'Queue Control Mode is set to Staff Only (Admins & Moderators).'
        });
        return;
      }

      const rawTarget =
        typeof data?.targetSeconds === 'number'
          ? data.targetSeconds
          : typeof data?.currentTime === 'number'
          ? data.currentTime
          : 0;
      const target = Math.max(0, rawTarget);
      const now = Date.now();
      cinemaState.currentTime = target;
      cinemaState.pausedAtElapsed = target;
      cinemaState.startedAt = now - target * 1000;
      cinemaState.serverTime = now;

      // Ensure ongoing playback continues counting forward from the seeked point unless an intermission break is active
      if (!cinemaState.scheduledBreak?.isActive) {
        cinemaState.playing = true;
        cinemaState.isPaused = false;
      }

      const synced = getSyncedCinemaState();
      io.emit('media:seek', { targetSeconds: target, cinemaState: synced });
      io.emit('video:updated', { cinemaState: synced });
    };

    socket.on('media:seek', handleMediaSeek);
    socket.on('video:seek', handleMediaSeek);

    // Synchronize Auditorium Booth & House Lighting State across all connected players
    socket.on(
      'booth:update_state',
      (data: {
        lightingOverride?: 'auto' | 'dim' | 'intermission' | 'bright';
        ltcgiIntensity?: number;
        doorsMode?: 'auto' | 'locked_open';
        autoPlayNext?: boolean;
      }) => {
        const player = players.get(socket.id);
        if (!canControlMedia(player)) {
          socket.emit('permission:denied', {
            message:
              'Queue Control Mode is set to Staff Only (Admins & Moderators). Only staff can adjust auditorium lights & booth controls.'
          });
          return;
        }

        const validOverrides = ['auto', 'dim', 'intermission', 'bright'] as const;
        if (data.lightingOverride && validOverrides.includes(data.lightingOverride)) {
          sharedBoothState.lightingOverride = data.lightingOverride;
          // Reset server lightingMode to 'auto' so the booth lighting override applies cleanly across all clients
          if (serverSettings.lightingMode !== 'auto') {
            serverSettings.lightingMode = 'auto';
            io.emit('server:lighting_updated', { lightingMode: 'auto' });
            io.emit('server:settings_updated', serverSettings);
          }
        }
        if (typeof data.ltcgiIntensity === 'number' && Number.isFinite(data.ltcgiIntensity)) {
          sharedBoothState.ltcgiIntensity = Math.max(0, Math.min(1, data.ltcgiIntensity));
        }
        if (data.doorsMode === 'auto' || data.doorsMode === 'locked_open') {
          sharedBoothState.doorsMode = data.doorsMode;
        }
        if (typeof data.autoPlayNext === 'boolean') {
          sharedBoothState.autoPlayNext = data.autoPlayNext;
        }

        io.emit('booth:state_updated', sharedBoothState);
      }
    );

    socket.on(
      'queue:add',
      (data: {
        videoId: string;
        title: string;
        url: string;
        sourceType?: MediaSourceType;
        resolvedStreamUrl?: string;
        proxyStreamUrl?: string;
        preferProxyStream?: boolean;
        detectedProvider?: string;
        embedUrl?: string;
        alternatives?: MediaAlternativeSource[];
        subtitles?: MediaSubtitleTrack[];
        detectionSummary?: string;
        duration?: number;
      }) => {
        const player = players.get(socket.id);
        if (!canControlMedia(player)) {
          socket.emit('permission:denied', {
            message:
              'Queue Control Mode is set to Staff Only (Admins & Moderators). Regular users cannot add videos to the queue.'
          });
          return;
        }

        const item: QueueItem = {
          id: `q-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
          videoId: String(data.videoId || '').slice(0, 1200),
          title: String(data.title || 'Queued Video').slice(0, 120),
          url: isSafeClientMediaUrl(data.url) ? data.url.slice(0, 2048) : '',
          sourceType: data.sourceType,
          resolvedStreamUrl: isSafeClientMediaUrl(data.resolvedStreamUrl)
            ? data.resolvedStreamUrl?.slice(0, 1400)
            : undefined,
          proxyStreamUrl: isSafeClientMediaUrl(data.proxyStreamUrl)
            ? data.proxyStreamUrl?.slice(0, 2048)
            : undefined,
          preferProxyStream: Boolean(data.preferProxyStream),
          detectedProvider: data.detectedProvider
            ? String(data.detectedProvider).slice(0, 64)
            : undefined,
          embedUrl: isSafeClientMediaUrl(data.embedUrl)
            ? data.embedUrl?.slice(0, 1400)
            : undefined,
          alternatives: sanitizeMediaAlternatives(data.alternatives),
          subtitles: sanitizeMediaSubtitles(data.subtitles),
          detectionSummary: data.detectionSummary
            ? String(data.detectionSummary).slice(0, 140)
            : undefined,
          duration: data.duration || KNOWN_DURATIONS[data.videoId] || 0,
          addedBy: player ? player.username : 'Anonymous',
          addedByColor: player ? player.color : '#3b82f6'
        };
        videoQueue.push(item);
        io.emit('queue:updated', videoQueue);

        const queueMsg: ChatMessage = {
          id: `qmsg-${Date.now()}`,
          senderId: 'system',
          username: 'Queue',
          color: '#38bdf8',
          text: `Added "${item.title}" to the video queue.`,
          timestamp: Date.now()
        };
        chatMessages.push(queueMsg);
        io.emit('chat:new_message', queueMsg);
      }
    );

    socket.on('queue:skip', () => {
      const player = players.get(socket.id);
      if (!canControlMedia(player)) {
        socket.emit('permission:denied', {
          message:
            'Queue Control Mode is set to Staff Only (Admins & Moderators). Regular users cannot skip videos.'
        });
        return;
      }

      if (player && isStaff(player)) {
        addAuditLog({
          actorUid: player.uid,
          actorUsername: player.username,
          actorRole: player.role,
          actionType: 'media_control',
          targetUsername: cinemaState.title,
          details: `Skipped current video "${cinemaState.title}"`
        });
      }
      advanceToNextVideo(true);
    });

    // =========================================================================
    // 4. Hierarchical Admin & Moderator Actions (Server-Side Verified)
    // =========================================================================

    socket.on('admin:request_sync', () => {
      const caller = players.get(socket.id);
      if (!isStaff(caller)) return;
      broadcastAdminSync();
    });

    // Update Global Server Settings (Queue Control Mode & Auth Mode)
    socket.on(
      'admin:update_server_settings',
      (data: {
        authMode?: AuthAccessMode;
        queueControlMode?: QueueControlMode;
        whitelistedIdentifiers?: string[];
        lightingMode?: CinemaLightingMode;
      }) => {
        const caller = players.get(socket.id);
        if (!caller || !isStaff(caller)) {
          socket.emit('mod:error', {
            message: 'Only Cinema Staff can update room settings.'
          });
          return;
        }

        // Only Admins can toggle Auth Mode / Whitelist; both Admins and Mods can toggle Queue Control Mode
        if (data.authMode && caller.role === 'admin') {
          serverSettings.authMode = data.authMode;
        }
        if (Array.isArray(data.whitelistedIdentifiers) && caller.role === 'admin') {
          const cleaned = Array.from(
            new Set([
              'admin',
              ...data.whitelistedIdentifiers.map((s) => String(s).trim()).filter(Boolean)
            ])
          );
          serverSettings.whitelistedIdentifiers = cleaned;
        }
        if (data.queueControlMode) {
          serverSettings.queueControlMode = data.queueControlMode;
        }
        if (data.lightingMode) {
          const validModes: CinemaLightingMode[] = ['auto', 'cinema_dim', 'concert_mode', 'maintenance'];
          if (validModes.includes(data.lightingMode)) {
            serverSettings.lightingMode = data.lightingMode;
            sharedBoothState.lightingOverride = 'auto';
            io.emit('server:lighting_updated', { lightingMode: data.lightingMode });
            io.emit('booth:state_updated', sharedBoothState);
          }
        }

        io.emit('server:settings_updated', serverSettings);
        broadcastAdminSync();

        addAuditLog({
          actorUid: caller.uid,
          actorUsername: caller.username,
          actorRole: caller.role,
          actionType: 'settings_change',
          targetUsername: 'Server Config',
          details: `Auth: ${serverSettings.authMode}, Queue: ${serverSettings.queueControlMode}, Lighting: ${serverSettings.lightingMode || 'auto'}`
        });
      }
    );

    // Tab 1: Staff Lighting Preset Trigger (Mod + Admin)
    socket.on('admin:set_lighting', (data: { lightingMode: CinemaLightingMode }) => {
      const caller = players.get(socket.id);
      if (!caller || !isStaff(caller)) {
        socket.emit('mod:error', {
          message: 'Only Cinema Staff (Admin & Moderators) can trigger lighting modes.'
        });
        return;
      }

      const validModes: CinemaLightingMode[] = ['auto', 'cinema_dim', 'concert_mode', 'maintenance'];
      if (!validModes.includes(data.lightingMode)) return;

      serverSettings.lightingMode = data.lightingMode;
      sharedBoothState.lightingOverride = 'auto';
      io.emit('server:lighting_updated', { lightingMode: data.lightingMode });
      io.emit('booth:state_updated', sharedBoothState);
      io.emit('server:settings_updated', serverSettings);
      broadcastAdminSync();

      const modeLabels: Record<CinemaLightingMode, string> = {
        auto: 'Auto (Cinema Default)',
        cinema_dim: 'Cinema Dim',
        concert_mode: 'Concert Mode',
        maintenance: 'Maintenance Lights'
      };

      addAuditLog({
        actorUid: caller.uid,
        actorUsername: caller.username,
        actorRole: caller.role,
        actionType: 'lighting_change',
        targetUsername: 'Theatre Lights',
        details: `Triggered lighting mode: ${modeLabels[data.lightingMode]}`
      });

      const sysMsg: ChatMessage = {
        id: `light-${Date.now()}`,
        senderId: 'system',
        username: 'Lighting System',
        color: '#fbbf24',
        text: `💡 ${caller.username} set cinema lighting to "${modeLabels[data.lightingMode]}".`,
        timestamp: Date.now()
      };
      chatMessages.push(sysMsg);
      io.emit('chat:new_message', sysMsg);
    });

    // Scheduled Intermission Break Handlers (Accessible via Media Modal [U], Staff Dashboard [P] & Projection Booth)
    const handleSetBreakSocket = (data: {
      mode: 'video_timestamp' | 'clock_time' | 'immediate';
      targetVideoSeconds?: number;
      targetClockTime?: string;
      durationMinutes: number;
      reason?: string;
    }) => {
      const caller = players.get(socket.id);
      if (!caller || !canControlMedia(caller)) {
        socket.emit('permission:denied', {
          message: 'Queue Control Mode is set to Staff Only. Ask staff to trigger an intermission.'
        });
        return;
      }

      const durMins = Math.max(1, Math.min(60, Number(data.durationMinutes) || 5));
      const reason = (data.reason || 'Sinema Molası & Mısır Arası (Popcorn Intermission)').trim().slice(0, 120);
      const now = Date.now();
      const isImmediate = data.mode === 'immediate';

      cinemaState.scheduledBreak = {
        id: `brk-${now}`,
        mode: data.mode,
        targetVideoSeconds: data.targetVideoSeconds,
        targetClockTime: data.targetClockTime,
        durationMinutes: durMins,
        reason,
        scheduledBy: caller.username,
        isActive: isImmediate,
        breakStartedAt: isImmediate ? now : undefined,
        breakEndsAt: isImmediate ? now + durMins * 60 * 1000 : undefined
      };

      if (isImmediate) {
        pauseCinemaVideoForBreak();
      }

      io.emit('video:updated', { cinemaState: getSyncedCinemaState() });

      addAuditLog({
        actorUid: caller.uid,
        actorUsername: caller.username,
        actorRole: caller.role,
        actionType: 'scheduled_break',
        targetUsername: 'All Players',
        details: isImmediate
          ? `Started immediate ${durMins}m break: "${reason}"`
          : data.mode === 'clock_time'
          ? `Scheduled ${durMins}m break at ${data.targetClockTime}: "${reason}"`
          : `Scheduled ${durMins}m break at video minute ${Math.round((data.targetVideoSeconds || 0) / 60)}m`
      });

      const sysMsg: ChatMessage = {
        id: `brk-plan-${now}`,
        senderId: 'system',
        username: 'Intermission Bell',
        color: '#f59e0b',
        text: isImmediate
          ? `🍿 ${caller.username} ${durMins} dakikalık sinema molası başlattı: ${reason}`
          : `⏰ ${caller.username} ${durMins} dakikalık sinema molası planladı (${
              data.mode === 'clock_time'
                ? `Saat: ${data.targetClockTime}`
                : `Video Dakikası: ${Math.floor((data.targetVideoSeconds || 0) / 60)}dk ${Math.floor((data.targetVideoSeconds || 0) % 60)}sn`
            }).`,
        timestamp: now
      };
      chatMessages.push(sysMsg);
      io.emit('chat:new_message', sysMsg);
    };

    const handleClearBreakSocket = () => {
      const caller = players.get(socket.id);
      if (!caller || !canControlMedia(caller)) {
        socket.emit('permission:denied', {
          message: 'Queue Control Mode is set to Staff Only.'
        });
        return;
      }

      const wasActive = cinemaState.scheduledBreak?.isActive;
      cinemaState.scheduledBreak = null;
      if (wasActive) {
        resumeCinemaVideoAfterBreak();
      }
      io.emit('video:updated', { cinemaState: getSyncedCinemaState() });

      addAuditLog({
        actorUid: caller.uid,
        actorUsername: caller.username,
        actorRole: caller.role,
        actionType: 'scheduled_break',
        targetUsername: 'All Players',
        details: 'Cancelled scheduled/active intermission break and resumed movie'
      });

      const resumeMsg: ChatMessage = {
        id: `brk-resumed-${Date.now()}`,
        senderId: 'system',
        username: 'Intermission Bell',
        color: '#10b981',
        text: `🎬 ${caller.username} arayı sonlandırdı, film devam ediyor!`,
        timestamp: Date.now()
      };
      chatMessages.push(resumeMsg);
      io.emit('chat:new_message', resumeMsg);
    };

    socket.on('mod:set_break', handleSetBreakSocket);
    socket.on('media:set_break', handleSetBreakSocket);
    socket.on('mod:clear_break', handleClearBreakSocket);
    socket.on('media:clear_break', handleClearBreakSocket);

    // Tab 2: User Moderation - Mute Chat / Mute Voice (Mod + Admin, with strict hierarchy protection)
    socket.on(
      'mod:mute_user',
      (data: { targetSocketId?: string; targetUid?: string; muteType: 'chat' | 'voice'; muted: boolean }) => {
        const caller = players.get(socket.id);
        if (!isStaff(caller)) return;

        let targetPlayer = data.targetSocketId ? players.get(data.targetSocketId) : undefined;
        if (!targetPlayer && data.targetUid) {
          for (const p of players.values()) {
            if (p.uid === data.targetUid) {
              targetPlayer = p;
              break;
            }
          }
        }

        const targetUid = targetPlayer?.uid || data.targetUid || '';
        const targetRecord = registeredUsers.get(targetUid);
        const targetRole: UserRole = targetPlayer?.role || targetRecord?.role || 'user';
        const targetName = targetPlayer?.username || targetRecord?.username || 'User';

        if (caller!.role === 'moderator' && targetRole !== 'user') {
          socket.emit('mod:error', {
            message: 'Moderators cannot restrict or modify other Moderators or Admins.'
          });
          return;
        }

        if (targetPlayer) {
          if (data.muteType === 'chat') {
            targetPlayer.isMutedChat = data.muted;
          } else {
            targetPlayer.isMutedVoice = data.muted;
            io.to(targetPlayer.id).emit('mod:voice_mute_enforced', {
              isMutedVoice: data.muted
            });
          }
          io.emit('player:moderation_updated', {
            id: targetPlayer.id,
            uid: targetPlayer.uid,
            role: targetPlayer.role,
            isMutedChat: targetPlayer.isMutedChat,
            isMutedVoice: targetPlayer.isMutedVoice
          });
        }

        if (targetRecord) {
          if (data.muteType === 'chat') targetRecord.isMutedChat = data.muted;
          else targetRecord.isMutedVoice = data.muted;
        }

        addAuditLog({
          actorUid: caller!.uid,
          actorUsername: caller!.username,
          actorRole: caller!.role,
          actionType: data.muteType === 'chat' ? 'mute_chat' : 'mute_voice',
          targetUsername: targetName,
          details: `${data.muted ? 'Muted' : 'Unmuted'} ${data.muteType} for ${targetName}`
        });
      }
    );

    // Tab 2: Kick / Ban User from Server (Mod + Admin, with strict hierarchy protection)
    socket.on(
      'mod:kick_ban',
      (data: { targetSocketId?: string; targetUid?: string; ban: boolean; reason?: string }) => {
        const caller = players.get(socket.id);
        if (!isStaff(caller)) return;

        let targetPlayer = data.targetSocketId ? players.get(data.targetSocketId) : undefined;
        if (!targetPlayer && data.targetUid) {
          for (const p of players.values()) {
            if (p.uid === data.targetUid) {
              targetPlayer = p;
              break;
            }
          }
        }

        const targetUid = targetPlayer?.uid || data.targetUid || '';
        const targetRecord = registeredUsers.get(targetUid);
        const targetRole: UserRole = targetPlayer?.role || targetRecord?.role || 'user';
        const targetName = targetPlayer?.username || targetRecord?.username || 'User';

        if (caller!.role === 'moderator' && targetRole !== 'user') {
          socket.emit('mod:error', {
            message: 'Moderators cannot kick or ban other Moderators or Admins.'
          });
          return;
        }

        if (targetUid === caller!.uid) return;

        if (targetRecord) {
          targetRecord.isBanned = data.ban;
        }

        if (targetPlayer) {
          io.to(targetPlayer.id).emit('mod:kicked', {
            reason:
              data.reason ||
              (data.ban
                ? `You have been banned from TheatreTogether by ${caller!.username}.`
                : `You have been kicked from the cinema by ${caller!.username}.`)
          });
          const targetSock = io.sockets.sockets.get(targetPlayer.id);
          players.delete(targetPlayer.id);
          io.emit('player:left', { id: targetPlayer.id });
          targetSock?.disconnect(true);
        }

        if (data.ban) {
          const targetSock = targetPlayer ? io.sockets.sockets.get(targetPlayer.id) : undefined;
          const targetIp = targetSock ? getClientIp(targetSock) : (targetRecord?.ip || '');
          const banId = `ban_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
          const banRecord: BannedRecord = {
            id: banId,
            uid: targetUid || undefined,
            ip: targetIp || undefined,
            username: targetName,
            reason: data.reason || 'Kicked and banned by staff',
            bannedBy: caller!.username,
            bannedByUid: caller!.uid,
            bannedAt: Date.now()
          };
          bannedRecords.set(banId, banRecord);
          if (targetIp) bannedIPs.add(targetIp);
          if (targetUid) bannedUIDs.add(targetUid);
          saveBans();
          io.emit('admin:bans_updated', Array.from(bannedRecords.values()));
        }

        addAuditLog({
          actorUid: caller!.uid,
          actorUsername: caller!.username,
          actorRole: caller!.role,
          actionType: data.ban ? 'ban' : 'kick_ban',
          targetUsername: targetName,
          details: `${data.ban ? 'Banned' : 'Kicked'} ${targetName} (${data.reason || 'Policy violation'})`
        });
      }
    );

    // Direct Ban Manager socket actions
    socket.on('admin:ban_user', (data: { uid?: string; ip?: string; username?: string; reason?: string }) => {
      const caller = players.get(socket.id);
      if (!isStaff(caller)) return;

      const cleanUid = String(data.uid || '').trim();
      const cleanIp = String(data.ip || '').trim();
      const cleanName = String(data.username || cleanUid || cleanIp || 'Banned User').trim().slice(0, 32);
      const cleanReason = String(data.reason || 'Admin tarafından yasaklandı').trim().slice(0, 160);

      if (!cleanUid && !cleanIp) return;
      if (cleanUid === defaultAdminUid || cleanName.toLowerCase() === 'admin') return;

      const banId = `ban_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const banRecord: BannedRecord = {
        id: banId,
        uid: cleanUid || undefined,
        ip: cleanIp || undefined,
        username: cleanName,
        reason: cleanReason,
        bannedBy: caller!.username,
        bannedByUid: caller!.uid,
        bannedAt: Date.now()
      };

      bannedRecords.set(banId, banRecord);
      if (cleanIp) bannedIPs.add(cleanIp);
      if (cleanUid) {
        bannedUIDs.add(cleanUid);
        const reg = registeredUsers.get(cleanUid);
        if (reg) reg.isBanned = true;
      }
      saveBans();

      // Kick matching connected players
      players.forEach((p, sockId) => {
        const pSock = io.sockets.sockets.get(sockId);
        const pIp = pSock ? getClientIp(pSock) : '';
        if ((cleanUid && p.uid === cleanUid) || (cleanIp && pIp === cleanIp)) {
          pSock?.emit('mod:kicked', { reason: cleanReason });
          players.delete(sockId);
          io.emit('player:left', { id: sockId });
          pSock?.disconnect(true);
        }
      });

      io.emit('admin:bans_updated', Array.from(bannedRecords.values()));
      broadcastAdminSync();

      addAuditLog({
        actorUid: caller!.uid,
        actorUsername: caller!.username,
        actorRole: caller!.role,
        actionType: 'ban',
        targetUsername: cleanName,
        details: `Yasaklandı: ${cleanName} (UID: ${cleanUid || 'Yok'}, IP: ${cleanIp || 'Yok'}) - Sebep: ${cleanReason}`
      });
    });

    socket.on('admin:unban_user', (data: { banId?: string; uid?: string; ip?: string }) => {
      const caller = players.get(socket.id);
      if (!isStaff(caller)) return;

      const { banId, uid, ip } = data;
      let targetBan: BannedRecord | undefined;

      if (banId && bannedRecords.has(String(banId))) {
        targetBan = bannedRecords.get(String(banId));
      } else {
        for (const b of bannedRecords.values()) {
          if ((uid && b.uid === String(uid).trim()) || (ip && b.ip === String(ip).trim())) {
            targetBan = b;
            break;
          }
        }
      }

      const unbannedName = targetBan?.username || uid || ip || 'User';

      if (targetBan) {
        bannedRecords.delete(targetBan.id);
        if (targetBan.ip) bannedIPs.delete(targetBan.ip);
        if (targetBan.uid) {
          bannedUIDs.delete(targetBan.uid);
          const reg = registeredUsers.get(targetBan.uid);
          if (reg) reg.isBanned = false;
        }
      }
      if (uid) {
        bannedUIDs.delete(String(uid).trim());
        const reg = registeredUsers.get(String(uid).trim());
        if (reg) reg.isBanned = false;
      }
      if (ip) {
        bannedIPs.delete(String(ip).trim());
      }
      saveBans();

      io.emit('admin:bans_updated', Array.from(bannedRecords.values()));
      broadcastAdminSync();

      addAuditLog({
        actorUid: caller!.uid,
        actorUsername: caller!.username,
        actorRole: caller!.role,
        actionType: 'unban',
        targetUsername: unbannedName,
        details: `Yasak kaldırıldı: ${unbannedName} (UID: ${uid || targetBan?.uid || 'Yok'}, IP: ${ip || targetBan?.ip || 'Yok'})`
      });
    });

    // Tab 4: Staff Management - Promote / Demote Moderator (Admin-only)
    socket.on(
      'admin:set_role',
      (data: { targetUid: string; newRole: 'moderator' | 'user' }) => {
        const caller = players.get(socket.id);
        if (!caller || caller.role !== 'admin') {
          socket.emit('mod:error', {
            message: 'Only Admins can promote or revoke Moderator privileges.'
          });
          return;
        }

        const targetRecord = registeredUsers.get(data.targetUid);
        if (targetRecord && targetRecord.role === 'admin') {
          return;
        }

        if (targetRecord) {
          targetRecord.role = data.newRole;
        }

        for (const acc of userAccounts.values()) {
          if (acc.uid === data.targetUid) {
            acc.role = data.newRole;
          }
        }

        let targetName = targetRecord?.username || data.targetUid;
        for (const p of players.values()) {
          if (p.uid === data.targetUid) {
            p.role = data.newRole;
            targetName = p.username;
            io.to(p.id).emit('player:role_updated', { role: data.newRole });
            io.emit('player:moderation_updated', {
              id: p.id,
              uid: p.uid,
              role: p.role,
              isMutedChat: p.isMutedChat,
              isMutedVoice: p.isMutedVoice
            });
          }
        }

        addAuditLog({
          actorUid: caller.uid,
          actorUsername: caller.username,
          actorRole: caller.role,
          actionType: 'role_change',
          targetUsername: targetName,
          details: `Changed ${targetName}'s role to ${data.newRole.toUpperCase()}`
        });
      }
    );

    // 5. Live Chat (Enforces Server-Side Chat Mute)
    socket.on('chat:send', (data: { text: string }) => {
      const player = players.get(socket.id);
      if (!player) return;

      if (player.isMutedChat) {
        socket.emit('chat:new_message', {
          id: `muted-${Date.now()}`,
          senderId: 'system',
          username: 'Moderation',
          color: '#ef4444',
          text: '🔇 You are currently muted in text chat by a moderator.',
          timestamp: Date.now()
        });
        return;
      }

      const cleanText = (data.text || '').trim().slice(0, 200);
      if (!cleanText) return;

      const message: ChatMessage = {
        id: `msg-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
        senderId: socket.id,
        username: player.username,
        color: player.color,
        role: player.role,
        text: cleanText,
        timestamp: Date.now()
      };

      chatMessages.push(message);
      if (chatMessages.length > 80) chatMessages.shift();

      io.emit('chat:new_message', message);
    });

    // 6. Emote & Dance Wheel Sync + Reactions & Popcorn Grab
    socket.on('player-emote', (data: { emoteName?: string | null }) => {
      const player = players.get(socket.id);
      if (!player) return;

      const emoteName = data?.emoteName ? String(data.emoteName).slice(0, 24) : null;
      player.activeEmote = emoteName;

      io.emit('player-emote', {
        id: socket.id,
        emoteName
      });
    });

    socket.on('player:grab_popcorn', () => {
      const player = players.get(socket.id);
      if (!player) return;

      io.emit('player:popcorn_munched', {
        id: socket.id,
        username: player.username,
        timestamp: Date.now(),
        duration: 5000
      });
    });

    socket.on('reaction:send', (data: { emoji: string }) => {
      const player = players.get(socket.id);
      if (!player) return;

      io.emit('player:reaction', {
        id: socket.id,
        username: player.username,
        emoji: (data.emoji || '🍿').slice(0, 16),
        timestamp: Date.now()
      });
    });

    // 7. WebRTC Mesh Signaling + Live 3D Proximity Voice Stream Relay (Enforces Voice Mute)
    socket.on('webrtc:offer', (data: { to: string; offer: any }) => {
      const player = players.get(socket.id);
      if (player?.isMutedVoice) return;
      io.to(data.to).emit('webrtc:offer', {
        from: socket.id,
        offer: data.offer
      });
    });

    socket.on('webrtc:answer', (data: { to: string; answer: any }) => {
      io.to(data.to).emit('webrtc:answer', {
        from: socket.id,
        answer: data.answer
      });
    });

    socket.on('webrtc:ice-candidate', (data: { to: string; candidate: any }) => {
      io.to(data.to).emit('webrtc:ice-candidate', {
        from: socket.id,
        candidate: data.candidate
      });
    });

    socket.on(
      'voice:stream',
      (data: { pcm: ArrayBuffer | number[]; sampleRate?: number; level?: number }) => {
        const player = players.get(socket.id);
        if (!player || player.isMutedVoice || player.isSelfMuted) return;
        if (!data || !data.pcm) return;

        socket.broadcast.emit('voice:stream', {
          id: socket.id,
          pcm: data.pcm,
          sampleRate: data.sampleRate || 16000,
          level: typeof data.level === 'number' ? data.level : 0.5
        });
      }
    );

    socket.on('player:speaking', (data: { isSpeaking: boolean; level?: number }) => {
      const player = players.get(socket.id);
      if (!player) return;
      const canSpeak = !player.isMutedVoice && !player.isSelfMuted;
      socket.broadcast.emit('player:speaking_updated', {
        id: socket.id,
        isSpeaking: canSpeak && !!data?.isSpeaking,
        level: canSpeak && data?.isSpeaking ? Math.min(1, Math.max(0, Number(data.level) || 0.4)) : 0
      });
    });

    // 8. Disconnect
    socket.on('disconnect', () => {
      removePlayerFromOkeySeats(socket.id);
      const player = players.get(socket.id);
      if (player) {
        players.delete(socket.id);
        socket.broadcast.emit('player:left', { id: socket.id, uid: player.uid });

        const reg = registeredUsers.get(player.uid);
        if (reg) reg.lastSeenAt = Date.now();

        addAuditLog({
          actorUid: player.uid,
          actorUsername: player.username,
          actorRole: player.role,
          actionType: 'leave',
          targetUsername: player.username,
          details: `Disconnected from cinema (${player.zone})`
        });
      }
    });
  });

  app.get('/health', (_req, res) => {
    res.status(200).send('OK');
  });

  app.get('/healthz', (_req, res) => {
    res.status(200).send('ok');
  });

  app.get('/api/health', (_req, res) => {
    res.status(200).json({
      status: 'ok',
      playersCount: players.size,
      currentVideo: cinemaState.title,
      currentTime: getCalculatedCinemaTime(),
      serverSettings
    });
  });

  let viteMiddleware: any = null;

  if (isProd) {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distPath, 'index.html'));
    });
  } else {
    app.use((req, res, next) => {
      if (viteMiddleware) {
        return viteMiddleware(req, res, next);
      }
      if (req.method === 'GET' && (req.path === '/' || req.path === '/index.html')) {
        const builtIndex = path.resolve(__dirname, 'dist', 'index.html');
        const rootIndex = path.resolve(__dirname, 'index.html');
        if (fs.existsSync(builtIndex)) {
          return res.status(200).sendFile(builtIndex);
        }
        if (fs.existsSync(rootIndex)) {
          return res.status(200).sendFile(rootIndex);
        }
        return res.status(200).send('<!doctype html><html><body>Starting TheatreTogether...</body></html>');
      }
      next();
    });
  }

  // Bind port immediately on 0.0.0.0:(process.env.PORT || 3000) so Cloud Run startup probes pass immediately
  server.listen(PORT, '0.0.0.0', () => {
    console.log(`[TheatreTogether Server] Running on http://0.0.0.0:${PORT} (mode: ${isProd ? 'production' : 'development'})`);
  });

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa'
    });
    viteMiddleware = vite.middlewares;
  }
}

startServer().catch((err) => {
  console.error('[TheatreTogether Server] Failed to start:', err);
});
