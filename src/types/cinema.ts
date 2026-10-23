import * as THREE from 'three';

export type UserRole = 'admin' | 'moderator' | 'user';

export type AuthAccessMode = 'open_access' | 'strict_whitelist';
export type QueueControlMode = 'public' | 'staff_only';

export type AvatarArchetype =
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
  | 'varsity_jacket';

export type AvatarHeadwear =
  | 'none'
  | 'cinema_glasses'
  | 'crown'
  | 'wizard_hat'
  | 'gaming_headset'
  | 'cowboy_hat'
  | 'cap'
  | 'headphones';

export type AvatarBackBling =
  | 'none'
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

export interface ServerSettings {
  authMode: AuthAccessMode;
  queueControlMode: QueueControlMode;
  whitelistedIdentifiers: string[];
  lightingMode?: CinemaLightingMode;
}

export interface AvatarConfig {
  archetype?: AvatarArchetype;
  outfitStyle?: AvatarOutfitStyle;
  skinColor: string;
  outfitColor: string;
  hairStyle: 'none' | 'short' | 'spiky' | 'long';
  hairColor: string;
  headwear: AvatarHeadwear;
  backBling?: AvatarBackBling;
  expression: 'happy' | 'cool' | 'robot_visor';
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
  archetype: 'classic_minimal',
  outfitStyle: 'casual_hoodie',
  skinColor: '#fcd34d',
  outfitColor: '#e50914',
  hairStyle: 'short',
  hairColor: '#1e293b',
  headwear: 'cinema_glasses',
  backBling: 'none',
  expression: 'happy',
  customGlbUrl: ''
};

export const DEFAULT_AUDIO_SETTINGS: AudioSettings = {
  masterVolume: 1.0,
  videoVolume: 0.85,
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

export interface CinemaState {
  videoId: string;
  title: string;
  url: string;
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
  occupiedBy?: string;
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
