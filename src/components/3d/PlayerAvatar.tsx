import React, { useRef, useMemo, useEffect } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import {
  PlayerState,
  AvatarConfig,
  MutablePlayerTarget,
  EmoteName,
  DEFAULT_AVATAR_CONFIG
} from '../../types/cinema';

interface PlayerAvatarProps {
  player: PlayerState;
  playersRef?: React.MutableRefObject<Record<string, MutablePlayerTarget>>;
  isSelf?: boolean;
  showSelfAvatar?: boolean;
  isSpeaking?: boolean;
  speakingLevel?: number;
  previewMode?: boolean;
}

const Y_AXIS = new THREE.Vector3(0, 1, 0);
const NAMETAG_MAX_DISTANCE = 16.0;

// ============================================================================
// SHARED MODULE-LEVEL GEOMETRIES (Zero Per-Avatar Geometry Allocation)
// Reused across all PlayerAvatar instances for minimal WebGL draw overhead
// ============================================================================
const SHARED_SHADOW_CIRCLE_GEO = new THREE.CircleGeometry(0.38, 16);
const SHARED_SPEAKING_RING_GEO = new THREE.RingGeometry(0.38, 0.52, 24);
const SHARED_TORSO_CAPSULE_GEO = new THREE.CapsuleGeometry(0.26, 0.36, 6, 12);
const SHARED_HEAD_SPHERE_GEO = new THREE.SphereGeometry(0.22, 16, 16);
const SHARED_ARM_CAPSULE_GEO = new THREE.CapsuleGeometry(0.07, 0.32, 4, 6);
const SHARED_HAND_SPHERE_GEO = new THREE.SphereGeometry(0.065, 6, 6);
const SHARED_LEG_CAPSULE_GEO = new THREE.CapsuleGeometry(0.08, 0.32, 4, 6);
const SHARED_SHOE_BOX_GEO = new THREE.BoxGeometry(0.18, 0.1, 0.24);
const SHARED_UNIT_BOX_GEO = new THREE.BoxGeometry(1, 1, 1);
const SHARED_UNIT_CYLINDER_GEO = new THREE.CylinderGeometry(1, 1, 1, 12);
const SHARED_COLLAR_CYLINDER_GEO = new THREE.CylinderGeometry(
  0.24,
  0.22,
  0.12,
  12,
  1,
  true,
  Math.PI * 0.2,
  Math.PI * 1.6
);
const SHARED_HAIR_SHORT_GEO = new THREE.SphereGeometry(
  0.228,
  12,
  12,
  0,
  Math.PI * 2,
  0,
  Math.PI / 1.8
);
const SHARED_HAIR_SPIKY_BASE_GEO = new THREE.SphereGeometry(
  0.226,
  12,
  12,
  0,
  Math.PI * 2,
  0,
  Math.PI / 2
);
const SHARED_CONE_GEO = new THREE.ConeGeometry(0.065, 0.17, 5);
const SHARED_CAP_DOME_GEO = new THREE.SphereGeometry(
  0.235,
  12,
  12,
  0,
  Math.PI * 2,
  0,
  Math.PI / 2
);
const SHARED_HEADPHONE_BAND_GEO = new THREE.TorusGeometry(0.24, 0.035, 6, 16, Math.PI);
const SHARED_POPCORN_BUCKET_GEO = new THREE.CylinderGeometry(0.14, 0.1, 0.26, 10);

const EMOTE_BADGE_MAP: Record<EmoteName, string> = {
  hype: '🕺 Hype',
  floss: '⚡ Floss',
  robot: '🤖 Robot',
  popcorn: '🍿 Popcorn',
  applause: '👏 Applause',
  wave: '👋 Wave',
  laugh: '🤣 Laugh',
  zen: '🧘 Zen'
};

/**
 * Draws a crisp vector slash-microphone (MicOff) icon centered at (cx, cy) with given radius.
 * Differentiates server mute (intense crimson badge) vs user self-mute (dark badge with red slash-mic).
 */
function drawSlashMicrophoneBadge(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  isServerMuted: boolean
) {
  ctx.save();

  // Outer badge circle with subtle shadow
  ctx.shadowColor = 'rgba(0, 0, 0, 0.85)';
  ctx.shadowBlur = 6;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = 2;

  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.fillStyle = isServerMuted ? 'rgba(185, 28, 28, 0.94)' : 'rgba(20, 20, 25, 0.92)';
  ctx.fill();

  ctx.lineWidth = Math.max(2, radius * 0.12);
  ctx.strokeStyle = isServerMuted ? '#fca5a5' : '#ef4444';
  ctx.stroke();

  // Reset shadow for inner crisp vector strokes
  ctx.shadowColor = 'transparent';
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;

  const s = radius / 24;
  ctx.strokeStyle = '#ffffff';
  ctx.fillStyle = '#ffffff';
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // 1. Microphone capsule (rounded vertical pill)
  const capW = 8 * s;
  const capH = 13 * s;
  const capX = cx - capW / 2;
  const capY = cy - 11 * s;
  const capR = 4 * s;
  ctx.beginPath();
  ctx.roundRect(capX, capY, capW, capH, capR);
  ctx.fill();

  // 2. U-shaped microphone cradle arc
  ctx.lineWidth = Math.max(2, 2.6 * s);
  ctx.beginPath();
  ctx.arc(cx, cy - 3.5 * s, 7.8 * s, 0, Math.PI, false);
  ctx.stroke();

  // 3. Microphone vertical stem & base
  ctx.beginPath();
  ctx.moveTo(cx, cy + 4.3 * s);
  ctx.lineTo(cx, cy + 9.5 * s);
  ctx.moveTo(cx - 5 * s, cy + 9.5 * s);
  ctx.lineTo(cx + 5 * s, cy + 9.5 * s);
  ctx.stroke();

  // 4. Diagonal slash cut-out backing + red/white slash line
  ctx.lineWidth = Math.max(3.5, 5.2 * s);
  ctx.strokeStyle = isServerMuted ? 'rgba(153, 27, 27, 0.98)' : 'rgba(20, 20, 25, 0.98)';
  ctx.beginPath();
  ctx.moveTo(cx - 10.5 * s, cy - 10.5 * s);
  ctx.lineTo(cx + 10.5 * s, cy + 10.5 * s);
  ctx.stroke();

  ctx.lineWidth = Math.max(2.4, 3.2 * s);
  ctx.strokeStyle = isServerMuted ? '#ffffff' : '#ef4444';
  ctx.beginPath();
  ctx.moveTo(cx - 10.5 * s, cy - 10.5 * s);
  ctx.lineTo(cx + 10.5 * s, cy + 10.5 * s);
  ctx.stroke();

  ctx.restore();
}

/**
 * Draws a crisp vector speaker (Volume2 / Hoparlör) icon centered at (cx, cy) with given radius
 * when a player is actively speaking.
 */
function drawSpeakerBadge(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number
) {
  ctx.save();

  // Outer emerald badge circle with soft glow
  ctx.shadowColor = 'rgba(16, 185, 129, 0.85)';
  ctx.shadowBlur = 8;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = 2;

  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(16, 185, 129, 0.95)';
  ctx.fill();

  ctx.lineWidth = Math.max(2, radius * 0.12);
  ctx.strokeStyle = '#a7f3d0';
  ctx.stroke();

  ctx.shadowColor = 'transparent';
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;

  const s = radius / 24;
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#ffffff';
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // 1. Speaker body + cone polygon
  ctx.beginPath();
  ctx.moveTo(cx - 10 * s, cy - 3.8 * s);
  ctx.lineTo(cx - 5.2 * s, cy - 3.8 * s);
  ctx.lineTo(cx + 0.8 * s, cy - 9.2 * s);
  ctx.lineTo(cx + 0.8 * s, cy + 9.2 * s);
  ctx.lineTo(cx - 5.2 * s, cy + 3.8 * s);
  ctx.lineTo(cx - 10 * s, cy + 3.8 * s);
  ctx.closePath();
  ctx.fill();

  // 2. Inner sound wave arc
  ctx.lineWidth = Math.max(2.0, 2.5 * s);
  ctx.beginPath();
  ctx.arc(cx + 1.2 * s, cy, 5.2 * s, -Math.PI * 0.32, Math.PI * 0.32, false);
  ctx.stroke();

  // 3. Outer sound wave arc
  ctx.beginPath();
  ctx.arc(cx + 1.2 * s, cy, 9.2 * s, -Math.PI * 0.36, Math.PI * 0.36, false);
  ctx.stroke();

  ctx.restore();
}

let cachedServerMuteBadgeTexture: THREE.CanvasTexture | null = null;
let cachedUserMuteBadgeTexture: THREE.CanvasTexture | null = null;
let cachedSpeakerBadgeTexture: THREE.CanvasTexture | null = null;

function getSharedMuteBadgeTexture(isServerMuted: boolean): THREE.CanvasTexture {
  if (isServerMuted && cachedServerMuteBadgeTexture) return cachedServerMuteBadgeTexture;
  if (!isServerMuted && cachedUserMuteBadgeTexture) return cachedUserMuteBadgeTexture;

  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    drawSlashMicrophoneBadge(ctx, 64, 64, 48, isServerMuted);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  if (isServerMuted) {
    cachedServerMuteBadgeTexture = tex;
  } else {
    cachedUserMuteBadgeTexture = tex;
  }
  return tex;
}

function getSharedSpeakerBadgeTexture(): THREE.CanvasTexture {
  if (cachedSpeakerBadgeTexture) return cachedSpeakerBadgeTexture;

  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    drawSpeakerBadge(ctx, 64, 64, 48);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  cachedSpeakerBadgeTexture = tex;
  return tex;
}

