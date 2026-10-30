import React, { useRef, useMemo, useEffect } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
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
// GLOBAL MODULE-SCOPE MATERIAL CACHING (Zero Per-Frame / Per-Avatar Allocation)
// Lightweight Matte MeshStandardMaterial (roughness: 0.75, metalness: 0.1)
// ============================================================================
const MATTE_MATERIAL_CACHE = new Map<string, THREE.Material>();
function getMatteMaterial(
  color: string,
  roughness: number = 0.75,
  metalness: number = 0.1
): THREE.Material {
  const key = `${color}_${roughness}_${metalness}`;
  let mat = MATTE_MATERIAL_CACHE.get(key);
  if (!mat) {
    if (metalness <= 0.25) {
      mat = new THREE.MeshLambertMaterial({ color });
    } else {
      mat = new THREE.MeshStandardMaterial({
        color,
        roughness,
        metalness
      });
    }
    MATTE_MATERIAL_CACHE.set(key, mat);
  }
  return mat;
}

const BASIC_MATERIAL_CACHE = new Map<string, THREE.MeshBasicMaterial>();
function getBasicMaterial(color: string): THREE.MeshBasicMaterial {
  let mat = BASIC_MATERIAL_CACHE.get(color);
  if (!mat) {
    mat = new THREE.MeshBasicMaterial({ color });
    BASIC_MATERIAL_CACHE.set(color, mat);
  }
  return mat;
}

// ============================================================================
// SHARED MODULE-LEVEL GEOMETRIES (Zero Per-Avatar Geometry Allocation)
// Stylized Rounded / Capsule Chibi Avatars (Nintendo Mii / Fall Guys Aesthetic)
// Low-segment (8-12) smooth silhouettes shared across all instances
// ============================================================================
const SHARED_SHADOW_CIRCLE_GEO = new THREE.CircleGeometry(0.38, 16);
const SHARED_SPEAKING_RING_GEO = new THREE.RingGeometry(0.38, 0.52, 24);

// Head & Facial Feature Geometries
const SHARED_HEAD_SQUIRCLE_GEO = new RoundedBoxGeometry(0.45, 0.43, 0.43, 6, 0.18);
const SHARED_EAR_SPHERE_GEO = new THREE.SphereGeometry(0.055, 8, 8);
const SHARED_EYE_PUPIL_GEO = new THREE.CapsuleGeometry(0.022, 0.024, 4, 8);
const SHARED_EYE_SHINE_GEO = new THREE.SphereGeometry(0.0085, 6, 6);
const SHARED_BLUSH_GEO = new THREE.SphereGeometry(0.032, 8, 8);
const SHARED_EYEBROW_GEO = new THREE.CapsuleGeometry(0.011, 0.042, 4, 6);
const SHARED_MOUTH_CAPSULE_GEO = new RoundedBoxGeometry(0.085, 0.034, 0.03, 3, 0.012);
const SHARED_TEETH_GEO = new RoundedBoxGeometry(0.062, 0.012, 0.02, 2, 0.005);

// Torso & Limb Geometries (Tapered Ergonomic Capsule Silhouette)
const SHARED_TORSO_CAPSULE_GEO = new THREE.CapsuleGeometry(0.245, 0.34, 8, 12);
const SHARED_TORSO_TAPER_GEO = new THREE.CylinderGeometry(0.255, 0.225, 0.42, 12, 1);
const SHARED_NECK_CYLINDER_GEO = new THREE.CylinderGeometry(0.085, 0.095, 0.1, 10);
const SHARED_ARM_CAPSULE_GEO = new THREE.CapsuleGeometry(0.068, 0.28, 6, 10);
const SHARED_CUFF_TORUS_GEO = new THREE.TorusGeometry(0.07, 0.022, 6, 10);
const SHARED_HAND_SPHERE_GEO = new THREE.SphereGeometry(0.068, 10, 10);
const SHARED_THUMB_SPHERE_GEO = new THREE.SphereGeometry(0.026, 6, 6);
const SHARED_LEG_CAPSULE_GEO = new THREE.CapsuleGeometry(0.082, 0.28, 6, 10);
const SHARED_SNEAKER_UPPER_GEO = new RoundedBoxGeometry(0.175, 0.105, 0.25, 4, 0.045);
const SHARED_SNEAKER_SOLE_GEO = new RoundedBoxGeometry(0.185, 0.036, 0.265, 3, 0.015);
const SHARED_SNEAKER_TOE_GEO = new THREE.SphereGeometry(0.084, 10, 8);

// Universal Reusable Rounded Primitives (Scaled per-layer for accessories/details)
const SHARED_ROUNDED_BOX_GEO = new RoundedBoxGeometry(1, 1, 1, 4, 0.22);
const SHARED_SOFT_PILL_GEO = new THREE.CapsuleGeometry(0.1, 0.2, 6, 10);
const SHARED_UNIT_SPHERE_GEO = new THREE.SphereGeometry(0.1, 10, 10);
const SHARED_UNIT_CYLINDER_GEO = new THREE.CylinderGeometry(1, 1, 1, 12);
const SHARED_RING_TORUS_GEO = new THREE.TorusGeometry(0.22, 0.045, 8, 16);
const SHARED_HALF_TORUS_GEO = new THREE.TorusGeometry(0.23, 0.055, 8, 16, Math.PI * 1.15);
const SHARED_WIRE_RIM_GEO = new THREE.TorusGeometry(0.062, 0.009, 6, 14);
const SHARED_VISOR_ARC_GEO = new THREE.CylinderGeometry(
  0.238,
  0.238,
  0.095,
  16,
  1,
  true,
  -Math.PI * 0.36,
  Math.PI * 0.72
);
const SHARED_CAP_DOME_GEO = new THREE.SphereGeometry(
  0.238,
  12,
  10,
  0,
  Math.PI * 2,
  0,
  Math.PI * 0.52
);
const SHARED_HAIR_DOME_GEO = new THREE.SphereGeometry(
  0.236,
  12,
  10,
  0,
  Math.PI * 2,
  0,
  Math.PI * 0.56
);
const SHARED_HEADPHONE_BAND_GEO = new THREE.TorusGeometry(0.245, 0.026, 8, 16, Math.PI);
const SHARED_POPCORN_BUCKET_GEO = new THREE.CylinderGeometry(0.14, 0.1, 0.26, 12);
const SHARED_CONE_POINT_GEO = new THREE.ConeGeometry(0.036, 0.09, 6);

