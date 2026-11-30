import * as THREE from 'three';

export type UserRole = 'admin' | 'moderator' | 'user';

export type AuthAccessMode = 'open_access' | 'strict_whitelist';
export type QueueControlMode = 'public' | 'staff_only';

export type AvatarArchetype =
  | 'street_hoodie'
  | 'varsity_jacket'
  | 'cinema_suit'
  | 'cozy_oversized'
  | 'techwear_vest'
  // Legacy compatibility
  | 'classic_minimal'
  | 'cinema_pro'
  | 'neo_cyber'
  | 'cozy_knitted'
  | 'urban_street'
  | 'human'
  | 'cyber_robot'
  | 'cat_ears'
  | 'popcorn_mascot'
  | 'astro_helmet';

export type AvatarOutfitStyle =
  | 'casual_hoodie'
  | 'cinema_tuxedo'
  | 'neon_cyber_jacket'
  | 'varsity_jacket'
  | string;

export type AvatarPresetId =
  | 'gmod_citizen'
  | 'gmod_agent'
  | 'gmod_rebel'
  | 'gmod_scientist'
  | 'blocky_builder'
  | 'blocky_explorer'
  | 'brick_classic'
  | 'cyber_runner'
  | 'star_plumber'
  | 'tomb_adventurer';

export type AvatarFacialHair =
  | 'none'
  | 'stubble'
  | 'mustache'
  | 'goatee'
  | 'full_beard';

export type AvatarHairStyle =
  | 'none'
  | 'textured_quiff'
  | 'soft_bob'
  | 'long_ponytail'
  | 'curly_afro_puff'
  | 'messy_fringe'
  | 'wavy_curtains'
  | 'space_buns'
  // Legacy compatibility
  | 'short'
  | 'spiky'
  | 'long';

export type AvatarHeadwear =
  | 'none'
  | 'baseball_cap'
  | 'cozy_beanie'
  | 'forehead_3d_glasses'
  | 'headphones'
  | 'crown'
  // Legacy compatibility
  | 'cinema_glasses'
  | 'wizard_hat'
  | 'gaming_headset'
  | 'cowboy_hat'
  | 'cap';

export type AvatarEyewear =
  | 'none'
  | 'retro_3d_glasses'
  | 'wayfarer_sunglasses'
  | 'round_wire_glasses'
  | 'cyber_visor'
  | string;

export type AvatarBackBling =
  | 'none'
  | 'mini_backpack'
  | 'popcorn_bucket_pack'
  | 'cape'
  | 'guitar_case'
  | 'angel_cyber_wings'
  // Legacy compatibility
  | 'neon_wings'
  | 'jetpack'
  | 'katana_blades'
  | 'classic_backpack';

export type EmoteName =
  | 'hype'
  | 'floss'
  | 'robot'
  | 'popcorn'
  | 'applause'
  | 'wave'
  | 'laugh'
  | 'zen';

export type CinemaLightingMode = 'auto' | 'cinema_dim' | 'concert_mode' | 'maintenance';

export type SurroundSoundMode = 'stereo' | 'surround_5_1' | 'surround_7_1';

export type DrcPreset = 'cinema_reference' | 'night_normalize' | 'max_limiter';

export type SideDoorsMode = 'auto' | 'locked_open' | 'locked_closed';

export interface BoothControlState {
  lightingOverride: 'auto' | 'dim' | 'intermission' | 'bright';
  ltcgiIntensity: number; // 0.0 to 1.0
  audioSurroundMode: SurroundSoundMode;
  drcEnabled: boolean;
  drcPreset: DrcPreset;
  projectorBeamIntensity: number; // 0.0 to 1.0 (0 = off for open balcony sightline)
  doorsLocked: boolean;
  doorsMode?: SideDoorsMode;
  autoPlayNext: boolean;
}

export const DEFAULT_BOOTH_CONTROL_STATE: BoothControlState = {
  lightingOverride: 'auto',
  ltcgiIntensity: 0.85,
  audioSurroundMode: 'surround_7_1',
  drcEnabled: true,
  drcPreset: 'cinema_reference',
  projectorBeamIntensity: 0.0,
  doorsLocked: false,
  doorsMode: 'auto',
  autoPlayNext: true
};

