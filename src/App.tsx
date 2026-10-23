/**
 * @license
 * SPDX-License-Identifier: MIT
 */

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Canvas, useThree, useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { io, Socket } from 'socket.io-client';
import { Maximize, Minimize, Shield, AlertCircle, Film, RefreshCw, Volume2, VolumeX } from 'lucide-react';

import {
  PlayerState,
  MutablePlayerTarget,
  CinemaState,
  QueueItem,
  ChatMessage,
  SeatInfo,
  AvatarConfig,
  EmoteName,
  AudioSettings,
  MicPermissionState,
  UserRole,
  AuditLogItem,
  RegisteredUserRecord,
  ServerSettings,
  CinemaLightingMode,
  BannedRecord,
  DEFAULT_AVATAR_CONFIG,
  DEFAULT_AUDIO_SETTINGS
} from './types/cinema';
import { CinemaMap, SEATS_CONFIG } from './components/3d/CinemaMap';
import { CinemaScreen } from './components/3d/CinemaScreen';
import { PlayerAvatar } from './components/3d/PlayerAvatar';
import { PlayerController } from './components/3d/PlayerController';
import { OnboardingWizard, JoinedIdentityPayload } from './components/ui/OnboardingWizard';
import { ChatDrawer } from './components/ui/ChatDrawer';
import { CrosshairAndHints } from './components/ui/CrosshairAndHints';
import { MinimalKeybindLegend } from './components/ui/MinimalKeybindLegend';
import { MinimalMicIndicator } from './components/ui/MinimalMicIndicator';
import { MediaQueueModal } from './components/ui/MediaQueueModal';
import { MobileTouchControls } from './components/ui/MobileTouchControls';
import { InGameSettingsModal } from './components/ui/InGameSettingsModal';
import { EmojiReactionRadialMenu } from './components/ui/EmojiReactionRadialMenu';
import {
  AdminModDashboard,
  ScheduledBreakCountdownOverlay
} from './components/ui/AdminModDashboard';
import { AdminPage } from './components/ui/AdminPage';
import { ScreenProximityAlert } from './components/ui/ScreenProximityAlert';
import { updateCustomUsernameInFirestore } from './firebase';
import { spatialVoice } from './audio/spatialVoiceEngine';
import {
  playPopcornSound,
  playCheerSound,
  playClapSound,
  playChimeSound,
  playSitSound,
  playPopcornCrunchSound,
  playVideoPlaySound,
  playVideoPauseSound,
  setSoundEffectsMuted,
  setMasterAudioVolume,
  theaterAmbience
} from './audio/soundEffects';

/**
 * 15Hz Throttled Spatial Audio Listener, Theater Ambience & Peer HRTF Acoustic Physics Updater (~66ms).
 * Reads directly from playersRef.current without triggering React re-renders.
 */
function SpatialVoiceUpdater({
  selfId,
  playersRef,
  isVideoPlaying,
  isLocalSitting,
  isWatchOnlyMode,
  onProximityAlertChange
}: {
  selfId: string;
  playersRef: React.MutableRefObject<Record<string, MutablePlayerTarget>>;
  isVideoPlaying: boolean;
  isLocalSitting: boolean;
  isWatchOnlyMode: boolean;
  onProximityAlertChange?: (isFar: boolean) => void;
}) {
  const { camera } = useThree();
  const lastAudioUpdateRef = useRef<number>(0);
  const lastFarStateRef = useRef<boolean>(false);

  useFrame(() => {
    const now = performance.now();
    if (now - lastAudioUpdateRef.current < 66) return;
    lastAudioUpdateRef.current = now;

    const playerPositions: Record<string, [number, number, number]> = {};
    const sittingMap: Record<string, boolean> = {};

    const map = playersRef.current;
    for (const id in map) {
      const target = map[id];
      playerPositions[id] = [target.targetPos.x, target.targetPos.y, target.targetPos.z];
      sittingMap[id] = target.isSitting;
    }

    const selfTarget = map[selfId];
    const localPos: [number, number, number] = selfTarget
      ? [selfTarget.targetPos.x, selfTarget.targetPos.y, selfTarget.targetPos.z]
      : [camera.position.x, Math.max(0, camera.position.y - 1.6), camera.position.z];

    spatialVoice.updateSpatialAudioFrame(
      camera,
      localPos,
      playerPositions,
      isVideoPlaying,
      isLocalSitting,
      sittingMap
    );

    // Update theater background sound loop (projector hum + room murmur) based on proximity to screen
    theaterAmbience.updateProximity(localPos, isWatchOnlyMode);

    // Visual Proximity Alert: alert when user is standing too far from the screen (Z >= -1.0) while video is playing
    const isFar = !isWatchOnlyMode && isVideoPlaying && localPos[2] >= -1.0;
    if (isFar !== lastFarStateRef.current) {
      lastFarStateRef.current = isFar;
      onProximityAlertChange?.(isFar);
    }
  });

  return null;
}

/**
 * Dynamic Cinema Lighting Controller:
 * Supports 4 synchronized lighting presets:
 *  - 'auto': Default cinema mode; smoothly dims lights over 2.0s when movie starts playing, brightens when paused.
 *  - 'cinema_dim': Predefined warm, movie-optimized dimmed ambiance with rich golden projector glow.
 *  - 'concert_mode': High-energy dynamic concert mode with vibrant neon light pulsations (cycling magenta, electric cyan, violet, amber).
 *  - 'maintenance': Bright, pure white cleaning/maintenance lights for full theater visibility.
 */
function CinemaLightingController({
  cinemaState,
  lightingMode = 'auto'
}: {
  cinemaState: CinemaState;
  lightingMode?: CinemaLightingMode;
}) {
  const { scene } = useThree();
  const ambientRef = useRef<THREE.AmbientLight>(null);
  const hemiRef = useRef<THREE.HemisphereLight>(null);
  const dirRef = useRef<THREE.DirectionalLight>(null);
  const concertTimeRef = useRef(0);

  const isVideoPlaying = Boolean(
    cinemaState.playing && !cinemaState.isPaused && !cinemaState.scheduledBreak?.isActive
  );

  const getLightingTargets = useCallback(
    (mode: CinemaLightingMode, playing: boolean) => {
      switch (mode) {
        case 'cinema_dim':
          return {
            ambientIntensity: 0.26,
            dirIntensity: 0.20,
            hemiIntensity: 0.18,
            envIntensity: 0.16,
            ambientColor: new THREE.Color('#fdba74'),
            dirColor: new THREE.Color('#f59e0b'),
            hemiSkyColor: new THREE.Color('#fb923c'),
            hemiGroundColor: new THREE.Color('#0f172a')
          };
        case 'maintenance':
          return {
            ambientIntensity: 1.65,
            dirIntensity: 1.40,
            hemiIntensity: 1.05,
            envIntensity: 0.95,
            ambientColor: new THREE.Color('#ffffff'),
            dirColor: new THREE.Color('#ffffff'),
            hemiSkyColor: new THREE.Color('#f8fafc'),
            hemiGroundColor: new THREE.Color('#64748b')
          };
        case 'concert_mode':
          return {
            ambientIntensity: 0.75,
            dirIntensity: 0.90,
            hemiIntensity: 0.55,
            envIntensity: 0.45,
            ambientColor: new THREE.Color('#d946ef'),
            dirColor: new THREE.Color('#06b6d4'),
            hemiSkyColor: new THREE.Color('#8b5cf6'),
            hemiGroundColor: new THREE.Color('#1e1b4b')
          };
        case 'auto':
        default:
          return playing
            ? {
                ambientIntensity: 0.32,
                dirIntensity: 0.22,
                hemiIntensity: 0.22,
                envIntensity: 0.20,
                ambientColor: new THREE.Color('#fffaed'),
                dirColor: new THREE.Color('#fde68a'),
                hemiSkyColor: new THREE.Color('#fffaed'),
                hemiGroundColor: new THREE.Color('#1e1b4b')
              }
            : {
                ambientIntensity: 1.25,
                dirIntensity: 0.90,
                hemiIntensity: 0.65,
                envIntensity: 0.55,
                ambientColor: new THREE.Color('#fffaed'),
                dirColor: new THREE.Color('#fed7aa'),
                hemiSkyColor: new THREE.Color('#fffaed'),
                hemiGroundColor: new THREE.Color('#1e1b4b')
              };
      }
    },
    []
  );

  const transitionRef = useRef({
    startAmbient: 1.25,
    targetAmbient: 1.25,
    currentAmbient: 1.25,
    startDir: 0.9,
    targetDir: 0.9,
    currentDir: 0.9,
    startHemi: 0.65,
    targetHemi: 0.65,
    currentHemi: 0.65,
    startEnv: 0.55,
    targetEnv: 0.55,
    currentEnv: 0.55,
    targetAmbientColor: new THREE.Color('#fffaed'),
    targetDirColor: new THREE.Color('#fed7aa'),
    targetHemiSkyColor: new THREE.Color('#fffaed'),
    targetHemiGroundColor: new THREE.Color('#1e1b4b'),
    elapsed: 2.0,
    duration: 2.0,
    lastKey: ''
  });

  useEffect(() => {
    const tr = transitionRef.current;
    const currentKey = `${lightingMode}:${cinemaState.videoId}:${cinemaState.startedAt}:${isVideoPlaying}`;
    if (tr.lastKey === currentKey) return;
    tr.lastKey = currentKey;

    const targets = getLightingTargets(lightingMode, isVideoPlaying);

    tr.startAmbient = tr.currentAmbient;
    tr.targetAmbient = targets.ambientIntensity;

    tr.startDir = tr.currentDir;
    tr.targetDir = targets.dirIntensity;

    tr.startHemi = tr.currentHemi;
    tr.targetHemi = targets.hemiIntensity;

    tr.startEnv = tr.currentEnv;
    tr.targetEnv = targets.envIntensity;

    tr.targetAmbientColor = targets.ambientColor;
    tr.targetDirColor = targets.dirColor;
    tr.targetHemiSkyColor = targets.hemiSkyColor;
    tr.targetHemiGroundColor = targets.hemiGroundColor;

    tr.elapsed = 0;
    tr.duration = lightingMode === 'maintenance' ? 1.5 : 2.0;
  }, [lightingMode, cinemaState.videoId, cinemaState.startedAt, isVideoPlaying, getLightingTargets]);

  useFrame((_, delta) => {
    const tr = transitionRef.current;
    const dt = Math.min(delta, 0.1);

    // Dynamic Concert Mode: pulsating neon spectrum with rhythmic light pulse
    if (lightingMode === 'concert_mode') {
      concertTimeRef.current += dt;
      const t = concertTimeRef.current;

      const hue1 = (t * 0.15) % 1;
      const hue2 = (hue1 + 0.38) % 1;
      const hue3 = (hue1 + 0.68) % 1;

      const pulse = 0.5 + 0.35 * Math.sin(t * 4.2) + 0.15 * Math.sin(t * 8.4);
      const intensityScale = THREE.MathUtils.clamp(0.7 + pulse * 0.55, 0.45, 1.35);

      if (ambientRef.current) {
        ambientRef.current.color.setHSL(hue1, 0.95, 0.50);
        ambientRef.current.intensity = THREE.MathUtils.lerp(
          ambientRef.current.intensity,
          0.70 * intensityScale,
          dt * 6
        );
      }
      if (dirRef.current) {
        dirRef.current.color.setHSL(hue2, 1.0, 0.60);
        dirRef.current.intensity = THREE.MathUtils.lerp(
          dirRef.current.intensity,
          0.85 * intensityScale,
          dt * 6
        );
      }
      if (hemiRef.current) {
        hemiRef.current.color.setHSL(hue3, 0.9, 0.55);
        hemiRef.current.groundColor.setHSL((hue1 + 0.5) % 1, 0.85, 0.15);
        hemiRef.current.intensity = THREE.MathUtils.lerp(
          hemiRef.current.intensity,
          0.50 * intensityScale,
          dt * 6
        );
      }
      if ('environmentIntensity' in scene) {
        scene.environmentIntensity = THREE.MathUtils.lerp(
          scene.environmentIntensity || 0.4,
          0.40 * intensityScale,
          dt * 6
        );
      }
      return;
    }

    // Static & Auto Modes: smooth ease-in-out transition of intensities
    if (tr.elapsed < tr.duration) {
      tr.elapsed = Math.min(tr.duration, tr.elapsed + dt);
      const linearT = tr.elapsed / tr.duration;
      const t = linearT * linearT * (3 - 2 * linearT);

      tr.currentAmbient = THREE.MathUtils.lerp(tr.startAmbient, tr.targetAmbient, t);
      tr.currentDir = THREE.MathUtils.lerp(tr.startDir, tr.targetDir, t);
      tr.currentHemi = THREE.MathUtils.lerp(tr.startHemi, tr.targetHemi, t);
      tr.currentEnv = THREE.MathUtils.lerp(tr.startEnv, tr.targetEnv, t);

      if (ambientRef.current) {
        ambientRef.current.intensity = tr.currentAmbient;
      }
      if (dirRef.current) {
        dirRef.current.intensity = tr.currentDir;
      }
      if (hemiRef.current) {
        hemiRef.current.intensity = tr.currentHemi;
      }
      if ('environmentIntensity' in scene) {
        scene.environmentIntensity = tr.currentEnv;
      }
    }

    // Smoothly lerp light colors towards target colors
    const colorRate = dt * 3.5;
    if (ambientRef.current) {
      ambientRef.current.color.lerp(tr.targetAmbientColor, colorRate);
    }
    if (dirRef.current) {
      dirRef.current.color.lerp(tr.targetDirColor, colorRate);
    }
    if (hemiRef.current) {
      hemiRef.current.color.lerp(tr.targetHemiSkyColor, colorRate);
      hemiRef.current.groundColor.lerp(tr.targetHemiGroundColor, colorRate);
    }
  });

  return (
    <>
      <hemisphereLight ref={hemiRef} args={['#fffaed', '#1e1b4b', 0.65]} />
      <ambientLight ref={ambientRef} intensity={1.25} color="#fffaed" />
      <directionalLight
        ref={dirRef}
        position={[8, 12, 14]}
        intensity={0.9}
        color="#fed7aa"
      />
    </>
  );
}