// Preset Voxel / Low-Poly Geometries (<60 triangles, zero textures, pure flat colors)
const SHARED_VOXEL_HEAD_GEO = new THREE.BoxGeometry(0.42, 0.42, 0.42);
const SHARED_VOXEL_BODY_GEO = new THREE.BoxGeometry(0.44, 0.54, 0.24);
const SHARED_VOXEL_ARM_MALE_GEO = new THREE.BoxGeometry(0.18, 0.54, 0.18);
const SHARED_VOXEL_ARM_SLIM_GEO = new THREE.BoxGeometry(0.14, 0.54, 0.18);
const SHARED_VOXEL_LEG_GEO = new THREE.BoxGeometry(0.20, 0.54, 0.20);
const SHARED_BRICK_HEAD_GEO = new THREE.CylinderGeometry(0.19, 0.19, 0.38, 14);
const SHARED_BRICK_STUD_GEO = new THREE.CylinderGeometry(0.08, 0.08, 0.06, 10);
const SHARED_MUSTACHE_GEO = new THREE.BoxGeometry(0.22, 0.06, 0.05);
const SHARED_EYELASH_GEO = new THREE.CapsuleGeometry(0.005, 0.024, 3, 5);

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

  const rawPresetId =
    avatarConfig.presetId ||
    (avatarConfig.characterType === 'preset' ? (avatarConfig.archetype as any) : undefined) ||
    (['blocky_builder', 'blocky_explorer', 'brick_classic', 'cyber_runner', 'star_plumber', 'tomb_adventurer'].includes(avatarConfig.archetype as any)
      ? (avatarConfig.archetype as any)
      : undefined);

  const isPreset =
    avatarConfig.characterType === 'preset' ||
    Boolean(rawPresetId);

  const presetId:
    | 'blocky_builder'
    | 'blocky_explorer'
    | 'brick_classic'
    | 'cyber_runner'
    | 'star_plumber'
    | 'tomb_adventurer'
    | undefined = isPreset
    ? rawPresetId || 'blocky_builder'
    : undefined;

  const rawGender =
    avatarConfig.gender ||
    (presetId === 'blocky_explorer' || presetId === 'cyber_runner' || presetId === 'tomb_adventurer'
      ? 'female'
      : 'male');
  const gender: 'male' | 'female' = rawGender === 'female' ? 'female' : 'male';
  const isFemale = gender === 'female';

  // Strict Pivot & Spacing Alignment based on Archetype / Voxel / Gender
  const armX = isPreset
    ? presetId === 'blocky_explorer'
      ? 0.29
      : 0.31
    : isFemale
    ? 0.30
    : 0.34;

  const legX = isPreset
    ? 0.12
    : isFemale
    ? 0.135
    : 0.15;

  const rawArchetype = avatarConfig.archetype || 'street_hoodie';
  // Normalize any legacy archetype IDs cleanly into the 5 refined archetypes
  const archetype:
    | 'street_hoodie'
    | 'varsity_jacket'
    | 'cinema_suit'
    | 'cozy_oversized'
    | 'techwear_vest' =
    rawArchetype === 'street_hoodie' ||
    rawArchetype === 'classic_minimal' ||
    rawArchetype === 'human'
      ? 'street_hoodie'
      : rawArchetype === 'varsity_jacket' ||
        rawArchetype === 'urban_street' ||
        rawArchetype === 'popcorn_mascot'
      ? 'varsity_jacket'
      : rawArchetype === 'cinema_suit' ||
        rawArchetype === 'cinema_pro' ||
        rawArchetype === 'astro_helmet'
      ? 'cinema_suit'
      : rawArchetype === 'cozy_oversized' ||
        rawArchetype === 'cozy_knitted' ||
        rawArchetype === 'cat_ears'
      ? 'cozy_oversized'
      : rawArchetype === 'techwear_vest' ||
        rawArchetype === 'neo_cyber' ||
        rawArchetype === 'cyber_robot'
      ? 'techwear_vest'
      : 'street_hoodie';

  const skinColor = avatarConfig.skinTone || avatarConfig.skinColor || '#fcd34d';
  const outfitColor = avatarConfig.outfitColor || player.color || '#e50914';
  const accentColor =
    avatarConfig.accentColor ||
    (typeof avatarConfig.outfitStyle === 'string' &&
    avatarConfig.outfitStyle.startsWith('#')
      ? avatarConfig.outfitStyle
      : '#f4f4f6');

  const rawHair = avatarConfig.hairStyle || (isFemale ? 'soft_bob' : 'textured_quiff');
  const hairStyle:
    | 'none'
    | 'textured_quiff'
    | 'soft_bob'
    | 'long_ponytail'
    | 'wavy_curtains'
    | 'space_buns'
    | 'curly_afro_puff'
    | 'messy_fringe' =
    rawHair === 'none'
      ? 'none'
      : rawHair === 'textured_quiff' || rawHair === 'short'
      ? 'textured_quiff'
      : rawHair === 'soft_bob'
      ? 'soft_bob'
      : rawHair === 'long_ponytail' || rawHair === 'long'
      ? 'long_ponytail'
      : rawHair === 'wavy_curtains'
      ? 'wavy_curtains'
      : rawHair === 'space_buns'
      ? 'space_buns'
      : rawHair === 'curly_afro_puff'
      ? 'curly_afro_puff'
      : rawHair === 'messy_fringe' || rawHair === 'spiky'
      ? 'messy_fringe'
      : isFemale
      ? 'soft_bob'
      : 'textured_quiff';

  const hairColor = avatarConfig.hairColor || '#1e293b';

  const rawHeadwear = avatarConfig.headwear || 'none';
  const headwear:
    | 'none'
    | 'baseball_cap'
    | 'cozy_beanie'
    | 'forehead_3d_glasses'
    | 'headphones'
    | 'crown' =
    rawHeadwear === 'baseball_cap' || rawHeadwear === 'cap' || rawHeadwear === 'cowboy_hat'
      ? 'baseball_cap'
      : rawHeadwear === 'cozy_beanie' || rawHeadwear === 'wizard_hat'
      ? 'cozy_beanie'
      : rawHeadwear === 'forehead_3d_glasses'
      ? 'forehead_3d_glasses'
      : rawHeadwear === 'headphones' || rawHeadwear === 'gaming_headset'
      ? 'headphones'
      : rawHeadwear === 'crown'
      ? 'crown'
      : 'none';

  const rawEyewear =
    avatarConfig.eyewear ||
    (rawHeadwear === 'cinema_glasses' ? 'retro_3d_glasses' : avatarConfig.expression) ||
    'none';
  const eyewear:
    | 'none'
    | 'retro_3d_glasses'
    | 'wayfarer_sunglasses'
    | 'round_wire_glasses'
    | 'cyber_visor' =
    rawEyewear.startsWith('retro_3d')
      ? 'retro_3d_glasses'
      : rawEyewear.startsWith('wayfarer') || rawEyewear === 'cool'
      ? 'wayfarer_sunglasses'
      : rawEyewear.startsWith('round_wire')
      ? 'round_wire_glasses'
      : rawEyewear.startsWith('cyber_visor') || rawEyewear === 'robot_visor'
      ? 'cyber_visor'
      : 'none';

  const rawBackBling = avatarConfig.backBling || 'none';
  const backBling:
    | 'none'
    | 'mini_backpack'
    | 'popcorn_bucket_pack'
    | 'cape'
    | 'guitar_case'
    | 'angel_cyber_wings' =
    rawBackBling === 'mini_backpack' || rawBackBling === 'classic_backpack'
      ? 'mini_backpack'
      : rawBackBling === 'popcorn_bucket_pack' || rawBackBling === 'jetpack'
      ? 'popcorn_bucket_pack'
      : rawBackBling === 'cape'
      ? 'cape'
      : rawBackBling === 'guitar_case' || rawBackBling === 'katana_blades'
      ? 'guitar_case'
      : rawBackBling === 'angel_cyber_wings' || rawBackBling === 'neon_wings'
      ? 'angel_cyber_wings'
      : 'none';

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

  // Subtle pseudo-random phase offset per avatar so seated characters do not breathe in robotic synchrony
  const seatSeed = useMemo(() => {
    let hash = 0;
    const str = player.id || player.username || 'seated';
    for (let i = 0; i < str.length; i++) {
      hash = (hash * 31 + str.charCodeAt(i)) % 1000;
    }
    return (hash % 100) * 0.08;
  }, [player.id, player.username]);

  useFrame((state, rawDelta) => {
    const delta = Math.min(rawDelta, 0.1);
    const t = state.clock.elapsedTime;

    // Organic idle sit animation wave for gentle bobbing, breathing, and limb micro-motion when seated
    const sitTime = t + seatSeed;
    const sitBreath = Math.sin(sitTime * 1.8);
    const sitSway = Math.cos(sitTime * 0.9);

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

    const mutableTarget = isSelf
      ? playersRef?.current['__local__'] || (player.id ? playersRef?.current[player.id] : undefined)
      : playersRef?.current[player.id];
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

    if (isSelf) {
      mesh.position.copy(targetPos);
      targetQuat.current.setFromAxisAngle(Y_AXIS, targetRot);
      mesh.quaternion.slerp(targetQuat.current, 1 - Math.exp(-24 * delta));
    } else {
      mesh.position.lerp(targetPos, 1 - Math.exp(-15 * delta));
      targetQuat.current.setFromAxisAngle(Y_AXIS, targetRot);
      mesh.quaternion.slerp(targetQuat.current, 1 - Math.exp(-12 * delta));
    }

    const distToCamera = mesh.position.distanceTo(state.camera.position);
    const withinDistance =
      !previewMode && isAvatarVisible && distToCamera <= NAMETAG_MAX_DISTANCE;
    const fadeStart = NAMETAG_MAX_DISTANCE * 0.75;
    const distanceOpacity =
      distToCamera <= fadeStart
        ? 1.0
        : Math.max(0, 1.0 - (distToCamera - fadeStart) / (NAMETAG_MAX_DISTANCE - fadeStart));

    const seatOffsetY = isSitting ? -0.50 : 0.0;

    if (nametagSpriteRef.current) {
      nametagSpriteRef.current.visible = withinDistance;
      nametagSpriteRef.current.position.y = 2.15 + seatOffsetY;
      if (withinDistance && nametagMaterialRef.current) {
        nametagMaterialRef.current.opacity = distanceOpacity;
      }
    }

    if (muteBadgeSpriteRef.current) {
      const showTopBadge = withinDistance && (isVoiceMuted || isSpeakingVisible);
      muteBadgeSpriteRef.current.visible = showTopBadge;
      muteBadgeSpriteRef.current.position.y = 2.48 + seatOffsetY;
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
        emoteBubbleSpriteRef.current.position.y =
          2.62 + seatOffsetY + Math.sin(t * 3.5) * 0.04;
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

    const resetBodyOffsets = (sittingMode: boolean = false) => {
      // Subtle organic breathing and posture sway when seated
      const sitBobY = sittingMode ? sitBreath * 0.009 : 0;
      const sitTiltX = sittingMode ? sitBreath * 0.022 : 0;
      const sitYawY = sittingMode ? sitSway * 0.018 : 0;
      const sitRollZ = sittingMode ? sitSway * 0.01 : 0;

      const targetBounceY = sittingMode ? -0.50 + sitBobY * 0.5 : 0;
      const targetTorsoY = sittingMode ? 0.75 + sitBobY : 0.95;
      const targetTorsoZ = sittingMode ? -0.06 : 0;
      const targetHeadY = sittingMode ? 0.44 + sitBobY * 0.7 : 0.57;

      if (bodyBounceRef.current) {
        bodyBounceRef.current.position.y = THREE.MathUtils.lerp(
          bodyBounceRef.current.position.y,
          targetBounceY,
          limbLerp
        );
        bodyBounceRef.current.position.x = THREE.MathUtils.lerp(
          bodyBounceRef.current.position.x,
          sittingMode ? sitSway * 0.003 : 0,
          limbLerp
        );
      }
      if (torsoRef.current) {
        torsoRef.current.position.y = THREE.MathUtils.lerp(
          torsoRef.current.position.y,
          targetTorsoY,
          limbLerp
        );
        torsoRef.current.position.z = THREE.MathUtils.lerp(
          torsoRef.current.position.z,
          targetTorsoZ,
          limbLerp
        );
        torsoRef.current.rotation.set(
          THREE.MathUtils.lerp(torsoRef.current.rotation.x, sittingMode ? -0.08 + sitTiltX : 0, limbLerp),
          THREE.MathUtils.lerp(torsoRef.current.rotation.y, sitYawY, limbLerp),
          THREE.MathUtils.lerp(torsoRef.current.rotation.z, sitRollZ, limbLerp)
        );
      }
      if (headRef.current) {
        headRef.current.position.y = THREE.MathUtils.lerp(
          headRef.current.position.y,
          targetHeadY,
          limbLerp
        );
        headRef.current.rotation.set(
          THREE.MathUtils.lerp(headRef.current.rotation.x, sittingMode ? -sitTiltX * 0.6 : 0, limbLerp),
          THREE.MathUtils.lerp(headRef.current.rotation.y, sittingMode ? -sitYawY * 0.7 : 0, limbLerp),
          THREE.MathUtils.lerp(headRef.current.rotation.z, 0, limbLerp)
        );
      }
    };

    if (isMoving) {
      resetBodyOffsets(false);
      const walkCycle = Math.sin(t * 10);
      const swing = walkCycle * 0.55;

      if (leftLegRef.current) {
        leftLegRef.current.position.set(-legX, 0.45, 0);
        leftLegRef.current.rotation.set(swing, 0, 0);
      }
      if (rightLegRef.current) {
        rightLegRef.current.position.set(legX, 0.45, 0);
        rightLegRef.current.rotation.set(-swing, 0, 0);
      }
      if (rightArmRef.current) {
        rightArmRef.current.rotation.set(-swing * 0.7, 0, 0);
      }
      if (leftArmRef.current) {
        leftArmRef.current.rotation.set(swing * 0.35, 0, 0);
      }
    } else if (currentEmote) {
      const baseSitY = isSitting ? -0.50 : 0;
      if (torsoRef.current) {
        torsoRef.current.position.y = isSitting ? 0.75 : 0.95;
        torsoRef.current.position.z = isSitting ? -0.06 : 0;
      }
      if (headRef.current) {
        headRef.current.position.y = isSitting ? 0.44 : 0.57;
      }
      if (isSitting) {
        if (leftLegRef.current) {
          leftLegRef.current.rotation.set(-Math.PI / 2, 0, 0);
          leftLegRef.current.position.set(-legX, 0.52, 0.14);
        }
        if (rightLegRef.current) {
          rightLegRef.current.rotation.set(-Math.PI / 2, 0, 0);
          rightLegRef.current.position.set(legX, 0.52, 0.14);
        }
      } else {
        if (leftLegRef.current) leftLegRef.current.position.set(-legX, 0.45, 0);
        if (rightLegRef.current) rightLegRef.current.position.set(legX, 0.45, 0);
      }

      switch (currentEmote) {
        case 'hype': {
          const bounce = Math.abs(Math.sin(t * 8)) * 0.15;
          const beat = Math.sin(t * 8);
          if (bodyBounceRef.current) {
            bodyBounceRef.current.position.y = baseSitY + bounce;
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
            bodyBounceRef.current.position.y = baseSitY + Math.abs(Math.sin(t * 10)) * 0.04;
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
            bodyBounceRef.current.position.set(0, baseSitY + (stepIndex % 2) * 0.04, 0);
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
            bodyBounceRef.current.position.set(0, baseSitY + Math.abs(Math.sin(t * 3.5)) * 0.03, 0);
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
            bodyBounceRef.current.position.set(0, baseSitY + clap * 0.04, 0);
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
            bodyBounceRef.current.position.set(0, baseSitY + Math.sin(t * 4) * 0.02, 0);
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
            bodyBounceRef.current.position.set(0, baseSitY + Math.abs(shake) * 0.4, 0);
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
            bodyBounceRef.current.position.set(
              0,
              (isSitting ? -0.32 : 0.38) + Math.sin(t * 2.5) * 0.1,
              0
            );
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
      const seatIdStr = mutableTarget?.seatId || player.seatId || '';
      const isBedLounge =
        Boolean(mutableTarget?.isBed || player.isBed) || seatIdStr.startsWith('bed-');

      if (isBedLounge) {
        // VIP Cinema Bed Lounging Posture: grounded directly on the mattress cushion (-0.48), relaxed reclining torso on bolster pillows
        if (bodyBounceRef.current) {
          bodyBounceRef.current.position.y = THREE.MathUtils.lerp(
            bodyBounceRef.current.position.y,
            -0.48 + sitBreath * 0.005,
            limbLerp
          );
          bodyBounceRef.current.position.x = THREE.MathUtils.lerp(
            bodyBounceRef.current.position.x,
            sitSway * 0.003,
            limbLerp
          );
        }
        if (torsoRef.current) {
          torsoRef.current.position.y = THREE.MathUtils.lerp(
            torsoRef.current.position.y,
            0.72 + sitBreath * 0.008,
            limbLerp
          );
          torsoRef.current.position.z = THREE.MathUtils.lerp(
            torsoRef.current.position.z,
            -0.12,
            limbLerp
          );
          torsoRef.current.rotation.set(
            THREE.MathUtils.damp(torsoRef.current.rotation.x, -0.52 + sitBreath * 0.02, 10, delta),
            THREE.MathUtils.lerp(torsoRef.current.rotation.y, sitSway * 0.015, limbLerp),
            THREE.MathUtils.lerp(torsoRef.current.rotation.z, sitSway * 0.01, limbLerp)
          );
        }
        if (headRef.current) {
          headRef.current.position.y = THREE.MathUtils.lerp(
            headRef.current.position.y,
            0.44 + sitBreath * 0.005,
            limbLerp
          );
          headRef.current.rotation.set(
            THREE.MathUtils.damp(headRef.current.rotation.x, 0.28 - sitBreath * 0.015, 10, delta),
            THREE.MathUtils.lerp(headRef.current.rotation.y, Math.sin(t * 0.6) * 0.06 + sitSway * 0.015, limbLerp),
            THREE.MathUtils.lerp(headRef.current.rotation.z, 0, limbLerp)
          );
        }
        if (leftLegRef.current) {
          leftLegRef.current.rotation.set(
            THREE.MathUtils.damp(leftLegRef.current.rotation.x, -1.46 + sitBreath * 0.012, 12, delta),
            0,
            THREE.MathUtils.lerp(leftLegRef.current.rotation.z, -0.08 + sitSway * 0.01, limbLerp)
          );
          leftLegRef.current.position.set(-legX * 1.15, 0.50, 0.22);
        }
        if (rightLegRef.current) {
          rightLegRef.current.rotation.set(
            THREE.MathUtils.damp(rightLegRef.current.rotation.x, -1.46 + sitBreath * 0.012, 12, delta),
            0,
            THREE.MathUtils.lerp(rightLegRef.current.rotation.z, 0.08 - sitSway * 0.01, limbLerp)
          );
          rightLegRef.current.position.set(legX * 1.15, 0.50, 0.22);
        }
        if (leftArmRef.current) {
          leftArmRef.current.rotation.set(
            THREE.MathUtils.damp(leftArmRef.current.rotation.x, -0.55 + sitBreath * 0.02, 10, delta),
            0,
            THREE.MathUtils.damp(leftArmRef.current.rotation.z, -0.22 - sitSway * 0.01, 10, delta)
          );
        }
        if (rightArmRef.current) {
          rightArmRef.current.rotation.set(
            THREE.MathUtils.damp(rightArmRef.current.rotation.x, -0.55 + sitBreath * 0.02, 10, delta),
            0,
            THREE.MathUtils.damp(rightArmRef.current.rotation.z, 0.22 + sitSway * 0.01, 10, delta)
          );
        }
      } else {
        // Stadium Recliner Posture: hips & thighs flush on seat cushion (seatWorldY + 0.42), head at seatCushionY + 0.65
        if (leftLegRef.current) {
          leftLegRef.current.rotation.x = THREE.MathUtils.damp(
            leftLegRef.current.rotation.x,
            -Math.PI / 2 + sitBreath * 0.014,
            12,
            delta
          );
          leftLegRef.current.rotation.z = THREE.MathUtils.lerp(
            leftLegRef.current.rotation.z,
            sitSway * 0.012,
            limbLerp
          );
          leftLegRef.current.position.set(-legX, 0.52, 0.14);
        }
        if (rightLegRef.current) {
          rightLegRef.current.rotation.x = THREE.MathUtils.damp(
            rightLegRef.current.rotation.x,
            -Math.PI / 2 + sitBreath * 0.014,
            12,
            delta
          );
          rightLegRef.current.rotation.z = THREE.MathUtils.lerp(
            rightLegRef.current.rotation.z,
            -sitSway * 0.012,
            limbLerp
          );
          rightLegRef.current.position.set(legX, 0.52, 0.14);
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

          const targetTorsoX = -0.06 + 0.04 * watchEnv - 0.12 * stretchEnv;
          const targetTorsoY = 0.08 * watchEnv + 0.12 * lookWave * lookEnv;

          const targetLeftArmX = -0.3 - 0.85 * watchEnv - 2.05 * stretchEnv + stretchPulse;
          const targetLeftArmY = 0.52 * watchEnv;
          const targetLeftArmZ = 0.42 * watchEnv - 0.26 * stretchEnv;

          const targetRightArmX = -0.3 - 2.05 * stretchEnv - stretchPulse;
          const targetRightArmZ = 0.26 * stretchEnv;

          if (bodyBounceRef.current) {
            bodyBounceRef.current.position.y = THREE.MathUtils.lerp(
              bodyBounceRef.current.position.y,
              -0.50,
              idleLerp
            );
          }
          if (headRef.current) {
            headRef.current.position.y = THREE.MathUtils.lerp(
              headRef.current.position.y,
              0.44,
              idleLerp
            );
            headRef.current.rotation.set(
              THREE.MathUtils.lerp(headRef.current.rotation.x, targetHeadX, idleLerp),
              THREE.MathUtils.lerp(headRef.current.rotation.y, targetHeadY, idleLerp),
              THREE.MathUtils.lerp(headRef.current.rotation.z, targetHeadZ, idleLerp)
            );
          }
          if (torsoRef.current) {
            torsoRef.current.position.y = THREE.MathUtils.lerp(
              torsoRef.current.position.y,
              0.75,
              idleLerp
            );
            torsoRef.current.position.z = THREE.MathUtils.lerp(
              torsoRef.current.position.z,
              -0.06,
              idleLerp
            );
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
          resetBodyOffsets(true);
          if (rightArmRef.current) {
            rightArmRef.current.rotation.set(
              THREE.MathUtils.damp(rightArmRef.current.rotation.x, -0.35 + sitBreath * 0.025, 12, delta),
              THREE.MathUtils.damp(rightArmRef.current.rotation.y, sitSway * 0.018, 12, delta),
              THREE.MathUtils.damp(rightArmRef.current.rotation.z, 0.05 - sitSway * 0.015, 12, delta)
            );
          }
          if (leftArmRef.current) {
            leftArmRef.current.rotation.set(
              THREE.MathUtils.damp(leftArmRef.current.rotation.x, -0.35 + sitBreath * 0.025, 12, delta),
              THREE.MathUtils.damp(leftArmRef.current.rotation.y, sitSway * 0.018, 12, delta),
              THREE.MathUtils.damp(leftArmRef.current.rotation.z, -0.05 - sitSway * 0.015, 12, delta)
            );
          }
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
        torsoRef.current.position.y = THREE.MathUtils.lerp(
          torsoRef.current.position.y,
          0.95,
          idleLerp
        );
        torsoRef.current.position.z = THREE.MathUtils.lerp(
          torsoRef.current.position.z,
          0,
          idleLerp
        );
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
        headRef.current.position.y = THREE.MathUtils.lerp(
          headRef.current.position.y,
          0.57,
          idleLerp
        );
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
        leftLegRef.current.position.set(-legX, 0.45, 0);
      }
      if (rightLegRef.current) {
        rightLegRef.current.rotation.set(
          THREE.MathUtils.lerp(rightLegRef.current.rotation.x, 0, idleLerp),
          THREE.MathUtils.lerp(rightLegRef.current.rotation.y, 0, idleLerp),
          THREE.MathUtils.lerp(rightLegRef.current.rotation.z, 0.03 * stretchEnv, idleLerp)
        );
        rightLegRef.current.position.set(legX, 0.45, 0);
      }
    } else {
      resetBodyOffsets();
      if (leftLegRef.current) {
        leftLegRef.current.rotation.set(
          THREE.MathUtils.lerp(leftLegRef.current.rotation.x, 0, limbLerp),
          THREE.MathUtils.lerp(leftLegRef.current.rotation.y, 0, limbLerp),
          THREE.MathUtils.lerp(leftLegRef.current.rotation.z, 0, limbLerp)
        );
        leftLegRef.current.position.set(-legX, 0.45, 0);
      }
      if (rightLegRef.current) {
        rightLegRef.current.rotation.set(
          THREE.MathUtils.lerp(rightLegRef.current.rotation.x, 0, limbLerp),
          THREE.MathUtils.lerp(rightLegRef.current.rotation.y, 0, limbLerp),
          THREE.MathUtils.lerp(rightLegRef.current.rotation.z, 0, limbLerp)
        );
        rightLegRef.current.position.set(legX, 0.45, 0);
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

  // Determine base torso and sleeve colors per archetype
  const baseTorsoColor =
    archetype === 'cinema_suit'
      ? '#18181b'
      : archetype === 'techwear_vest'
      ? '#1e293b'
      : outfitColor;

  const sleeveColor =
    archetype === 'varsity_jacket'
      ? accentColor
      : archetype === 'cinema_suit'
      ? '#18181b'
      : archetype === 'techwear_vest'
      ? outfitColor
      : outfitColor;

  const isFirstPersonLocal = isSelf && !previewMode && !showSelfAvatar;
  const hatCoversTopHair = headwear === 'baseball_cap' || headwear === 'cozy_beanie';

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
          {/* Preset Torso Models */}
          {isPreset && (
            <group>
              {presetId === 'blocky_builder' && (
                <group>
                  <mesh
                    geometry={SHARED_VOXEL_BODY_GEO}
                    material={getMatteMaterial('#00a8a8')}
                    castShadow={false}
                    receiveShadow={false}
                  />
                  <mesh
                    position={[0, -0.21, 0.005]}
                    scale={[1.01, 0.1, 1.01]}
                    geometry={SHARED_VOXEL_BODY_GEO}
                    material={getMatteMaterial('#353b6e')}
                    castShadow={false}
                    receiveShadow={false}
                  />
                </group>
              )}
              {presetId === 'blocky_explorer' && (
                <group>
                  <mesh
                    geometry={SHARED_VOXEL_BODY_GEO}
                    material={getMatteMaterial('#5c7339')}
                    castShadow={false}
                    receiveShadow={false}
                  />
                  <mesh
                    position={[0, -0.19, 0.005]}
                    scale={[1.01, 0.09, 1.01]}
                    geometry={SHARED_VOXEL_BODY_GEO}
                    material={getMatteMaterial('#3e2723')}
                    castShadow={false}
                    receiveShadow={false}
                  />
                </group>
              )}
              {presetId === 'brick_classic' && (
                <mesh
                  geometry={SHARED_VOXEL_BODY_GEO}
                  material={getMatteMaterial('#0055bf')}
                  castShadow={false}
                  receiveShadow={false}
                />
              )}
              {presetId === 'cyber_runner' && (
                <group>
                  <mesh
                    scale={[0.88, 1, 0.88]}
                    geometry={SHARED_TORSO_CAPSULE_GEO}
                    material={getMatteMaterial('#111827')}
                    castShadow={false}
                    receiveShadow={false}
                  />
                  <mesh
                    position={[0, 0.28, 0.02]}
                    scale={[0.68, 0.68, 0.58]}
                    geometry={SHARED_RING_TORUS_GEO}
                    material={getMatteMaterial('#ef4444')}
                    castShadow={false}
                    receiveShadow={false}
                  />
                  <mesh
                    position={[0, 0.02, 0.23]}
                    scale={[0.02, 0.44, 0.02]}
                    geometry={SHARED_ROUNDED_BOX_GEO}
                    material={getMatteMaterial('#ef4444')}
                    castShadow={false}
                    receiveShadow={false}
                  />
                </group>
              )}
              {presetId === 'star_plumber' && (
                <group>
                  <mesh
                    geometry={SHARED_TORSO_CAPSULE_GEO}
                    material={getMatteMaterial('#dc2626')}
                    castShadow={false}
                    receiveShadow={false}
                  />
                  <mesh
                    position={[0, -0.06, 0.01]}
                    scale={[0.246, 0.28, 0.246]}
                    geometry={SHARED_UNIT_CYLINDER_GEO}
                    material={getMatteMaterial('#1d4ed8')}
                    castShadow={false}
                    receiveShadow={false}
                  />
                  {[-0.08, 0.08].map((sx, idx) => (
                    <group key={idx}>
                      <mesh
                        position={[sx, 0.12, 0.2]}
                        rotation={[0, 0, idx === 0 ? 0.1 : -0.1]}
                        scale={[0.045, 0.22, 0.04]}
                        geometry={SHARED_ROUNDED_BOX_GEO}
                        material={getMatteMaterial('#1d4ed8')}
                        castShadow={false}
                        receiveShadow={false}
                      />
                      <mesh
                        position={[sx, 0.04, 0.23]}
                        scale={[0.04, 0.04, 0.02]}
                        geometry={SHARED_UNIT_SPHERE_GEO}
                        material={getBasicMaterial('#facc15')}
                        castShadow={false}
                        receiveShadow={false}
                      />
                    </group>
                  ))}
                </group>
              )}
              {presetId === 'tomb_adventurer' && (
                <group>
                  <mesh
                    scale={[0.88, 1, 0.88]}
                    geometry={SHARED_TORSO_CAPSULE_GEO}
                    material={getMatteMaterial('#0d9488')}
                    castShadow={false}
                    receiveShadow={false}
                  />
                  <mesh
                    position={[0, 0.36, 0]}
                    geometry={SHARED_NECK_CYLINDER_GEO}
                    material={getMatteMaterial('#fcd34d')}
                    castShadow={false}
                    receiveShadow={false}
                  />
                  {[-0.24, 0.24].map((px, idx) => (
                    <mesh
                      key={idx}
                      position={[px, -0.16, 0]}
                      scale={[0.07, 0.12, 0.1]}
                      geometry={SHARED_ROUNDED_BOX_GEO}
                      material={getMatteMaterial('#78350f')}
                      castShadow={false}
                      receiveShadow={false}
                    />
                  ))}
                </group>
              )}
            </group>
          )}

          {/* Custom Avatar Torso */}
          {!isPreset && (
            <group>
              <mesh
                scale={isFemale ? [0.88, 1, 0.88] : [1, 1, 1]}
                geometry={SHARED_TORSO_CAPSULE_GEO}
                material={getMatteMaterial(baseTorsoColor)}
                castShadow={false}
                receiveShadow={false}
              />
              <mesh
                position={[0, 0.02, 0]}
                scale={isFemale ? [0.88, 1, 0.88] : [1, 1, 1]}
                geometry={SHARED_TORSO_TAPER_GEO}
                material={getMatteMaterial(baseTorsoColor)}
                castShadow={false}
                receiveShadow={false}
              />
              {/* Smooth Neck Cylinder */}
              <mesh
                position={[0, 0.36, 0]}
                geometry={SHARED_NECK_CYLINDER_GEO}
                material={getMatteMaterial(skinColor)}
                castShadow={false}
                receiveShadow={false}
              />

          {/* ================================================================= */}
          {/* 5 REFINED OUTFIT ARCHETYPES (Distinct Procedural Mesh Layers)     */}
          {/* ================================================================= */}

          {/* 1. STREET HOODIE: Puffy rounded hood resting on shoulders + front kangaroo pocket */}
          {archetype === 'street_hoodie' && (
            <group>
              {/* Puffy Rounded Hood resting around back of shoulders/neck */}
              <mesh
                position={[0, 0.28, -0.04]}
                rotation={[Math.PI * 0.42, 0, 0]}
                geometry={SHARED_RING_TORUS_GEO}
                material={getMatteMaterial(outfitColor)}
                castShadow={false}
                receiveShadow={false}
              />
              <mesh
                position={[0, 0.24, -0.19]}
                scale={[1.8, 0.9, 1.1]}
                geometry={SHARED_UNIT_SPHERE_GEO}
                material={getMatteMaterial(outfitColor)}
                castShadow={false}
                receiveShadow={false}
              />
              {/* Front Rounded Kangaroo Pocket */}
              <mesh
                position={[0, -0.1, 0.215]}
                scale={[0.33, 0.16, 0.09]}
                geometry={SHARED_ROUNDED_BOX_GEO}
                material={getMatteMaterial(outfitColor)}
                castShadow={false}
                receiveShadow={false}
              />
              {/* Drawstring Cords + Tips in Accent Color */}
              {[-0.055, 0.055].map((xPos, idx) => (
                <group key={idx} position={[xPos, 0.13, 0.245]}>
                  <mesh
                    scale={[0.14, 0.55, 0.14]}
                    geometry={SHARED_SOFT_PILL_GEO}
                    material={getMatteMaterial(accentColor)}
                    castShadow={false}
                    receiveShadow={false}
                  />
                  <mesh
                    position={[0, -0.09, 0]}
                    scale={[0.2, 0.2, 0.2]}
                    geometry={SHARED_UNIT_SPHERE_GEO}
                    material={getMatteMaterial(accentColor)}
                    castShadow={false}
                    receiveShadow={false}
                  />
                </group>
              ))}
              {/* Ribbed Waistband Hem */}
              <mesh
                position={[0, -0.22, 0]}
                scale={[0.242, 0.055, 0.242]}
                geometry={SHARED_UNIT_CYLINDER_GEO}
                material={getMatteMaterial(outfitColor)}
                castShadow={false}
                receiveShadow={false}
              />
            </group>
          )}

          {/* 2. VARSITY JACKET: Contrasting sleeves + striped collar/waistband + snap buttons */}
          {archetype === 'varsity_jacket' && (
            <group>
              {/* Striped Collar Ring */}
              <mesh
                position={[0, 0.28, 0]}
                rotation={[Math.PI / 2, 0, 0]}
                scale={[0.72, 0.72, 0.65]}
                geometry={SHARED_RING_TORUS_GEO}
                material={getMatteMaterial(accentColor)}
                castShadow={false}
                receiveShadow={false}
              />
              {/* Center Placket Strip & Snap Buttons */}
              <mesh
                position={[0, 0.02, 0.242]}
                scale={[0.045, 0.44, 0.03]}
                geometry={SHARED_ROUNDED_BOX_GEO}
                material={getMatteMaterial(accentColor)}
                castShadow={false}
                receiveShadow={false}
              />
              {[0.16, 0.05, -0.06, -0.17].map((yPos, idx) => (
                <mesh
                  key={idx}
                  position={[0, yPos, 0.258]}
                  scale={[0.16, 0.16, 0.1]}
                  geometry={SHARED_UNIT_SPHERE_GEO}
                  material={getMatteMaterial('#f4f4f6')}
                  castShadow={false}
                  receiveShadow={false}
                />
              ))}
              {/* Varsity Chest Emblem Badge */}
              <mesh
                position={[-0.105, 0.1, 0.242]}
                scale={[0.085, 0.095, 0.03]}
                geometry={SHARED_ROUNDED_BOX_GEO}
                material={getMatteMaterial(accentColor)}
                castShadow={false}
                receiveShadow={false}
              />
              {/* Striped Ribbed Waistband */}
              <mesh
                position={[0, -0.22, 0]}
                scale={[0.248, 0.065, 0.248]}
                geometry={SHARED_UNIT_CYLINDER_GEO}
                material={getMatteMaterial('#18181b')}
                castShadow={false}
                receiveShadow={false}
              />
              <mesh
                position={[0, -0.22, 0]}
                scale={[0.252, 0.022, 0.252]}
                geometry={SHARED_UNIT_CYLINDER_GEO}
                material={getMatteMaterial(accentColor)}
                castShadow={false}
                receiveShadow={false}
              />
            </group>
          )}

          {/* 3. CINEMA SUIT: Crisp blazer lapels + inner dress shirt + bow-tie/tie */}
          {archetype === 'cinema_suit' && (
            <group>
              {/* Crisp White Inner Shirt V-Front */}
              <mesh
                position={[0, 0.06, 0.225]}
                scale={[0.19, 0.39, 0.05]}
                geometry={SHARED_ROUNDED_BOX_GEO}
                material={getMatteMaterial('#f8fafc')}
                castShadow={false}
                receiveShadow={false}
              />
              {/* Left & Right Tailored Rounded Blazer Lapels */}
              <mesh
                position={[-0.085, 0.07, 0.242]}
                rotation={[0, 0, -0.2]}
                scale={[0.32, 0.9, 0.18]}
                geometry={SHARED_SOFT_PILL_GEO}
                material={getMatteMaterial(outfitColor)}
                castShadow={false}
                receiveShadow={false}
              />
              <mesh
                position={[0.085, 0.07, 0.242]}
                rotation={[0, 0, 0.2]}
                scale={[0.32, 0.9, 0.18]}
                geometry={SHARED_SOFT_PILL_GEO}
                material={getMatteMaterial(outfitColor)}
                castShadow={false}
                receiveShadow={false}
              />
              {/* Rounded Bow-Tie at Collar in Accent/Outfit Color */}
              <group position={[0, 0.215, 0.255]}>
                <mesh
                  position={[-0.032, 0, 0]}
                  rotation={[0, 0, 0.2]}
                  scale={[0.048, 0.032, 0.024]}
                  geometry={SHARED_ROUNDED_BOX_GEO}
                  material={getMatteMaterial(accentColor)}
                  castShadow={false}
                  receiveShadow={false}
                />
                <mesh
                  position={[0.032, 0, 0]}
                  rotation={[0, 0, -0.2]}
                  scale={[0.048, 0.032, 0.024]}
                  geometry={SHARED_ROUNDED_BOX_GEO}
                  material={getMatteMaterial(accentColor)}
                  castShadow={false}
                  receiveShadow={false}
                />
                <mesh
                  scale={[0.16, 0.16, 0.14]}
                  geometry={SHARED_UNIT_SPHERE_GEO}
                  material={getMatteMaterial(outfitColor)}
                  castShadow={false}
                  receiveShadow={false}
                />
              </group>
              {/* Breast Pocket Square */}
              <mesh
                position={[0.125, 0.11, 0.238]}
                rotation={[0, 0, -0.15]}
                scale={[0.055, 0.03, 0.025]}
                geometry={SHARED_ROUNDED_BOX_GEO}
                material={getMatteMaterial(accentColor)}
                castShadow={false}
                receiveShadow={false}
              />
            </group>
          )}

          {/* 4. COZY OVERSIZED: Chunky turtleneck collar + soft rounded ribs + cuffed sleeves */}
          {archetype === 'cozy_oversized' && (
            <group>
              {/* Chunky Folded Turtleneck Collar */}
              <mesh
                position={[0, 0.285, 0]}
                rotation={[Math.PI / 2, 0, 0]}
                scale={[0.78, 0.78, 1.15]}
                geometry={SHARED_RING_TORUS_GEO}
                material={getMatteMaterial(outfitColor, 0.88, 0.05)}
                castShadow={false}
                receiveShadow={false}
              />
              {/* Plush Horizontal Sweater Ribs */}
              {[0.12, -0.01, -0.14].map((ribY, idx) => (
                <mesh
                  key={idx}
                  position={[0, ribY, 0]}
                  rotation={[Math.PI / 2, 0, 0]}
                  scale={[1.06 - idx * 0.03, 1.04 - idx * 0.03, 0.85]}
                  geometry={SHARED_RING_TORUS_GEO}
                  material={getMatteMaterial(outfitColor, 0.88, 0.05)}
                  castShadow={false}
                  receiveShadow={false}
                />
              ))}
              {/* Center Accent Knit Stripe */}
              <mesh
                position={[0, 0.0, 0.244]}
                scale={[0.065, 0.42, 0.03]}
                geometry={SHARED_ROUNDED_BOX_GEO}
                material={getMatteMaterial(accentColor, 0.85, 0.05)}
                castShadow={false}
                receiveShadow={false}
              />
            </group>
          )}

          {/* 5. TECHWEAR VEST: Tactical chest rig/vest layer + utility pouches + neon accent strip */}
          {archetype === 'techwear_vest' && (
            <group>
              {/* Armored Tactical Rounded Vest Shell */}
              <mesh
                position={[0, 0.02, 0.015]}
                scale={[0.47, 0.38, 0.46]}
                geometry={SHARED_ROUNDED_BOX_GEO}
                material={getMatteMaterial('#0f172a', 0.65, 0.2)}
                castShadow={false}
                receiveShadow={false}
              />
              {/* Dual Shoulder Harness Straps */}
              {[-0.12, 0.12].map((xPos, idx) => (
                <mesh
                  key={idx}
                  position={[xPos, 0.18, 0.12]}
                  rotation={[0.45, 0, 0]}
                  scale={[0.055, 0.22, 0.06]}
                  geometry={SHARED_ROUNDED_BOX_GEO}
                  material={getMatteMaterial('#1e293b')}
                  castShadow={false}
                  receiveShadow={false}
                />
              ))}
              {/* Front Tactical Pouches */}
              {[-0.095, 0.095].map((xPos, idx) => (
                <mesh
                  key={idx}
                  position={[xPos, -0.05, 0.248]}
                  scale={[0.11, 0.14, 0.05]}
                  geometry={SHARED_ROUNDED_BOX_GEO}
                  material={getMatteMaterial(outfitColor)}
                  castShadow={false}
                  receiveShadow={false}
                />
              ))}
              {/* Glowing Neon Accent Strip Across Chest */}
              <mesh
                position={[0, 0.11, 0.25]}
                scale={[0.26, 0.028, 0.025]}
                geometry={SHARED_ROUNDED_BOX_GEO}
                material={getBasicMaterial(accentColor)}
                castShadow={false}
                receiveShadow={false}
              />
            </group>
          )}

          {/* ================================================================= */}
          {/* 6 BACK BLING OPTIONS (Shared Rounded Geometries)                  */}
          {/* ================================================================= */}

          {/* 1. Mini Backpack */}
          {backBling === 'mini_backpack' && (
            <group position={[0, 0.02, -0.25]}>
              <mesh
                scale={[0.29, 0.34, 0.16]}
                geometry={SHARED_ROUNDED_BOX_GEO}
                material={getMatteMaterial(outfitColor)}
                castShadow={false}
                receiveShadow={false}
              />
              <mesh
                position={[0, -0.05, -0.065]}
                scale={[0.22, 0.16, 0.08]}
                geometry={SHARED_ROUNDED_BOX_GEO}
                material={getMatteMaterial(accentColor)}
                castShadow={false}
                receiveShadow={false}
              />
              {/* Top Carry Handle Loop */}
              <mesh
                position={[0, 0.18, 0]}
                scale={[0.25, 0.25, 0.25]}
                geometry={SHARED_RING_TORUS_GEO}
                material={getMatteMaterial('#18181b')}
                castShadow={false}
                receiveShadow={false}
              />
            </group>
          )}

          {/* 2. Popcorn Bucket Pack */}
          {backBling === 'popcorn_bucket_pack' && (
            <group position={[0, 0.04, -0.27]} rotation={[-0.1, 0, 0]}>
              <mesh
                geometry={SHARED_POPCORN_BUCKET_GEO}
                material={getMatteMaterial('#dc2626')}
                castShadow={false}
                receiveShadow={false}
              />
              {/* White Bucket Rim */}
              <mesh
                position={[0, 0.13, 0]}
                rotation={[Math.PI / 2, 0, 0]}
                scale={[0.64, 0.64, 0.5]}
                geometry={SHARED_RING_TORUS_GEO}
                material={getMatteMaterial('#f8fafc')}
                castShadow={false}
                receiveShadow={false}
              />
              {/* Overflowing Golden Rounded Popcorn Puffs */}
              {[
                [0, 0.16, 0, 0.65],
                [-0.06, 0.15, 0.04, 0.52],
                [0.06, 0.15, 0.03, 0.54],
                [-0.04, 0.15, -0.05, 0.5],
                [0.05, 0.16, -0.04, 0.52]
              ].map(([px, py, pz, s], idx) => (
                <mesh
                  key={idx}
                  position={[px, py, pz]}
                  scale={[s, s, s]}
                  geometry={SHARED_UNIT_SPHERE_GEO}
                  material={getMatteMaterial('#fde047')}
                  castShadow={false}
                  receiveShadow={false}
                />
              ))}
            </group>
          )}

          {/* 3. Cape */}
          {backBling === 'cape' && (
            <group position={[0, 0.22, -0.22]}>
              {/* Shoulder Clasps */}
              {[-0.13, 0.13].map((xPos, idx) => (
                <mesh
                  key={idx}
                  position={[xPos, 0.02, 0.03]}
                  scale={[0.35, 0.25, 0.35]}
                  geometry={SHARED_UNIT_SPHERE_GEO}
                  material={getMatteMaterial(accentColor)}
                  castShadow={false}
                  receiveShadow={false}
                />
              ))}
              {/* Flowing Rounded Cloth Cape */}
              <mesh
                position={[0, -0.28, -0.04]}
                rotation={[0.16, 0, 0]}
                scale={[0.42, 0.58, 0.045]}
                geometry={SHARED_ROUNDED_BOX_GEO}
                material={getMatteMaterial(outfitColor)}
                castShadow={false}
                receiveShadow={false}
              />
            </group>
          )}

          {/* 4. Guitar Case */}
          {backBling === 'guitar_case' && (
            <group position={[0, 0.08, -0.25]} rotation={[0, 0, -0.42]}>
              {/* Lower Bout */}
              <mesh
                position={[0, -0.12, 0]}
                scale={[0.28, 0.28, 0.11]}
                geometry={SHARED_ROUNDED_BOX_GEO}
                material={getMatteMaterial('#1e293b')}
                castShadow={false}
                receiveShadow={false}
              />
              {/* Upper Bout */}
              <mesh
                position={[0, 0.04, 0]}
                scale={[0.21, 0.2, 0.1]}
                geometry={SHARED_ROUNDED_BOX_GEO}
                material={getMatteMaterial('#1e293b')}
                castShadow={false}
                receiveShadow={false}
              />
              {/* Guitar Neck Case */}
              <mesh
                position={[0, 0.28, 0]}
                scale={[0.08, 0.36, 0.08]}
                geometry={SHARED_ROUNDED_BOX_GEO}
                material={getMatteMaterial('#1e293b')}
                castShadow={false}
                receiveShadow={false}
              />
              {/* Accent Trim Sticker */}
              <mesh
                position={[0, -0.12, -0.058]}
                scale={[0.14, 0.04, 0.02]}
                geometry={SHARED_ROUNDED_BOX_GEO}
                material={getMatteMaterial(accentColor)}
                castShadow={false}
                receiveShadow={false}
              />
            </group>
          )}

          {/* 5. Angel / Cyber Wings */}
          {backBling === 'angel_cyber_wings' && (
            <group position={[0, 0.08, -0.23]}>
              {[-1, 1].map((side) => (
                <group
                  key={side}
                  position={[side * 0.09, 0, 0]}
                  rotation={[0, -side * 0.22, side * 0.28]}
                >
                  <mesh
                    position={[side * 0.22, 0.12, 0]}
                    rotation={[0, 0, -side * 1.15]}
                    scale={[0.42, 1.15, 0.32]}
                    geometry={SHARED_SOFT_PILL_GEO}
                    material={getMatteMaterial(accentColor, 0.4, 0.2)}
                    castShadow={false}
                    receiveShadow={false}
                  />
                  <mesh
                    position={[side * 0.19, 0.0, 0]}
                    rotation={[0, 0, -side * 1.3]}
                    scale={[0.36, 0.95, 0.28]}
                    geometry={SHARED_SOFT_PILL_GEO}
                    material={getMatteMaterial(outfitColor, 0.5, 0.15)}
                    castShadow={false}
                    receiveShadow={false}
                  />
                  <mesh
                    position={[side * 0.14, -0.11, 0]}
                    rotation={[0, 0, -side * 1.45]}
                    scale={[0.3, 0.72, 0.25]}
                    geometry={SHARED_SOFT_PILL_GEO}
                    material={getMatteMaterial(accentColor, 0.4, 0.2)}
                    castShadow={false}
                    receiveShadow={false}
                  />
                </group>
              ))}
            </group>
          )}
        </group>
      )}

          {/* ================================================================= */}
          {/* HIERARCHICAL HEAD PIVOT GROUP (Neck Joint at local Y = 0.57)      */}
          {/* Hidden in 1st-person local camera mode (!isFirstPersonLocal)      */}
          {/* ================================================================= */}
          <group ref={headRef} position={[0, 0.57, 0]} visible={!isFirstPersonLocal}>
            {/* 6 Preset Head Models */}
            {isPreset && (
              <group>
                {presetId === 'blocky_builder' && (
                  <group>
                    <mesh
                      geometry={SHARED_VOXEL_HEAD_GEO}
                      material={getMatteMaterial('#c68958')}
                      castShadow={false}
                      receiveShadow={false}
                    />
                    <mesh
                      position={[0, 0.12, 0]}
                      scale={[1.02, 0.46, 1.02]}
                      geometry={SHARED_VOXEL_HEAD_GEO}
                      material={getMatteMaterial('#3e2723')}
                      castShadow={false}
                      receiveShadow={false}
                    />
                    {[-0.09, 0.09].map((eyeX, idx) => (
                      <group key={idx} position={[eyeX, 0.02, 0.212]}>
                        <mesh
                          scale={[0.07, 0.045, 0.01]}
                          geometry={SHARED_VOXEL_HEAD_GEO}
                          material={getMatteMaterial('#5b3c8f')}
                          castShadow={false}
                          receiveShadow={false}
                        />
                        <mesh
                          position={[idx === 0 ? -0.05 : 0.05, 0, 0]}
                          scale={[0.035, 0.045, 0.01]}
                          geometry={SHARED_VOXEL_HEAD_GEO}
                          material={getBasicMaterial('#ffffff')}
                          castShadow={false}
                          receiveShadow={false}
                        />
                      </group>
                    ))}
                    <mesh
                      position={[0, -0.04, 0.213]}
                      scale={[0.07, 0.06, 0.01]}
                      geometry={SHARED_VOXEL_HEAD_GEO}
                      material={getMatteMaterial('#a0673d')}
                      castShadow={false}
                      receiveShadow={false}
                    />
                    <mesh
                      position={[0, -0.11, 0.212]}
                      scale={[0.2, 0.045, 0.01]}
                      geometry={SHARED_VOXEL_HEAD_GEO}
                      material={getMatteMaterial('#4e342e')}
                      castShadow={false}
                      receiveShadow={false}
                    />
                  </group>
                )}
                {presetId === 'blocky_explorer' && (
                  <group>
                    <mesh
                      geometry={SHARED_VOXEL_HEAD_GEO}
                      material={getMatteMaterial('#e5a676')}
                      castShadow={false}
                      receiveShadow={false}
                    />
                    <mesh
                      position={[0, 0.12, 0]}
                      scale={[1.02, 0.46, 1.02]}
                      geometry={SHARED_VOXEL_HEAD_GEO}
                      material={getMatteMaterial('#d97736')}
                      castShadow={false}
                      receiveShadow={false}
                    />
                    <mesh
                      position={[-0.22, -0.16, 0.02]}
                      scale={[0.1, 0.48, 0.14]}
                      geometry={SHARED_VOXEL_HEAD_GEO}
                      material={getMatteMaterial('#d97736')}
                      castShadow={false}
                      receiveShadow={false}
                    />
                    {[-0.09, 0.09].map((eyeX, idx) => (
                      <group key={idx} position={[eyeX, 0.02, 0.212]}>
                        <mesh
                          scale={[0.065, 0.045, 0.01]}
                          geometry={SHARED_VOXEL_HEAD_GEO}
                          material={getMatteMaterial('#16a34a')}
                          castShadow={false}
                          receiveShadow={false}
                        />
                        <mesh
                          position={[idx === 0 ? -0.05 : 0.05, 0, 0]}
                          scale={[0.035, 0.045, 0.01]}
                          geometry={SHARED_VOXEL_HEAD_GEO}
                          material={getBasicMaterial('#ffffff')}
                          castShadow={false}
                          receiveShadow={false}
                        />
                      </group>
                    ))}
                    <mesh
                      position={[0, -0.09, 0.212]}
                      scale={[0.09, 0.025, 0.01]}
                      geometry={SHARED_VOXEL_HEAD_GEO}
                      material={getMatteMaterial('#d97777')}
                      castShadow={false}
                      receiveShadow={false}
                    />
                  </group>
                )}
                {presetId === 'brick_classic' && (
                  <group>
                    <mesh
                      geometry={SHARED_BRICK_HEAD_GEO}
                      material={getMatteMaterial('#ffeb3b')}
                      castShadow={false}
                      receiveShadow={false}
                    />
                    <mesh
                      position={[0, 0.21, 0]}
                      geometry={SHARED_BRICK_STUD_GEO}
                      material={getMatteMaterial('#ffeb3b')}
                      castShadow={false}
                      receiveShadow={false}
                    />
                    {[-0.07, 0.07].map((eyeX, idx) => (
                      <mesh
                        key={idx}
                        position={[eyeX, 0.04, 0.185]}
                        scale={[0.032, 0.032, 0.02]}
                        geometry={SHARED_UNIT_SPHERE_GEO}
                        material={getBasicMaterial('#18181b')}
                        castShadow={false}
                        receiveShadow={false}
                      />
                    ))}
                    <mesh
                      position={[0, -0.06, 0.182]}
                      rotation={[0, 0, Math.PI]}
                      scale={[0.08, 0.04, 0.02]}
                      geometry={SHARED_HALF_TORUS_GEO}
                      material={getBasicMaterial('#18181b')}
                      castShadow={false}
                      receiveShadow={false}
                    />
                  </group>
                )}
                {presetId === 'cyber_runner' && (
                  <group>
                    <mesh
                      scale={[0.92, 0.95, 0.92]}
                      geometry={SHARED_HEAD_SQUIRCLE_GEO}
                      material={getMatteMaterial('#fde6d8')}
                      castShadow={false}
                      receiveShadow={false}
                    />
                    <mesh
                      position={[0, 0.03, 0.06]}
                      scale={[0.85, 0.45, 0.85]}
                      geometry={SHARED_VISOR_ARC_GEO}
                      material={getMatteMaterial('#09090b', 0.1, 0.9)}
                      castShadow={false}
                      receiveShadow={false}
                    />
                    <mesh
                      position={[0, 0.03, 0.23]}
                      scale={[0.26, 0.015, 0.01]}
                      geometry={SHARED_ROUNDED_BOX_GEO}
                      material={getBasicMaterial('#ef4444')}
                      castShadow={false}
                      receiveShadow={false}
                    />
                    <mesh
                      position={[0, 0.04, -0.02]}
                      geometry={SHARED_HAIR_DOME_GEO}
                      material={getMatteMaterial('#09090b')}
                      castShadow={false}
                      receiveShadow={false}
                    />
                    <mesh
                      position={[0, 0.14, -0.21]}
                      rotation={[0.42, 0, 0]}
                      scale={[0.62, 0.92, 0.55]}
                      geometry={SHARED_SOFT_PILL_GEO}
                      material={getMatteMaterial('#09090b')}
                      castShadow={false}
                      receiveShadow={false}
                    />
                  </group>
                )}
                {presetId === 'star_plumber' && (
                  <group>
                    <mesh
                      geometry={SHARED_HEAD_SQUIRCLE_GEO}
                      material={getMatteMaterial('#fed7aa')}
                      castShadow={false}
                      receiveShadow={false}
                    />
                    <group position={[0, 0.09, 0]}>
                      <mesh
                        scale={[1.08, 0.95, 1.08]}
                        geometry={SHARED_CAP_DOME_GEO}
                        material={getMatteMaterial('#dc2626')}
                        castShadow={false}
                        receiveShadow={false}
                      />
                      <mesh
                        position={[0, 0.02, 0.2]}
                        rotation={[0.2, 0, 0]}
                        scale={[0.24, 0.025, 0.14]}
                        geometry={SHARED_ROUNDED_BOX_GEO}
                        material={getMatteMaterial('#dc2626')}
                        castShadow={false}
                        receiveShadow={false}
                      />
                    </group>
                    <mesh
                      position={[0, 0.01, 0.22]}
                      scale={[0.09, 0.075, 0.08]}
                      geometry={SHARED_UNIT_SPHERE_GEO}
                      material={getMatteMaterial('#fed7aa')}
                      castShadow={false}
                      receiveShadow={false}
                    />
                    <mesh
                      position={[0, -0.05, 0.22]}
                      geometry={SHARED_MUSTACHE_GEO}
                      material={getMatteMaterial('#1e293b')}
                      castShadow={false}
                      receiveShadow={false}
                    />
                    {[-0.08, 0.08].map((eyeX, idx) => (
                      <mesh
                        key={idx}
                        position={[eyeX, 0.07, 0.215]}
                        scale={[0.028, 0.045, 0.02]}
                        geometry={SHARED_UNIT_SPHERE_GEO}
                        material={getBasicMaterial('#2563eb')}
                        castShadow={false}
                        receiveShadow={false}
                      />
                    ))}
                  </group>
                )}
                {presetId === 'tomb_adventurer' && (
                  <group>
                    <mesh
                      scale={[0.92, 0.95, 0.92]}
                      geometry={SHARED_HEAD_SQUIRCLE_GEO}
                      material={getMatteMaterial('#fcd34d')}
                      castShadow={false}
                      receiveShadow={false}
                    />
                    {[-0.08, 0.08].map((eyeX, idx) => (
                      <group key={idx} position={[eyeX, 0.025, 0.214]}>
                        <mesh
                          geometry={SHARED_EYE_PUPIL_GEO}
                          material={getMatteMaterial('#0f172a')}
                          castShadow={false}
                          receiveShadow={false}
                        />
                        <mesh
                          position={[0.008, 0.014, 0.018]}
                          geometry={SHARED_EYE_SHINE_GEO}
                          material={getBasicMaterial('#ffffff')}
                          castShadow={false}
                          receiveShadow={false}
                        />
                        <mesh
                          position={[idx === 0 ? -0.016 : 0.016, 0.024, 0.016]}
                          rotation={[0, 0, idx === 0 ? -0.65 : 0.65]}
                          geometry={SHARED_EYELASH_GEO}
                          material={getBasicMaterial('#0f172a')}
                          castShadow={false}
                          receiveShadow={false}
                        />
                      </group>
                    ))}
                    <mesh
                      position={[0, 0.04, -0.02]}
                      geometry={SHARED_HAIR_DOME_GEO}
                      material={getMatteMaterial('#5c3a21')}
                      castShadow={false}
                      receiveShadow={false}
                    />
                    <mesh
                      position={[0, -0.18, -0.22]}
                      scale={[0.09, 0.55, 0.09]}
                      geometry={SHARED_SOFT_PILL_GEO}
                      material={getMatteMaterial('#5c3a21')}
                      castShadow={false}
                      receiveShadow={false}
                    />
                  </group>
                )}
              </group>
            )}

            {/* Custom Avatar Head (Male & Female Chibi) */}
            {!isPreset && (
              <group>
                {/* Smooth Rounded-Squircle Chibi Head */}
                <mesh
                  geometry={SHARED_HEAD_SQUIRCLE_GEO}
                  material={getMatteMaterial(skinColor)}
                  castShadow={false}
                  receiveShadow={false}
                />

            {/* Cute Rounded Ears */}
            {[-0.225, 0.225].map((earX, idx) => (
              <mesh
                key={idx}
                position={[earX, -0.01, 0]}
                scale={[0.65, 1.0, 0.75]}
                geometry={SHARED_EAR_SPHERE_GEO}
                material={getMatteMaterial(skinColor)}
                castShadow={false}
                receiveShadow={false}
              />
            ))}

            {/* Expressive Stylized Eyes (Clean Dark Pupils + Specular Eye-Shine Dots) */}
            <group position={[0, 0.025, 0.214]}>
              {[-0.082, 0.082].map((eyeX, idx) => (
                <group key={idx} position={[eyeX, 0, 0]}>
                  {/* Dark Glossy Pupil */}
                  <mesh
                    geometry={SHARED_EYE_PUPIL_GEO}
                    material={getMatteMaterial('#0f172a', 0.2, 0.1)}
                    castShadow={false}
                    receiveShadow={false}
                  />
                  {/* Primary White Specular Eye-Shine Dot */}
                  <mesh
                    position={[0.008, 0.014, 0.018]}
                    geometry={SHARED_EYE_SHINE_GEO}
                    material={getBasicMaterial('#ffffff')}
                    castShadow={false}
                    receiveShadow={false}
                  />
                  {/* Secondary Tiny Catchlight Dot */}
                  <mesh
                    position={[-0.007, -0.01, 0.017]}
                    scale={[0.55, 0.55, 0.55]}
                    geometry={SHARED_EYE_SHINE_GEO}
                    material={getBasicMaterial('#ffffff')}
                    castShadow={false}
                    receiveShadow={false}
                  />
                  {/* Subtle Eyelashes for Female Silhouette */}
                  {isFemale && (
                    <mesh
                      position={[idx === 0 ? -0.016 : 0.016, 0.024, 0.016]}
                      rotation={[0, 0, idx === 0 ? -0.65 : 0.65]}
                      geometry={SHARED_EYELASH_GEO}
                      material={getBasicMaterial('#0f172a')}
                      castShadow={false}
                      receiveShadow={false}
                    />
                  )}
                  {/* Subtle Expressive Eyebrow */}
                  <mesh
                    position={[0, 0.058, -0.004]}
                    rotation={[0, 0, idx === 0 ? 1.48 : -1.48]}
                    geometry={SHARED_EYEBROW_GEO}
                    material={getMatteMaterial(hairColor)}
                    castShadow={false}
                    receiveShadow={false}
                  />
                </group>
              ))}

              {/* Soft Rosy Cheek Blush */}
              {[-0.125, 0.125].map((blushX, idx) => (
                <mesh
                  key={idx}
                  position={[blushX, -0.042, -0.006]}
                  scale={[1.15, 0.65, 0.35]}
                  geometry={SHARED_BLUSH_GEO}
                  material={getMatteMaterial('#fb7185', 0.85, 0.0)}
                  castShadow={false}
                  receiveShadow={false}
                />
              ))}
            </group>

            {/* Voice-Reactive Mouth & Jaw */}
            <group ref={jawRef} position={[0, -0.08, 0.212]}>
              <mesh
                geometry={SHARED_MOUTH_CAPSULE_GEO}
                material={getMatteMaterial('#881337')}
                castShadow={false}
                receiveShadow={false}
              />
              <mesh
                position={[0, 0.008, 0.006]}
                geometry={SHARED_TEETH_GEO}
                material={getBasicMaterial('#ffffff')}
                castShadow={false}
                receiveShadow={false}
              />
            </group>

            {/* =============================================================== */}
            {/* 6 PROCEDURAL ROUNDED HAIR STYLES                                */}
            {/* =============================================================== */}

            {/* 1. Textured Quiff */}
            {hairStyle === 'textured_quiff' && (
              <group>
                {!hatCoversTopHair && (
                  <>
                    <mesh
                      position={[0, 0.03, -0.01]}
                      geometry={SHARED_HAIR_DOME_GEO}
                      material={getMatteMaterial(hairColor)}
                      castShadow={false}
                      receiveShadow={false}
                    />
                    {/* Swept Front Quiff Puff */}
                    <mesh
                      position={[0, 0.21, 0.14]}
                      rotation={[0.25, 0, 1.45]}
                      scale={[0.85, 0.95, 0.75]}
                      geometry={SHARED_SOFT_PILL_GEO}
                      material={getMatteMaterial(hairColor)}
                      castShadow={false}
                      receiveShadow={false}
                    />
                    <mesh
                      position={[0.06, 0.23, 0.11]}
                      rotation={[0.15, 0.2, 1.25]}
                      scale={[0.65, 0.75, 0.65]}
                      geometry={SHARED_SOFT_PILL_GEO}
                      material={getMatteMaterial(hairColor)}
                      castShadow={false}
                      receiveShadow={false}
                    />
                  </>
                )}
                {/* Sideburns */}
                {[-0.215, 0.215].map((sx, idx) => (
                  <mesh
                    key={idx}
                    position={[sx, 0.04, 0.05]}
                    scale={[0.32, 0.48, 0.45]}
                    geometry={SHARED_SOFT_PILL_GEO}
                    material={getMatteMaterial(hairColor)}
                    castShadow={false}
                    receiveShadow={false}
                  />
                ))}
              </group>
            )}

            {/* 2. Soft Bob */}
            {hairStyle === 'soft_bob' && (
              <group>
                {!hatCoversTopHair && (
                  <mesh
                    position={[0, 0.035, -0.01]}
                    geometry={SHARED_HAIR_DOME_GEO}
                    material={getMatteMaterial(hairColor)}
                    castShadow={false}
                    receiveShadow={false}
                  />
                )}
                {/* Rounded Fringe Across Forehead */}
                <mesh
                  position={[0, 0.16, 0.175]}
                  rotation={[0, 0, Math.PI / 2]}
                  scale={[0.58, 0.95, 0.55]}
                  geometry={SHARED_SOFT_PILL_GEO}
                  material={getMatteMaterial(hairColor)}
                  castShadow={false}
                  receiveShadow={false}
                />
                {/* Curved Side Locks Framing Cheeks */}
                {[-0.21, 0.21].map((bx, idx) => (
                  <mesh
                    key={idx}
                    position={[bx, -0.02, 0.02]}
                    rotation={[0.08, 0, idx === 0 ? 0.12 : -0.12]}
                    scale={[0.55, 0.92, 0.85]}
                    geometry={SHARED_SOFT_PILL_GEO}
                    material={getMatteMaterial(hairColor)}
                    castShadow={false}
                    receiveShadow={false}
                  />
                ))}
                {/* Back Bob Curtain */}
                <mesh
                  position={[0, -0.03, -0.185]}
                  scale={[0.42, 0.28, 0.11]}
                  geometry={SHARED_ROUNDED_BOX_GEO}
                  material={getMatteMaterial(hairColor)}
                  castShadow={false}
                  receiveShadow={false}
                />
              </group>
            )}

            {/* 3. Long Ponytail */}
            {hairStyle === 'long_ponytail' && (
              <group>
                {!hatCoversTopHair && (
                  <mesh
                    position={[0, 0.035, -0.01]}
                    geometry={SHARED_HAIR_DOME_GEO}
                    material={getMatteMaterial(hairColor)}
                    castShadow={false}
                    receiveShadow={false}
                  />
                )}
                {/* Side Swept Bangs */}
                {[-0.14, 0.14].map((bx, idx) => (
                  <mesh
                    key={idx}
                    position={[bx, 0.14, 0.17]}
                    rotation={[0, 0, idx === 0 ? 0.85 : -0.85]}
                    scale={[0.42, 0.55, 0.42]}
                    geometry={SHARED_SOFT_PILL_GEO}
                    material={getMatteMaterial(hairColor)}
                    castShadow={false}
                    receiveShadow={false}
                  />
                ))}
                {/* Scrunchie Ring + Flowing Ponytail at Back */}
                <group position={[0, 0.06, -0.23]}>
                  <mesh
                    rotation={[0.35, 0, 0]}
                    scale={[0.28, 0.28, 0.35]}
                    geometry={SHARED_RING_TORUS_GEO}
                    material={getMatteMaterial(accentColor)}
                    castShadow={false}
                    receiveShadow={false}
                  />
                  <mesh
                    position={[0, -0.14, -0.06]}
                    rotation={[0.32, 0, 0]}
                    scale={[0.72, 0.95, 0.68]}
                    geometry={SHARED_SOFT_PILL_GEO}
                    material={getMatteMaterial(hairColor)}
                    castShadow={false}
                    receiveShadow={false}
                  />
                </group>
              </group>
            )}

            {/* 4. Curly Afro Puff */}
            {hairStyle === 'curly_afro_puff' && (
              <group>
                {[
                  [0, 0.22, 0.0, 1.45],
                  [-0.15, 0.18, 0.02, 1.15],
                  [0.15, 0.18, 0.02, 1.15],
                  [0, 0.18, 0.13, 1.05],
                  [0, 0.16, -0.14, 1.25],
                  [-0.18, 0.07, -0.04, 1.05],
                  [0.18, 0.07, -0.04, 1.05]
                ].map(([cx, cy, cz, cs], idx) => (
                  <mesh
                    key={idx}
                    position={[cx, cy, cz]}
                    scale={[cs, cs, cs]}
                    geometry={SHARED_UNIT_SPHERE_GEO}
                    material={getMatteMaterial(hairColor, 0.9, 0.02)}
                    castShadow={false}
                    receiveShadow={false}
                  />
                ))}
              </group>
            )}

            {/* 5. Messy Fringe */}
            {hairStyle === 'messy_fringe' && (
              <group>
                {!hatCoversTopHair && (
                  <mesh
                    position={[0, 0.035, -0.01]}
                    geometry={SHARED_HAIR_DOME_GEO}
                    material={getMatteMaterial(hairColor)}
                    castShadow={false}
                    receiveShadow={false}
                  />
                )}
                {/* Overlapping Rounded Fringe Locks */}
                {[
                  [-0.11, 0.16, 0.175, 0.45],
                  [-0.02, 0.15, 0.19, 0.25],
                  [0.09, 0.16, 0.178, -0.35],
                  [0, 0.23, 0.06, 1.35]
                ].map(([fx, fy, fz, rotZ], idx) => (
                  <mesh
                    key={idx}
                    position={[fx, fy, fz]}
                    rotation={[0.2, 0, rotZ]}
                    scale={[0.45, 0.55, 0.42]}
                    geometry={SHARED_SOFT_PILL_GEO}
                    material={getMatteMaterial(hairColor)}
                    castShadow={false}
                    receiveShadow={false}
                  />
                ))}
              </group>
            )}

            {/* 6. Wavy Curtains */}
            {hairStyle === 'wavy_curtains' && (
              <group>
                {!hatCoversTopHair && (
                  <mesh
                    position={[0, 0.035, -0.01]}
                    geometry={SHARED_HAIR_DOME_GEO}
                    material={getMatteMaterial(hairColor)}
                    castShadow={false}
                    receiveShadow={false}
                  />
                )}
                {/* Center Parted Curved Bangs */}
                {[-0.12, 0.12].map((bx, idx) => (
                  <mesh
                    key={idx}
                    position={[bx, 0.12, 0.17]}
                    rotation={[0.1, 0, idx === 0 ? 0.35 : -0.35]}
                    scale={[0.48, 0.65, 0.45]}
                    geometry={SHARED_SOFT_PILL_GEO}
                    material={getMatteMaterial(hairColor)}
                    castShadow={false}
                    receiveShadow={false}
                  />
                ))}
                {/* Cascading Side Waves Framing Face */}
                {[-0.22, 0.22].map((wx, idx) => (
                  <group key={idx} position={[wx, -0.04, 0.02]}>
                    <mesh
                      position={[0, 0.06, 0]}
                      rotation={[0.08, 0, idx === 0 ? 0.15 : -0.15]}
                      scale={[0.52, 0.72, 0.68]}
                      geometry={SHARED_SOFT_PILL_GEO}
                      material={getMatteMaterial(hairColor)}
                      castShadow={false}
                      receiveShadow={false}
                    />
                    <mesh
                      position={[0, -0.12, -0.02]}
                      rotation={[-0.05, 0, idx === 0 ? -0.12 : 0.12]}
                      scale={[0.48, 0.68, 0.62]}
                      geometry={SHARED_SOFT_PILL_GEO}
                      material={getMatteMaterial(hairColor)}
                      castShadow={false}
                      receiveShadow={false}
                    />
                  </group>
                ))}
                {/* Flowing Back Locks */}
                <mesh
                  position={[0, -0.06, -0.19]}
                  scale={[0.44, 0.38, 0.12]}
                  geometry={SHARED_ROUNDED_BOX_GEO}
                  material={getMatteMaterial(hairColor)}
                  castShadow={false}
                  receiveShadow={false}
                />
              </group>
            )}

            {/* 7. Space Buns */}
            {hairStyle === 'space_buns' && (
              <group>
                {!hatCoversTopHair && (
                  <mesh
                    position={[0, 0.035, -0.01]}
                    geometry={SHARED_HAIR_DOME_GEO}
                    material={getMatteMaterial(hairColor)}
                    castShadow={false}
                    receiveShadow={false}
                  />
                )}
                {/* Cute Space Buns on Left and Right Top */}
                {[-0.18, 0.18].map((bunX, idx) => (
                  <group key={idx} position={[bunX, 0.24, -0.02]}>
                    <mesh
                      rotation={[Math.PI / 2, 0, 0]}
                      scale={[0.3, 0.3, 0.35]}
                      geometry={SHARED_RING_TORUS_GEO}
                      material={getMatteMaterial(accentColor)}
                      castShadow={false}
                      receiveShadow={false}
                    />
                    <mesh
                      position={[0, 0.06, 0]}
                      scale={[1.1, 1.0, 1.1]}
                      geometry={SHARED_UNIT_SPHERE_GEO}
                      material={getMatteMaterial(hairColor)}
                      castShadow={false}
                      receiveShadow={false}
                    />
                  </group>
                ))}
                {/* Soft Front Wisps */}
                {[-0.15, 0.15].map((wx, idx) => (
                  <mesh
                    key={idx}
                    position={[wx, 0.02, 0.14]}
                    rotation={[0.1, 0, idx === 0 ? 0.2 : -0.2]}
                    scale={[0.22, 0.52, 0.22]}
                    geometry={SHARED_SOFT_PILL_GEO}
                    material={getMatteMaterial(hairColor)}
                    castShadow={false}
                    receiveShadow={false}
                  />
                ))}
              </group>
            )}

            {/* =============================================================== */}
            {/* 5 EYEWEAR OPTIONS (Worn directly over the eyes)                 */}
            {/* =============================================================== */}

            {/* 1. Retro Red/Cyan 3D Glasses */}
            {eyewear === 'retro_3d_glasses' && (
              <group position={[0, 0.03, 0.222]}>
                <mesh
                  scale={[0.37, 0.105, 0.032]}
                  geometry={SHARED_ROUNDED_BOX_GEO}
                  material={getMatteMaterial('#f8fafc')}
                  castShadow={false}
                  receiveShadow={false}
                />
                <mesh
                  position={[-0.088, 0, 0.014]}
                  scale={[0.115, 0.068, 0.015]}
                  geometry={SHARED_ROUNDED_BOX_GEO}
                  material={getBasicMaterial('#ef4444')}
                  castShadow={false}
                  receiveShadow={false}
                />
                <mesh
                  position={[0.088, 0, 0.014]}
                  scale={[0.115, 0.068, 0.015]}
                  geometry={SHARED_ROUNDED_BOX_GEO}
                  material={getBasicMaterial('#06b6d4')}
                  castShadow={false}
                  receiveShadow={false}
                />
              </group>
            )}

            {/* 2. Classic Wayfarer Sunglasses */}
            {eyewear === 'wayfarer_sunglasses' && (
              <group position={[0, 0.03, 0.222]}>
                {[-0.088, 0.088].map((wx, idx) => (
                  <group key={idx} position={[wx, 0, 0]}>
                    <mesh
                      scale={[0.145, 0.098, 0.032]}
                      geometry={SHARED_ROUNDED_BOX_GEO}
                      material={getMatteMaterial('#09090b', 0.35, 0.2)}
                      castShadow={false}
                      receiveShadow={false}
                    />
                    <mesh
                      position={[0, 0, 0.012]}
                      scale={[0.112, 0.068, 0.015]}
                      geometry={SHARED_ROUNDED_BOX_GEO}
                      material={getMatteMaterial('#1e293b', 0.15, 0.6)}
                      castShadow={false}
                      receiveShadow={false}
                    />
                  </group>
                ))}
                {/* Nose Bridge */}
                <mesh
                  position={[0, 0.025, 0]}
                  scale={[0.06, 0.022, 0.028]}
                  geometry={SHARED_ROUNDED_BOX_GEO}
                  material={getMatteMaterial('#09090b', 0.35, 0.2)}
                  castShadow={false}
                  receiveShadow={false}
                />
              </group>
            )}

            {/* 3. Round Wire Glasses */}
            {eyewear === 'round_wire_glasses' && (
              <group position={[0, 0.028, 0.224]}>
                {[-0.085, 0.085].map((rx, idx) => (
                  <mesh
                    key={idx}
                    position={[rx, 0, 0]}
                    geometry={SHARED_WIRE_RIM_GEO}
                    material={getMatteMaterial('#fbbf24', 0.3, 0.8)}
                    castShadow={false}
                    receiveShadow={false}
                  />
                ))}
                <mesh
                  position={[0, 0.01, 0]}
                  scale={[0.05, 0.012, 0.012]}
                  geometry={SHARED_ROUNDED_BOX_GEO}
                  material={getMatteMaterial('#fbbf24', 0.3, 0.8)}
                  castShadow={false}
                  receiveShadow={false}
                />
              </group>
            )}

            {/* 4. Cyber Visor */}
            {eyewear === 'cyber_visor' && (
              <group position={[0, 0.032, 0]}>
                <mesh
                  geometry={SHARED_VISOR_ARC_GEO}
                  material={getBasicMaterial(accentColor)}
                  castShadow={false}
                  receiveShadow={false}
                />
                {[-0.22, 0.22].map((vx, idx) => (
                  <mesh
                    key={idx}
                    position={[vx, 0, 0.08]}
                    scale={[0.04, 0.075, 0.075]}
                    geometry={SHARED_ROUNDED_BOX_GEO}
                    material={getMatteMaterial('#0f172a')}
                    castShadow={false}
                    receiveShadow={false}
                  />
                ))}
              </group>
            )}

            {/* =============================================================== */}
            {/* 6 HEADWEAR OPTIONS (Shared Rounded Geometries)                  */}
            {/* =============================================================== */}

            {/* 1. Baseball Cap */}
            {headwear === 'baseball_cap' && (
              <group position={[0, 0.05, 0]}>
                <mesh
                  geometry={SHARED_CAP_DOME_GEO}
                  material={getMatteMaterial(outfitColor)}
                  castShadow={false}
                  receiveShadow={false}
                />
                {/* Curved Front Visor Bill */}
                <mesh
                  position={[0, 0.04, 0.23]}
                  rotation={[0.14, 0, 0]}
                  scale={[0.32, 0.032, 0.2]}
                  geometry={SHARED_ROUNDED_BOX_GEO}
                  material={getMatteMaterial(accentColor)}
                  castShadow={false}
                  receiveShadow={false}
                />
                {/* Top Cap Button */}
                <mesh
                  position={[0, 0.238, 0]}
                  scale={[0.24, 0.14, 0.24]}
                  geometry={SHARED_UNIT_SPHERE_GEO}
                  material={getMatteMaterial(accentColor)}
                  castShadow={false}
                  receiveShadow={false}
                />
              </group>
            )}

            {/* 2. Cozy Beanie */}
            {headwear === 'cozy_beanie' && (
              <group position={[0, 0.07, 0]}>
                <mesh
                  geometry={SHARED_CAP_DOME_GEO}
                  material={getMatteMaterial(outfitColor, 0.9, 0.05)}
                  castShadow={false}
                  receiveShadow={false}
                />
                {/* Folded Ribbed Beanie Cuff */}
                <mesh
                  position={[0, 0.04, 0]}
                  rotation={[Math.PI / 2, 0, 0]}
                  scale={[1.05, 1.05, 1.15]}
                  geometry={SHARED_RING_TORUS_GEO}
                  material={getMatteMaterial(accentColor, 0.9, 0.05)}
                  castShadow={false}
                  receiveShadow={false}
                />
                {/* Fluffy Pom-Pom on Top */}
                <mesh
                  position={[0, 0.26, -0.02]}
                  scale={[0.68, 0.68, 0.68]}
                  geometry={SHARED_UNIT_SPHERE_GEO}
                  material={getMatteMaterial(accentColor, 0.95, 0.0)}
                  castShadow={false}
                  receiveShadow={false}
                />
              </group>
            )}

            {/* 3. Cinema 3D Glasses (Resting on Forehead) */}
            {headwear === 'forehead_3d_glasses' && (
              <group position={[0, 0.165, 0.195]} rotation={[-0.38, 0, 0]}>
                <mesh
                  scale={[0.36, 0.095, 0.032]}
                  geometry={SHARED_ROUNDED_BOX_GEO}
                  material={getMatteMaterial('#f8fafc')}
                  castShadow={false}
                  receiveShadow={false}
                />
                <mesh
                  position={[-0.085, 0, 0.014]}
                  scale={[0.11, 0.062, 0.015]}
                  geometry={SHARED_ROUNDED_BOX_GEO}
                  material={getBasicMaterial('#ef4444')}
                  castShadow={false}
                  receiveShadow={false}
                />
                <mesh
                  position={[0.085, 0, 0.014]}
                  scale={[0.11, 0.062, 0.015]}
                  geometry={SHARED_ROUNDED_BOX_GEO}
                  material={getBasicMaterial('#06b6d4')}
                  castShadow={false}
                  receiveShadow={false}
                />
              </group>
            )}

            {/* 4. Headphones (Over Ears) */}
            {headwear === 'headphones' && (
              <group position={[0, 0.01, 0]}>
                <mesh
                  geometry={SHARED_HEADPHONE_BAND_GEO}
                  material={getMatteMaterial('#18181b', 0.5, 0.3)}
                  castShadow={false}
                  receiveShadow={false}
                />
                {[-0.242, 0.242].map((hx, idx) => (
                  <group key={idx} position={[hx, -0.01, 0]}>
                    <mesh
                      rotation={[0, 0, Math.PI / 2]}
                      scale={[0.085, 0.055, 0.095]}
                      geometry={SHARED_UNIT_CYLINDER_GEO}
                      material={getMatteMaterial('#18181b', 0.5, 0.2)}
                      castShadow={false}
                      receiveShadow={false}
                    />
                    <mesh
                      position={[idx === 0 ? -0.028 : 0.028, 0, 0]}
                      rotation={[0, Math.PI / 2, 0]}
                      scale={[0.32, 0.32, 0.32]}
                      geometry={SHARED_RING_TORUS_GEO}
                      material={getMatteMaterial(accentColor)}
                      castShadow={false}
                      receiveShadow={false}
                    />
                  </group>
                ))}
              </group>
            )}

            {/* 5. Crown */}
            {headwear === 'crown' && (
              <group position={[0, 0.245, 0]}>
                <mesh
                  scale={[0.155, 0.075, 0.155]}
                  geometry={SHARED_UNIT_CYLINDER_GEO}
                  material={getMatteMaterial('#fbbf24', 0.35, 0.65)}
                  castShadow={false}
                  receiveShadow={false}
                />
                {[0, 1, 2, 3, 4, 5].map((ptIdx) => {
                  const angle = (ptIdx / 6) * Math.PI * 2;
                  return (
                    <mesh
                      key={ptIdx}
                      position={[
                        Math.cos(angle) * 0.135,
                        0.065,
                        Math.sin(angle) * 0.135
                      ]}
                      geometry={SHARED_CONE_POINT_GEO}
                      material={getMatteMaterial('#fbbf24', 0.35, 0.65)}
                      castShadow={false}
                      receiveShadow={false}
                    />
                  );
                })}
              </group>
            )}
              </group>
            )}
          </group>

          {/* ================================================================= */}
          {/* HIERARCHICAL LEFT ARM SHOULDER PIVOT (at [-armX, 0.20, 0])        */}
          {/* ================================================================= */}
          <group ref={leftArmRef} position={[-armX, 0.2, 0]}>
            {/* Preset Arms */}
            {isPreset && (
              <group>
                {presetId === 'blocky_builder' && (
                  <group>
                    <mesh
                      position={[0, -0.19, 0]}
                      geometry={SHARED_VOXEL_ARM_MALE_GEO}
                      material={getMatteMaterial('#c68958')}
                      castShadow={false}
                      receiveShadow={false}
                    />
                    <mesh
                      position={[0, -0.08, 0]}
                      scale={[1.02, 0.45, 1.02]}
                      geometry={SHARED_VOXEL_ARM_MALE_GEO}
                      material={getMatteMaterial('#00a8a8')}
                      castShadow={false}
                      receiveShadow={false}
                    />
                  </group>
                )}
                {presetId === 'blocky_explorer' && (
                  <group>
                    <mesh
                      position={[0, -0.19, 0]}
                      geometry={SHARED_VOXEL_ARM_SLIM_GEO}
                      material={getMatteMaterial('#e5a676')}
                      castShadow={false}
                      receiveShadow={false}
                    />
                    <mesh
                      position={[0, -0.08, 0]}
                      scale={[1.02, 0.45, 1.02]}
                      geometry={SHARED_VOXEL_ARM_SLIM_GEO}
                      material={getMatteMaterial('#5c7339')}
                      castShadow={false}
                      receiveShadow={false}
                    />
                  </group>
                )}
                {presetId === 'brick_classic' && (
                  <mesh
                    position={[0, -0.19, 0]}
                    geometry={SHARED_VOXEL_ARM_MALE_GEO}
                    material={getMatteMaterial('#ffeb3b')}
                    castShadow={false}
                    receiveShadow={false}
                  />
                )}
                {presetId === 'cyber_runner' && (
                  <group>
                    <mesh
                      position={[0, -0.19, 0]}
                      scale={[0.88, 1, 0.88]}
                      geometry={SHARED_ARM_CAPSULE_GEO}
                      material={getMatteMaterial('#111827')}
                      castShadow={false}
                      receiveShadow={false}
                    />
                    <mesh
                      position={[0, -0.38, 0]}
                      scale={[0.9, 0.9, 0.9]}
                      geometry={SHARED_HAND_SPHERE_GEO}
                      material={getMatteMaterial('#18181b')}
                      castShadow={false}
                      receiveShadow={false}
                    />
                  </group>
                )}
                {presetId === 'star_plumber' && (
                  <group>
                    <mesh
                      position={[0, -0.19, 0]}
                      geometry={SHARED_ARM_CAPSULE_GEO}
                      material={getMatteMaterial('#dc2626')}
                      castShadow={false}
                      receiveShadow={false}
                    />
                    <mesh
                      position={[0, -0.38, 0]}
                      scale={[1.08, 1.08, 1.08]}
                      geometry={SHARED_HAND_SPHERE_GEO}
                      material={getMatteMaterial('#ffffff')}
                      castShadow={false}
                      receiveShadow={false}
                    />
                  </group>
                )}
                {presetId === 'tomb_adventurer' && (
                  <group>
                    <mesh
                      position={[0, -0.19, 0]}
                      scale={[0.88, 1, 0.88]}
                      geometry={SHARED_ARM_CAPSULE_GEO}
                      material={getMatteMaterial('#fcd34d')}
                      castShadow={false}
                      receiveShadow={false}
                    />
                    <mesh
                      position={[0, -0.38, 0]}
                      scale={[0.92, 0.92, 0.92]}
                      geometry={SHARED_HAND_SPHERE_GEO}
                      material={getMatteMaterial('#78350f')}
                      castShadow={false}
                      receiveShadow={false}
                    />
                  </group>
                )}
              </group>
            )}

            {/* Custom Left Arm */}
            {!isPreset && (
              <group scale={isFemale ? [0.9, 1, 0.9] : [1, 1, 1]}>
                <mesh
                  position={[0, -0.19, 0.01]}
                  geometry={SHARED_ARM_CAPSULE_GEO}
                  material={getMatteMaterial(sleeveColor)}
                  castShadow={false}
                  receiveShadow={false}
                />
                {(archetype === 'cozy_oversized' || archetype === 'varsity_jacket') && (
                  <mesh
                    position={[0, -0.32, 0.01]}
                    rotation={[Math.PI / 2, 0, 0]}
                    geometry={SHARED_CUFF_TORUS_GEO}
                    material={getMatteMaterial(
                      archetype === 'varsity_jacket' ? outfitColor : accentColor
                    )}
                    castShadow={false}
                    receiveShadow={false}
                  />
                )}
                {/* Cute Spherical Hand + Thumb */}
                <group position={[0, -0.39, 0.02]}>
                  <mesh
                    geometry={SHARED_HAND_SPHERE_GEO}
                    material={getMatteMaterial(skinColor)}
                    castShadow={false}
                    receiveShadow={false}
                  />
                  <mesh
                    position={[0.045, 0.01, 0.03]}
                    geometry={SHARED_THUMB_SPHERE_GEO}
                    material={getMatteMaterial(skinColor)}
                    castShadow={false}
                    receiveShadow={false}
                  />
                </group>
              </group>
            )}

            {showPopcornBucketInHand && (
              <group position={[-0.02, -0.35, 0.2]}>
                <mesh
                  geometry={SHARED_POPCORN_BUCKET_GEO}
                  material={getMatteMaterial('#dc2626')}
                  castShadow={false}
                  receiveShadow={false}
                />
                <group ref={popcornParticlesRef}>
                  {[0, 1, 2].map((pIdx) => (
                    <mesh
                      key={pIdx}
                      position={[0, 0.22, 0]}
                      scale={[0.38, 0.38, 0.38]}
                      geometry={SHARED_UNIT_SPHERE_GEO}
                      material={getBasicMaterial('#fde047')}
                      castShadow={false}
                      receiveShadow={false}
                    />
                  ))}
                </group>
              </group>
            )}
          </group>

          {/* ================================================================= */}
          {/* HIERARCHICAL RIGHT ARM SHOULDER PIVOT (at [armX, 0.20, 0])        */}
          {/* ================================================================= */}
          <group ref={rightArmRef} position={[armX, 0.2, 0]}>
            {/* Preset Right Arm */}
            {isPreset && (
              <group>
                {presetId === 'blocky_builder' && (
                  <group>
                    <mesh
                      position={[0, -0.19, 0]}
                      geometry={SHARED_VOXEL_ARM_MALE_GEO}
                      material={getMatteMaterial('#c68958')}
                      castShadow={false}
                      receiveShadow={false}
                    />
                    <mesh
                      position={[0, -0.08, 0]}
                      scale={[1.02, 0.45, 1.02]}
                      geometry={SHARED_VOXEL_ARM_MALE_GEO}
                      material={getMatteMaterial('#00a8a8')}
                      castShadow={false}
                      receiveShadow={false}
                    />
                  </group>
                )}
                {presetId === 'blocky_explorer' && (
                  <group>
                    <mesh
                      position={[0, -0.19, 0]}
                      geometry={SHARED_VOXEL_ARM_SLIM_GEO}
                      material={getMatteMaterial('#e5a676')}
                      castShadow={false}
                      receiveShadow={false}
                    />
                    <mesh
                      position={[0, -0.08, 0]}
                      scale={[1.02, 0.45, 1.02]}
                      geometry={SHARED_VOXEL_ARM_SLIM_GEO}
                      material={getMatteMaterial('#5c7339')}
                      castShadow={false}
                      receiveShadow={false}
                    />
                  </group>
                )}
                {presetId === 'brick_classic' && (
                  <mesh
                    position={[0, -0.19, 0]}
                    geometry={SHARED_VOXEL_ARM_MALE_GEO}
                    material={getMatteMaterial('#ffeb3b')}
                    castShadow={false}
                    receiveShadow={false}
                  />
                )}
                {presetId === 'cyber_runner' && (
                  <group>
                    <mesh
                      position={[0, -0.19, 0]}
                      scale={[0.88, 1, 0.88]}
                      geometry={SHARED_ARM_CAPSULE_GEO}
                      material={getMatteMaterial('#111827')}
                      castShadow={false}
                      receiveShadow={false}
                    />
                    <mesh
                      position={[0, -0.38, 0]}
                      scale={[0.9, 0.9, 0.9]}
                      geometry={SHARED_HAND_SPHERE_GEO}
                      material={getMatteMaterial('#18181b')}
                      castShadow={false}
                      receiveShadow={false}
                    />
                  </group>
                )}
                {presetId === 'star_plumber' && (
                  <group>
                    <mesh
                      position={[0, -0.19, 0]}
                      geometry={SHARED_ARM_CAPSULE_GEO}
                      material={getMatteMaterial('#dc2626')}
                      castShadow={false}
                      receiveShadow={false}
                    />
                    <mesh
                      position={[0, -0.38, 0]}
                      scale={[1.08, 1.08, 1.08]}
                      geometry={SHARED_HAND_SPHERE_GEO}
                      material={getMatteMaterial('#ffffff')}
                      castShadow={false}
                      receiveShadow={false}
                    />
                  </group>
                )}
                {presetId === 'tomb_adventurer' && (
                  <group>
                    <mesh
                      position={[0, -0.19, 0]}
                      scale={[0.88, 1, 0.88]}
                      geometry={SHARED_ARM_CAPSULE_GEO}
                      material={getMatteMaterial('#fcd34d')}
                      castShadow={false}
                      receiveShadow={false}
                    />
                    <mesh
                      position={[0, -0.38, 0]}
                      scale={[0.92, 0.92, 0.92]}
                      geometry={SHARED_HAND_SPHERE_GEO}
                      material={getMatteMaterial('#78350f')}
                      castShadow={false}
                      receiveShadow={false}
                    />
                  </group>
                )}
              </group>
            )}

            {/* Custom Right Arm */}
            {!isPreset && (
              <group scale={isFemale ? [0.9, 1, 0.9] : [1, 1, 1]}>
                <mesh
                  position={[0, -0.19, 0]}
                  geometry={SHARED_ARM_CAPSULE_GEO}
                  material={getMatteMaterial(sleeveColor)}
                  castShadow={false}
                  receiveShadow={false}
                />
                {(archetype === 'cozy_oversized' || archetype === 'varsity_jacket') && (
                  <mesh
                    position={[0, -0.32, 0]}
                    rotation={[Math.PI / 2, 0, 0]}
                    geometry={SHARED_CUFF_TORUS_GEO}
                    material={getMatteMaterial(
                      archetype === 'varsity_jacket' ? outfitColor : accentColor
                    )}
                    castShadow={false}
                    receiveShadow={false}
                  />
                )}
                {/* Cute Spherical Hand + Thumb */}
                <group position={[0, -0.39, 0]}>
                  <mesh
                    geometry={SHARED_HAND_SPHERE_GEO}
                    material={getMatteMaterial(skinColor)}
                    castShadow={false}
                    receiveShadow={false}
                  />
                  <mesh
                    position={[-0.045, 0.01, 0.03]}
                    geometry={SHARED_THUMB_SPHERE_GEO}
                    material={getMatteMaterial(skinColor)}
                    castShadow={false}
                    receiveShadow={false}
                  />
                </group>
              </group>
            )}
          </group>
        </group>

        {/* =================================================================== */}
        {/* HIERARCHICAL LEFT & RIGHT HIP / LEG PIVOTS (at Y = 0.45)            */}
        {/* =================================================================== */}
        <group ref={leftLegRef} position={[-legX, 0.45, 0]}>
          {/* Preset Left Leg */}
          {isPreset && (
            <group>
              {presetId === 'blocky_builder' && (
                <group>
                  <mesh
                    position={[0, -0.19, 0]}
                    geometry={SHARED_VOXEL_LEG_GEO}
                    material={getMatteMaterial('#353b6e')}
                    castShadow={false}
                    receiveShadow={false}
                  />
                  <mesh
                    position={[0, -0.42, 0]}
                    scale={[1.01, 0.16, 1.01]}
                    geometry={SHARED_VOXEL_LEG_GEO}
                    material={getMatteMaterial('#475569')}
                    castShadow={false}
                    receiveShadow={false}
                  />
                </group>
              )}
              {presetId === 'blocky_explorer' && (
                <group>
                  <mesh
                    position={[0, -0.19, 0]}
                    geometry={SHARED_VOXEL_LEG_GEO}
                    material={getMatteMaterial('#4a3728')}
                    castShadow={false}
                    receiveShadow={false}
                  />
                  <mesh
                    position={[0, -0.42, 0]}
                    scale={[1.01, 0.16, 1.01]}
                    geometry={SHARED_VOXEL_LEG_GEO}
                    material={getMatteMaterial('#374151')}
                    castShadow={false}
                    receiveShadow={false}
                  />
                </group>
              )}
              {presetId === 'brick_classic' && (
                <mesh
                  position={[0, -0.19, 0]}
                  geometry={SHARED_VOXEL_LEG_GEO}
                  material={getMatteMaterial('#4caf50')}
                  castShadow={false}
                  receiveShadow={false}
                />
              )}
              {presetId === 'cyber_runner' && (
                <group scale={[0.88, 1, 0.88]}>
                  <mesh
                    position={[0, -0.17, 0]}
                    geometry={SHARED_LEG_CAPSULE_GEO}
                    material={getMatteMaterial('#111827')}
                    castShadow={false}
                    receiveShadow={false}
                  />
                  <mesh
                    position={[0, -0.37, 0.035]}
                    scale={[0.9, 0.9, 0.9]}
                    geometry={SHARED_SNEAKER_UPPER_GEO}
                    material={getMatteMaterial('#09090b')}
                    castShadow={false}
                    receiveShadow={false}
                  />
                </group>
              )}
              {presetId === 'star_plumber' && (
                <group>
                  <mesh
                    position={[0, -0.17, 0]}
                    geometry={SHARED_LEG_CAPSULE_GEO}
                    material={getMatteMaterial('#1d4ed8')}
                    castShadow={false}
                    receiveShadow={false}
                  />
                  <mesh
                    position={[0, -0.37, 0.035]}
                    geometry={SHARED_SNEAKER_UPPER_GEO}
                    material={getMatteMaterial('#78350f')}
                    castShadow={false}
                    receiveShadow={false}
                  />
                </group>
              )}
              {presetId === 'tomb_adventurer' && (
                <group scale={[0.88, 1, 0.88]}>
                  {/* Cargo Shorts */}
                  <mesh
                    position={[0, -0.08, 0]}
                    scale={[0.95, 0.45, 0.95]}
                    geometry={SHARED_LEG_CAPSULE_GEO}
                    material={getMatteMaterial('#b45309')}
                    castShadow={false}
                    receiveShadow={false}
                  />
                  {/* Bare Tanned Leg */}
                  <mesh
                    position={[0, -0.22, 0]}
                    scale={[0.9, 0.4, 0.9]}
                    geometry={SHARED_LEG_CAPSULE_GEO}
                    material={getMatteMaterial('#fcd34d')}
                    castShadow={false}
                    receiveShadow={false}
                  />
                  {/* Boots */}
                  <mesh
                    position={[0, -0.37, 0.035]}
                    geometry={SHARED_SNEAKER_UPPER_GEO}
                    material={getMatteMaterial('#27272a')}
                    castShadow={false}
                    receiveShadow={false}
                  />
                </group>
              )}
            </group>
          )}

          {/* Custom Left Leg */}
          {!isPreset && (
            <group scale={isFemale ? [0.9, 1, 0.9] : [1, 1, 1]}>
              <mesh
                position={[0, -0.17, 0]}
                geometry={SHARED_LEG_CAPSULE_GEO}
                material={getMatteMaterial('#18181b')}
                castShadow={false}
                receiveShadow={false}
              />
              <group position={[0, -0.37, 0.035]}>
                <mesh
                  geometry={SHARED_SNEAKER_UPPER_GEO}
                  material={getMatteMaterial(outfitColor)}
                  castShadow={false}
                  receiveShadow={false}
                />
                <mesh
                  position={[0, -0.01, 0.065]}
                  scale={[0.98, 0.55, 0.85]}
                  geometry={SHARED_SNEAKER_TOE_GEO}
                  material={getMatteMaterial('#f8fafc')}
                  castShadow={false}
                  receiveShadow={false}
                />
                <mesh
                  position={[0, -0.045, 0]}
                  geometry={SHARED_SNEAKER_SOLE_GEO}
                  material={getMatteMaterial('#f8fafc')}
                  castShadow={false}
                  receiveShadow={false}
                />
              </group>
            </group>
          )}
        </group>

        <group ref={rightLegRef} position={[legX, 0.45, 0]}>
          {/* Preset Right Leg */}
          {isPreset && (
            <group>
              {presetId === 'blocky_builder' && (
                <group>
                  <mesh
                    position={[0, -0.19, 0]}
                    geometry={SHARED_VOXEL_LEG_GEO}
                    material={getMatteMaterial('#353b6e')}
                    castShadow={false}
                    receiveShadow={false}
                  />
                  <mesh
                    position={[0, -0.42, 0]}
                    scale={[1.01, 0.16, 1.01]}
                    geometry={SHARED_VOXEL_LEG_GEO}
                    material={getMatteMaterial('#475569')}
                    castShadow={false}
                    receiveShadow={false}
                  />
                </group>
              )}
              {presetId === 'blocky_explorer' && (
                <group>
                  <mesh
                    position={[0, -0.19, 0]}
                    geometry={SHARED_VOXEL_LEG_GEO}
                    material={getMatteMaterial('#4a3728')}
                    castShadow={false}
                    receiveShadow={false}
                  />
                  <mesh
                    position={[0, -0.42, 0]}
                    scale={[1.01, 0.16, 1.01]}
                    geometry={SHARED_VOXEL_LEG_GEO}
                    material={getMatteMaterial('#374151')}
                    castShadow={false}
                    receiveShadow={false}
                  />
                </group>
              )}
              {presetId === 'brick_classic' && (
                <mesh
                  position={[0, -0.19, 0]}
                  geometry={SHARED_VOXEL_LEG_GEO}
                  material={getMatteMaterial('#4caf50')}
                  castShadow={false}
                  receiveShadow={false}
                />
              )}
              {presetId === 'cyber_runner' && (
                <group scale={[0.88, 1, 0.88]}>
                  <mesh
                    position={[0, -0.17, 0]}
                    geometry={SHARED_LEG_CAPSULE_GEO}
                    material={getMatteMaterial('#111827')}
                    castShadow={false}
                    receiveShadow={false}
                  />
                  <mesh
                    position={[0, -0.37, 0.035]}
                    scale={[0.9, 0.9, 0.9]}
                    geometry={SHARED_SNEAKER_UPPER_GEO}
                    material={getMatteMaterial('#09090b')}
                    castShadow={false}
                    receiveShadow={false}
                  />
                </group>
              )}
              {presetId === 'star_plumber' && (
                <group>
                  <mesh
                    position={[0, -0.17, 0]}
                    geometry={SHARED_LEG_CAPSULE_GEO}
                    material={getMatteMaterial('#1d4ed8')}
                    castShadow={false}
                    receiveShadow={false}
                  />
                  <mesh
                    position={[0, -0.37, 0.035]}
                    geometry={SHARED_SNEAKER_UPPER_GEO}
                    material={getMatteMaterial('#78350f')}
                    castShadow={false}
                    receiveShadow={false}
                  />
                </group>
              )}
              {presetId === 'tomb_adventurer' && (
                <group scale={[0.88, 1, 0.88]}>
                  {/* Cargo Shorts */}
                  <mesh
                    position={[0, -0.08, 0]}
                    scale={[0.95, 0.45, 0.95]}
                    geometry={SHARED_LEG_CAPSULE_GEO}
                    material={getMatteMaterial('#b45309')}
                    castShadow={false}
                    receiveShadow={false}
                  />
                  {/* Bare Tanned Leg */}
                  <mesh
                    position={[0, -0.22, 0]}
                    scale={[0.9, 0.4, 0.9]}
                    geometry={SHARED_LEG_CAPSULE_GEO}
                    material={getMatteMaterial('#fcd34d')}
                    castShadow={false}
                    receiveShadow={false}
                  />
                  {/* Boots */}
                  <mesh
                    position={[0, -0.37, 0.035]}
                    geometry={SHARED_SNEAKER_UPPER_GEO}
                    material={getMatteMaterial('#27272a')}
                    castShadow={false}
                    receiveShadow={false}
                  />
                </group>
              )}
            </group>
          )}

          {/* Custom Right Leg */}
          {!isPreset && (
            <group scale={isFemale ? [0.9, 1, 0.9] : [1, 1, 1]}>
              <mesh
                position={[0, -0.17, 0]}
                geometry={SHARED_LEG_CAPSULE_GEO}
                material={getMatteMaterial('#18181b')}
                castShadow={false}
                receiveShadow={false}
              />
              <group position={[0, -0.37, 0.035]}>
                <mesh
                  geometry={SHARED_SNEAKER_UPPER_GEO}
                  material={getMatteMaterial(outfitColor)}
                  castShadow={false}
                  receiveShadow={false}
                />
                <mesh
                  position={[0, -0.01, 0.065]}
                  scale={[0.98, 0.55, 0.85]}
                  geometry={SHARED_SNEAKER_TOE_GEO}
                  material={getMatteMaterial('#f8fafc')}
                  castShadow={false}
                  receiveShadow={false}
                />
                <mesh
                  position={[0, -0.045, 0]}
                  geometry={SHARED_SNEAKER_SOLE_GEO}
                  material={getMatteMaterial('#f8fafc')}
                  castShadow={false}
                  receiveShadow={false}
                />
              </group>
            </group>
          )}
        </group>
      </group>
    </group>
  );
};