export interface ServerSettings {
  authMode: AuthAccessMode;
  queueControlMode: QueueControlMode;
  whitelistedIdentifiers: string[];
  lightingMode?: CinemaLightingMode;
}

export interface AvatarConfig {
  characterType?: 'custom' | 'preset';
  gender?: 'male' | 'female';
  presetId?: AvatarPresetId;
  archetype?: AvatarArchetype;
  outfitStyle?: AvatarOutfitStyle;
  skinTone?: string;
  skinColor: string;
  outfitColor: string;
  accentColor?: string;
  hairStyle: AvatarHairStyle;
  hairColor: string;
  facialHair?: AvatarFacialHair;
  eyeColor?: string;
  headwear: AvatarHeadwear;
  eyewear?: AvatarEyewear;
  backBling?: AvatarBackBling;
  expression: 'happy' | 'cool' | 'robot_visor' | string;
  customGlbUrl?: string;
}

export interface AudioSettings {
  masterVolume?: number;
  videoVolume?: number;
  antiTrollProtection?: boolean;
  selectedDeviceId: string;
  inputMode: 'voice_activity' | 'push_to_talk';
  pttKey: string;
  thresholdDb: number;
  inputGain: number;
  echoCancellation: boolean;
  noiseSuppression: boolean;
  autoGainControl: boolean;
}

export type MicPermissionState = 'prompt' | 'granted' | 'denied' | 'no_device';

export const DEFAULT_AVATAR_CONFIG: AvatarConfig = {
  characterType: 'custom',
  gender: 'male',
  presetId: undefined,
  archetype: 'street_hoodie',
  outfitStyle: '#f4f4f6',
  skinTone: '#e8be9e',
  skinColor: '#e8be9e',
  outfitColor: '#2563eb',
  accentColor: '#f4f4f6',
  hairStyle: 'textured_quiff',
  hairColor: '#2c1e16',
  facialHair: 'stubble',
  eyeColor: '#3b6e8c',
  headwear: 'none',
  eyewear: 'none',
  backBling: 'none',
  expression: 'none',
  customGlbUrl: ''
};

export const DEFAULT_AUDIO_SETTINGS: AudioSettings = {
  masterVolume: 1.0,
  videoVolume: 1.0,
  antiTrollProtection: true,
  selectedDeviceId: '',
  inputMode: 'voice_activity',
  pttKey: 'KeyV',
  thresholdDb: -62,
  inputGain: 1.0,
  echoCancellation: true,
  noiseSuppression: true,
  autoGainControl: true
};

/**
 * Mutable 60FPS target state stored inside playersRef.current[id]
 * Prevents React component re-renders during rapid movement & turning.
 */
export interface MutablePlayerTarget {
  targetPos: THREE.Vector3;
  targetRot: number;
  isWalking: boolean;
  isSitting: boolean;
  isBed?: boolean;
  seatId?: string;
  activeEmote?: EmoteName | null;
}

export interface PlayerState {
  id: string;
  uid?: string;
  username: string;
  color: string;
  role?: UserRole;
  universityDomain?: string;
  isMutedChat?: boolean;
  isMutedVoice?: boolean;
  isSelfMuted?: boolean;
  isBanned?: boolean;
  avatarConfig?: AvatarConfig;
  position: [number, number, number];
  rotation: number;
  isWalking?: boolean;
  isSitting: boolean;
  isBed?: boolean;
  seatId?: string;
  zone?: 'Lobby' | 'Corridor' | 'Theater';
  activeEmote?: EmoteName | null;
  popcornMunchUntil?: number;
  reaction?: {
    emoji: string;
    timestamp: number;
  };
}

export interface ScheduledBreakState {
  id: string;
  mode: 'video_timestamp' | 'clock_time' | 'immediate';
  targetVideoSeconds?: number;
  targetClockTime?: string; // e.g. "15:30"
  durationMinutes: number;
  reason: string;
  scheduledBy: string;
  isActive: boolean;
  breakStartedAt?: number;
  breakEndsAt?: number;
}

export interface TheaterOccupancy {
  auditoriumSeated: number;
  auditoriumStanding: number;
  lobbyWandering: number;
  total: number;
}