export default function App() {
  const [hasJoined, setHasJoined] = useState(false);
  const [currentUser, setCurrentUser] = useState<{
    uid?: string;
    email?: string;
    username: string;
    color: string;
    role: UserRole;
  } | null>(null);
  const [avatarConfig, setAvatarConfig] = useState<AvatarConfig>(() => {
    const saved = localStorage.getItem('theatretogether_avatar');
    if (saved) {
      try {
        return { ...DEFAULT_AVATAR_CONFIG, ...JSON.parse(saved) };
      } catch {}
    }
    return DEFAULT_AVATAR_CONFIG;
  });
  const [audioSettings, setAudioSettings] = useState<AudioSettings>(DEFAULT_AUDIO_SETTINGS);
  const [showInGameSettings, setShowInGameSettings] = useState(false);
  const [showMediaQueue, setShowMediaQueue] = useState(false);
  const [showAdminModDashboard, setShowAdminModDashboard] = useState(false);
  const [isReactionRadialOpen, setIsReactionRadialOpen] = useState(false);
  const [isChatOpen, setIsChatOpen] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isPointerLocked, setIsPointerLocked] = useState(false);
  const [selfId, setSelfId] = useState<string>('');
  const [kickedReason, setKickedReason] = useState<string | null>(null);

  const [auditLogs, setAuditLogs] = useState<AuditLogItem[]>([]);
  const [registeredUsers, setRegisteredUsers] = useState<RegisteredUserRecord[]>([]);
  const [serverSettings, setServerSettings] = useState<ServerSettings>({
    authMode: 'open_access',
    queueControlMode: 'public',
    whitelistedIdentifiers: ['admin'],
    lightingMode: 'auto'
  });
  const [lightingMode, setLightingMode] = useState<CinemaLightingMode>('auto');
  const [permissionBanner, setPermissionBanner] = useState<string | null>(null);
  const [bannedRecords, setBannedRecords] = useState<BannedRecord[]>([]);

  // /admin Route State (supports /admin pathname and #admin hash)
  const [isAdminRoute, setIsAdminRoute] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return (
      window.location.pathname.startsWith('/admin') ||
      window.location.hash === '#admin'
    );
  });

  useEffect(() => {
    const handlePopState = () => {
      setIsAdminRoute(
        window.location.pathname.startsWith('/admin') ||
        window.location.hash === '#admin'
      );
    };
    window.addEventListener('popstate', handlePopState);
    window.addEventListener('hashchange', handlePopState);
    return () => {
      window.removeEventListener('popstate', handlePopState);
      window.removeEventListener('hashchange', handlePopState);
    };
  }, []);

  // Mobile / Touch controls state
  const [isTouchDevice, setIsTouchDevice] = useState(false);
  const [touchMoveVector, setTouchMoveVector] = useState<{ x: number; z: number }>({ x: 0, z: 0 });
  const [touchLookDelta, setTouchLookDelta] = useState<{ dx: number; dy: number }>({ dx: 0, dy: 0 });

  // Mutable 60FPS Player Position & Rotation Ref Map
  const playersRef = useRef<Record<string, MutablePlayerTarget>>({});

  // Camera & Emote states (including Auto Third-Person Preview during emotes)
  const [cameraMode, setCameraMode] = useState<'first' | 'third'>('first');
  const [selfActiveEmote, setSelfActiveEmote] = useState<EmoteName | null>(null);
  const preEmoteCameraModeRef = useRef<'first' | 'third' | null>(null);

  const [isWatchOnlyMode, setIsWatchOnlyMode] = useState<boolean>(false);
  const [isSeated, setIsSeated] = useState(false);
  const [currentSeat, setCurrentSeat] = useState<SeatInfo | null>(null);
  const [nearSeat, setNearSeat] = useState<SeatInfo | null>(null);
  const [nearPopcorn, setNearPopcorn] = useState<boolean>(false);
  const [selfPopcornMunchUntil, setSelfPopcornMunchUntil] = useState<number | null>(null);
  const [resyncTrigger, setResyncTrigger] = useState<number>(0);
  const lastPlaybackStateRef = useRef<boolean | null>(null);
  const [isServerSynced, setIsServerSynced] = useState<boolean>(false);
  const [isFarFromScreen, setIsFarFromScreen] = useState<boolean>(false);

  const [players, setPlayers] = useState<PlayerState[]>([]);
  const [cinemaState, setCinemaState] = useState<CinemaState>({
    videoId: 'qIcTM8WXFjk',
    title: 'Cyberpunk 2077 — Official Cinematic Trailer',
    url: 'https://www.youtube.com/watch?v=qIcTM8WXFjk',
    duration: 255,
    playing: true,
    isPaused: false,
    currentTime: 0,
    pausedAtElapsed: 0,
    startedAt: Date.now(),
    requestedBy: 'Cinema Projectionist',
    requestedByColor: '#e50914',
    scheduledBreak: null
  });
  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [isChatFocused, setIsChatFocused] = useState(false);

  const [isMuted, setIsMuted] = useState(false);
  const [micPermission, setMicPermission] = useState<MicPermissionState>(
    spatialVoice.permissionState
  );
  const [speakingMap, setSpeakingMap] = useState<
    Record<string, { isSpeaking: boolean; level: number }>
  >({});
  const [localSpeakingLevel, setLocalSpeakingLevel] = useState<number>(0);
  const lastSpeakingHashRef = useRef<string>('');

  const socketRef = useRef<Socket | null>(null);
  const selfIdRef = useRef<string>('');
  const screenPortalRef = useRef<HTMLDivElement | null>(null);

  const sessionCacheRef = useRef<{
    uid?: string;
    email?: string;
    role: UserRole;
    username: string;
    color: string;
    avatarConfig: AvatarConfig;
    position: [number, number, number];
    rotation: number;
    isSitting: boolean;
    seatId?: string;
    activeEmote?: EmoteName | null;
    hasConnectedOnce: boolean;
  }>({
    uid: undefined,
    email: undefined,
    role: 'user',
    username: '',
    color: '#e50914',
    avatarConfig: DEFAULT_AVATAR_CONFIG,
    position: [0, 0, 19.5],
    rotation: 0,
    isSitting: false,
    seatId: undefined,
    activeEmote: null,
    hasConnectedOnce: false
  });

  const selfRole: UserRole = currentUser?.role || 'user';
  const isStaff = selfRole === 'admin' || selfRole === 'moderator';

  // Trigger or cancel a 3D procedural emote & sync via Socket.io (`player-emote`)
  const handleTriggerEmote = useCallback(
    (emoteName: EmoteName | null) => {
      setSelfActiveEmote(emoteName);
      sessionCacheRef.current.activeEmote = emoteName;

      const myId = selfIdRef.current;
      if (myId && playersRef.current[myId]) {
        playersRef.current[myId].activeEmote = emoteName;
      }

      if (socketRef.current && socketRef.current.connected) {
        socketRef.current.emit('player-emote', { emoteName });
      }

      if (emoteName) {
        // Auto Third-Person Preview: pull camera back into Third-Person View if in First-Person
        setCameraMode((prevMode) => {
          if (prevMode === 'first') {
            preEmoteCameraModeRef.current = 'first';
            return 'third';
          }
          return prevMode;
        });

        if (emoteName === 'popcorn') playPopcornCrunchSound();
        else if (emoteName === 'applause') playClapSound();
        else if (emoteName === 'hype' || emoteName === 'floss' || emoteName === 'laugh') {
          playCheerSound();
        } else {
          playPopcornSound();
        }
      } else {
        // Restore previous camera view if Auto Third-Person Preview was triggered
        if (preEmoteCameraModeRef.current === 'first') {
          preEmoteCameraModeRef.current = null;
          setCameraMode('first');
        }
      }
    },
    []
  );

  const handleToggleOrEnableMic = useCallback(async () => {
    if (spatialVoice.permissionState !== 'granted' || !spatialVoice.hasActiveMicrophone()) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true
          }
        });
        stream.getTracks().forEach((t) => t.stop());
        await spatialVoice.getAudioContext().resume();
        const ok = await spatialVoice.startMicrophone(
          audioSettings.selectedDeviceId || undefined,
          {
            thresholdDb: audioSettings.thresholdDb,
            inputMode: audioSettings.inputMode,
            inputGain: audioSettings.inputGain,
            echoCancellation: audioSettings.echoCancellation,
            noiseSuppression: audioSettings.noiseSuppression,
            autoGainControl: audioSettings.autoGainControl
          }
        );
        if (ok) {
          setMicPermission('granted');
          setIsMuted(false);
          spatialVoice.setMute(false);
        } else {
          setMicPermission(spatialVoice.permissionState);
        }
      } catch (err: any) {
        const errName = err?.name || '';
        setMicPermission(
          errName === 'NotFoundError' || errName === 'DevicesNotFoundError'
            ? 'no_device'
            : 'denied'
        );
      }
      return;
    }

    await spatialVoice.getAudioContext().resume();
    setIsMuted((prev) => {
      const next = !prev;
      spatialVoice.setMute(next);
      return next;
    });
  }, [audioSettings]);

  // Broadcast self microphone mute state to other players in real time
  useEffect(() => {
    const effectiveSelfMuted = isMuted || isWatchOnlyMode;
    if (socketRef.current && socketRef.current.connected) {
      socketRef.current.emit('player:voice_state', {
        isSelfMuted: effectiveSelfMuted
      });
    }
    const myId = selfIdRef.current;
    if (myId) {
      setPlayers((prev) =>
        prev.map((p) => (p.id === myId ? { ...p, isSelfMuted: effectiveSelfMuted } : p))
      );
    }
  }, [isMuted, isWatchOnlyMode]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (isChatFocused) return;
      const targetKey = audioSettings.pttKey || 'KeyV';
      if (e.code === targetKey && !e.repeat) {
        if (audioSettings.inputMode === 'push_to_talk') {
          spatialVoice.setPushToTalkPressed(true);
        }
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      const targetKey = audioSettings.pttKey || 'KeyV';
      if (e.code === targetKey) {
        if (audioSettings.inputMode === 'push_to_talk') {
          spatialVoice.setPushToTalkPressed(false);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
    };
  }, [isChatFocused, audioSettings.inputMode, audioSettings.pttKey]);

  useEffect(() => {
    const checkTouch = () => {
      const hasTouch =
        'ontouchstart' in window ||
        navigator.maxTouchPoints > 0 ||
        window.innerWidth < 768;
      setIsTouchDevice(hasTouch);
    };
    checkTouch();
    window.addEventListener('resize', checkTouch);
    return () => window.removeEventListener('resize', checkTouch);
  }, []);

  const handleToggleFullscreen = useCallback(() => {
    const canvas = document.querySelector('canvas');
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
      if (
        canvas &&
        typeof canvas.requestPointerLock === 'function' &&
        !isWatchOnlyMode &&
        (!(typeof navigator !== 'undefined' && 'userActivation' in navigator) ||
          (navigator as any).userActivation?.isActive)
      ) {
        try {
          const res = canvas.requestPointerLock() as unknown;
          if (res && typeof (res as Promise<void>).catch === 'function') {
            (res as Promise<void>).catch(() => {});
          }
        } catch {}
      }
    } else {
      document.exitFullscreen?.().catch(() => {});
      if (document.pointerLockElement) {
        try {
          document.exitPointerLock?.();
        } catch {}
      }
    }
  }, [isWatchOnlyMode]);

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(!!document.fullscreenElement);
    };
    const onPlChange = () => {
      setIsPointerLocked(!!document.pointerLockElement);
    };
    document.addEventListener('fullscreenchange', onFsChange);
    document.addEventListener('pointerlockchange', onPlChange);
    return () => {
      document.removeEventListener('fullscreenchange', onFsChange);
      document.removeEventListener('pointerlockchange', onPlChange);
    };
  }, []);

  const handleResyncVideo = useCallback(() => {
    if (socketRef.current && socketRef.current.connected) {
      socketRef.current.emit('video:request_sync');
    }
    setResyncTrigger((prev) => prev + 1);
    playVideoPlaySound();
  }, []);

  const getNearestAvailableSeat = useCallback(
    (fromPos?: [number, number, number]): SeatInfo => {
      const selfTarget = playersRef.current[selfIdRef.current];
      const px = fromPos
        ? fromPos[0]
        : selfTarget
        ? selfTarget.targetPos.x
        : sessionCacheRef.current.position[0];
      const py = fromPos
        ? fromPos[1]
        : selfTarget
        ? selfTarget.targetPos.y
        : sessionCacheRef.current.position[1];
      const pz = fromPos
        ? fromPos[2]
        : selfTarget
        ? selfTarget.targetPos.z
        : sessionCacheRef.current.position[2];

      let bestSeat: SeatInfo | null = null;
      let bestDistSq = Infinity;

      for (const seat of SEATS_CONFIG) {
        const occupier = occupiedSeats.current[seat.id];
        if (occupier && occupier !== currentUser?.username) {
          continue;
        }
        const dx = seat.position[0] - px;
        const dy = seat.position[1] - py;
        const dz = seat.position[2] - pz;
        const distSq = dx * dx + dy * dy + dz * dz;
        if (distSq < bestDistSq) {
          bestDistSq = distSq;
          bestSeat = seat;
        }
      }

      return bestSeat || SEATS_CONFIG[Math.floor(SEATS_CONFIG.length / 2)];
    },
    [currentUser?.username]
  );

  const handleSitToggle = useCallback(
    (targetSeat?: SeatInfo | null, requireProximity: boolean = false) => {
      const selfTarget = playersRef.current[selfId];
      const curPos: [number, number, number] = selfTarget
        ? [selfTarget.targetPos.x, selfTarget.targetPos.y, selfTarget.targetPos.z]
        : sessionCacheRef.current.position;
      const curRot = selfTarget ? selfTarget.targetRot : sessionCacheRef.current.rotation;

      // Enforce proximity check when clicking a seat with the mouse so distant seats cannot be clicked
      if (targetSeat && requireProximity) {
        const distToSeat = Math.hypot(
          curPos[0] - targetSeat.position[0],
          curPos[2] - targetSeat.position[2]
        );
        if (distToSeat > 2.2) {
          return;
        }
      }

      // Sitting or standing clears any active dance emote
      if (selfActiveEmote) {
        handleTriggerEmote(null);
      }

      if ((isSeated && !targetSeat) || targetSeat === null) {
        if (isWatchOnlyMode) {
          setIsWatchOnlyMode(false);
          spatialVoice.setWatchOnlyMode(false);
          setSoundEffectsMuted(false);
        }
        setIsReactionRadialOpen(false);
        setIsSeated(false);
        setCurrentSeat(null);
        sessionCacheRef.current.isSitting = false;
        sessionCacheRef.current.seatId = undefined;
        if (selfTarget) {
          selfTarget.isSitting = false;
          selfTarget.seatId = undefined;
        }
        if (socketRef.current) {
          socketRef.current.emit('player:move', {
            position: curPos,
            rotation: curRot,
            isWalking: false,
            isSitting: false
          });
        }
      } else if (targetSeat) {
        setNearSeat(null);
        setIsSeated(true);
        setCurrentSeat(targetSeat);
        playSitSound();
        const seatPos: [number, number, number] = [
          targetSeat.position[0],
          targetSeat.position[1] + 0.45,
          targetSeat.position[2]
        ];
        sessionCacheRef.current.position = seatPos;
        sessionCacheRef.current.rotation = 0;
        sessionCacheRef.current.isSitting = true;
        sessionCacheRef.current.seatId = targetSeat.id;
        if (selfTarget) {
          selfTarget.targetPos.set(...seatPos);
          selfTarget.targetRot = 0;
          selfTarget.isWalking = false;
          selfTarget.isSitting = true;
          selfTarget.seatId = targetSeat.id;
        }
        if (socketRef.current) {
          socketRef.current.emit('player:move', {
            position: seatPos,
            rotation: 0,
            isWalking: false,
            isSitting: true,
            seatId: targetSeat.id
          });
        }
      }
    },
    [isSeated, isWatchOnlyMode, selfId, selfActiveEmote, handleTriggerEmote]
  );

  const handleToggleWatchOnlyMode = useCallback(
    (forceEnable?: boolean) => {
      setIsWatchOnlyMode((prev) => {
        const next = forceEnable !== undefined ? forceEnable : !prev;
        spatialVoice.setWatchOnlyMode(next);
        setSoundEffectsMuted(next);

        if (next) {
          if (selfActiveEmote) {
            handleTriggerEmote(null);
          }
          const targetSeat =
            isSeated && currentSeat ? currentSeat : getNearestAvailableSeat();
          setIsSeated(true);
          setCurrentSeat(targetSeat);
          setCameraMode('first');

          const seatPos: [number, number, number] = [
            targetSeat.position[0],
            targetSeat.position[1] + 0.45,
            targetSeat.position[2]
          ];
          sessionCacheRef.current.position = seatPos;
          sessionCacheRef.current.rotation = 0;
          sessionCacheRef.current.isSitting = true;
          sessionCacheRef.current.seatId = targetSeat.id;

          const selfTarget = playersRef.current[selfIdRef.current];
          if (selfTarget) {
            selfTarget.targetPos.set(...seatPos);
            selfTarget.targetRot = 0;
            selfTarget.isWalking = false;
            selfTarget.isSitting = true;
            selfTarget.seatId = targetSeat.id;
          }

          if (socketRef.current && socketRef.current.connected) {
            socketRef.current.emit('player:move', {
              position: seatPos,
              rotation: 0,
              isWalking: false,
              isSitting: true,
              seatId: targetSeat.id
            });
          }

          if (document.pointerLockElement) {
            try {
              document.exitPointerLock?.();
            } catch {}
          }
          if (!document.fullscreenElement) {
            document.documentElement.requestFullscreen?.().catch(() => {});
          }
        }

        return next;
      });
    },
    [isSeated, currentSeat, getNearestAvailableSeat, selfActiveEmote, handleTriggerEmote]
  );

  useEffect(() => {
    const handleGlobalKeys = (e: KeyboardEvent) => {
      const activeTag = document.activeElement?.tagName;
      const isInputActive = activeTag === 'INPUT' || activeTag === 'TEXTAREA' || activeTag === 'SELECT';

      if (e.code === 'Escape') {
        if (isReactionRadialOpen) setIsReactionRadialOpen(false);
        if (showMediaQueue) setShowMediaQueue(false);
        if (showInGameSettings) setShowInGameSettings(false);
        if (showAdminModDashboard) setShowAdminModDashboard(false);
        if (isChatOpen && !isWatchOnlyMode) setIsChatOpen(false);
        return;
      }

      if (isChatFocused || isInputActive) return;

      if (e.code === 'KeyU') {
        e.preventDefault();
        setShowMediaQueue((prev) => {
          const next = !prev;
          if (next) document.exitPointerLock?.();
          return next;
        });
      } else if (e.code === 'KeyO') {
        e.preventDefault();
        setShowInGameSettings((prev) => {
          const next = !prev;
          if (next) document.exitPointerLock?.();
          return next;
        });
      } else if (e.code === 'KeyT') {
        e.preventDefault();
        setIsChatOpen((prev) => {
          const next = !prev;
          if (next) document.exitPointerLock?.();
          return next;
        });
      } else if (e.code === 'KeyM') {
        e.preventDefault();
        handleToggleOrEnableMic();
      } else if (e.code === 'KeyR') {
        e.preventDefault();
        handleResyncVideo();
      } else if (e.code === 'KeyZ') {
        e.preventDefault();
        handleToggleWatchOnlyMode();
      } else if (e.code === 'KeyP' && isStaff) {
        e.preventDefault();
        setShowAdminModDashboard((prev) => {
          const next = !prev;
          if (next) {
            document.exitPointerLock?.();
            socketRef.current?.emit('admin:request_sync');
          }
          return next;
        });
      }
    };

    window.addEventListener('keydown', handleGlobalKeys);
    return () => window.removeEventListener('keydown', handleGlobalKeys);
  }, [
    isReactionRadialOpen,
    showMediaQueue,
    showInGameSettings,
    showAdminModDashboard,
    isChatOpen,
    isWatchOnlyMode,
    isChatFocused,
    isStaff,
    handleToggleOrEnableMic,
    handleResyncVideo,
    handleToggleWatchOnlyMode
  ]);

  // Mobile & Network auto-reconnection on visibilitychange / online
  useEffect(() => {
    const handleReconnectCheck = () => {
      if (document.visibilityState === 'visible' && socketRef.current && !socketRef.current.connected) {
        socketRef.current.connect();
      }
    };
    const handleOnline = () => {
      if (socketRef.current && !socketRef.current.connected) {
        socketRef.current.connect();
      }
    };

    document.addEventListener('visibilitychange', handleReconnectCheck);
    window.addEventListener('online', handleOnline);
    return () => {
      document.removeEventListener('visibilitychange', handleReconnectCheck);
      window.removeEventListener('online', handleOnline);
    };
  }, []);

  const handleJoin = useCallback(
    (payload: JoinedIdentityPayload) => {
      const { uid, email, username, role, color, avatarConfig: config, audioSettings: settings, joinWatchOnly } =
        payload;

      setCurrentUser({ uid, email, username, color, role });
      setAvatarConfig(config);
      setAudioSettings(settings);
      spatialVoice.setMasterVolume(settings.masterVolume ?? 1.0);
      spatialVoice.setAntiTrollProtection(settings.antiTrollProtection ?? true);
      setMasterAudioVolume(settings.masterVolume ?? 1.0);
      setMicPermission(spatialVoice.permissionState);
      setHasJoined(true);
      setKickedReason(null);

      // Fallback timer so screen loads even if init packet is delayed
      setTimeout(() => {
        setIsServerSynced(true);
      }, 600);

      // Start theater ambience manager on user interaction
      theaterAmbience.start();

      const nearestSeat = getNearestAvailableSeat([0, 0, -12]);
      const initialPos: [number, number, number] = joinWatchOnly
        ? [nearestSeat.position[0], nearestSeat.position[1] + 0.45, nearestSeat.position[2]]
        : [0, 0, 19.5];

      if (joinWatchOnly) {
        setIsWatchOnlyMode(true);
        spatialVoice.setWatchOnlyMode(true);
        setSoundEffectsMuted(true);
        setIsSeated(true);
        setCurrentSeat(nearestSeat);
        setCameraMode('first');
        if (!document.fullscreenElement) {
          document.documentElement.requestFullscreen?.().catch(() => {});
        }
      }

      sessionCacheRef.current = {
        uid,
        email,
        role,
        username,
        color,
        avatarConfig: config,
        position: initialPos,
        rotation: 0,
        isSitting: !!joinWatchOnly,
        seatId: joinWatchOnly ? nearestSeat.id : undefined,
        activeEmote: null,
        hasConnectedOnce: false
      };

      const socketUrl = import.meta.env.VITE_SOCKET_URL || window.location.origin;

      const isSecurePage =
        typeof window !== 'undefined' && window.location.protocol === 'https:';

      const socket = io(socketUrl, {
        secure: isSecurePage,
        transports: ['websocket', 'polling'],
        reconnection: true,
        reconnectionAttempts: Infinity,
        reconnectionDelay: 800,
        reconnectionDelayMax: 4000,
        timeout: 20000
      });
      socketRef.current = socket;

      socket.on('connect', () => {
        const myId = socket.id || '';
        const prevId = selfIdRef.current;
        const isReconnect = sessionCacheRef.current.hasConnectedOnce;

        if (prevId && prevId !== myId && playersRef.current[prevId]) {
          const prevTarget = playersRef.current[prevId];
          playersRef.current[myId] = prevTarget;
          delete playersRef.current[prevId];
          sessionCacheRef.current.position = [
            prevTarget.targetPos.x,
            prevTarget.targetPos.y,
            prevTarget.targetPos.z
          ];
          sessionCacheRef.current.rotation = prevTarget.targetRot;
          sessionCacheRef.current.isSitting = prevTarget.isSitting;
          sessionCacheRef.current.seatId = prevTarget.seatId;
          sessionCacheRef.current.activeEmote = prevTarget.activeEmote;
        } else if (!playersRef.current[myId]) {
          playersRef.current[myId] = {
            targetPos: new THREE.Vector3(...sessionCacheRef.current.position),
            targetRot: sessionCacheRef.current.rotation,
            isWalking: false,
            isSitting: sessionCacheRef.current.isSitting,
            seatId: sessionCacheRef.current.seatId,
            activeEmote: sessionCacheRef.current.activeEmote
          };
        }

        selfIdRef.current = myId;
        setSelfId(myId);
        sessionCacheRef.current.hasConnectedOnce = true;

        socket.emit('player:join', {
          uid: sessionCacheRef.current.uid,
          email: sessionCacheRef.current.email,
          role: sessionCacheRef.current.role,
          username: sessionCacheRef.current.username,
          color: sessionCacheRef.current.color,
          avatarConfig: sessionCacheRef.current.avatarConfig,
          position: sessionCacheRef.current.position,
          rotation: sessionCacheRef.current.rotation,
          isSitting: sessionCacheRef.current.isSitting,
          seatId: sessionCacheRef.current.seatId,
          activeEmote: sessionCacheRef.current.activeEmote,
          isSelfMuted: !!joinWatchOnly,
          isReconnect
        });

        spatialVoice.initialize(myId, (event, data) => {
          socket.emit(event, data);
        });
        spatialVoice.onPermissionChange = (st) => {
          setMicPermission(st);
        };
        spatialVoice.onSpeakingChange = (statusMap) => {
          let hash = '';
          for (const k in statusMap) {
            const item = statusMap[k];
            if (item.isSpeaking || item.level > 0.01) {
              hash += `${k}:${item.isSpeaking ? 1 : 0}:${Math.round(item.level * 25)}|`;
            }
          }
          if (hash !== lastSpeakingHashRef.current) {
            lastSpeakingHashRef.current = hash;
            setSpeakingMap({ ...statusMap });
            if (myId && statusMap[myId]) {
              setLocalSpeakingLevel(statusMap[myId].level);
            } else {
              setLocalSpeakingLevel(0);
            }
          }
        };

        if (!isReconnect && !joinWatchOnly) {
          spatialVoice
            .startMicrophone(settings.selectedDeviceId, {
              thresholdDb: settings.thresholdDb,
              inputMode: settings.inputMode,
              inputGain: settings.inputGain,
              echoCancellation: settings.echoCancellation,
              noiseSuppression: settings.noiseSuppression,
              autoGainControl: settings.autoGainControl
            })
            .catch(() => {});
        }
      });

      socket.on(
        'init',
        (data: {
          selfId: string;
          players: PlayerState[];
          cinemaState: CinemaState;
          queue: QueueItem[];
          chatMessages: ChatMessage[];
          serverSettings?: ServerSettings;
          auditLogs?: AuditLogItem[];
          registeredUsers?: RegisteredUserRecord[];
        }) => {
          setSelfId(data.selfId);
          data.players.forEach((p) => {
            playersRef.current[p.id] = {
              targetPos: new THREE.Vector3(...p.position),
              targetRot: p.rotation,
              isWalking: !!p.isWalking,
              isSitting: p.isSitting,
              seatId: p.seatId,
              activeEmote: p.activeEmote || null
            };
          });
          setPlayers(data.players);
          setCinemaState({
            ...data.cinemaState,
            clientReceivedAt: Date.now()
          });
          lastPlaybackStateRef.current = Boolean(
            data.cinemaState.playing && !data.cinemaState.isPaused && !data.cinemaState.scheduledBreak?.isActive
          );
          setIsServerSynced(true);
          setQueue(data.queue || []);
          setMessages(data.chatMessages || []);
          if (data.serverSettings) {
            setServerSettings(data.serverSettings);
            if (data.serverSettings.lightingMode) {
              setLightingMode(data.serverSettings.lightingMode);
            }
          }
          if (data.auditLogs) setAuditLogs(data.auditLogs);
          if (data.registeredUsers) setRegisteredUsers(data.registeredUsers);
          setResyncTrigger((prev) => prev + 1);

          const myRecord = data.players.find((p) => p.id === data.selfId);
          if (myRecord?.role) {
            sessionCacheRef.current.role = myRecord.role;
            setCurrentUser((prev) => (prev ? { ...prev, role: myRecord.role! } : prev));
          }

          spatialVoice.initialize(data.selfId, (event, p) => {
            socket.emit(event, p);
          });
          data.players.forEach((p) => {
            if (p.id !== data.selfId) {
              spatialVoice.initiateConnection(p.id);
            }
          });
        }
      );

      socket.on(
        'admin:sync_data',
        (data: {
          auditLogs: AuditLogItem[];
          registeredUsers: RegisteredUserRecord[];
          serverSettings?: ServerSettings;
          bannedRecords?: BannedRecord[];
        }) => {
          if (data.auditLogs) setAuditLogs(data.auditLogs);
          if (data.registeredUsers) setRegisteredUsers(data.registeredUsers);
          if (data.bannedRecords) setBannedRecords(data.bannedRecords);
          if (data.serverSettings) {
            setServerSettings(data.serverSettings);
            if (data.serverSettings.lightingMode) {
              setLightingMode(data.serverSettings.lightingMode);
            }
          }
        }
      );

      socket.on('admin:bans_updated', (records: BannedRecord[]) => {
        if (Array.isArray(records)) {
          setBannedRecords(records);
        }
      });

      socket.on('server:settings_updated', (updatedSettings: ServerSettings) => {
        setServerSettings(updatedSettings);
        if (updatedSettings.lightingMode) {
          setLightingMode(updatedSettings.lightingMode);
        }
      });

      socket.on('server:lighting_updated', (data: { lightingMode: CinemaLightingMode }) => {
        if (data?.lightingMode) {
          setLightingMode(data.lightingMode);
        }
      });

      socket.on('permission:denied', (data: { message?: string }) => {
        setPermissionBanner(
          data.message ||
            'Queue Control is set to Staff Only (Admin & Moderators).'
        );
      });

      socket.on('mod:error', (data: { message?: string }) => {
        if (data.message) {
          setPermissionBanner(data.message);
        }
      });

      socket.on('player:joined', (newPlayer: PlayerState) => {
        playersRef.current[newPlayer.id] = {
          targetPos: new THREE.Vector3(...newPlayer.position),
          targetRot: newPlayer.rotation,
          isWalking: !!newPlayer.isWalking,
          isSitting: newPlayer.isSitting,
          seatId: newPlayer.seatId,
          activeEmote: newPlayer.activeEmote || null
        };
        setPlayers((prev) => {
          if (prev.some((p) => p.id === newPlayer.id)) return prev;
          return [...prev, newPlayer];
        });
        spatialVoice.initiateConnection(newPlayer.id);
      });

      socket.on('webrtc:offer', async (data: { from: string; offer: RTCSessionDescriptionInit }) => {
        await spatialVoice.handleOffer(data.from, data.offer);
      });

      socket.on(
        'webrtc:answer',
        async (data: { from: string; answer: RTCSessionDescriptionInit }) => {
          await spatialVoice.handleAnswer(data.from, data.answer);
        }
      );

      socket.on(
        'webrtc:ice-candidate',
        async (data: { from: string; candidate: RTCIceCandidateInit }) => {
          await spatialVoice.handleIceCandidate(data.from, data.candidate);
        }
      );

      // Live spatial voice stream relay (100% reliable 3D distance-attenuated voice chat)
      socket.on(
        'voice:stream',
        (data: { id: string; pcm: ArrayBuffer | Uint8Array | number[]; sampleRate: number; level: number }) => {
          spatialVoice.handleIncomingVoiceStream(data.id, data.pcm, data.sampleRate, data.level);
        }
      );

      // Real-time speaking indicator next to speaking player's username
      socket.on(
        'player:speaking_updated',
        (data: { id: string; isSpeaking: boolean; level: number }) => {
          spatialVoice.handleRemoteSpeakingState(data.id, data.isSpeaking, data.level);
        }
      );

      socket.on(
        'player:avatar_updated',
        (data: { id: string; avatarConfig: AvatarConfig; color: string }) => {
          setPlayers((prev) =>
            prev.map((p) =>
              p.id === data.id
                ? { ...p, avatarConfig: data.avatarConfig, color: data.color }
                : p
            )
          );
          if (socketRef.current && data.id === socketRef.current.id) {
            setAvatarConfig(data.avatarConfig);
            setCurrentUser((prev) => (prev ? { ...prev, color: data.color } : prev));
          }
        }
      );

      socket.on('player:username_updated', (data: { id: string; username: string }) => {
        setPlayers((prev) =>
          prev.map((p) => (p.id === data.id ? { ...p, username: data.username } : p))
        );
        if (socketRef.current && data.id === socketRef.current.id) {
          setCurrentUser((prev) => (prev ? { ...prev, username: data.username } : prev));
        }
      });

      socket.on('player:role_updated', (data: { id: string; uid?: string; role: UserRole }) => {
        setPlayers((prev) =>
          prev.map((p) => (p.id === data.id ? { ...p, role: data.role } : p))
        );
        if (socketRef.current && data.id === socketRef.current.id) {
          sessionCacheRef.current.role = data.role;
          setCurrentUser((prev) => (prev ? { ...prev, role: data.role } : prev));
          if (data.role !== 'admin' && data.role !== 'moderator') {
            setShowAdminModDashboard(false);
          }
        }
      });

      socket.on(
        'player:moderation_updated',
        (data: {
          id: string;
          isMutedChat?: boolean;
          isMutedVoice?: boolean;
          isChatMuted?: boolean;
          isVoiceMuted?: boolean;
        }) => {
          const nextChatMuted = data.isMutedChat ?? data.isChatMuted ?? false;
          const nextVoiceMuted = data.isMutedVoice ?? data.isVoiceMuted ?? false;
          setPlayers((prev) =>
            prev.map((p) =>
              p.id === data.id
                ? { ...p, isMutedChat: nextChatMuted, isMutedVoice: nextVoiceMuted }
                : p
            )
          );
        }
      );

      socket.on(
        'player:voice_state_updated',
        (data: { id: string; isSelfMuted: boolean }) => {
          setPlayers((prev) =>
            prev.map((p) =>
              p.id === data.id ? { ...p, isSelfMuted: !!data.isSelfMuted } : p
            )
          );
        }
      );

      socket.on(
        'mod:voice_mute_enforced',
        (data: { isMutedVoice?: boolean; muted?: boolean }) => {
          const enforced = data.isMutedVoice ?? data.muted ?? false;
          if (enforced) {
            setIsMuted(true);
            spatialVoice.setMute(true);
          }
        }
      );

      socket.on('mod:kicked', (data: { reason: string }) => {
        setKickedReason(data.reason || 'Removed from server by a Moderator.');
        spatialVoice.setMute(true);
        socket.disconnect();
      });

      socket.on(
        'player:moved',
        (data: {
          id: string;
          position: [number, number, number];
          rotation: number;
          isWalking?: boolean;
          isSitting: boolean;
          seatId?: string;
          activeEmote?: EmoteName | null;
          zone?: 'Lobby' | 'Corridor' | 'Theater';
        }) => {
          const existingRef = playersRef.current[data.id];
          const sittingChanged = !existingRef || existingRef.isSitting !== data.isSitting;
          const emoteCleared =
            existingRef && existingRef.activeEmote && data.isWalking;

          if (!existingRef) {
            playersRef.current[data.id] = {
              targetPos: new THREE.Vector3(...data.position),
              targetRot: data.rotation,
              isWalking: !!data.isWalking,
              isSitting: data.isSitting,
              seatId: data.seatId,
              activeEmote: data.activeEmote ?? null
            };
          } else {
            existingRef.targetPos.set(data.position[0], data.position[1], data.position[2]);
            existingRef.targetRot = data.rotation;
            existingRef.isWalking = !!data.isWalking;
            existingRef.isSitting = data.isSitting;
            existingRef.seatId = data.seatId;
            if (data.isWalking) {
              existingRef.activeEmote = null;
            } else if (data.activeEmote !== undefined) {
              existingRef.activeEmote = data.activeEmote;
            }
          }

          if (sittingChanged || emoteCleared || data.activeEmote !== undefined) {
            setPlayers((prev) =>
              prev.map((p) =>
                p.id === data.id
                  ? {
                      ...p,
                      position: data.position,
                      rotation: data.rotation,
                      isSitting: data.isSitting,
                      seatId: data.seatId,
                      activeEmote: data.isWalking ? null : (data.activeEmote !== undefined ? data.activeEmote : p.activeEmote),
                      zone: data.zone
                    }
                  : p
              )
            );
          }
        }
      );

      // Multiplayer Socket.IO Emote Sync
      socket.on('player-emote', (data: { id: string; emoteName: EmoteName | null }) => {
        if (playersRef.current[data.id]) {
          playersRef.current[data.id].activeEmote = data.emoteName;
        }
        setPlayers((prev) =>
          prev.map((p) => (p.id === data.id ? { ...p, activeEmote: data.emoteName } : p))
        );
      });

      socket.on('player:reaction', (data: { id: string; emoji: string }) => {
        setPlayers((prev) =>
          prev.map((p) =>
            p.id === data.id
              ? { ...p, reaction: { emoji: data.emoji, timestamp: Date.now() } }
              : p
          )
        );

        if (data.emoji === 'popcorn' || data.emoji === '🍿') playPopcornSound();
        else if (data.emoji === 'clap' || data.emoji === 'applause' || data.emoji === '👏') playClapSound();
        else if (
          data.emoji === 'hype' ||
          data.emoji === 'floss' ||
          data.emoji === 'fire' ||
          data.emoji === 'heart' ||
          data.emoji === 'celebrate'
        ) {
          playCheerSound();
        }
      });

      socket.on(
        'player:popcorn_munched',
        (data: { id: string; username: string; timestamp: number; duration: number }) => {
          playPopcornCrunchSound();
          const munchUntil = data.timestamp + data.duration;
          setPlayers((prev) =>
            prev.map((p) => (p.id === data.id ? { ...p, popcornMunchUntil: munchUntil } : p))
          );
          if (socketRef.current && data.id === socketRef.current.id) {
            setSelfPopcornMunchUntil(munchUntil);
          }
        }
      );

      socket.on('player:left', (data: { id: string }) => {
        delete playersRef.current[data.id];
        setPlayers((prev) => prev.filter((p) => p.id !== data.id));
        spatialVoice.removePeer(data.id);
      });

      socket.on('video:updated', (data: { cinemaState: CinemaState }) => {
        const nextIsPlaying = Boolean(
          data.cinemaState.playing && !data.cinemaState.isPaused && !data.cinemaState.scheduledBreak?.isActive
        );
        const prevIsPlaying = lastPlaybackStateRef.current;
        lastPlaybackStateRef.current = nextIsPlaying;

        setCinemaState({
          ...data.cinemaState,
          clientReceivedAt: Date.now()
        });

        // Only play soft, gentle audio cues if playback state actually transitioned
        if (prevIsPlaying !== null && prevIsPlaying !== nextIsPlaying) {
          if (nextIsPlaying) {
            playVideoPlaySound();
          } else {
            playVideoPauseSound();
          }
        }
      });

      socket.on('video:sync', (data: { cinemaState: CinemaState }) => {
        setCinemaState({
          ...data.cinemaState,
          clientReceivedAt: Date.now()
        });
      });

      socket.on('queue:updated', (updatedQueue: QueueItem[]) => {
        setQueue(updatedQueue);
      });

      socket.on('chat:new_message', (msg: ChatMessage) => {
        setMessages((prev) => [...prev.slice(-70), msg]);
      });
    },
    [getNearestAvailableSeat]
  );

  useEffect(() => {
    if (!permissionBanner) return;
    const timer = setTimeout(() => setPermissionBanner(null), 4500);
    return () => clearTimeout(timer);
  }, [permissionBanner]);

  useEffect(() => {
    return () => {
      theaterAmbience.stop();
      if (socketRef.current) {
        socketRef.current.disconnect();
      }
    };
  }, []);

  const handlePlayerMoveEmit = useCallback(
    (data: {
      position: [number, number, number];
      rotation: number;
      isWalking: boolean;
      isSitting: boolean;
      seatId?: string;
    }) => {
      sessionCacheRef.current.position = data.position;
      sessionCacheRef.current.rotation = data.rotation;
      sessionCacheRef.current.isSitting = data.isSitting;
      sessionCacheRef.current.seatId = data.seatId;

      if (socketRef.current && socketRef.current.connected) {
        socketRef.current.emit('player:move', data);
      }
    },
    []
  );

  const handlePlayVideo = useCallback(
    (videoId: string, title: string, url: string) => {
      if (serverSettings.queueControlMode === 'staff_only' && !isStaff) {
        setPermissionBanner(
          'Queue Control is set to Staff Only (Admin & Moderators). Only staff can load videos right now.'
        );
        return;
      }
      if (socketRef.current) {
        socketRef.current.emit('video:set', { videoId, title, url });
      }
    },
    [serverSettings.queueControlMode, isStaff]
  );

  const handleAddToQueue = useCallback(
    (videoId: string, title: string, url: string) => {
      if (serverSettings.queueControlMode === 'staff_only' && !isStaff) {
        setPermissionBanner(
          'Queue Control is set to Staff Only (Admin & Moderators). Only staff can add videos right now.'
        );
        return;
      }
      if (socketRef.current) {
        socketRef.current.emit('queue:add', { videoId, title, url });
      }
    },
    [serverSettings.queueControlMode, isStaff]
  );

  const handleSkipVideo = useCallback(() => {
    if (serverSettings.queueControlMode === 'staff_only' && !isStaff) {
      setPermissionBanner(
        'Queue Control is set to Staff Only (Admin & Moderators). Only staff can skip videos right now.'
      );
      return;
    }
    if (socketRef.current) {
      socketRef.current.emit('queue:skip');
    }
  }, [serverSettings.queueControlMode, isStaff]);

  const handleTogglePlayback = useCallback(() => {
    if (serverSettings.queueControlMode === 'staff_only' && !isStaff) {
      setPermissionBanner(
        'Queue Control is set to Staff Only (Admin & Moderators). Only staff can pause or resume playback right now.'
      );
      return;
    }
    if (socketRef.current) {
      const nextPlaying = !cinemaState.playing;
      const localDeltaSec = cinemaState.clientReceivedAt
        ? Math.max(0, (Date.now() - cinemaState.clientReceivedAt) / 1000)
        : 0;
      const currentCalculated =
        cinemaState.isPaused || !cinemaState.playing
          ? cinemaState.pausedAtElapsed || cinemaState.currentTime
          : cinemaState.clientReceivedAt
          ? (cinemaState.currentTime || 0) + localDeltaSec
          : Math.max(0, ((cinemaState.serverTime || Date.now()) - cinemaState.startedAt) / 1000);

      socketRef.current.emit('video:playback', {
        playing: nextPlaying,
        currentTime: currentCalculated
      });
    }
  }, [cinemaState, serverSettings.queueControlMode, isStaff]);

  const handleVideoDuration = useCallback((videoId: string, duration: number) => {
    if (socketRef.current && duration > 0) {
      socketRef.current.emit('video:duration', { videoId, duration });
    }
  }, []);

  const handleVideoEnded = useCallback((videoId: string) => {
    if (socketRef.current) {
      socketRef.current.emit('video:ended', { videoId });
    }
  }, []);

  const handlePopcornInteract = useCallback(() => {
    playPopcornCrunchSound();
    const munchUntil = Date.now() + 5000;
    setSelfPopcornMunchUntil(munchUntil);
    if (socketRef.current && socketRef.current.connected) {
      socketRef.current.emit('player:grab_popcorn');
    }
  }, []);

  const handleSendReaction = useCallback(
    (emoteOrEmoji: string) => {
      handleTriggerEmote(emoteOrEmoji as EmoteName);
      if (socketRef.current) {
        socketRef.current.emit('reaction:send', { emoji: emoteOrEmoji });
      }
    },
    [handleTriggerEmote]
  );

  const handleUpdateAvatar = useCallback(
    async (newConfig: AvatarConfig, newUsername?: string) => {
      setAvatarConfig(newConfig);
      setCurrentUser((prev) => (prev ? { ...prev, color: newConfig.outfitColor } : prev));
      sessionCacheRef.current.avatarConfig = newConfig;
      sessionCacheRef.current.color = newConfig.outfitColor;
      if (socketRef.current && socketRef.current.connected) {
        socketRef.current.emit('player:update_avatar', {
          avatarConfig: newConfig,
          username: newUsername
        });
      }
      if (newUsername && newUsername.trim()) {
        const cleaned = newUsername.trim().slice(0, 24);
        if (currentUser?.uid) {
          await updateCustomUsernameInFirestore(
            currentUser.uid,
            cleaned,
            newConfig.outfitColor
          );
        }
        localStorage.setItem('theatretogether_username', cleaned);
        setCurrentUser((prev) => (prev ? { ...prev, username: cleaned } : prev));
        sessionCacheRef.current.username = cleaned;
        if (socketRef.current && socketRef.current.connected) {
          socketRef.current.emit('player:update_username', { username: cleaned });
        }
      }
    },
    [currentUser?.uid]
  );

  const handleUpdateAudioSettings = useCallback((newVals: Partial<AudioSettings>) => {
    setAudioSettings((prev) => {
      const updated = { ...prev, ...newVals };
      if (newVals.masterVolume !== undefined) {
        spatialVoice.setMasterVolume(newVals.masterVolume);
        setMasterAudioVolume(newVals.masterVolume);
      }
      if (newVals.antiTrollProtection !== undefined) {
        spatialVoice.setAntiTrollProtection(newVals.antiTrollProtection);
      }
      if (newVals.inputMode !== undefined) {
        spatialVoice.setInputMode(newVals.inputMode);
      }
      if (newVals.thresholdDb !== undefined) {
        spatialVoice.setThresholdDb(newVals.thresholdDb);
      }
      if (newVals.inputGain !== undefined) {
        spatialVoice.setInputGain(newVals.inputGain);
      }
      return updated;
    });
  }, []);

  const handleSendMessage = useCallback((text: string) => {
    if (socketRef.current) {
      socketRef.current.emit('chat:send', { text });
    }
  }, []);

  const handleSetBreak = useCallback(
    (payload: {
      mode: 'video_timestamp' | 'clock_time' | 'immediate';
      targetVideoSeconds?: number;
      targetClockTime?: string;
      durationMinutes: number;
      reason?: string;
    }) => {
      socketRef.current?.emit('mod:set_break', payload);
    },
    []
  );

  const handleClearBreak = useCallback(() => {
    socketRef.current?.emit('mod:clear_break');
  }, []);

  const handleMuteUser = useCallback(
    (payload: {
      targetSocketId?: string;
      targetUid?: string;
      muteType: 'chat' | 'voice';
      muted: boolean;
    }) => {
      socketRef.current?.emit('mod:mute_user', payload);
    },
    []
  );

  const handleKickBanUser = useCallback(
    (payload: {
      targetSocketId?: string;
      targetUid?: string;
      ban: boolean;
      reason?: string;
    }) => {
      socketRef.current?.emit('mod:kick_ban', payload);
    },
    []
  );

  const handleBanUser = useCallback(
    async (payload: { uid?: string; ip?: string; username?: string; reason?: string }) => {
      socketRef.current?.emit('admin:ban_user', payload);
      try {
        await fetch('/api/admin/ban', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
      } catch {}
    },
    []
  );

  const handleUnbanUser = useCallback(
    async (payload: { banId?: string; uid?: string; ip?: string }) => {
      socketRef.current?.emit('admin:unban_user', payload);
      try {
        await fetch('/api/admin/unban', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
      } catch {}
    },
    []
  );

  const handleSetUserRole = useCallback(
    (payload: { targetUid: string; newRole: 'moderator' | 'user' }) => {
      socketRef.current?.emit('admin:set_role', payload);
    },
    []
  );

  const handleUpdateServerSettings = useCallback(
    (updates: Partial<ServerSettings>) => {
      socketRef.current?.emit('admin:update_server_settings', updates);
    },
    []
  );

  const handleSetLighting = useCallback((mode: CinemaLightingMode) => {
    setLightingMode(mode);
    if (socketRef.current && socketRef.current.connected) {
      socketRef.current.emit('admin:set_lighting', { lightingMode: mode });
    }
  }, []);

  const handleRequestAdminSync = useCallback(() => {
    socketRef.current?.emit('admin:request_sync');
  }, []);

  const occupiedSeats = useRef<Record<string, string>>({});
  occupiedSeats.current = {};
  players.forEach((p) => {
    if (p.isSitting && p.seatId) {
      occupiedSeats.current[p.seatId] = p.username;
    }
  });

  if (isAdminRoute) {
    return (
      <AdminPage
        onEnterCinema={() => {
          setIsAdminRoute(false);
          if (window.location.pathname.startsWith('/admin')) {
            window.history.pushState(null, '', '/');
          } else if (window.location.hash === '#admin') {
            window.location.hash = '';
          }
        }}
        cinemaState={cinemaState}
        serverSettings={serverSettings}
        lightingMode={lightingMode}
        onSetLighting={handleSetLighting}
        onUpdateServerSettings={handleUpdateServerSettings}
        onPlayVideo={handlePlayVideo}
        onTogglePlayback={handleTogglePlayback}
        onSkipVideo={handleSkipVideo}
      />
    );
  }

  return (
    <div
      className="relative w-screen h-screen overflow-hidden bg-[#0c0c0e] select-none font-sans"
      style={{
        touchAction: 'none',
        userSelect: 'none',
        WebkitUserSelect: 'none'
      }}
    >
      {/* Kicked / Banned Overlay */}
      {kickedReason && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 backdrop-blur-md p-6">
          <div className="max-w-md w-full rounded-[10px] bg-[#141417] border border-white/[0.08] p-6 text-center">
            <h2 className="text-base font-semibold text-[#f4f4f6] mb-2">
              Disconnected from Room
            </h2>
            <p className="text-xs text-[#8e8e93] mb-5">{kickedReason}</p>
            <button
              onClick={() => window.location.reload()}
              className="h-[36px] px-5 rounded-[8px] bg-[#e50914] hover:bg-[#e50914]/90 text-white text-xs font-medium cursor-pointer"
            >
              Return
            </button>
          </div>
        </div>
      )}

      {/* Clean Notification Banner */}
      {permissionBanner && (
        <div className="fixed top-14 left-1/2 -translate-x-1/2 z-50 flex items-center gap-2.5 px-3.5 py-2 rounded-[8px] bg-[#141417] border border-white/[0.08] text-[#f4f4f6] text-xs font-medium">
          <AlertCircle className="w-4 h-4 text-[#e50914] shrink-0" />
          <span>{permissionBanner}</span>
          <button
            onClick={() => setPermissionBanner(null)}
            className="ml-2 px-2 py-0.5 rounded bg-white/[0.08] hover:bg-white/[0.14] text-[10px] font-medium text-[#f4f4f6] cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* 1. Split-View Onboarding Screen */}
      {!hasJoined && <OnboardingWizard onJoin={handleJoin} />}

      {/* 2. Full-Bleed 3D WebGL Canvas */}
      {hasJoined && (
        <>
          <div className="relative z-0 w-full h-full isolate" style={{ touchAction: 'none' }}>
            <div
              ref={screenPortalRef}
              className={`fixed inset-0 pointer-events-none overflow-hidden ${
                isWatchOnlyMode ? 'z-20 bg-black' : 'z-0'
              }`}
            />
            <Canvas
              shadows={false}
              dpr={[1, 1.5]}
              camera={{
                fov: 72,
                near: 0.1,
                far: 100,
                position: [0, 1.6, 19.5]
              }}
              gl={{
                alpha: true,
                powerPreference: 'high-performance',
                antialias: false,
                stencil: false,
                depth: true
              }}
              onCreated={({ gl, scene }) => {
                gl.setClearColor('#08070c', 1.0);
                gl.outputColorSpace = THREE.SRGBColorSpace;
                gl.toneMapping = THREE.ACESFilmicToneMapping;
                gl.toneMappingExposure = 1.18;
                scene.fog = new THREE.Fog('#08070c', 22, 68);
                try {
                  const pmremGenerator = new THREE.PMREMGenerator(gl);
                  scene.environment = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
                  scene.environmentIntensity = 0.55;
                } catch {}
              }}
              className="relative z-10 w-full h-full block touch-none"
              style={{ touchAction: 'none' }}
            >
              <CinemaLightingController cinemaState={cinemaState} lightingMode={lightingMode} />

              <CinemaMap
                onSeatSelect={(seat) => handleSitToggle(seat, true)}
                onPopcornInteract={handlePopcornInteract}
                occupiedSeats={occupiedSeats.current}
                currentSeatId={currentSeat?.id}
              />

              <CinemaScreen
                cinemaState={cinemaState}
                selfId={selfId}
                playersRef={playersRef}
                isWatchOnlyMode={isWatchOnlyMode}
                masterVolume={audioSettings.masterVolume ?? 1.0}
                videoVolume={audioSettings.videoVolume ?? 0.85}
                antiTrollProtection={audioSettings.antiTrollProtection ?? true}
                isServerSynced={isServerSynced}
                resyncTrigger={resyncTrigger}
                screenPortalRef={screenPortalRef}
                onVideoDuration={handleVideoDuration}
                onVideoEnded={handleVideoEnded}
              />

              <SpatialVoiceUpdater
                selfId={selfId}
                playersRef={playersRef}
                isVideoPlaying={Boolean(cinemaState.playing && !cinemaState.isPaused && !cinemaState.scheduledBreak?.isActive)}
                isLocalSitting={isSeated}
                isWatchOnlyMode={isWatchOnlyMode}
                onProximityAlertChange={setIsFarFromScreen}
              />

              {players
                .filter((p) => p.id !== selfId)
                .map((p) => (
                  <PlayerAvatar
                    key={p.id}
                    player={p}
                    playersRef={playersRef}
                    isSelf={false}
                    isSpeaking={speakingMap[p.id]?.isSpeaking}
                    speakingLevel={speakingMap[p.id]?.level}
                  />
                ))}

              {currentUser && (
                <PlayerAvatar
                  player={{
                    id: selfId,
                    username: currentUser.username,
                    color: currentUser.color,
                    role: currentUser.role,
                    isMutedVoice: players.find((p) => p.id === selfId)?.isMutedVoice,
                    isSelfMuted: isMuted || isWatchOnlyMode,
                    avatarConfig: avatarConfig,
                    position: [0, 0, 19.5],
                    rotation: 0,
                    isSitting: isSeated,
                    seatId: currentSeat?.id,
                    activeEmote: selfActiveEmote,
                    popcornMunchUntil: selfPopcornMunchUntil || undefined
                  }}
                  playersRef={playersRef}
                  isSelf={true}
                  showSelfAvatar={cameraMode === 'third'}
                  isSpeaking={!isWatchOnlyMode && speakingMap[selfId]?.isSpeaking}
                  speakingLevel={isWatchOnlyMode ? 0 : speakingMap[selfId]?.level}
                />
              )}

              <PlayerController
                selfId={selfId}
                initialPosition={[0, 0, 19.5]}
                playersRef={playersRef}
                cameraMode={cameraMode}
                onCameraModeChange={(mode) => {
                  preEmoteCameraModeRef.current = null;
                  setCameraMode(mode);
                }}
                onMoveEmit={handlePlayerMoveEmit}
                isSeated={isSeated}
                currentSeat={currentSeat}
                onSitToggle={handleSitToggle}
                onPopcornInteract={handlePopcornInteract}
                onOpenEmojiRadial={(open) => setIsReactionRadialOpen(open)}
                isEmojiRadialOpen={isReactionRadialOpen}
                onCancelEmote={() => handleTriggerEmote(null)}
                hasActiveEmote={!!selfActiveEmote}
                isChatFocused={isChatFocused}
                isModalOpen={
                  showMediaQueue || showInGameSettings || showAdminModDashboard
                }
                isWatchOnlyMode={isWatchOnlyMode}
                touchMoveVector={touchMoveVector}
                touchLookDelta={touchLookDelta}
                onPointerLockChangeState={setIsPointerLocked}
                onToggleFullscreen={handleToggleFullscreen}
                onNearSeatHint={setNearSeat}
                onNearPopcornHint={setNearPopcorn}
              />
            </Canvas>
          </div>

          <ScheduledBreakCountdownOverlay
            cinemaState={cinemaState}
            isStaff={isStaff}
            onEndBreakEarly={handleClearBreak}
          />

          {/* Visual Screen Proximity Alert when standing too far from screen in non-watch-only mode */}
          <ScreenProximityAlert
            isFarFromScreen={isFarFromScreen}
            isVideoPlaying={Boolean(cinemaState.playing && !cinemaState.isPaused && !cinemaState.scheduledBreak?.isActive)}
            isWatchOnlyMode={isWatchOnlyMode}
            onEnterFocusMode={() => handleToggleWatchOnlyMode(true)}
          />

          {/* Fortnite-Style Radial Emote & Dance Wheel ([B] Key or Mobile 💃 Button) */}
          <EmojiReactionRadialMenu
            isOpen={isReactionRadialOpen}
            activeEmote={selfActiveEmote}
            onSelectReaction={(emoteId) => {
              handleSendReaction(emoteId);
              setIsReactionRadialOpen(false);
            }}
            onClose={() => setIsReactionRadialOpen(false)}
          />

          {/* Active Watch-Only Focus Mode Top Bar */}
          {isWatchOnlyMode && (
            <div className="fixed top-4 left-1/2 -translate-x-1/2 z-40 flex items-center gap-3 px-3.5 py-1.5 rounded-[8px] bg-[#0c0c0e]/92 border border-white/[0.08] text-xs text-[#f4f4f6] select-none">
              <span className="font-medium flex items-center gap-1.5">
                <Film className="w-3.5 h-3.5 text-[#e50914]" />
                <span>Watch-Only Mode</span>
              </span>
              <button
                onClick={handleResyncVideo}
                className="px-2 py-0.5 rounded bg-white/[0.08] hover:bg-white/[0.15] text-[#f4f4f6] font-mono text-[10px] flex items-center gap-1 transition cursor-pointer"
                title="Resync Video Playback [R]"
              >
                <RefreshCw className="w-3 h-3" />
                <span>Resync [R]</span>
              </button>
              <button
                onClick={() => handleToggleWatchOnlyMode(false)}
                className="px-2 py-0.5 rounded bg-white/[0.08] hover:bg-white/[0.15] text-[#f4f4f6] font-mono text-[10px] transition cursor-pointer"
              >
                Exit [Z]
              </button>
            </div>
          )}

          {/* Top-Left Mic Indicator */}
          <MinimalMicIndicator
            isMuted={isMuted || isWatchOnlyMode}
            isTransmitting={!isWatchOnlyMode && spatialVoice.isLocalTransmitting()}
            speakingLevel={isWatchOnlyMode ? 0 : localSpeakingLevel}
            permissionState={micPermission}
            onToggleMute={handleToggleOrEnableMic}
          />

          {/* Top-Left Secondary Fullscreen / Resync / Video Volume / Staff Buttons (Desktop) */}
          <div className="fixed top-4 left-16 z-30 hidden md:flex items-center gap-1.5 select-none">
            <button
              onClick={handleToggleFullscreen}
              className="h-[36px] px-2.5 rounded-[8px] bg-[#0c0c0e]/90 border border-white/[0.08] hover:border-white/20 text-[#8e8e93] hover:text-[#f4f4f6] flex items-center gap-1.5 text-xs transition cursor-pointer"
              title="Toggle Fullscreen [F]"
            >
              {isFullscreen ? (
                <Minimize className="w-3.5 h-3.5 text-[#f4f4f6]" />
              ) : (
                <Maximize className="w-3.5 h-3.5" />
              )}
              <span className="text-[10px] font-mono">[F]</span>
            </button>

            <button
              onClick={handleResyncVideo}
              className="h-[36px] px-2.5 rounded-[8px] bg-[#0c0c0e]/90 border border-white/[0.08] hover:border-white/20 text-[#8e8e93] hover:text-[#f4f4f6] flex items-center gap-1.5 text-xs transition cursor-pointer"
              title="Resync Video with Server [R]"
            >
              <RefreshCw className="w-3.5 h-3.5 text-[#10b981]" />
              <span>Resync</span>
              <span className="text-[10px] font-mono">[R]</span>
            </button>

            {/* Quick Main Video Volume Slider */}
            <div
              className="h-[36px] px-2.5 rounded-[8px] bg-[#0c0c0e]/90 border border-white/[0.08] hover:border-white/20 flex items-center gap-2 text-xs text-[#f4f4f6]"
              title="Ana Video Sesi (Main Video Volume)"
            >
              <button
                type="button"
                onClick={() =>
                  handleUpdateAudioSettings({
                    videoVolume: (audioSettings.videoVolume ?? 0.85) > 0.01 ? 0 : 0.85
                  })
                }
                className="text-[#8e8e93] hover:text-[#f4f4f6] transition cursor-pointer"
                title={
                  (audioSettings.videoVolume ?? 0.85) > 0.01
                    ? 'Videoyu Sessize Al'
                    : 'Video Sesini Aç'
                }
              >
                {(audioSettings.videoVolume ?? 0.85) <= 0.01 ? (
                  <VolumeX className="w-3.5 h-3.5 text-[#e50914]" />
                ) : (
                  <Volume2 className="w-3.5 h-3.5 text-[#10b981]" />
                )}
              </button>
              <input
                type="range"
                min="0"
                max="1"
                step="0.02"
                value={audioSettings.videoVolume ?? 0.85}
                onChange={(e) =>
                  handleUpdateAudioSettings({ videoVolume: Number(e.target.value) })
                }
                className="w-16 h-1.5 bg-[#141417] rounded-lg appearance-none cursor-pointer accent-[#e50914]"
              />
              <span className="text-[10px] font-mono text-[#8e8e93] w-7 text-right">
                {Math.round((audioSettings.videoVolume ?? 0.85) * 100)}%
              </span>
            </div>

            {isStaff && (
              <button
                onClick={() => {
                  setShowAdminModDashboard((prev) => {
                    const next = !prev;
                    if (next) {
                      document.exitPointerLock?.();
                      socketRef.current?.emit('admin:request_sync');
                    }
                    return next;
                  });
                }}
                className="h-[36px] px-2.5 rounded-[8px] bg-[#0c0c0e]/90 border border-white/[0.08] hover:border-white/20 text-[#f4f4f6] flex items-center gap-1.5 text-xs font-medium transition cursor-pointer"
                title="Open Staff Controls [P]"
              >
                <Shield className="w-3.5 h-3.5 text-[#e50914]" />
                <span>{selfRole === 'admin' ? 'Admin' : 'Mod'}</span>
                <span className="text-[10px] text-[#8e8e93] font-mono">[P]</span>
              </button>
            )}
          </div>

          <CrosshairAndHints
            nearSeat={nearSeat}
            nearPopcorn={nearPopcorn}
            popcornMunchUntil={selfPopcornMunchUntil}
            isSeated={isSeated}
            isPointerLocked={isPointerLocked}
            isWatchOnlyMode={isWatchOnlyMode}
          />

          {/* Flush Bottom Control Dock ([H] Keybind Toggle) */}
          <MinimalKeybindLegend
            onToggleMediaQueue={() => {
              setShowMediaQueue((prev) => {
                const next = !prev;
                if (next) document.exitPointerLock?.();
                return next;
              });
            }}
            onToggleChat={() => {
              setIsChatOpen((prev) => {
                const next = !prev;
                if (next) document.exitPointerLock?.();
                return next;
              });
            }}
            onToggleSettings={() => {
              setShowInGameSettings((prev) => {
                const next = !prev;
                if (next) document.exitPointerLock?.();
                return next;
              });
            }}
            onToggleEmoteWheel={() => {
              setIsReactionRadialOpen((prev) => {
                const next = !prev;
                if (next) document.exitPointerLock?.();
                return next;
              });
            }}
            onToggleMute={handleToggleOrEnableMic}
            onToggleFullscreen={handleToggleFullscreen}
            onSitToggle={() => handleSitToggle(isSeated ? null : nearSeat)}
            onToggleCamera={() => {
              preEmoteCameraModeRef.current = null;
              setCameraMode((prev) => (prev === 'first' ? 'third' : 'first'));
            }}
            onToggleWatchOnly={() => handleToggleWatchOnlyMode()}
            onToggleAdminPanel={
              isStaff
                ? () => {
                    setShowAdminModDashboard((prev) => {
                      const next = !prev;
                      if (next) {
                        document.exitPointerLock?.();
                        socketRef.current?.emit('admin:request_sync');
                      }
                      return next;
                    });
                  }
                : undefined
            }
            onResyncVideo={handleResyncVideo}
            isStaff={isStaff}
            isSeated={isSeated}
            isMuted={isMuted || isWatchOnlyMode}
            isFullscreen={isFullscreen}
            isWatchOnlyMode={isWatchOnlyMode}
            cameraMode={cameraMode}
          />

          {/* Mobile Touch Controls */}
          {isTouchDevice && (
            <MobileTouchControls
              onMoveVectorChange={setTouchMoveVector}
              onLookDelta={setTouchLookDelta}
              onSitToggle={() => handleSitToggle(isSeated ? null : nearSeat)}
              onToggleMute={handleToggleOrEnableMic}
              onOpenMediaQueue={() => {
                setShowMediaQueue(true);
                document.exitPointerLock?.();
              }}
              onOpenChat={() => {
                setIsChatOpen(true);
                document.exitPointerLock?.();
              }}
              onOpenSettings={() => {
                setShowInGameSettings(true);
                document.exitPointerLock?.();
              }}
              onOpenEmoteWheel={() => {
                setIsReactionRadialOpen((prev) => !prev);
                document.exitPointerLock?.();
              }}
              onToggleFullscreen={handleToggleFullscreen}
              onToggleWatchOnly={() => handleToggleWatchOnlyMode()}
              onToggleCamera={() => {
                preEmoteCameraModeRef.current = null;
                setCameraMode((prev) => (prev === 'first' ? 'third' : 'first'));
              }}
              isSeated={isSeated}
              isMuted={isMuted || isWatchOnlyMode}
              isTransmitting={!isWatchOnlyMode && spatialVoice.isLocalTransmitting()}
              isFullscreen={isFullscreen}
              isWatchOnlyMode={isWatchOnlyMode}
              cameraMode={cameraMode}
            />
          )}

          {/* Chat Drawer ([T]) */}
          <ChatDrawer
            messages={messages}
            players={players}
            selfId={selfId}
            onSendMessage={handleSendMessage}
            onFocusChange={setIsChatFocused}
            isOpen={isChatOpen}
            onToggleOpen={setIsChatOpen}
          />

          {/* Video Queue Modal ([U]) */}
          <MediaQueueModal
            isOpen={showMediaQueue}
            onClose={() => setShowMediaQueue(false)}
            cinemaState={cinemaState}
            queue={queue}
            queueControlMode={serverSettings.queueControlMode}
            isStaff={isStaff}
            videoVolume={audioSettings.videoVolume ?? 0.85}
            onChangeVideoVolume={(vol) => handleUpdateAudioSettings({ videoVolume: vol })}
            onResyncVideo={handleResyncVideo}
            onPlayVideo={handlePlayVideo}
            onAddToQueue={handleAddToQueue}
            onSkipVideo={handleSkipVideo}
            onTogglePlayback={handleTogglePlayback}
            onSendReaction={handleSendReaction}
          />

          {/* In-Game Settings Modal ([O]) */}
          <InGameSettingsModal
            isOpen={showInGameSettings}
            onClose={() => setShowInGameSettings(false)}
            uid={currentUser?.uid}
            username={currentUser?.username || 'Guest'}
            avatarConfig={avatarConfig}
            onUpdateAvatar={handleUpdateAvatar}
            audioSettings={audioSettings}
            onUpdateAudioSettings={handleUpdateAudioSettings}
            speakingLevel={localSpeakingLevel}
            isSpeaking={speakingMap[selfId]?.isSpeaking}
          />

          {/* Staff Management Dashboard ([P]) */}
          {isStaff && (
            <AdminModDashboard
              isOpen={showAdminModDashboard}
              onClose={() => setShowAdminModDashboard(false)}
              selfId={selfId}
              selfUid={currentUser?.uid || ''}
              selfRole={selfRole}
              players={players}
              cinemaState={cinemaState}
              auditLogs={auditLogs}
              registeredUsers={registeredUsers}
              serverSettings={serverSettings}
              lightingMode={lightingMode}
              onSetLighting={handleSetLighting}
              onPlayVideo={handlePlayVideo}
              onTogglePlayback={handleTogglePlayback}
              onSkipVideo={handleSkipVideo}
              onSetBreak={handleSetBreak}
              onClearBreak={handleClearBreak}
              onMuteUser={handleMuteUser}
              onKickBanUser={handleKickBanUser}
              onSetUserRole={handleSetUserRole}
              onUpdateServerSettings={handleUpdateServerSettings}
              onRequestSync={handleRequestAdminSync}
              bannedRecords={bannedRecords}
              onBanUser={handleBanUser}
              onUnbanUser={handleUnbanUser}
            />
          )}
        </>
      )}
    </div>
  );
}