const EMOTE_BUBBLE_TEXTURES = new Map<string, THREE.CanvasTexture>();

function getEmoteBubbleTexture(text: string): THREE.CanvasTexture {
  if (EMOTE_BUBBLE_TEXTURES.has(text)) {
    return EMOTE_BUBBLE_TEXTURES.get(text)!;
  }

  const canvas = document.createElement('canvas');
  canvas.width = 320;
  canvas.height = 100;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // Glowing badge background
    ctx.shadowColor = 'rgba(229, 9, 20, 0.9)';
    ctx.shadowBlur = 14;
    ctx.shadowOffsetY = 3;

    ctx.fillStyle = 'rgba(18, 18, 22, 0.96)';
    ctx.beginPath();
    ctx.roundRect(16, 12, canvas.width - 32, canvas.height - 24, 26);
    ctx.fill();

    ctx.lineWidth = 3.5;
    ctx.strokeStyle = '#e50914';
    ctx.stroke();

    ctx.shadowColor = 'transparent';
    ctx.shadowBlur = 0;
    ctx.font = '700 34px Inter, system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffffff';
    ctx.fillText(text, canvas.width / 2, canvas.height / 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  EMOTE_BUBBLE_TEXTURES.set(text, tex);
  return tex;
}

/**
 * Generates a high-DPI 2D CanvasTexture with a 100% transparent background
 * displaying the player's username (plus slash-microphone icon if muted, speaker icon if speaking,
 * and optional emote badge) for the depth-tested 2D Sprite nametag.
 */
function createUsernameSpriteTexture(
  username: string,
  activeEmote?: EmoteName | null,
  isServerMuted: boolean = false,
  isSelfMuted: boolean = false,
  isSpeaking: boolean = false
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 160;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    if (activeEmote && EMOTE_BADGE_MAP[activeEmote]) {
      ctx.font = '600 28px Inter, system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.shadowColor = 'rgba(0, 0, 0, 0.9)';
      ctx.shadowBlur = 6;
      ctx.lineWidth = 4;
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.85)';
      ctx.strokeText(EMOTE_BADGE_MAP[activeEmote], canvas.width / 2, 42);
      ctx.fillStyle = '#f4f4f6';
      ctx.fillText(EMOTE_BADGE_MAP[activeEmote], canvas.width / 2, 42);
    }

    const isMutedAny = isServerMuted || isSelfMuted;
    const isActivelySpeaking = !isMutedAny && isSpeaking;
    const hasBadge = isMutedAny || isActivelySpeaking;
    const nameY = activeEmote ? 105 : 88;
    ctx.font = '700 42px Inter, system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    const textMetrics = ctx.measureText(username);
    const textWidth = Math.min(380, textMetrics.width);
    const badgeRadius = 21;
    const badgeGap = 12;
    const totalOffset = hasBadge ? (badgeRadius * 2 + badgeGap) / 2 : 0;
    const textCenterX = canvas.width / 2 + totalOffset;

    ctx.shadowColor = 'rgba(0, 0, 0, 0.95)';
    ctx.shadowBlur = 8;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 2;
    ctx.lineWidth = 5;
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.85)';
    ctx.strokeText(username, textCenterX, nameY);

    ctx.fillStyle = isActivelySpeaking ? '#6ee7b7' : '#ffffff';
    ctx.fillText(username, textCenterX, nameY);

    if (isMutedAny) {
      const iconCenterX = textCenterX - textWidth / 2 - badgeGap - badgeRadius;
      drawSlashMicrophoneBadge(ctx, iconCenterX, nameY, badgeRadius, isServerMuted);
    } else if (isActivelySpeaking) {
      const iconCenterX = textCenterX - textWidth / 2 - badgeGap - badgeRadius;
      drawSpeakerBadge(ctx, iconCenterX, nameY, badgeRadius);
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.needsUpdate = true;
  return texture;
}