export type MediaSourceType = 'youtube' | 'direct' | 'hls' | 'shielded_embed';

export interface MediaAlternativeSource {
  id: string;
  label: string;
  host: string;
  sourceType: MediaSourceType;
  videoId: string;
  resolvedStreamUrl?: string;
  proxyStreamUrl?: string;
  embedUrl?: string;
  adFree?: boolean;
}

export interface MediaSubtitleTrack {
  url: string;
  label: string;
  lang: string;
}

export interface MediaPlayExtra {
  sourceType?: MediaSourceType;
  resolvedStreamUrl?: string;
  proxyStreamUrl?: string;
  preferProxyStream?: boolean;
  detectedProvider?: string;
  embedUrl?: string;
  duration?: number;
  alternatives?: MediaAlternativeSource[];
  subtitles?: MediaSubtitleTrack[];
  detectionSummary?: string;
}

export interface CinemaState {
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
  clientReceivedAt?: number;
  requestedBy: string;
  requestedByColor: string;
  scheduledBreak?: ScheduledBreakState | null;
}

export interface QueueItem {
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

export interface ChatMessage {
  id: string;
  senderId: string;
  username: string;
  color: string;
  role?: UserRole;
  text: string;
  timestamp: number;
}

export interface SeatInfo {
  id: string;
  tier: number;
  row: number;
  col: number;
  position: [number, number, number];
  rotation: number;
  isBed?: boolean;
  isOkeySeat?: boolean;
  okeySeatIndex?: number; // 0: South, 1: East, 2: North, 3: West
  label?: string;
  occupiedBy?: string;
}

export type OkeyTileColor = 'red' | 'black' | 'blue' | 'yellow';

export type OkeyMeldType = 'run' | 'group' | 'pair';

export interface OkeyTableMeld {
  id: string;
  ownerSeat: number; // 0..3
  type: OkeyMeldType;
  tileIds: number[]; // Compact tile IDs 0..105 in display order
  points: number;
}

export interface OkeySeatState {
  seatIndex: number; // 0: South, 1: East, 2: North, 3: West
  playerId: string | null; // socket.id or 'bot-0'..'bot-3'
  uid?: string;
  username: string | null;
  color: string;
  isBot: boolean;
  avatarConfig?: AvatarConfig;
  rackTileIds: number[]; // Visible in 3D on the wooden Istaka rack for external spectators
  discards: number[]; // Corner discard pile (top tile is last element)
  hasOpened: boolean;
  openMode: 'none' | 'series' | 'pairs';
  openedPoints: number;
  penaltyScore: number; // Accumulated penalty points (+101 penalties)
  totalScore: number; // Total score across rounds (lowest wins)
  openedThisTurn?: boolean;
}

export type OkeyTurnPhase = 'waiting' | 'need_draw' | 'need_discard' | 'round_over';

export type OkeySoundType = 'discard_slap' | 'draw_clack' | 'meld_open' | 'shuffle_rattle';

export interface OkeyRoundResult {
  winnerSeat: number;
  winnerUsername: string;
  finishType: 'normal' | 'elden' | 'okey_discard' | 'deck_empty';
  winningTileId: number | null;
  scoreDeltas: [number, number, number, number];
  summaryText: string;
}

export interface OkeyTableState {
  status: 'waiting' | 'playing' | 'round_over';
  roundNumber: number;
  dealerSeat: number;
  currentTurnSeat: number;
  turnPhase: OkeyTurnPhase;
  indicatorTileId: number;
  deckCount: number;
  lastDiscardTileId: number | null;
  lastDiscardSeat: number | null;
  mustUseTakenTileId: number | null;
  seats: [OkeySeatState, OkeySeatState, OkeySeatState, OkeySeatState];
  tableMelds: OkeyTableMeld[];
  lastActionText: string;
  lastRoundResult: OkeyRoundResult | null;
  updatedAt: number;
}

export interface AuditLogItem {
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

export interface RegisteredUserRecord {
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

export interface BannedRecord {
  id: string;
  uid?: string;
  ip?: string;
  username: string;
  reason: string;
  bannedBy: string;
  bannedByUid: string;
  bannedAt: number;
}