export const PlayerAvatar: React.FC<PlayerAvatarProps> = ({
  player,
  playersRef,
  isSelf = false,
  showSelfAvatar = true,
  isSpeaking = false,
  speakingLevel = 0,
  previewMode = false
}) => {
  const groupRef = useRef<THREE.Group>(null);
  const bodyBounceRef = useRef<THREE.Group>(null);
  const torsoRef = useRef<THREE.Group>(null);
  const headRef = useRef<THREE.Group>(null);
  const leftArmRef = useRef<THREE.Group>(null);
  const rightArmRef = useRef<THREE.Group>(null);
  const leftLegRef = useRef<THREE.Group>(null);
  const rightLegRef = useRef<THREE.Group>(null);
  const jawRef = useRef<THREE.Group>(null);
  const popcornParticlesRef = useRef<THREE.Group>(null);

  const nametagSpriteRef = useRef<THREE.Sprite>(null);
  const nametagMaterialRef = useRef<THREE.SpriteMaterial>(null);
  const muteBadgeSpriteRef = useRef<THREE.Sprite>(null);
  const muteBadgeMaterialRef = useRef<THREE.SpriteMaterial>(null);
  const emoteBubbleSpriteRef = useRef<THREE.Sprite>(null);
  const emoteBubbleMaterialRef = useRef<THREE.SpriteMaterial>(null);

  const fallbackTargetPos = useRef(new THREE.Vector3(...player.position));
  const targetQuat = useRef(new THREE.Quaternion());
  const prevPos = useRef(new THREE.Vector3(...player.position));
  const initializedRef = useRef(false);
  const lastActiveWallTimeRef = useRef<number>(Date.now());
  const prevTargetRotRef = useRef<number>(player.rotation);
  const prevSittingRef = useRef<boolean>(player.isSitting);

  const avatarConfig: AvatarConfig = {
    ...DEFAULT_AVATAR_CONFIG,
    ...(player.avatarConfig || {}),
    outfitColor: player.avatarConfig?.outfitColor || player.color || '#e50914'
  };

  const rawArchetype = avatarConfig.archetype || 'classic_minimal';
  // Normalize any legacy archetype IDs cleanly into the 5 refined archetypes while keeping distinct looks
  const archetype =
    rawArchetype === 'human'
      ? 'classic_minimal'
      : rawArchetype === 'cyber_robot'
      ? 'neo_cyber'
      : rawArchetype === 'cat_ears'
      ? 'cozy_knitted'
      : rawArchetype === 'popcorn_mascot'
      ? 'urban_street'
      : rawArchetype === 'astro_helmet'
      ? 'cinema_pro'
      : rawArchetype;

  const outfitStyle = avatarConfig.outfitStyle || 'casual_hoodie';
  const skinColor = avatarConfig.skinColor || '#fcd34d';
  const outfitColor = avatarConfig.outfitColor || player.color || '#e50914';
  const hairStyle = avatarConfig.hairStyle || 'short';
  const hairColor = avatarConfig.hairColor || '#1e293b';
  const headwear = avatarConfig.headwear || 'none';
  const backBling = avatarConfig.backBling || 'none';
  const expression = avatarConfig.expression || 'happy';

  const activeEmote: EmoteName | null = player.activeEmote || null;
  const isServerMuted = !!player.isMutedVoice;
  const isSelfMuted = !!player.isSelfMuted;
  const isVoiceMuted = isServerMuted || isSelfMuted;
  const isSpeakingVisible = !isVoiceMuted && !!isSpeaking;

  const nametagTexture = useMemo(
    () =>
      createUsernameSpriteTexture(
        player.username || 'Player',
        activeEmote,
        isServerMuted,
        isSelfMuted,
        isSpeakingVisible
      ),
    [player.username, activeEmote, isServerMuted, isSelfMuted, isSpeakingVisible]
  );

  const muteBadgeTexture = useMemo(
    () =>
      isVoiceMuted
        ? getSharedMuteBadgeTexture(isServerMuted)
        : getSharedSpeakerBadgeTexture(),
    [isVoiceMuted, isServerMuted]
  );

  useEffect(() => {
    return () => {
      nametagTexture.dispose();
    };
  }, [nametagTexture]);

  // Reset inactivity timer for the local player on any keyboard, mouse, or touch input
  useEffect(() => {
    if (!isSelf || previewMode) return;
    const markLocalActive = () => {
      lastActiveWallTimeRef.current = Date.now();
    };
    window.addEventListener('keydown', markLocalActive, { passive: true });
    window.addEventListener('pointerdown', markLocalActive, { passive: true });
    window.addEventListener('pointermove', markLocalActive, { passive: true });
    window.addEventListener('touchstart', markLocalActive, { passive: true });
    return () => {
      window.removeEventListener('keydown', markLocalActive);
      window.removeEventListener('pointerdown', markLocalActive);
      window.removeEventListener('pointermove', markLocalActive);
      window.removeEventListener('touchstart', markLocalActive);
    };
  }, [isSelf, previewMode]);

  const isAvatarVisible = previewMode || !isSelf || showSelfAvatar;

  useFrame((state, rawDelta) => {
    const delta = Math.min(rawDelta, 0.1);
    const t = state.clock.elapsedTime;

    if (jawRef.current) {
      const targetMouthOpen =
        (!isVoiceMuted && isSpeaking) || activeEmote === 'laugh' || activeEmote === 'popcorn'
          ? Math.min(
              1.0,
              Math.max(
                0.15,
                activeEmote === 'laugh'
                  ? Math.abs(Math.sin(t * 14)) * 0.9
                  : activeEmote === 'popcorn'
                  ? Math.abs(Math.sin(t * 9)) * 0.7
                  : speakingLevel * 1.5
              )
            )
          : 0;
      jawRef.current.position.y = THREE.MathUtils.damp(
        jawRef.current.position.y,
        -0.08 - targetMouthOpen * 0.05,
        18,
        delta
      );
      jawRef.current.scale.y = THREE.MathUtils.damp(
        jawRef.current.scale.y,
        1 + targetMouthOpen * 1.8,
        18,
        delta
      );
    }

    if (previewMode) {
      if (groupRef.current) {
        groupRef.current.position.y = Math.sin(t * 2) * 0.02;
      }
      return;
    }

    const mesh = groupRef.current;
    if (!mesh) return;

    const mutableTarget = playersRef?.current[player.id];
    const targetPos = mutableTarget
      ? mutableTarget.targetPos
      : fallbackTargetPos.current.set(...player.position);
    const targetRot = mutableTarget ? mutableTarget.targetRot : player.rotation;
    const isSitting = mutableTarget ? mutableTarget.isSitting : player.isSitting;
    const isWalkingFlag = mutableTarget ? mutableTarget.isWalking : !!player.isWalking;
    const currentEmote =
      mutableTarget?.activeEmote !== undefined ? mutableTarget.activeEmote : activeEmote;

    if (!initializedRef.current) {
      mesh.position.copy(targetPos);
      mesh.quaternion.setFromAxisAngle(Y_AXIS, targetRot);
      prevPos.current.copy(targetPos);
      initializedRef.current = true;
    }

    mesh.position.lerp(targetPos, 1 - Math.exp(-15 * delta));
    targetQuat.current.setFromAxisAngle(Y_AXIS, targetRot);
    mesh.quaternion.slerp(targetQuat.current, 1 - Math.exp(-12 * delta));

    const distToCamera = mesh.position.distanceTo(state.camera.position);
    const withinDistance =
      !previewMode && isAvatarVisible && distToCamera <= NAMETAG_MAX_DISTANCE;
    const fadeStart = NAMETAG_MAX_DISTANCE * 0.75;
    const distanceOpacity =
      distToCamera <= fadeStart
        ? 1.0
        : Math.max(0, 1.0 - (distToCamera - fadeStart) / (NAMETAG_MAX_DISTANCE - fadeStart));

    if (nametagSpriteRef.current) {
      nametagSpriteRef.current.visible = withinDistance;
      if (withinDistance && nametagMaterialRef.current) {
        nametagMaterialRef.current.opacity = distanceOpacity;
      }
    }

    if (muteBadgeSpriteRef.current) {
      const showTopBadge = withinDistance && (isVoiceMuted || isSpeakingVisible);
      muteBadgeSpriteRef.current.visible = showTopBadge;
      if (showTopBadge && muteBadgeMaterialRef.current) {
        muteBadgeMaterialRef.current.opacity = distanceOpacity;
      }
    }

    // Dynamic 3D Floating Emote & Reaction Bubble above avatar
    const activeReactionText =
      currentEmote && EMOTE_BADGE_MAP[currentEmote]
        ? EMOTE_BADGE_MAP[currentEmote]
        : player.reaction && Date.now() - player.reaction.timestamp < 5000
        ? EMOTE_BADGE_MAP[player.reaction.emoji as EmoteName] || player.reaction.emoji
        : null;

    if (emoteBubbleSpriteRef.current) {
      const showEmoteBubble = withinDistance && !!activeReactionText;
      emoteBubbleSpriteRef.current.visible = showEmoteBubble;
      if (showEmoteBubble && emoteBubbleMaterialRef.current) {
        emoteBubbleMaterialRef.current.opacity = distanceOpacity;
        const targetMap = getEmoteBubbleTexture(activeReactionText!);
        if (emoteBubbleMaterialRef.current.map !== targetMap) {
          emoteBubbleMaterialRef.current.map = targetMap;
          emoteBubbleMaterialRef.current.needsUpdate = true;
        }
        emoteBubbleSpriteRef.current.position.y = 2.62 + Math.sin(t * 3.5) * 0.04;
      }
    }

    const frameDist = mesh.position.distanceTo(prevPos.current);
    const velocity = delta > 0.0001 ? frameDist / delta : 0;
    prevPos.current.copy(mesh.position);

    const isMoving = !isSitting && (velocity > 0.05 || isWalkingFlag);
    const limbLerp = 1 - Math.exp(-14 * delta);
    const idleLerp = 1 - Math.exp(-7 * delta);

    const rotDelta = Math.abs(targetRot - prevTargetRotRef.current);
    const sittingChanged = isSitting !== prevSittingRef.current;
    prevTargetRotRef.current = targetRot;
    prevSittingRef.current = isSitting;

    const isPopcornMunching =
      !!player.popcornMunchUntil && Date.now() < player.popcornMunchUntil;

    if (
      isMoving ||
      rotDelta > 0.008 ||
      sittingChanged ||
      !!currentEmote ||
      isPopcornMunching ||
      (!isVoiceMuted && isSpeaking)
    ) {
      lastActiveWallTimeRef.current = Date.now();
    }

    const inactiveSeconds = (Date.now() - lastActiveWallTimeRef.current) / 1000;
    const isInactiveIdle = inactiveSeconds >= 30;

    // Smooth plateau envelope helper: 0 -> 1 -> 1 -> 0 within [start, end]
    const getIdleEnvelope = (
      timeInCycle: number,
      start: number,
      end: number,
      ramp: number = 0.85
    ): number => {
      if (timeInCycle <= start || timeInCycle >= end) return 0;
      const fadeIn = THREE.MathUtils.smoothstep(timeInCycle, start, start + ramp);
      const fadeOut = 1 - THREE.MathUtils.smoothstep(timeInCycle, end - ramp, end);
      return fadeIn * fadeOut;
    };

    const resetBodyOffsets = () => {
      if (bodyBounceRef.current) {
        bodyBounceRef.current.position.y = THREE.MathUtils.lerp(
          bodyBounceRef.current.position.y,
          0,
          limbLerp
        );
        bodyBounceRef.current.position.x = THREE.MathUtils.lerp(
          bodyBounceRef.current.position.x,
          0,
          limbLerp
        );
      }
      if (torsoRef.current) {
        torsoRef.current.rotation.set(
          THREE.MathUtils.lerp(torsoRef.current.rotation.x, 0, limbLerp),
          THREE.MathUtils.lerp(torsoRef.current.rotation.y, 0, limbLerp),
          THREE.MathUtils.lerp(torsoRef.current.rotation.z, 0, limbLerp)
        );
      }
      if (headRef.current) {
        headRef.current.rotation.set(
          THREE.MathUtils.lerp(headRef.current.rotation.x, 0, limbLerp),
          THREE.MathUtils.lerp(headRef.current.rotation.y, 0, limbLerp),
          THREE.MathUtils.lerp(headRef.current.rotation.z, 0, limbLerp)
        );
      }
    };

    if (isMoving) {
      resetBodyOffsets();
      const walkCycle = Math.sin(t * 10);
      const swing = walkCycle * 0.55;

      if (leftLegRef.current) {
        leftLegRef.current.position.set(-0.16, 0.45, 0);
        leftLegRef.current.rotation.set(swing, 0, 0);
      }
      if (rightLegRef.current) {
        rightLegRef.current.position.set(0.16, 0.45, 0);
        rightLegRef.current.rotation.set(-swing, 0, 0);
      }
      if (rightArmRef.current) {
        rightArmRef.current.rotation.set(-swing * 0.7, 0, 0);
      }
      if (leftArmRef.current) {
        leftArmRef.current.rotation.set(swing * 0.35, 0, 0);
      }
    } else if (currentEmote) {
      if (isSitting) {
        if (leftLegRef.current) {
          leftLegRef.current.rotation.set(-Math.PI / 2, 0, 0);
          leftLegRef.current.position.set(-0.16, 0.4, 0.22);
        }
        if (rightLegRef.current) {
          rightLegRef.current.rotation.set(-Math.PI / 2, 0, 0);
          rightLegRef.current.position.set(0.16, 0.4, 0.22);
        }
      } else {
        if (leftLegRef.current) leftLegRef.current.position.set(-0.16, 0.45, 0);
        if (rightLegRef.current) rightLegRef.current.position.set(0.16, 0.45, 0);
      }

      switch (currentEmote) {
        case 'hype': {
          const bounce = Math.abs(Math.sin(t * 8)) * 0.15;
          const beat = Math.sin(t * 8);
          if (bodyBounceRef.current) {
            bodyBounceRef.current.position.y = bounce;
            bodyBounceRef.current.position.x = Math.sin(t * 4) * 0.06;
          }
          if (torsoRef.current) {
            torsoRef.current.rotation.z = Math.sin(t * 4) * 0.14;
            torsoRef.current.rotation.y = Math.cos(t * 4) * 0.22;
          }
          if (headRef.current) {
            headRef.current.rotation.x = Math.abs(Math.sin(t * 8)) * 0.28 - 0.1;
            headRef.current.rotation.z = Math.sin(t * 4) * 0.15;
          }
          if (leftArmRef.current) {
            leftArmRef.current.rotation.set(-1.3 + beat * 0.75, 0, -0.45 - beat * 0.25);
          }
          if (rightArmRef.current) {
            rightArmRef.current.rotation.set(-1.3 - beat * 0.75, 0, 0.45 - beat * 0.25);
          }
          if (!isSitting) {
            if (leftLegRef.current) {
              leftLegRef.current.rotation.set(beat * 0.35, 0, -0.08);
            }
            if (rightLegRef.current) {
              rightLegRef.current.rotation.set(-beat * 0.35, 0, 0.08);
            }
          }
          break;
        }

        case 'floss': {
          const hipSwing = Math.sin(t * 10) * 0.3;
          const armSweep = -Math.sin(t * 10) * 0.85;
          const frontBack = Math.sign(Math.sin(t * 5)) * 0.32;
          if (bodyBounceRef.current) {
            bodyBounceRef.current.position.x = hipSwing * 0.35;
            bodyBounceRef.current.position.y = Math.abs(Math.sin(t * 10)) * 0.04;
          }
          if (torsoRef.current) {
            torsoRef.current.rotation.z = hipSwing;
            torsoRef.current.rotation.y = armSweep * 0.35;
          }
          if (headRef.current) {
            headRef.current.rotation.z = -hipSwing * 0.6;
          }
          if (leftArmRef.current) {
            leftArmRef.current.rotation.set(frontBack, 0, armSweep - 0.25);
          }
          if (rightArmRef.current) {
            rightArmRef.current.rotation.set(-frontBack, 0, armSweep + 0.25);
          }
          if (!isSitting) {
            if (leftLegRef.current) {
              leftLegRef.current.rotation.set(0, 0, -hipSwing * 0.7);
            }
            if (rightLegRef.current) {
              rightLegRef.current.rotation.set(0, 0, -hipSwing * 0.7);
            }
          }
          break;
        }

        case 'robot': {
          const qt = Math.floor(t * 4) / 4;
          const stepIndex = Math.floor(t * 4) % 4;
          if (bodyBounceRef.current) {
            bodyBounceRef.current.position.set(0, (stepIndex % 2) * 0.04, 0);
          }
          if (torsoRef.current) {
            torsoRef.current.rotation.set(
              0,
              stepIndex === 0 ? 0.45 : stepIndex === 2 ? -0.45 : 0,
              stepIndex === 1 ? 0.15 : stepIndex === 3 ? -0.15 : 0
            );
          }
          if (headRef.current) {
            headRef.current.rotation.set(
              stepIndex % 2 === 0 ? -0.2 : 0.2,
              Math.sin(qt * 6) > 0 ? 0.5 : -0.5,
              0
            );
          }
          if (leftArmRef.current) {
            leftArmRef.current.rotation.set(
              stepIndex % 2 === 0 ? -Math.PI / 2 : 0,
              0,
              stepIndex === 1 ? -Math.PI / 2 : -0.15
            );
          }
          if (rightArmRef.current) {
            rightArmRef.current.rotation.set(
              stepIndex % 2 === 1 ? -Math.PI / 2 : 0,
              0,
              stepIndex === 3 ? Math.PI / 2 : 0.15
            );
          }
          if (!isSitting) {
            if (leftLegRef.current) {
              leftLegRef.current.rotation.set(stepIndex === 0 ? -0.4 : 0, 0, 0);
            }
            if (rightLegRef.current) {
              rightLegRef.current.rotation.set(stepIndex === 2 ? -0.4 : 0, 0, 0);
            }
          }
          break;
        }

        case 'popcorn': {
          const feedCycle = (Math.sin(t * 7) + 1) * 0.5;
          if (bodyBounceRef.current) {
            bodyBounceRef.current.position.set(0, Math.abs(Math.sin(t * 3.5)) * 0.03, 0);
          }
          if (headRef.current) {
            headRef.current.rotation.set(-0.15 * feedCycle, 0, Math.sin(t * 3.5) * 0.06);
          }
          if (leftArmRef.current) {
            leftArmRef.current.rotation.set(-0.75, 0.35, -0.15);
          }
          if (rightArmRef.current) {
            rightArmRef.current.rotation.set(
              -0.85 - feedCycle * 1.15,
              -0.35 - feedCycle * 0.25,
              0.25 - feedCycle * 0.2
            );
          }
          if (popcornParticlesRef.current) {
            popcornParticlesRef.current.children.forEach((child, idx) => {
              const pPhase = (t * 2.6 + idx * 0.33) % 1;
              child.position.set(
                Math.sin(idx * 2.5 + t * 5) * 0.12,
                0.22 + Math.sin(pPhase * Math.PI) * 0.38,
                0.22 + (idx - 1) * 0.05
              );
              child.rotation.set(t * 6, t * 4, 0);
            });
          }
          break;
        }

        case 'applause': {
          const clap = Math.abs(Math.sin(t * 12));
          if (bodyBounceRef.current) {
            bodyBounceRef.current.position.set(0, clap * 0.04, 0);
          }
          if (headRef.current) {
            headRef.current.rotation.set(Math.sin(t * 6) * 0.12, 0, 0);
          }
          if (leftArmRef.current) {
            leftArmRef.current.rotation.set(-1.25, 0.55 - clap * 0.45, -0.3 + clap * 0.28);
          }
          if (rightArmRef.current) {
            rightArmRef.current.rotation.set(-1.25, -0.55 + clap * 0.45, 0.3 - clap * 0.28);
          }
          break;
        }

        case 'wave': {
          if (bodyBounceRef.current) {
            bodyBounceRef.current.position.set(0, Math.sin(t * 4) * 0.02, 0);
          }
          if (headRef.current) {
            headRef.current.rotation.set(0, 0, Math.sin(t * 4) * 0.12);
          }
          if (rightArmRef.current) {
            rightArmRef.current.rotation.set(-2.55, 0, 0.45 + Math.sin(t * 10) * 0.38);
          }
          if (leftArmRef.current) {
            leftArmRef.current.rotation.set(0.1, 0, -0.1);
          }
          break;
        }

        case 'laugh': {
          const shake = Math.sin(t * 15) * 0.08;
          if (bodyBounceRef.current) {
            bodyBounceRef.current.position.set(0, Math.abs(shake) * 0.4, 0);
          }
          if (torsoRef.current) {
            torsoRef.current.rotation.set(0.22 + shake, 0, 0);
          }
          if (headRef.current) {
            headRef.current.rotation.set(-0.35 + shake * 1.5, 0, Math.sin(t * 7) * 0.1);
          }
          if (leftArmRef.current) {
            leftArmRef.current.rotation.set(-0.65, 0.4, -0.2);
          }
          if (rightArmRef.current) {
            rightArmRef.current.rotation.set(-0.65, -0.4, 0.2);
          }
          break;
        }

        case 'zen': {
          if (bodyBounceRef.current) {
            bodyBounceRef.current.position.set(0, (isSitting ? 0.18 : 0.38) + Math.sin(t * 2.5) * 0.1, 0);
          }
          if (torsoRef.current) {
            torsoRef.current.rotation.set(0, Math.sin(t * 1.2) * 0.15, 0);
          }
          if (headRef.current) {
            headRef.current.rotation.set(Math.sin(t * 2.5) * 0.08, 0, 0);
          }
          if (leftArmRef.current) {
            leftArmRef.current.rotation.set(-0.7, 0.35, -0.45);
          }
          if (rightArmRef.current) {
            rightArmRef.current.rotation.set(-0.7, -0.35, 0.45);
          }
          if (!isSitting) {
            if (leftLegRef.current) {
              leftLegRef.current.rotation.set(-1.1, 0.4, -0.6);
            }
            if (rightLegRef.current) {
              rightLegRef.current.rotation.set(-1.1, -0.4, 0.6);
            }
          }
          break;
        }
      }
    } else if (isSitting) {
      if (leftLegRef.current) {
        leftLegRef.current.rotation.x = THREE.MathUtils.damp(
          leftLegRef.current.rotation.x,
          -Math.PI / 2,
          12,
          delta
        );
        leftLegRef.current.rotation.z = THREE.MathUtils.lerp(
          leftLegRef.current.rotation.z,
          0,
          limbLerp
        );
        leftLegRef.current.position.set(-0.16, 0.4, 0.22);
      }
      if (rightLegRef.current) {
        rightLegRef.current.rotation.x = THREE.MathUtils.damp(
          rightLegRef.current.rotation.x,
          -Math.PI / 2,
          12,
          delta
        );
        rightLegRef.current.rotation.z = THREE.MathUtils.lerp(
          rightLegRef.current.rotation.z,
          0,
          limbLerp
        );
        rightLegRef.current.position.set(0.16, 0.4, 0.22);
      }

      if (isInactiveIdle) {
        const idleElapsed = inactiveSeconds - 30;
        const cycleTime = idleElapsed % 20;
        const watchEnv = getIdleEnvelope(cycleTime, 0.4, 5.2, 0.9);
        const stretchEnv = getIdleEnvelope(cycleTime, 8.5, 14.0, 1.0);
        const lookEnv = getIdleEnvelope(cycleTime, 14.5, 18.5, 0.8);
        const lookWave = Math.sin(((cycleTime - 14.5) / 4.0) * Math.PI * 2);
        const stretchPulse = Math.sin(t * 3.2) * 0.08 * stretchEnv;

        const targetHeadX = 0.32 * watchEnv - 0.22 * stretchEnv;
        const targetHeadY = 0.28 * watchEnv + 0.36 * lookWave * lookEnv;
        const targetHeadZ = -0.08 * watchEnv + Math.sin(t * 2.4) * 0.1 * stretchEnv;

        const targetTorsoX = 0.04 * watchEnv - 0.12 * stretchEnv;
        const targetTorsoY = 0.08 * watchEnv + 0.12 * lookWave * lookEnv;

        const targetLeftArmX = -0.3 - 0.85 * watchEnv - 2.05 * stretchEnv + stretchPulse;
        const targetLeftArmY = 0.52 * watchEnv;
        const targetLeftArmZ = 0.42 * watchEnv - 0.26 * stretchEnv;

        const targetRightArmX = -0.3 - 2.05 * stretchEnv - stretchPulse;
        const targetRightArmZ = 0.26 * stretchEnv;

        if (headRef.current) {
          headRef.current.rotation.set(
            THREE.MathUtils.lerp(headRef.current.rotation.x, targetHeadX, idleLerp),
            THREE.MathUtils.lerp(headRef.current.rotation.y, targetHeadY, idleLerp),
            THREE.MathUtils.lerp(headRef.current.rotation.z, targetHeadZ, idleLerp)
          );
        }
        if (torsoRef.current) {
          torsoRef.current.rotation.set(
            THREE.MathUtils.lerp(torsoRef.current.rotation.x, targetTorsoX, idleLerp),
            THREE.MathUtils.lerp(torsoRef.current.rotation.y, targetTorsoY, idleLerp),
            THREE.MathUtils.lerp(torsoRef.current.rotation.z, 0, idleLerp)
          );
        }
        if (leftArmRef.current) {
          leftArmRef.current.rotation.set(
            THREE.MathUtils.lerp(leftArmRef.current.rotation.x, targetLeftArmX, idleLerp),
            THREE.MathUtils.lerp(leftArmRef.current.rotation.y, targetLeftArmY, idleLerp),
            THREE.MathUtils.lerp(leftArmRef.current.rotation.z, targetLeftArmZ, idleLerp)
          );
        }
        if (rightArmRef.current) {
          rightArmRef.current.rotation.set(
            THREE.MathUtils.lerp(rightArmRef.current.rotation.x, targetRightArmX, idleLerp),
            THREE.MathUtils.lerp(rightArmRef.current.rotation.y, 0, idleLerp),
            THREE.MathUtils.lerp(rightArmRef.current.rotation.z, targetRightArmZ, idleLerp)
          );
        }
      } else {
        resetBodyOffsets();
        if (rightArmRef.current) {
          rightArmRef.current.rotation.set(
            THREE.MathUtils.damp(rightArmRef.current.rotation.x, -0.3, 12, delta),
            0,
            0
          );
        }
        if (leftArmRef.current) {
          leftArmRef.current.rotation.set(
            THREE.MathUtils.damp(leftArmRef.current.rotation.x, -0.3, 12, delta),
            0,
            0
          );
        }
      }
    } else if (isInactiveIdle) {
      // Subtle idle animations when standing inactive for > 30 seconds:
      // Cycles smoothly between checking wrist watch (0.4-5.2s), calm breathing,
      // overhead/shoulder stretching (8.5-14.0s), and glancing around (14.5-18.5s).
      const idleElapsed = inactiveSeconds - 30;
      const cycleTime = idleElapsed % 20;

      const watchEnv = getIdleEnvelope(cycleTime, 0.4, 5.2, 0.9);
      const stretchEnv = getIdleEnvelope(cycleTime, 8.5, 14.0, 1.0);
      const lookEnv = getIdleEnvelope(cycleTime, 14.5, 18.5, 0.8);

      const breatheWave = Math.sin(t * 2.1);
      const watchWristTap = Math.sin(t * 4.5) * 0.05 * watchEnv;
      const stretchPulse = Math.sin(t * 3.2) * 0.09 * stretchEnv;
      const lookWave = Math.sin(((cycleTime - 14.5) / 4.0) * Math.PI * 2);

      if (bodyBounceRef.current) {
        const targetBounceY = breatheWave * 0.012 + 0.028 * stretchEnv;
        const targetBounceX = 0.02 * lookWave * lookEnv;
        bodyBounceRef.current.position.y = THREE.MathUtils.lerp(
          bodyBounceRef.current.position.y,
          targetBounceY,
          idleLerp
        );
        bodyBounceRef.current.position.x = THREE.MathUtils.lerp(
          bodyBounceRef.current.position.x,
          targetBounceX,
          idleLerp
        );
      }

      if (torsoRef.current) {
        const targetTorsoX =
          breatheWave * 0.015 + 0.05 * watchEnv - 0.15 * stretchEnv;
        const targetTorsoY = 0.1 * watchEnv + 0.14 * lookWave * lookEnv;
        const targetTorsoZ = 0.03 * lookWave * lookEnv;
        torsoRef.current.rotation.set(
          THREE.MathUtils.lerp(torsoRef.current.rotation.x, targetTorsoX, idleLerp),
          THREE.MathUtils.lerp(torsoRef.current.rotation.y, targetTorsoY, idleLerp),
          THREE.MathUtils.lerp(torsoRef.current.rotation.z, targetTorsoZ, idleLerp)
        );
      }

      if (headRef.current) {
        const targetHeadX =
          0.35 * watchEnv + watchWristTap - 0.22 * stretchEnv + breatheWave * 0.015;
        const targetHeadY = 0.3 * watchEnv + 0.42 * lookWave * lookEnv;
        const targetHeadZ =
          -0.09 * watchEnv + Math.sin(t * 2.4) * 0.12 * stretchEnv;
        headRef.current.rotation.set(
          THREE.MathUtils.lerp(headRef.current.rotation.x, targetHeadX, idleLerp),
          THREE.MathUtils.lerp(headRef.current.rotation.y, targetHeadY, idleLerp),
          THREE.MathUtils.lerp(headRef.current.rotation.z, targetHeadZ, idleLerp)
        );
      }

      if (leftArmRef.current) {
        const targetLeftArmX = -1.15 * watchEnv - 2.45 * stretchEnv + stretchPulse;
        const targetLeftArmY = 0.56 * watchEnv;
        const targetLeftArmZ =
          -0.03 * (1 - watchEnv - stretchEnv) + 0.44 * watchEnv - 0.28 * stretchEnv;
        leftArmRef.current.rotation.set(
          THREE.MathUtils.lerp(leftArmRef.current.rotation.x, targetLeftArmX, idleLerp),
          THREE.MathUtils.lerp(leftArmRef.current.rotation.y, targetLeftArmY, idleLerp),
          THREE.MathUtils.lerp(leftArmRef.current.rotation.z, targetLeftArmZ, idleLerp)
        );
      }

      if (rightArmRef.current) {
        const targetRightArmX =
          0.04 * watchEnv - 2.45 * stretchEnv - stretchPulse;
        const targetRightArmZ =
          0.03 * (1 - stretchEnv) + 0.28 * stretchEnv;
        rightArmRef.current.rotation.set(
          THREE.MathUtils.lerp(rightArmRef.current.rotation.x, targetRightArmX, idleLerp),
          THREE.MathUtils.lerp(rightArmRef.current.rotation.y, 0, idleLerp),
          THREE.MathUtils.lerp(rightArmRef.current.rotation.z, targetRightArmZ, idleLerp)
        );
      }

      if (leftLegRef.current) {
        leftLegRef.current.rotation.set(
          THREE.MathUtils.lerp(leftLegRef.current.rotation.x, 0, idleLerp),
          THREE.MathUtils.lerp(leftLegRef.current.rotation.y, 0, idleLerp),
          THREE.MathUtils.lerp(leftLegRef.current.rotation.z, -0.03 * stretchEnv, idleLerp)
        );
        leftLegRef.current.position.set(-0.16, 0.45, 0);
      }
      if (rightLegRef.current) {
        rightLegRef.current.rotation.set(
          THREE.MathUtils.lerp(rightLegRef.current.rotation.x, 0, idleLerp),
          THREE.MathUtils.lerp(rightLegRef.current.rotation.y, 0, idleLerp),
          THREE.MathUtils.lerp(rightLegRef.current.rotation.z, 0.03 * stretchEnv, idleLerp)
        );
        rightLegRef.current.position.set(0.16, 0.45, 0);
      }
    } else {
      resetBodyOffsets();
      if (leftLegRef.current) {
        leftLegRef.current.rotation.set(
          THREE.MathUtils.lerp(leftLegRef.current.rotation.x, 0, limbLerp),
          THREE.MathUtils.lerp(leftLegRef.current.rotation.y, 0, limbLerp),
          THREE.MathUtils.lerp(leftLegRef.current.rotation.z, 0, limbLerp)
        );
        leftLegRef.current.position.set(-0.16, 0.45, 0);
      }
      if (rightLegRef.current) {
        rightLegRef.current.rotation.set(
          THREE.MathUtils.lerp(rightLegRef.current.rotation.x, 0, limbLerp),
          THREE.MathUtils.lerp(rightLegRef.current.rotation.y, 0, limbLerp),
          THREE.MathUtils.lerp(rightLegRef.current.rotation.z, 0, limbLerp)
        );
        rightLegRef.current.position.set(0.16, 0.45, 0);
      }
      if (rightArmRef.current) {
        rightArmRef.current.rotation.set(
          THREE.MathUtils.lerp(rightArmRef.current.rotation.x, 0, limbLerp),
          THREE.MathUtils.lerp(rightArmRef.current.rotation.y, 0, limbLerp),
          THREE.MathUtils.lerp(rightArmRef.current.rotation.z, 0, limbLerp)
        );
      }
      if (leftArmRef.current) {
        rightArmRef.current;
        leftArmRef.current.rotation.set(
          THREE.MathUtils.lerp(leftArmRef.current.rotation.x, 0, limbLerp),
          THREE.MathUtils.lerp(leftArmRef.current.rotation.y, 0, limbLerp),
          THREE.MathUtils.lerp(leftArmRef.current.rotation.z, 0, limbLerp)
        );
      }
    }
  });

  const showPopcornBucketInHand =
    activeEmote === 'popcorn' ||
    (!!player.popcornMunchUntil && Date.now() < player.popcornMunchUntil);

  // Determine base torso color based on refined archetype and outfit style
  const baseTorsoColor =
    archetype === 'cinema_pro' || outfitStyle === 'cinema_tuxedo'
      ? '#141418'
      : archetype === 'neo_cyber' || outfitStyle === 'neon_cyber_jacket'
      ? '#0f172a'
      : outfitColor;

  const sleeveColor =
    archetype === 'urban_street' || outfitStyle === 'varsity_jacket'
      ? '#f4f4f6'
      : archetype === 'cinema_pro' || outfitStyle === 'cinema_tuxedo'
      ? '#141418'
      : archetype === 'neo_cyber' || outfitStyle === 'neon_cyber_jacket'
      ? '#0f172a'
      : outfitColor;

  const effectiveHeadwear =
    headwear !== 'none'
      ? headwear
      : archetype === 'urban_street'
      ? 'cap'
      : 'none';

  return (
    <group ref={groupRef} visible={isAvatarVisible}>
      {/* FLOATING 2D SPRITE NAMETAG & SLASH-MICROPHONE MUTE BADGE */}
      {!previewMode && (
        <>
          <sprite
            ref={nametagSpriteRef}
            position={[0, 2.15, 0]}
            scale={[1.85, 0.56, 1]}
          >
            <spriteMaterial
              ref={nametagMaterialRef}
              map={nametagTexture}
              transparent
              depthTest={true}
              depthWrite={false}
            />
          </sprite>

          {(isVoiceMuted || isSpeakingVisible) && (
            <sprite
              ref={muteBadgeSpriteRef}
              position={[0, 2.48, 0]}
              scale={[0.26, 0.26, 1]}
            >
              <spriteMaterial
                ref={muteBadgeMaterialRef}
                map={muteBadgeTexture}
                transparent
                depthTest={true}
                depthWrite={false}
              />
            </sprite>
          )}

          {/* Floating Emote / Reaction Bubble Sprite */}
          <sprite
            ref={emoteBubbleSpriteRef}
            position={[0, 2.65, 0]}
            scale={[1.4, 0.44, 1]}
            visible={false}
          >
            <spriteMaterial
              ref={emoteBubbleMaterialRef}
              transparent
              depthTest={true}
              depthWrite={false}
            />
          </sprite>
        </>
      )}

      {/* Speaking Green Aura Contact Wave */}
      {isSpeaking && !isVoiceMuted && !player.isSitting && (
        <mesh
          position={[0, 0.03, 0]}
          rotation={[-Math.PI / 2, 0, 0]}
          geometry={SHARED_SPEAKING_RING_GEO}
          castShadow={false}
          receiveShadow={false}
        >
          <meshBasicMaterial
            color="#22c55e"
            transparent
            opacity={0.5 + Math.min(0.4, speakingLevel * 0.5)}
          />
        </mesh>
      )}

      {/* Ground Contact Shadow */}
      {!player.isSitting && (
        <mesh
          position={[0, 0.02, 0]}
          rotation={[-Math.PI / 2, 0, 0]}
          geometry={SHARED_SHADOW_CIRCLE_GEO}
          castShadow={false}
          receiveShadow={false}
        >
          <meshBasicMaterial color="#000000" transparent opacity={0.4} />
        </mesh>
      )}

      {/* Orient local +Z avatar meshes toward world -Z when in 3D world */}
      <group ref={bodyBounceRef} rotation={[0, previewMode ? 0 : Math.PI, 0]}>
        {/* =================================================================== */}
        {/* HIERARCHICAL TORSO PIVOT GROUP (Waist Joint at Y = 0.95)            */}
        {/* =================================================================== */}
        <group ref={torsoRef} position={[0, 0.95, 0]}>
          {/* Base Torso Mesh (Shared Capsule) */}
          <mesh
            geometry={SHARED_TORSO_CAPSULE_GEO}
            castShadow={false}
            receiveShadow={false}
          >
            <meshLambertMaterial color={baseTorsoColor} />
          </mesh>

          {/* 1. CLASSIC MINIMAL (Clean Hoodie & Kangaroo Pocket & Drawstrings) */}
          {archetype === 'classic_minimal' && outfitStyle === 'casual_hoodie' && (
            <>
              <mesh
                position={[0, -0.09, 0.22]}
                scale={[0.34, 0.16, 0.07]}
                geometry={SHARED_UNIT_BOX_GEO}
                castShadow={false}
                receiveShadow={false}
              >
                <meshLambertMaterial color={outfitColor} />
              </mesh>
              <mesh
                position={[-0.045, 0.12, 0.25]}
                scale={[0.018, 0.18, 0.02]}
                geometry={SHARED_UNIT_BOX_GEO}
                castShadow={false}
                receiveShadow={false}
              >
                <meshBasicMaterial color="#e4e4e7" />
              </mesh>
              <mesh
                position={[0.045, 0.12, 0.25]}
                scale={[0.018, 0.18, 0.02]}
                geometry={SHARED_UNIT_BOX_GEO}
                castShadow={false}
                receiveShadow={false}
              >
                <meshBasicMaterial color="#e4e4e7" />
              </mesh>
            </>
          )}

          {/* 2. CINEMA PRO (Tailored Blazer Jacket & Subtle Collar & Pocket Accent) */}
          {(archetype === 'cinema_pro' || outfitStyle === 'cinema_tuxedo') && (
            <>
              {/* Crisp Inner Shirt Front */}
              <mesh
                position={[0, 0.05, 0.23]}
                scale={[0.17, 0.38, 0.04]}
                geometry={SHARED_UNIT_BOX_GEO}
                castShadow={false}
                receiveShadow={false}
              >
                <meshBasicMaterial color="#f4f4f6" />
              </mesh>
              {/* Left & Right Subtle Angled Blazer Lapels */}
              <mesh
                position={[-0.085, 0.08, 0.245]}
                rotation={[0, 0, -0.18]}
                scale={[0.05, 0.34, 0.03]}
                geometry={SHARED_UNIT_BOX_GEO}
                castShadow={false}
                receiveShadow={false}
              >
                <meshLambertMaterial color="#27272a" />
              </mesh>
              <mesh
                position={[0.085, 0.08, 0.245]}
                rotation={[0, 0, 0.18]}
                scale={[0.05, 0.34, 0.03]}
                geometry={SHARED_UNIT_BOX_GEO}
                castShadow={false}
                receiveShadow={false}
              >
                <meshLambertMaterial color="#27272a" />
              </mesh>
              {/* Subtle Collar Tie / Pocket Accent in outfitColor */}
              <mesh
                position={[0, 0.21, 0.255]}
                scale={[0.09, 0.035, 0.03]}
                geometry={SHARED_UNIT_BOX_GEO}
                castShadow={false}
                receiveShadow={false}
              >
                <meshBasicMaterial color={outfitColor} />
              </mesh>
              <mesh
                position={[0.13, 0.11, 0.235]}
                scale={[0.06, 0.02, 0.03]}
                geometry={SHARED_UNIT_BOX_GEO}
                castShadow={false}
                receiveShadow={false}
              >
                <meshBasicMaterial color={outfitColor} />
              </mesh>
            </>
          )}

          {/* 3. NEO-CYBER (Sleek Jacket with Clean Thin Neon Trims) */}
          {(archetype === 'neo_cyber' || outfitStyle === 'neon_cyber_jacket') && (
            <>
              <mesh
                position={[0, 0.27, -0.01]}
                rotation={[0.15, 0, 0]}
                geometry={SHARED_COLLAR_CYLINDER_GEO}
                castShadow={false}
                receiveShadow={false}
              >
                <meshBasicMaterial color={outfitColor} side={THREE.DoubleSide} />
              </mesh>
              <mesh
                position={[-0.1, 0.03, 0.245]}
                scale={[0.022, 0.42, 0.03]}
                geometry={SHARED_UNIT_BOX_GEO}
                castShadow={false}
                receiveShadow={false}
              >
                <meshBasicMaterial color={outfitColor} />
              </mesh>
              <mesh
                position={[0.1, 0.03, 0.245]}
                scale={[0.022, 0.42, 0.03]}
                geometry={SHARED_UNIT_BOX_GEO}
                castShadow={false}
                receiveShadow={false}
              >
                <meshBasicMaterial color={outfitColor} />
              </mesh>
            </>
          )}

          {/* 4. COZY KNITTED (Soft Textured Ribbed Sweater Look) */}
          {archetype === 'cozy_knitted' && (
            <>
              {/* Soft Crew-Neck Collar Ring */}
              <mesh
                position={[0, 0.25, 0]}
                scale={[0.21, 0.06, 0.21]}
                geometry={SHARED_UNIT_CYLINDER_GEO}
                castShadow={false}
                receiveShadow={false}
              >
                <meshLambertMaterial color={outfitColor} />
              </mesh>
              {/* Textured Horizontal Knit Ribs */}
              {[-0.14, -0.02, 0.1].map((ribY, idx) => (
                <mesh
                  key={idx}
                  position={[0, ribY, 0]}
                  scale={[0.268, 0.045, 0.268]}
                  geometry={SHARED_UNIT_CYLINDER_GEO}
                  castShadow={false}
                  receiveShadow={false}
                >
                  <meshLambertMaterial color={outfitColor} />
                </mesh>
              ))}
              {/* Vertical Cable-Knit Center Strip */}
              <mesh
                position={[0, 0.0, 0.245]}
                scale={[0.07, 0.42, 0.03]}
                geometry={SHARED_UNIT_BOX_GEO}
                castShadow={false}
                receiveShadow={false}
              >
                <meshLambertMaterial color="#f4f4f6" />
              </mesh>
            </>
          )}

          {/* 5. URBAN STREET (Bomber Jacket with Zipper & Ribbed Waistband) */}
          {(archetype === 'urban_street' || outfitStyle === 'varsity_jacket') && (
            <>
              <mesh
                position={[0, 0.02, 0.245]}
                scale={[0.035, 0.44, 0.03]}
                geometry={SHARED_UNIT_BOX_GEO}
                castShadow={false}
                receiveShadow={false}
              >
                <meshBasicMaterial color="#f4f4f6" />
              </mesh>
              <mesh
                position={[0.11, 0.09, 0.24]}
                scale={[0.08, 0.09, 0.03]}
                geometry={SHARED_UNIT_BOX_GEO}
                castShadow={false}
                receiveShadow={false}
              >
                <meshBasicMaterial color="#f4f4f6" />
              </mesh>
              <mesh
                position={[0, -0.21, 0]}
                scale={[0.268, 0.065, 0.268]}
                geometry={SHARED_UNIT_CYLINDER_GEO}
                castShadow={false}
                receiveShadow={false}
              >
                <meshBasicMaterial color="#18181b" />
              </mesh>
            </>
          )}

          {/* ================================================================= */}
          {/* BACK BLING ACCESSORIES (Shared Geometries, Zero Shadow Overhead)  */}
          {/* ================================================================= */}
          {backBling === 'neon_wings' && (
            <group position={[0, 0.08, -0.24]}>
              {[-1, 1].map((side) => (
                <group
                  key={side}
                  position={[side * 0.1, 0, 0]}
                  rotation={[0, -side * 0.25, side * 0.35]}
                >
                  <mesh
                    position={[side * 0.26, 0.12, 0]}
                    rotation={[0, 0, -side * 0.3]}
                    scale={[0.52, 0.07, 0.03]}
                    geometry={SHARED_UNIT_BOX_GEO}
                    castShadow={false}
                    receiveShadow={false}
                  >
                    <meshBasicMaterial color={outfitColor} />
                  </mesh>
                  <mesh
                    position={[side * 0.22, -0.02, 0]}
                    rotation={[0, 0, -side * 0.15]}
                    scale={[0.42, 0.055, 0.03]}
                    geometry={SHARED_UNIT_BOX_GEO}
                    castShadow={false}
                    receiveShadow={false}
                  >
                    <meshBasicMaterial color="#38bdf8" />
                  </mesh>
                  <mesh
                    position={[side * 0.16, -0.14, 0]}
                    scale={[0.3, 0.045, 0.03]}
                    geometry={SHARED_UNIT_BOX_GEO}
                    castShadow={false}
                    receiveShadow={false}
                  >
                    <meshBasicMaterial color={outfitColor} />
                  </mesh>
                </group>
              ))}
            </group>
          )}

          {backBling === 'jetpack' && (
            <group position={[0, 0.05, -0.27]}>
              <mesh
                position={[-0.12, 0, 0]}
                scale={[0.085, 0.38, 0.085]}
                geometry={SHARED_UNIT_CYLINDER_GEO}
                castShadow={false}
                receiveShadow={false}
              >
                <meshLambertMaterial color="#94a3b8" />
              </mesh>
              <mesh
                position={[0.12, 0, 0]}
                scale={[0.085, 0.38, 0.085]}
                geometry={SHARED_UNIT_CYLINDER_GEO}
                castShadow={false}
                receiveShadow={false}
              >
                <meshLambertMaterial color="#94a3b8" />
              </mesh>
              <mesh
                position={[0, 0.04, 0.04]}
                scale={[0.26, 0.22, 0.08]}
                geometry={SHARED_UNIT_BOX_GEO}
                castShadow={false}
                receiveShadow={false}
              >
                <meshLambertMaterial color="#334155" />
              </mesh>
            </group>
          )}

          {backBling === 'katana_blades' && (
            <group position={[0, 0.08, -0.26]}>
              <mesh
                rotation={[0, 0, 0.65]}
                scale={[0.022, 0.88, 0.022]}
                geometry={SHARED_UNIT_CYLINDER_GEO}
                castShadow={false}
                receiveShadow={false}
              >
                <meshLambertMaterial color="#09090b" />
              </mesh>
              <mesh
                position={[-0.22, 0.28, 0]}
                rotation={[0, 0, 0.65]}
                scale={[0.026, 0.22, 0.026]}
                geometry={SHARED_UNIT_CYLINDER_GEO}
                castShadow={false}
                receiveShadow={false}
              >
                <meshBasicMaterial color={outfitColor} />
              </mesh>
              <mesh
                rotation={[0, 0, -0.65]}
                scale={[0.022, 0.88, 0.022]}
                geometry={SHARED_UNIT_CYLINDER_GEO}
                castShadow={false}
                receiveShadow={false}
              >
                <meshLambertMaterial color="#09090b" />
              </mesh>
              <mesh
                position={[0.22, 0.28, 0]}
                rotation={[0, 0, -0.65]}
                scale={[0.026, 0.22, 0.026]}
                geometry={SHARED_UNIT_CYLINDER_GEO}
                castShadow={false}
                receiveShadow={false}
              >
                <meshBasicMaterial color={outfitColor} />
              </mesh>
            </group>
          )}

          {backBling === 'classic_backpack' && (
            <group position={[0, 0.02, -0.27]}>
              <mesh
                scale={[0.32, 0.38, 0.16]}
                geometry={SHARED_UNIT_BOX_GEO}
                castShadow={false}
                receiveShadow={false}
              >
                <meshLambertMaterial color="#1e293b" />
              </mesh>
              <mesh
                position={[0, -0.06, -0.06]}
                scale={[0.24, 0.18, 0.08]}
                geometry={SHARED_UNIT_BOX_GEO}
                castShadow={false}
                receiveShadow={false}
              >
                <meshLambertMaterial color={outfitColor} />
              </mesh>
            </group>
          )}

          {/* ================================================================= */}
          {/* HIERARCHICAL HEAD PIVOT GROUP (Neck Joint at local Y = 0.57)      */}
          {/* ================================================================= */}
          <group ref={headRef} position={[0, 0.57, 0]}>
            {/* Clean Smooth Low-Poly Head Sphere */}
            <mesh
              geometry={SHARED_HEAD_SPHERE_GEO}
              castShadow={false}
              receiveShadow={false}
            >
              <meshLambertMaterial color={skinColor} />
            </mesh>

            {/* Neo-Cyber Sleek Visor Strip */}
            {archetype === 'neo_cyber' && effectiveHeadwear === 'none' && (
              <mesh
                position={[0, 0.03, 0.205]}
                scale={[0.32, 0.065, 0.04]}
                geometry={SHARED_UNIT_BOX_GEO}
                castShadow={false}
                receiveShadow={false}
              >
                <meshBasicMaterial color={outfitColor} />
              </mesh>
            )}

            {/* Dynamic Speech Mouth & Jaw */}
            <group ref={jawRef} position={[0, -0.08, 0.2]}>
              <mesh
                scale={[0.09, 0.03, 0.03]}
                geometry={SHARED_UNIT_BOX_GEO}
                castShadow={false}
                receiveShadow={false}
              >
                <meshLambertMaterial color="#4c0519" />
              </mesh>
              <mesh
                position={[0, 0.008, 0.005]}
                scale={[0.065, 0.01, 0.02]}
                geometry={SHARED_UNIT_BOX_GEO}
                castShadow={false}
                receiveShadow={false}
              >
                <meshBasicMaterial color="#ffffff" />
              </mesh>
            </group>

            {/* Clean Minimal Eyes */}
            {expression === 'happy' && archetype !== 'neo_cyber' && (
              <group position={[0, 0.04, 0.21]}>
                <mesh
                  position={[-0.07, 0, 0]}
                  scale={[0.045, 0.02, 0.02]}
                  geometry={SHARED_UNIT_BOX_GEO}
                  castShadow={false}
                  receiveShadow={false}
                >
                  <meshBasicMaterial color="#0f172a" />
                </mesh>
                <mesh
                  position={[0.07, 0, 0]}
                  scale={[0.045, 0.02, 0.02]}
                  geometry={SHARED_UNIT_BOX_GEO}
                  castShadow={false}
                  receiveShadow={false}
                >
                  <meshBasicMaterial color="#0f172a" />
                </mesh>
              </group>
            )}

            {expression === 'cool' && (
              <mesh
                position={[0, 0.03, 0.21]}
                scale={[0.3, 0.075, 0.04]}
                geometry={SHARED_UNIT_BOX_GEO}
                castShadow={false}
                receiveShadow={false}
              >
                <meshLambertMaterial color="#09090b" />
              </mesh>
            )}

            {expression === 'robot_visor' && (
              <mesh
                position={[0, 0.03, 0.2]}
                scale={[0.32, 0.075, 0.05]}
                geometry={SHARED_UNIT_BOX_GEO}
                castShadow={false}
                receiveShadow={false}
              >
                <meshBasicMaterial color="#38bdf8" />
              </mesh>
            )}

            {/* Hair Styles */}
            {hairStyle === 'short' && effectiveHeadwear !== 'cap' && (
              <group position={[0, 0.08, 0]}>
                <mesh
                  geometry={SHARED_HAIR_SHORT_GEO}
                  castShadow={false}
                  receiveShadow={false}
                >
                  <meshLambertMaterial color={hairColor} />
                </mesh>
              </group>
            )}

            {hairStyle === 'spiky' && effectiveHeadwear !== 'cap' && (
              <group position={[0, 0.12, 0]}>
                <mesh
                  geometry={SHARED_HAIR_SPIKY_BASE_GEO}
                  castShadow={false}
                  receiveShadow={false}
                >
                  <meshLambertMaterial color={hairColor} />
                </mesh>
                <mesh
                  position={[0, 0.12, 0.05]}
                  rotation={[-0.2, 0, 0]}
                  geometry={SHARED_CONE_GEO}
                  castShadow={false}
                  receiveShadow={false}
                >
                  <meshLambertMaterial color={hairColor} />
                </mesh>
                <mesh
                  position={[-0.09, 0.1, 0]}
                  rotation={[-0.2, 0, 0.4]}
                  geometry={SHARED_CONE_GEO}
                  castShadow={false}
                  receiveShadow={false}
                >
                  <meshLambertMaterial color={hairColor} />
                </mesh>
                <mesh
                  position={[0.09, 0.1, 0]}
                  rotation={[-0.2, 0, -0.4]}
                  geometry={SHARED_CONE_GEO}
                  castShadow={false}
                  receiveShadow={false}
                >
                  <meshLambertMaterial color={hairColor} />
                </mesh>
              </group>
            )}

            {hairStyle === 'long' && (
              <group position={[0, 0.05, 0]}>
                {effectiveHeadwear !== 'cap' && (
                  <mesh
                    geometry={SHARED_HAIR_SHORT_GEO}
                    castShadow={false}
                    receiveShadow={false}
                  >
                    <meshLambertMaterial color={hairColor} />
                  </mesh>
                )}
                <mesh
                  position={[0, -0.18, -0.14]}
                  rotation={[-0.1, 0, 0]}
                  scale={[0.34, 0.3, 0.08]}
                  geometry={SHARED_UNIT_BOX_GEO}
                  castShadow={false}
                  receiveShadow={false}
                >
                  <meshLambertMaterial color={hairColor} />
                </mesh>
              </group>
            )}

            {/* =============================================================== */}
            {/* HEADWEAR & EYEWEAR (Shared Geometries)                          */}
            {/* =============================================================== */}
            {effectiveHeadwear === 'cinema_glasses' && (
              <group position={[0, 0.02, 0.21]}>
                <mesh
                  scale={[0.35, 0.11, 0.035]}
                  geometry={SHARED_UNIT_BOX_GEO}
                  castShadow={false}
                  receiveShadow={false}
                >
                  <meshLambertMaterial color="#f4f4f6" />
                </mesh>
                <mesh
                  position={[-0.08, 0, 0.022]}
                  scale={[0.1, 0.075, 0.015]}
                  geometry={SHARED_UNIT_BOX_GEO}
                  castShadow={false}
                  receiveShadow={false}
                >
                  <meshBasicMaterial color="#ef4444" />
                </mesh>
                <mesh
                  position={[0.08, 0, 0.022]}
                  scale={[0.1, 0.075, 0.015]}
                  geometry={SHARED_UNIT_BOX_GEO}
                  castShadow={false}
                  receiveShadow={false}
                >
                  <meshBasicMaterial color="#06b6d4" />
                </mesh>
              </group>
            )}

            {effectiveHeadwear === 'crown' && (
              <group position={[0, 0.24, 0]}>
                <mesh
                  scale={[0.17, 0.1, 0.17]}
                  geometry={SHARED_UNIT_CYLINDER_GEO}
                  castShadow={false}
                  receiveShadow={false}
                >
                  <meshBasicMaterial color="#fbbf24" />
                </mesh>
              </group>
            )}

            {effectiveHeadwear === 'wizard_hat' && (
              <group position={[0, 0.2, 0]}>
                <mesh
                  scale={[0.34, 0.02, 0.34]}
                  geometry={SHARED_UNIT_CYLINDER_GEO}
                  castShadow={false}
                  receiveShadow={false}
                >
                  <meshLambertMaterial color="#312e81" />
                </mesh>
                <mesh
                  position={[0, 0.22, 0]}
                  scale={[2.6, 2.6, 2.6]}
                  geometry={SHARED_CONE_GEO}
                  castShadow={false}
                  receiveShadow={false}
                >
                  <meshLambertMaterial color="#4338ca" />
                </mesh>
              </group>
            )}

            {effectiveHeadwear === 'cowboy_hat' && (
              <group position={[0, 0.2, 0]}>
                <mesh
                  scale={[0.34, 0.025, 0.3]}
                  geometry={SHARED_UNIT_CYLINDER_GEO}
                  castShadow={false}
                  receiveShadow={false}
                >
                  <meshLambertMaterial color="#78350f" />
                </mesh>
                <mesh
                  position={[0, 0.09, 0]}
                  scale={[0.17, 0.16, 0.17]}
                  geometry={SHARED_UNIT_CYLINDER_GEO}
                  castShadow={false}
                  receiveShadow={false}
                >
                  <meshLambertMaterial color="#78350f" />
                </mesh>
              </group>
            )}

            {effectiveHeadwear === 'cap' && (
              <group position={[0, 0.11, 0]}>
                <mesh
                  geometry={SHARED_CAP_DOME_GEO}
                  castShadow={false}
                  receiveShadow={false}
                >
                  <meshLambertMaterial
                    color={archetype === 'urban_street' ? outfitColor : '#18181b'}
                  />
                </mesh>
                <mesh
                  position={[0, -0.01, 0.24]}
                  rotation={[0.2, 0, 0]}
                  scale={[0.26, 0.022, 0.17]}
                  geometry={SHARED_UNIT_BOX_GEO}
                  castShadow={false}
                  receiveShadow={false}
                >
                  <meshLambertMaterial color="#18181b" />
                </mesh>
              </group>
            )}

            {(effectiveHeadwear === 'headphones' || effectiveHeadwear === 'gaming_headset') && (
              <group position={[0, 0.04, 0]}>
                <mesh
                  position={[0, 0.18, 0]}
                  rotation={[0, 0, Math.PI / 2]}
                  geometry={SHARED_HEADPHONE_BAND_GEO}
                  castShadow={false}
                  receiveShadow={false}
                >
                  <meshLambertMaterial color="#18181b" />
                </mesh>
                <mesh
                  position={[-0.24, 0, 0]}
                  rotation={[0, 0, Math.PI / 2]}
                  scale={[0.075, 0.055, 0.075]}
                  geometry={SHARED_UNIT_CYLINDER_GEO}
                  castShadow={false}
                  receiveShadow={false}
                >
                  <meshLambertMaterial color="#27272a" />
                </mesh>
                <mesh
                  position={[0.24, 0, 0]}
                  rotation={[0, 0, -Math.PI / 2]}
                  scale={[0.075, 0.055, 0.075]}
                  geometry={SHARED_UNIT_CYLINDER_GEO}
                  castShadow={false}
                  receiveShadow={false}
                >
                  <meshLambertMaterial color="#27272a" />
                </mesh>
              </group>
            )}
          </group>

          {/* ================================================================= */}
          {/* HIERARCHICAL LEFT ARM SHOULDER PIVOT (at [-0.34, 0.20, 0])        */}
          {/* ================================================================= */}
          <group ref={leftArmRef} position={[-0.34, 0.2, 0]}>
            <mesh
              position={[0, -0.2, 0.02]}
              geometry={SHARED_ARM_CAPSULE_GEO}
              castShadow={false}
              receiveShadow={false}
            >
              <meshLambertMaterial color={sleeveColor} />
            </mesh>
            <mesh
              position={[0, -0.4, 0.04]}
              geometry={SHARED_HAND_SPHERE_GEO}
              castShadow={false}
              receiveShadow={false}
            >
              <meshLambertMaterial color={skinColor} />
            </mesh>

            {showPopcornBucketInHand && (
              <group position={[-0.02, -0.35, 0.2]}>
                <mesh
                  geometry={SHARED_POPCORN_BUCKET_GEO}
                  castShadow={false}
                  receiveShadow={false}
                >
                  <meshLambertMaterial color="#dc2626" />
                </mesh>
                <group ref={popcornParticlesRef}>
                  {[0, 1, 2].map((pIdx) => (
                    <mesh
                      key={pIdx}
                      position={[0, 0.22, 0]}
                      scale={[0.045, 0.045, 0.045]}
                      geometry={SHARED_UNIT_BOX_GEO}
                      castShadow={false}
                      receiveShadow={false}
                    >
                      <meshBasicMaterial color="#fde047" />
                    </mesh>
                  ))}
                </group>
              </group>
            )}
          </group>

          {/* ================================================================= */}
          {/* HIERARCHICAL RIGHT ARM SHOULDER PIVOT (at [0.34, 0.20, 0])        */}
          {/* ================================================================= */}
          <group ref={rightArmRef} position={[0.34, 0.2, 0]}>
            <mesh
              position={[0, -0.2, 0]}
              geometry={SHARED_ARM_CAPSULE_GEO}
              castShadow={false}
              receiveShadow={false}
            >
              <meshLambertMaterial color={sleeveColor} />
            </mesh>
            <mesh
              position={[0, -0.42, 0]}
              geometry={SHARED_HAND_SPHERE_GEO}
              castShadow={false}
              receiveShadow={false}
            >
              <meshLambertMaterial color={skinColor} />
            </mesh>
          </group>
        </group>

        {/* =================================================================== */}
        {/* HIERARCHICAL LEFT & RIGHT HIP / LEG PIVOTS (at Y = 0.45)            */}
        {/* =================================================================== */}
        <group ref={leftLegRef} position={[-0.16, 0.45, 0]}>
          <mesh
            position={[0, -0.18, 0]}
            geometry={SHARED_LEG_CAPSULE_GEO}
            castShadow={false}
            receiveShadow={false}
          >
            <meshLambertMaterial color="#18181b" />
          </mesh>
          <mesh
            position={[0, -0.38, 0.04]}
            geometry={SHARED_SHOE_BOX_GEO}
            castShadow={false}
            receiveShadow={false}
          >
            <meshLambertMaterial color="#f4f4f6" />
          </mesh>
        </group>

        <group ref={rightLegRef} position={[0.16, 0.45, 0]}>
          <mesh
            position={[0, -0.18, 0]}
            geometry={SHARED_LEG_CAPSULE_GEO}
            castShadow={false}
            receiveShadow={false}
          >
            <meshLambertMaterial color="#18181b" />
          </mesh>
          <mesh
            position={[0, -0.38, 0.04]}
            geometry={SHARED_SHOE_BOX_GEO}
            castShadow={false}
            receiveShadow={false}
          >
            <meshLambertMaterial color="#f4f4f6" />
          </mesh>
        </group>
      </group>
    </group>
  );
};
