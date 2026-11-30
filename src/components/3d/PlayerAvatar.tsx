import React, { useRef, useMemo, useEffect } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import {
  PlayerState,
  AvatarConfig,
  AvatarFacialHair,
  MutablePlayerTarget,
  EmoteName,
  DEFAULT_AVATAR_CONFIG
} from '../../types/cinema';
import {
  getHumanFaceMaterial,
  getHumanSkinBodyMaterial,
  getFabricMaterial,
  getSoftContactShadowMaterial,
  createHumanHeadGeometry,
  createHumanTorsoGeometry,
  createSculptedLimbGeometry,
  FaceCharacterVariant,
  ProceduralFabricStyle
} from './avatarProceduralTextures';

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

const CLASSIC_PRESET_IDS = [
  'blocky_builder',
  'blocky_explorer',
  'brick_classic',
  'cyber_runner',
  'star_plumber',
  'tomb_adventurer'
] as const;

const GMOD_PRESET_IDS = [
  'gmod_citizen',
  'gmod_agent',
  'gmod_rebel',
  'gmod_scientist'
] as const;

type ClassicPresetId = (typeof CLASSIC_PRESET_IDS)[number];
type GmodPresetId = (typeof GMOD_PRESET_IDS)[number];

// ============================================================================
// GLOBAL MODULE-SCOPE PBR MATERIAL CACHING (Zero Per-Frame Allocation)
// ============================================================================
const STANDARD_MATERIAL_CACHE = new Map<string, THREE.MeshStandardMaterial>();
function getMatteMaterial(
  color: string,
  roughness: number = 0.74,
  metalness: number = 0.06
): THREE.MeshStandardMaterial {
  const key = `${color}_${roughness.toFixed(2)}_${metalness.toFixed(2)}`;
  let mat = STANDARD_MATERIAL_CACHE.get(key);
  if (!mat) {
    mat = new THREE.MeshStandardMaterial({
      color,
      roughness,
      metalness
    });
    STANDARD_MATERIAL_CACHE.set(key, mat);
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

function tintHexColor(hex: string, factor: number): string {
  try {
    const c = new THREE.Color(hex);
    if (factor >= 0) {
      c.lerp(new THREE.Color('#ffffff'), Math.min(1, factor));
    } else {
      c.lerp(new THREE.Color('#000000'), Math.min(1, -factor));
    }
    return `#${c.getHexString()}`;
  } catch {
    return hex;
  }
}

// ============================================================================
// SHARED MODULE-LEVEL GEOMETRIES (Zero Per-Avatar Allocation)
// GMod / Source Engine Realistic Human Anatomy (~1.80m, ~7.35 heads tall)
// ============================================================================
const SHARED_SHADOW_CIRCLE_GEO = new THREE.CircleGeometry(0.42, 24);
const SHARED_SPEAKING_RING_GEO = new THREE.RingGeometry(0.38, 0.50, 28);

// 1. Sculpted Anatomical Human Head & Facial Landmarks
const SHARED_HUMAN_HEAD_MALE_GEO = createHumanHeadGeometry(false);
const SHARED_HUMAN_HEAD_FEMALE_GEO = createHumanHeadGeometry(true);
const SHARED_HUMAN_NECK_MALE_GEO = createSculptedLimbGeometry(
  [
    [0.064, -0.068],
    [0.056, -0.025],
    [0.052, 0.025],
    [0.055, 0.068]
  ],
  16,
  0.96
);
const SHARED_HUMAN_NECK_FEMALE_GEO = createSculptedLimbGeometry(
  [
    [0.054, -0.068],
    [0.047, -0.025],
    [0.044, 0.025],
    [0.047, 0.068]
  ],
  16,
  0.96
);

// 3D Facial Features calibrated to realistic 0.245m human head
const SHARED_HUMAN_EAR_GEO = new THREE.SphereGeometry(0.022, 10, 10);
const SHARED_HUMAN_NOSE_TIP_GEO = new THREE.SphereGeometry(0.0105, 10, 8);
const SHARED_HUMAN_EYE_IRIS_GEO = new THREE.SphereGeometry(0.0115, 14, 12);
const SHARED_HUMAN_EYE_PUPIL_GEO = new THREE.SphereGeometry(0.0082, 12, 10);
const SHARED_HUMAN_EYE_SHINE_GEO = new THREE.SphereGeometry(0.0034, 8, 8);
const SHARED_SIMPLE_SMILE_GEO = new THREE.TorusGeometry(0.020, 0.0032, 8, 16, Math.PI * 0.72);
const SHARED_HUMAN_BROW_GEO = new THREE.CapsuleGeometry(0.0036, 0.022, 4, 6);
const SHARED_HUMAN_MOUTH_OPEN_GEO = new RoundedBoxGeometry(0.032, 0.018, 0.012, 3, 0.008);
const SHARED_HUMAN_MUSTACHE_GEO = new THREE.CapsuleGeometry(0.0058, 0.026, 4, 8);
const SHARED_HUMAN_GOATEE_GEO = new THREE.SphereGeometry(0.024, 12, 10);
const SHARED_HUMAN_BEARD_JAW_GEO = new THREE.TorusGeometry(0.070, 0.018, 8, 18, Math.PI * 1.12);

// 2. Sculpted Anatomical Torso, Pelvis & Belt
const SHARED_HUMAN_TORSO_MALE_GEO = createHumanTorsoGeometry(false);
const SHARED_HUMAN_TORSO_FEMALE_GEO = createHumanTorsoGeometry(true);
const SHARED_HUMAN_PELVIS_MALE_GEO = new RoundedBoxGeometry(0.326, 0.165, 0.205, 4, 0.072);
const SHARED_HUMAN_PELVIS_FEMALE_GEO = new RoundedBoxGeometry(0.312, 0.165, 0.202, 4, 0.075);
const SHARED_HUMAN_BELT_GEO = new RoundedBoxGeometry(0.336, 0.038, 0.214, 3, 0.015);

// 3. Sculpted Articulated Limbs & 5-Fingered Hands
const SHARED_SHOULDER_DELTOID_GEO = new THREE.SphereGeometry(0.058, 12, 10);
const SHARED_UPPER_ARM_SCULPT_GEO = createSculptedLimbGeometry(
  [
    [0.043, -0.285],
    [0.046, -0.21],
    [0.053, -0.11], // Bicep/tricep volume
    [0.055, -0.02],
    [0.048, 0.015]
  ],
  14,
  0.96
);
const SHARED_ELBOW_JOINT_GEO = new THREE.SphereGeometry(0.044, 10, 10);
const SHARED_FOREARM_SCULPT_GEO = createSculptedLimbGeometry(
  [
    [0.032, -0.255], // Slim wrist
    [0.036, -0.18],
    [0.045, -0.07], // Forearm brachioradialis fullness
    [0.043, 0.01]
  ],
  14,
  0.94
);
const SHARED_WRIST_CUFF_GEO = new THREE.TorusGeometry(0.038, 0.009, 6, 14);
const SHARED_HAND_PALM_GEO = new RoundedBoxGeometry(0.056, 0.068, 0.026, 3, 0.011);
const SHARED_HAND_THUMB_GEO = new THREE.CapsuleGeometry(0.0082, 0.026, 4, 6);
const SHARED_HAND_FINGER_GEO = new THREE.CapsuleGeometry(0.0066, 0.034, 4, 6);

// Articulated Leg & Footwear Geometries (Grounded Flush at Y = 0.000)
const SHARED_HIP_SOCKET_GEO = new THREE.SphereGeometry(0.082, 12, 10);
const SHARED_THIGH_SCULPT_GEO = createSculptedLimbGeometry(
  [
    [0.060, -0.415], // Above knee
    [0.068, -0.31],
    [0.080, -0.16], // Quadriceps contour
    [0.085, -0.03], // Upper thigh
    [0.076, 0.02]
  ],
  16,
  0.98
);
const SHARED_KNEE_CAP_GEO = new THREE.SphereGeometry(0.060, 12, 10);
const SHARED_CALF_SCULPT_GEO = createSculptedLimbGeometry(
  [
    [0.045, -0.395], // Slim ankle
    [0.049, -0.31],
    [0.062, -0.17], // Calf gastrocnemius curve
    [0.061, -0.05],
    [0.057, 0.02]
  ],
  16,
  0.98
);
const SHARED_ANKLE_HEM_GEO = new THREE.TorusGeometry(0.054, 0.010, 6, 14);
const SHARED_BOOT_UPPER_GEO = new RoundedBoxGeometry(0.106, 0.084, 0.228, 4, 0.032);
const SHARED_BOOT_SHAFT_GEO = new THREE.CylinderGeometry(0.054, 0.056, 0.078, 12);
const SHARED_BOOT_SOLE_GEO = new RoundedBoxGeometry(0.114, 0.028, 0.240, 3, 0.010);
const SHARED_BOOT_TOE_GEO = new THREE.SphereGeometry(0.050, 12, 8);
const SHARED_SNEAKER_COLLAR_GEO = new THREE.TorusGeometry(0.047, 0.012, 6, 12);

// Realistic Head Hair / Hat / Glasses Geometries (Sized for 0.172 x 0.210 human skull)
const SHARED_HUMAN_HAIR_CAP_GEO = new THREE.SphereGeometry(
  0.098,
  20,
  14,
  0,
  Math.PI * 2,
  0,
  Math.PI * 0.58
);
const SHARED_HUMAN_CAP_DOME_GEO = new THREE.SphereGeometry(
  0.103,
  20,
  14,
  0,
  Math.PI * 2,
  0,
  Math.PI * 0.54
);
const SHARED_HUMAN_HEADPHONE_BAND_GEO = new THREE.TorusGeometry(0.112, 0.012, 8, 20, Math.PI);
const SHARED_HUMAN_WIRE_RIM_GEO = new THREE.TorusGeometry(0.022, 0.0032, 6, 18);
const SHARED_HUMAN_VISOR_ARC_GEO = new THREE.CylinderGeometry(
  0.108,
  0.108,
  0.044,
  20,
  1,
  true,
  -Math.PI * 0.36,
  Math.PI * 0.72
);
const SHARED_HUMAN_HEADBAND_GEO = new THREE.TorusGeometry(0.098, 0.011, 8, 22);

// Universal Reusable Rounded Primitives
const SHARED_ROUNDED_BOX_GEO = new RoundedBoxGeometry(1, 1, 1, 4, 0.20);
const SHARED_SOFT_PILL_GEO = new THREE.CapsuleGeometry(0.1, 0.2, 6, 10);
const SHARED_UNIT_SPHERE_GEO = new THREE.SphereGeometry(0.1, 12, 10);
const SHARED_UNIT_CYLINDER_GEO = new THREE.CylinderGeometry(1, 1, 1, 14);
const SHARED_RING_TORUS_GEO = new THREE.TorusGeometry(0.22, 0.045, 8, 16);
const SHARED_HALF_TORUS_GEO = new THREE.TorusGeometry(0.23, 0.055, 8, 16, Math.PI * 1.15);
const SHARED_POPCORN_BUCKET_GEO = new THREE.CylinderGeometry(0.115, 0.082, 0.21, 12);
const SHARED_CONE_POINT_GEO = new THREE.ConeGeometry(0.018, 0.048, 6);

// Preserved Classic Iconic Preset Geometries (Unchanged for classic 6 presets)
const SHARED_PRESET_HEAD_SQUIRCLE_GEO = new RoundedBoxGeometry(0.42, 0.40, 0.40, 6, 0.16);
const SHARED_PRESET_TORSO_CAPSULE_GEO = new THREE.CapsuleGeometry(0.23, 0.34, 8, 12);
const SHARED_PRESET_ARM_CAPSULE_GEO = new THREE.CapsuleGeometry(0.064, 0.28, 6, 10);
const SHARED_PRESET_HAND_SPHERE_GEO = new THREE.SphereGeometry(0.064, 10, 10);
const SHARED_PRESET_LEG_CAPSULE_GEO = new THREE.CapsuleGeometry(0.078, 0.28, 6, 10);
const SHARED_PRESET_CAP_DOME_GEO = new THREE.SphereGeometry(
  0.224,
  14,
  10,
  0,
  Math.PI * 2,
  0,
  Math.PI * 0.52
);
const SHARED_PRESET_HAIR_DOME_GEO = new THREE.SphereGeometry(
  0.222,
  14,
  10,
  0,
  Math.PI * 2,
  0,
  Math.PI * 0.56
);
const SHARED_PRESET_VISOR_ARC_GEO = new THREE.CylinderGeometry(
  0.225,
  0.225,
  0.09,
  16,
  1,
  true,
  -Math.PI * 0.36,
  Math.PI * 0.72
);
const SHARED_PRESET_EYE_PUPIL_GEO = new THREE.SphereGeometry(0.015, 10, 8);
const SHARED_PRESET_EYE_SHINE_GEO = new THREE.SphereGeometry(0.0068, 6, 6);
const SHARED_PRESET_EYELASH_GEO = new THREE.CapsuleGeometry(0.0045, 0.022, 3, 5);
const SHARED_PRESET_SNEAKER_GEO = new RoundedBoxGeometry(0.132, 0.084, 0.232, 4, 0.036);
const SHARED_PRESET_NECK_GEO = new THREE.CylinderGeometry(0.056, 0.068, 0.145, 12);
const SHARED_VOXEL_HEAD_GEO = new THREE.BoxGeometry(0.42, 0.42, 0.42);
const SHARED_VOXEL_BODY_GEO = new THREE.BoxGeometry(0.44, 0.54, 0.24);
const SHARED_VOXEL_ARM_MALE_GEO = new THREE.BoxGeometry(0.18, 0.54, 0.18);
const SHARED_VOXEL_ARM_SLIM_GEO = new THREE.BoxGeometry(0.14, 0.54, 0.18);
const SHARED_VOXEL_LEG_GEO = new THREE.BoxGeometry(0.20, 0.54, 0.20);
const SHARED_BRICK_HEAD_GEO = new THREE.CylinderGeometry(0.19, 0.19, 0.38, 14);
const SHARED_BRICK_STUD_GEO = new THREE.CylinderGeometry(0.08, 0.08, 0.06, 10);
const SHARED_MUSTACHE_GEO = new THREE.BoxGeometry(0.22, 0.06, 0.05);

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

function drawSlashMicrophoneBadge(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  isServerMuted: boolean
) {
  ctx.save();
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

  ctx.shadowColor = 'transparent';
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;

  const s = radius / 24;
  ctx.strokeStyle = '#ffffff';
  ctx.fillStyle = '#ffffff';
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const capW = 8 * s;
  const capH = 13 * s;
  const capX = cx - capW / 2;
  const capY = cy - 11 * s;
  const capR = 4 * s;
  ctx.beginPath();
  ctx.roundRect(capX, capY, capW, capH, capR);
  ctx.fill();

  ctx.lineWidth = Math.max(2, 2.6 * s);
  ctx.beginPath();
  ctx.arc(cx, cy - 3.5 * s, 7.8 * s, 0, Math.PI, false);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(cx, cy + 4.3 * s);
  ctx.lineTo(cx, cy + 9.5 * s);
  ctx.moveTo(cx - 5 * s, cy + 9.5 * s);
  ctx.lineTo(cx + 5 * s, cy + 9.5 * s);
  ctx.stroke();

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

function drawSpeakerBadge(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number
) {
  ctx.save();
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

  ctx.beginPath();
  ctx.moveTo(cx - 10 * s, cy - 3.8 * s);
  ctx.lineTo(cx - 5.2 * s, cy - 3.8 * s);
  ctx.lineTo(cx + 0.8 * s, cy - 9.2 * s);
  ctx.lineTo(cx + 0.8 * s, cy + 9.2 * s);
  ctx.lineTo(cx - 5.2 * s, cy + 3.8 * s);
  ctx.lineTo(cx - 10 * s, cy + 3.8 * s);
  ctx.closePath();
  ctx.fill();

  ctx.lineWidth = Math.max(2.0, 2.5 * s);
  ctx.beginPath();
  ctx.arc(cx + 1.2 * s, cy, 5.2 * s, -Math.PI * 0.32, Math.PI * 0.32, false);
  ctx.stroke();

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
  tex.colorSpace = THREE.SRGBColorSpace;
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
  tex.colorSpace = THREE.SRGBColorSpace;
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
    ctx.font = '700 34px Plus Jakarta Sans, system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffffff';
    ctx.fillText(text, canvas.width / 2, canvas.height / 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  EMOTE_BUBBLE_TEXTURES.set(text, tex);
  return tex;
}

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
      ctx.font = '600 28px Plus Jakarta Sans, system-ui, -apple-system, sans-serif';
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
    ctx.font = '700 42px Plus Jakarta Sans, system-ui, -apple-system, sans-serif';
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
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

// Reusable 5-Fingered Anatomical Human Hand Component
const AnatomicalHand: React.FC<{
  side: 'left' | 'right';
  skinMat: THREE.Material;
  gloveMat?: THREE.Material | null;
}> = React.memo(({ side, skinMat, gloveMat }) => {
  const dir = side === 'left' ? 1 : -1; // Thumb points inward (+X on left arm, -X on right arm)
  const palmMat = gloveMat || skinMat;
  const fingerPositions: [number, number, number][] = [
    [dir * 0.019, -0.044, 0.005], // Index
    [dir * 0.006, -0.048, 0.006], // Middle
    [-dir * 0.007, -0.046, 0.005], // Ring
    [-dir * 0.019, -0.040, 0.003] // Pinky
  ];
  const fingerScales = [0.95, 1.04, 0.96, 0.80];

  return (
    <group position={[0, -0.285, 0.006]}>
      {/* Tapered Palm */}
      <mesh geometry={SHARED_HAND_PALM_GEO} material={palmMat} />
      {/* Opposable Thumb */}
      <mesh
        position={[dir * 0.032, -0.004, 0.012]}
        rotation={[0.26, 0, -dir * 0.54]}
        geometry={SHARED_HAND_THUMB_GEO}
        material={skinMat}
      />
      {/* 4 Articulated Fingers with natural relaxed curl */}
      {fingerPositions.map(([fx, fy, fz], idx) => (
        <mesh
          key={idx}
          position={[fx, fy, fz]}
          rotation={[0.18 + idx * 0.03, 0, -dir * (0.04 - idx * 0.025)]}
          scale={[1, fingerScales[idx], 1]}
          geometry={SHARED_HAND_FINGER_GEO}
          material={skinMat}
        />
      ))}
    </group>
  );
});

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
  const leftElbowRef = useRef<THREE.Group>(null);
  const rightElbowRef = useRef<THREE.Group>(null);
  const leftLegRef = useRef<THREE.Group>(null);
  const rightLegRef = useRef<THREE.Group>(null);
  const leftKneeRef = useRef<THREE.Group>(null);
  const rightKneeRef = useRef<THREE.Group>(null);
  const leftEyeBlinkRef = useRef<THREE.Group>(null);
  const rightEyeBlinkRef = useRef<THREE.Group>(null);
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
    outfitColor: player.avatarConfig?.outfitColor || player.color || '#2563eb'
  };

  const allPresetIds: readonly string[] = [...GMOD_PRESET_IDS, ...CLASSIC_PRESET_IDS];
  const rawPresetId =
    avatarConfig.presetId ||
    (avatarConfig.characterType === 'preset' ? (avatarConfig.archetype as any) : undefined) ||
    (allPresetIds.includes(avatarConfig.archetype as any)
      ? (avatarConfig.archetype as any)
      : undefined);

  const isAnyPreset = avatarConfig.characterType === 'preset' || Boolean(rawPresetId);
  const isClassicPreset =
    isAnyPreset && CLASSIC_PRESET_IDS.includes(rawPresetId as ClassicPresetId);
  const isGmodPreset = isAnyPreset && GMOD_PRESET_IDS.includes(rawPresetId as GmodPresetId);

  const classicPresetId: ClassicPresetId | undefined = isClassicPreset
    ? (rawPresetId as ClassicPresetId)
    : undefined;
  const gmodPresetId: GmodPresetId | undefined = isGmodPreset
    ? (rawPresetId as GmodPresetId)
    : undefined;

  const rawGender = gmodPresetId
    ? gmodPresetId === 'gmod_rebel'
      ? 'female'
      : 'male'
    : classicPresetId
    ? classicPresetId === 'blocky_explorer' ||
      classicPresetId === 'cyber_runner' ||
      classicPresetId === 'tomb_adventurer'
      ? 'female'
      : 'male'
    : avatarConfig.gender || 'male';

  const gender: 'male' | 'female' = rawGender === 'female' ? 'female' : 'male';
  const isFemale = gender === 'female';

  // Realistic GMod / Source Engine Human Pivot Coordinates (~1.80m total height)
  // vs Preserved Classic Voxel/Arcade Preset Coordinates
  const standTorsoY = isClassicPreset ? 0.95 : 1.23;
  const standHeadY = isClassicPreset ? 0.57 : 0.445;
  const standLegY = isClassicPreset ? 0.45 : 0.90;

  const armX = isClassicPreset
    ? classicPresetId === 'blocky_explorer'
      ? 0.29
      : 0.31
    : isFemale
    ? 0.194
    : 0.222;

  const legX = isClassicPreset ? 0.12 : isFemale ? 0.096 : 0.106;

  // Resolve effective character styling (Custom Avatar vs 4 Locked GMod Presets)
  const rawArchetype = avatarConfig.archetype || 'street_hoodie';
  const customArchetype:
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

  const skinColor = gmodPresetId
    ? gmodPresetId === 'gmod_citizen'
      ? '#e5baa0'
      : gmodPresetId === 'gmod_agent'
      ? '#e7c5b2'
      : gmodPresetId === 'gmod_rebel'
      ? '#cf9c78'
      : '#ebd0bc'
    : avatarConfig.skinTone || avatarConfig.skinColor || '#e8be9e';

  const skinShadowColor = useMemo(() => tintHexColor(skinColor, -0.16), [skinColor]);

  const outfitColor = gmodPresetId
    ? gmodPresetId === 'gmod_citizen'
      ? '#3c5a77'
      : gmodPresetId === 'gmod_agent'
      ? '#1d283a'
      : gmodPresetId === 'gmod_rebel'
      ? '#5b3a28'
      : '#eceff4'
    : avatarConfig.outfitColor || player.color || '#2563eb';

  const outfitDarkColor = useMemo(() => tintHexColor(outfitColor, -0.24), [outfitColor]);

  const accentColor = gmodPresetId
    ? gmodPresetId === 'gmod_citizen'
      ? '#94a3b8'
      : gmodPresetId === 'gmod_agent'
      ? '#312e59'
      : gmodPresetId === 'gmod_rebel'
      ? '#c2572a'
      : '#b91c1c'
    : avatarConfig.accentColor ||
      (typeof avatarConfig.outfitStyle === 'string' && avatarConfig.outfitStyle.startsWith('#')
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
    | 'messy_fringe' = gmodPresetId
    ? gmodPresetId === 'gmod_citizen'
      ? 'messy_fringe'
      : gmodPresetId === 'gmod_agent'
      ? 'textured_quiff'
      : gmodPresetId === 'gmod_rebel'
      ? 'long_ponytail'
      : 'wavy_curtains'
    : rawHair === 'none'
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

  const hairColor = gmodPresetId
    ? gmodPresetId === 'gmod_citizen'
      ? '#4a3525'
      : gmodPresetId === 'gmod_agent'
      ? '#2b2d34'
      : gmodPresetId === 'gmod_rebel'
      ? '#261a14'
      : '#b8bec8'
    : avatarConfig.hairColor || '#2c1e16';

  const facialHair: AvatarFacialHair = gmodPresetId
    ? gmodPresetId === 'gmod_citizen'
      ? 'stubble'
      : 'none'
    : isFemale
    ? 'none'
    : avatarConfig.facialHair || 'none';

  const faceVariant: FaceCharacterVariant =
    gmodPresetId === 'gmod_agent'
      ? 'agent'
      : gmodPresetId === 'gmod_scientist'
      ? 'scientist'
      : gmodPresetId === 'gmod_rebel'
      ? 'rebel'
      : 'standard';

  const rawHeadwear = avatarConfig.headwear || 'none';
  const headwear:
    | 'none'
    | 'baseball_cap'
    | 'cozy_beanie'
    | 'forehead_3d_glasses'
    | 'headphones'
    | 'crown' = gmodPresetId
    ? 'none'
    : rawHeadwear === 'baseball_cap' || rawHeadwear === 'cap' || rawHeadwear === 'cowboy_hat'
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
    | 'cyber_visor' = gmodPresetId
    ? gmodPresetId === 'gmod_scientist'
      ? 'round_wire_glasses'
      : 'none'
    : rawEyewear.startsWith('retro_3d')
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
    | 'angel_cyber_wings' = gmodPresetId
    ? 'none'
    : rawBackBling === 'mini_backpack' || rawBackBling === 'classic_backpack'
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

  const seatSeed = useMemo(() => {
    let hash = 0;
    const str = player.id || player.username || 'seated';
    for (let i = 0; i < str.length; i++) {
      hash = (hash * 31 + str.charCodeAt(i)) % 1000;
    }
    return (hash % 100) * 0.08;
  }, [player.id, player.username]);

  const irisColor = useMemo(() => {
    if (gmodPresetId === 'gmod_agent') return '#4ea898'; // Iconic pale teal-green G-Man eyes
    if (gmodPresetId === 'gmod_citizen') return '#4f6d82';
    if (gmodPresetId === 'gmod_rebel') return '#5c4028';
    if (gmodPresetId === 'gmod_scientist') return '#5b7288';
    if (avatarConfig.eyeColor) return avatarConfig.eyeColor;
    const palette = ['#4b3621', '#3b6e8c', '#4d7c52', '#6b5335', '#475569'];
    return palette[Math.floor(seatSeed * 10) % palette.length];
  }, [gmodPresetId, avatarConfig.eyeColor, seatSeed]);

  useFrame((state, rawDelta) => {
    const delta = Math.min(rawDelta, 0.1);
    const t = state.clock.elapsedTime;
    const sitTime = t + seatSeed;
    const sitBreath = Math.sin(sitTime * 1.75);
    const sitSway = Math.cos(sitTime * 0.85);
    const jointLerp = 1 - Math.exp(-15 * delta);

    // 1. Live Organic Eye Blinking
    if (leftEyeBlinkRef.current && rightEyeBlinkRef.current) {
      const blinkCycle = (t + seatSeed * 1.7) % 4.4;
      let targetEyeScaleY = 1.0;
      if (blinkCycle > 4.24) {
        const p = (blinkCycle - 4.24) / 0.16;
        targetEyeScaleY = Math.max(0.08, 1.0 - Math.sin(p * Math.PI) * 0.92);
      }
      leftEyeBlinkRef.current.scale.y = THREE.MathUtils.damp(
        leftEyeBlinkRef.current.scale.y,
        targetEyeScaleY,
        36,
        delta
      );
      rightEyeBlinkRef.current.scale.y = THREE.MathUtils.damp(
        rightEyeBlinkRef.current.scale.y,
        targetEyeScaleY,
        36,
        delta
      );
    }

    // 2. Voice-Reactive / Emote Mouth Articulation
    const targetMouthOpen =
      (!isVoiceMuted && isSpeaking) || activeEmote === 'laugh' || activeEmote === 'popcorn'
        ? Math.min(
            1.0,
            Math.max(
              0.18,
              activeEmote === 'laugh'
                ? Math.abs(Math.sin(t * 14)) * 0.92
                : activeEmote === 'popcorn'
                ? Math.abs(Math.sin(t * 9)) * 0.72
                : speakingLevel * 1.55
            )
          )
        : 0;

    if (jawRef.current) {
      const isOpen = targetMouthOpen > 0.06;
      jawRef.current.visible = isOpen;
      if (isOpen) {
        jawRef.current.position.y = THREE.MathUtils.damp(
          jawRef.current.position.y,
          -0.050 - targetMouthOpen * 0.008,
          22,
          delta
        );
        jawRef.current.scale.set(
          0.92 + targetMouthOpen * 0.10,
          THREE.MathUtils.damp(jawRef.current.scale.y, 0.45 + targetMouthOpen * 1.05, 22, delta),
          1
        );
      }
    }

    // 3. Avatar Studio Preview Pose (Natural human relaxed contrapposto breath)
    if (previewMode) {
      if (bodyBounceRef.current) {
        bodyBounceRef.current.position.y = Math.sin(t * 1.8) * 0.008;
      }
      if (torsoRef.current) {
        torsoRef.current.position.y = standTorsoY;
        torsoRef.current.rotation.set(Math.sin(t * 1.8) * 0.012, Math.sin(t * 0.65) * 0.028, 0);
      }
      if (headRef.current) {
        headRef.current.position.y = standHeadY;
        headRef.current.rotation.set(
          Math.sin(t * 1.4) * 0.022,
          Math.sin(t * 0.75) * 0.068,
          Math.cos(t * 0.8) * 0.016
        );
      }
      if (leftArmRef.current) leftArmRef.current.rotation.set(0.03, 0, -0.065);
      if (rightArmRef.current) rightArmRef.current.rotation.set(0.03, 0, 0.065);
      if (leftElbowRef.current) leftElbowRef.current.rotation.set(-0.12, 0, 0);
      if (rightElbowRef.current) rightElbowRef.current.rotation.set(-0.12, 0, 0);
      if (leftLegRef.current) {
        leftLegRef.current.position.set(-legX, standLegY, 0);
        leftLegRef.current.rotation.set(0, 0, -0.018);
      }
      if (rightLegRef.current) {
        rightLegRef.current.position.set(legX, standLegY, 0);
        rightLegRef.current.rotation.set(0, 0, 0.018);
      }
      if (leftKneeRef.current) leftKneeRef.current.rotation.set(0.02, 0, 0);
      if (rightKneeRef.current) rightKneeRef.current.rotation.set(0.02, 0, 0);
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
      nametagSpriteRef.current.position.y = (isClassicPreset ? 2.15 : 2.10) + seatOffsetY;
      if (withinDistance && nametagMaterialRef.current) {
        nametagMaterialRef.current.opacity = distanceOpacity;
      }
    }

    if (muteBadgeSpriteRef.current) {
      const showTopBadge = withinDistance && (isVoiceMuted || isSpeakingVisible);
      muteBadgeSpriteRef.current.visible = showTopBadge;
      muteBadgeSpriteRef.current.position.y = (isClassicPreset ? 2.48 : 2.42) + seatOffsetY;
      if (showTopBadge && muteBadgeMaterialRef.current) {
        muteBadgeMaterialRef.current.opacity = distanceOpacity;
      }
    }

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
          2.58 + seatOffsetY + Math.sin(t * 3.5) * 0.04;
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

    const dampSubJoints = (
      lKneeX: number,
      rKneeX: number,
      lElbowX: number,
      rElbowX: number
    ) => {
      if (leftKneeRef.current) {
        leftKneeRef.current.rotation.x = THREE.MathUtils.lerp(
          leftKneeRef.current.rotation.x,
          lKneeX,
          jointLerp
        );
      }
      if (rightKneeRef.current) {
        rightKneeRef.current.rotation.x = THREE.MathUtils.lerp(
          rightKneeRef.current.rotation.x,
          rKneeX,
          jointLerp
        );
      }
      if (leftElbowRef.current) {
        leftElbowRef.current.rotation.x = THREE.MathUtils.lerp(
          leftElbowRef.current.rotation.x,
          lElbowX,
          jointLerp
        );
      }
      if (rightElbowRef.current) {
        rightElbowRef.current.rotation.x = THREE.MathUtils.lerp(
          rightElbowRef.current.rotation.x,
          rElbowX,
          jointLerp
        );
      }
    };

    const sitBounceBase = isClassicPreset ? -0.50 : -0.52;
    const sitTorsoBase = isClassicPreset ? 0.75 : 0.90;
    const sitLegBase = isClassicPreset ? 0.52 : 0.62;
    const sitHeadBase = isClassicPreset ? 0.44 : 0.445;

    const resetBodyOffsets = (sittingMode: boolean = false) => {
      const sitBobY = sittingMode ? sitBreath * 0.006 : 0;
      const sitTiltX = sittingMode ? sitBreath * 0.016 : 0;
      const sitYawY = sittingMode ? sitSway * 0.014 : 0;
      const sitRollZ = sittingMode ? sitSway * 0.008 : 0;

      const targetBounceY = sittingMode ? sitBounceBase + sitBobY * 0.5 : 0;
      const targetTorsoY = sittingMode ? sitTorsoBase + sitBobY : standTorsoY;
      const targetTorsoZ = sittingMode ? -0.06 : 0;
      const targetHeadY = sittingMode ? sitHeadBase + sitBobY * 0.5 : standHeadY;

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
          THREE.MathUtils.lerp(
            torsoRef.current.rotation.x,
            sittingMode ? -0.07 + sitTiltX : 0,
            limbLerp
          ),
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
          THREE.MathUtils.lerp(
            headRef.current.rotation.x,
            sittingMode ? -sitTiltX * 0.5 : 0,
            limbLerp
          ),
          THREE.MathUtils.lerp(
            headRef.current.rotation.y,
            sittingMode ? -sitYawY * 0.6 : 0,
            limbLerp
          ),
          THREE.MathUtils.lerp(headRef.current.rotation.z, 0, limbLerp)
        );
      }
    };

    if (isMoving) {
      // Natural Human GMod / Source Engine Walk Cycle:
      // Counter-rotated shoulders, grounded stride bob, realistic knee flexion & arm swing
      const walkPhase = t * 9.0;
      const walkCycle = Math.sin(walkPhase);
      const walkCos = Math.cos(walkPhase);
      const walkStride = walkCycle * 0.52;
      const bounce = Math.abs(Math.sin(walkPhase)) * 0.026;

      if (bodyBounceRef.current) {
        bodyBounceRef.current.position.y = THREE.MathUtils.lerp(
          bodyBounceRef.current.position.y,
          bounce,
          limbLerp
        );
        bodyBounceRef.current.position.x = THREE.MathUtils.lerp(
          bodyBounceRef.current.position.x,
          walkCycle * 0.012,
          limbLerp
        );
      }
      if (torsoRef.current) {
        torsoRef.current.position.y = THREE.MathUtils.lerp(
          torsoRef.current.position.y,
          standTorsoY,
          limbLerp
        );
        torsoRef.current.position.z = THREE.MathUtils.lerp(torsoRef.current.position.z, 0, limbLerp);
        torsoRef.current.rotation.set(
          THREE.MathUtils.lerp(torsoRef.current.rotation.x, 0.038, limbLerp),
          THREE.MathUtils.lerp(torsoRef.current.rotation.y, walkCycle * 0.075, limbLerp),
          THREE.MathUtils.lerp(torsoRef.current.rotation.z, -walkCycle * 0.022, limbLerp)
        );
      }
      if (headRef.current) {
        headRef.current.position.y = THREE.MathUtils.lerp(
          headRef.current.position.y,
          standHeadY,
          limbLerp
        );
        headRef.current.rotation.set(
          THREE.MathUtils.lerp(headRef.current.rotation.x, -0.02, limbLerp),
          THREE.MathUtils.lerp(headRef.current.rotation.y, -walkCycle * 0.055, limbLerp),
          THREE.MathUtils.lerp(headRef.current.rotation.z, walkCycle * 0.012, limbLerp)
        );
      }

      if (leftLegRef.current) {
        leftLegRef.current.position.set(-legX, standLegY, 0);
        leftLegRef.current.rotation.set(walkStride, 0, 0);
      }
      if (rightLegRef.current) {
        rightLegRef.current.position.set(legX, standLegY, 0);
        rightLegRef.current.rotation.set(-walkStride, 0, 0);
      }
      if (rightArmRef.current) {
        rightArmRef.current.rotation.set(walkStride * 0.58, 0, 0.055);
      }
      if (leftArmRef.current) {
        // Suit Agent holds briefcase slightly steadier in left arm
        const leftSwingMult = gmodPresetId === 'gmod_agent' ? 0.24 : 0.58;
        leftArmRef.current.rotation.set(-walkStride * leftSwingMult, 0, -0.055);
      }
      // Realistic human knee lift flexion during swing phase + relaxed elbow swing bend
      const leftKneeBend = Math.max(0, -walkCycle) * 0.56 + Math.max(0, walkCos) * 0.12 + 0.04;
      const rightKneeBend = Math.max(0, walkCycle) * 0.56 + Math.max(0, -walkCos) * 0.12 + 0.04;
      const leftElbowBend =
        gmodPresetId === 'gmod_agent'
          ? -0.10
          : -0.15 - Math.max(0, -walkCycle) * 0.30;
      const rightElbowBend = -0.15 - Math.max(0, walkCycle) * 0.30;
      dampSubJoints(leftKneeBend, rightKneeBend, leftElbowBend, rightElbowBend);
    } else if (currentEmote) {
      const baseSitY = isSitting ? sitBounceBase : 0;
      if (torsoRef.current) {
        torsoRef.current.position.y = isSitting ? sitTorsoBase : standTorsoY;
        torsoRef.current.position.z = isSitting ? -0.06 : 0;
      }
      if (headRef.current) {
        headRef.current.position.y = isSitting ? sitHeadBase : standHeadY;
      }
      if (isSitting) {
        if (leftLegRef.current) {
          leftLegRef.current.rotation.set(isClassicPreset ? -Math.PI / 2 : -1.42, 0, 0);
          leftLegRef.current.position.set(-legX, sitLegBase, 0.04);
        }
        if (rightLegRef.current) {
          rightLegRef.current.rotation.set(isClassicPreset ? -Math.PI / 2 : -1.42, 0, 0);
          rightLegRef.current.position.set(legX, sitLegBase, 0.04);
        }
        dampSubJoints(1.36, 1.36, -0.35, -0.35);
      } else {
        if (leftLegRef.current) leftLegRef.current.position.set(-legX, standLegY, 0);
        if (rightLegRef.current) rightLegRef.current.position.set(legX, standLegY, 0);
        dampSubJoints(0.04, 0.04, -0.20, -0.20);
      }

      switch (currentEmote) {
        case 'hype': {
          const bounce = Math.abs(Math.sin(t * 8)) * 0.12;
          const beat = Math.sin(t * 8);
          if (bodyBounceRef.current) {
            bodyBounceRef.current.position.y = baseSitY + bounce;
            bodyBounceRef.current.position.x = Math.sin(t * 4) * 0.055;
          }
          if (torsoRef.current) {
            torsoRef.current.rotation.z = Math.sin(t * 4) * 0.12;
            torsoRef.current.rotation.y = Math.cos(t * 4) * 0.20;
          }
          if (headRef.current) {
            headRef.current.rotation.x = Math.abs(Math.sin(t * 8)) * 0.22 - 0.06;
            headRef.current.rotation.z = Math.sin(t * 4) * 0.12;
          }
          if (leftArmRef.current) {
            leftArmRef.current.rotation.set(-1.25 + beat * 0.70, 0, -0.42 - beat * 0.22);
          }
          if (rightArmRef.current) {
            rightArmRef.current.rotation.set(-1.25 - beat * 0.70, 0, 0.42 - beat * 0.22);
          }
          dampSubJoints(isSitting ? 1.36 : 0.16, isSitting ? 1.36 : 0.16, -0.55, -0.55);
          if (!isSitting) {
            if (leftLegRef.current) leftLegRef.current.rotation.set(beat * 0.30, 0, -0.05);
            if (rightLegRef.current) rightLegRef.current.rotation.set(-beat * 0.30, 0, 0.05);
          }
          break;
        }

        case 'floss': {
          const hipSwing = Math.sin(t * 10) * 0.26;
          const armSweep = -Math.sin(t * 10) * 0.82;
          const frontBack = Math.sign(Math.sin(t * 5)) * 0.30;
          if (bodyBounceRef.current) {
            bodyBounceRef.current.position.x = hipSwing * 0.30;
            bodyBounceRef.current.position.y = baseSitY + Math.abs(Math.sin(t * 10)) * 0.035;
          }
          if (torsoRef.current) {
            torsoRef.current.rotation.z = hipSwing;
            torsoRef.current.rotation.y = armSweep * 0.30;
          }
          if (headRef.current) headRef.current.rotation.z = -hipSwing * 0.55;
          if (leftArmRef.current) leftArmRef.current.rotation.set(frontBack, 0, armSweep - 0.20);
          if (rightArmRef.current) rightArmRef.current.rotation.set(-frontBack, 0, armSweep + 0.20);
          if (!isSitting) {
            if (leftLegRef.current) leftLegRef.current.rotation.set(0, 0, -hipSwing * 0.60);
            if (rightLegRef.current) rightLegRef.current.rotation.set(0, 0, -hipSwing * 0.60);
          }
          break;
        }

        case 'robot': {
          const qt = Math.floor(t * 4) / 4;
          const stepIndex = Math.floor(t * 4) % 4;
          if (bodyBounceRef.current) {
            bodyBounceRef.current.position.set(0, baseSitY + (stepIndex % 2) * 0.035, 0);
          }
          if (torsoRef.current) {
            torsoRef.current.rotation.set(
              0,
              stepIndex === 0 ? 0.38 : stepIndex === 2 ? -0.38 : 0,
              stepIndex === 1 ? 0.12 : stepIndex === 3 ? -0.12 : 0
            );
          }
          if (headRef.current) {
            headRef.current.rotation.set(
              stepIndex % 2 === 0 ? -0.16 : 0.16,
              Math.sin(qt * 6) > 0 ? 0.42 : -0.42,
              0
            );
          }
          if (leftArmRef.current) {
            leftArmRef.current.rotation.set(
              stepIndex % 2 === 0 ? -Math.PI / 2 : 0,
              0,
              stepIndex === 1 ? -Math.PI / 2 : -0.14
            );
          }
          if (rightArmRef.current) {
            rightArmRef.current.rotation.set(
              stepIndex % 2 === 1 ? -Math.PI / 2 : 0,
              0,
              stepIndex === 3 ? Math.PI / 2 : 0.14
            );
          }
          dampSubJoints(isSitting ? 1.36 : 0, isSitting ? 1.36 : 0, -1.1, -1.1);
          if (!isSitting) {
            if (leftLegRef.current) leftLegRef.current.rotation.set(stepIndex === 0 ? -0.35 : 0, 0, 0);
            if (rightLegRef.current) rightLegRef.current.rotation.set(stepIndex === 2 ? -0.35 : 0, 0, 0);
          }
          break;
        }

        case 'popcorn': {
          const feedCycle = (Math.sin(t * 7) + 1) * 0.5;
          if (bodyBounceRef.current) {
            bodyBounceRef.current.position.set(0, baseSitY + Math.abs(Math.sin(t * 3.5)) * 0.025, 0);
          }
          if (headRef.current) {
            headRef.current.rotation.set(-0.12 * feedCycle, 0, Math.sin(t * 3.5) * 0.05);
          }
          if (leftArmRef.current) leftArmRef.current.rotation.set(-0.65, 0.35, -0.12);
          if (rightArmRef.current) {
            rightArmRef.current.rotation.set(
              -0.75 - feedCycle * 1.0,
              -0.35 - feedCycle * 0.22,
              0.22 - feedCycle * 0.18
            );
          }
          dampSubJoints(isSitting ? 1.36 : 0, isSitting ? 1.36 : 0, -0.75, -0.85 - feedCycle * 0.4);
          if (popcornParticlesRef.current) {
            popcornParticlesRef.current.children.forEach((child, idx) => {
              const pPhase = (t * 2.6 + idx * 0.33) % 1;
              child.position.set(
                Math.sin(idx * 2.5 + t * 5) * 0.11,
                0.20 + Math.sin(pPhase * Math.PI) * 0.32,
                0.20 + (idx - 1) * 0.04
              );
              child.rotation.set(t * 6, t * 4, 0);
            });
          }
          break;
        }

        case 'applause': {
          const clap = Math.abs(Math.sin(t * 12));
          if (bodyBounceRef.current) {
            bodyBounceRef.current.position.set(0, baseSitY + clap * 0.03, 0);
          }
          if (headRef.current) headRef.current.rotation.set(Math.sin(t * 6) * 0.09, 0, 0);
          if (leftArmRef.current) {
            leftArmRef.current.rotation.set(-0.92, 0.50 - clap * 0.40, -0.22 + clap * 0.22);
          }
          if (rightArmRef.current) {
            rightArmRef.current.rotation.set(-0.92, -0.50 + clap * 0.40, 0.22 - clap * 0.22);
          }
          dampSubJoints(isSitting ? 1.36 : 0, isSitting ? 1.36 : 0, -0.78, -0.78);
          break;
        }

        case 'wave': {
          if (bodyBounceRef.current) {
            bodyBounceRef.current.position.set(0, baseSitY + Math.sin(t * 4) * 0.018, 0);
          }
          if (headRef.current) headRef.current.rotation.set(0, 0, Math.sin(t * 4) * 0.08);
          if (rightArmRef.current) {
            rightArmRef.current.rotation.set(-2.35, 0, 0.35 + Math.sin(t * 10) * 0.32);
          }
          if (leftArmRef.current) leftArmRef.current.rotation.set(0.06, 0, -0.07);
          dampSubJoints(isSitting ? 1.36 : 0, isSitting ? 1.36 : 0, -0.16, -0.35);
          break;
        }

        case 'laugh': {
          const shake = Math.sin(t * 15) * 0.068;
          if (bodyBounceRef.current) {
            bodyBounceRef.current.position.set(0, baseSitY + Math.abs(shake) * 0.35, 0);
          }
          if (torsoRef.current) torsoRef.current.rotation.set(0.16 + shake, 0, 0);
          if (headRef.current) {
            headRef.current.rotation.set(-0.26 + shake * 1.3, 0, Math.sin(t * 7) * 0.08);
          }
          if (leftArmRef.current) leftArmRef.current.rotation.set(-0.55, 0.34, -0.16);
          if (rightArmRef.current) rightArmRef.current.rotation.set(-0.55, -0.34, 0.16);
          dampSubJoints(isSitting ? 1.36 : 0.10, isSitting ? 1.36 : 0.10, -0.82, -0.82);
          break;
        }

        case 'zen': {
          if (bodyBounceRef.current) {
            bodyBounceRef.current.position.set(
              0,
              (isSitting ? -0.32 : 0.32) + Math.sin(t * 2.5) * 0.08,
              0
            );
          }
          if (torsoRef.current) torsoRef.current.rotation.set(0, Math.sin(t * 1.2) * 0.12, 0);
          if (headRef.current) headRef.current.rotation.set(Math.sin(t * 2.5) * 0.07, 0, 0);
          if (leftArmRef.current) leftArmRef.current.rotation.set(-0.58, 0.35, -0.40);
          if (rightArmRef.current) rightArmRef.current.rotation.set(-0.58, -0.35, 0.40);
          dampSubJoints(isSitting ? 1.36 : 1.15, isSitting ? 1.36 : 1.15, -0.78, -0.78);
          if (!isSitting) {
            if (leftLegRef.current) leftLegRef.current.rotation.set(-1.15, 0.45, -0.55);
            if (rightLegRef.current) rightLegRef.current.rotation.set(-1.15, -0.45, 0.55);
          }
          break;
        }
      }
    } else if (isSitting) {
      const seatIdStr = mutableTarget?.seatId || player.seatId || '';
      const isBedLounge =
        Boolean(mutableTarget?.isBed || player.isBed) || seatIdStr.startsWith('bed-');

      if (isBedLounge) {
        if (bodyBounceRef.current) {
          bodyBounceRef.current.position.y = THREE.MathUtils.lerp(
            bodyBounceRef.current.position.y,
            (isClassicPreset ? -0.48 : -0.52) + sitBreath * 0.005,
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
            (isClassicPreset ? 0.72 : 0.84) + sitBreath * 0.006,
            limbLerp
          );
          torsoRef.current.position.z = THREE.MathUtils.lerp(
            torsoRef.current.position.z,
            -0.15,
            limbLerp
          );
          torsoRef.current.rotation.set(
            THREE.MathUtils.damp(torsoRef.current.rotation.x, -0.50 + sitBreath * 0.018, 10, delta),
            THREE.MathUtils.lerp(torsoRef.current.rotation.y, sitSway * 0.014, limbLerp),
            THREE.MathUtils.lerp(torsoRef.current.rotation.z, sitSway * 0.01, limbLerp)
          );
        }
        if (headRef.current) {
          headRef.current.position.y = THREE.MathUtils.lerp(
            headRef.current.position.y,
            sitHeadBase + sitBreath * 0.005,
            limbLerp
          );
          headRef.current.rotation.set(
            THREE.MathUtils.damp(headRef.current.rotation.x, 0.28 - sitBreath * 0.014, 10, delta),
            THREE.MathUtils.lerp(
              headRef.current.rotation.y,
              Math.sin(t * 0.6) * 0.06 + sitSway * 0.014,
              limbLerp
            ),
            THREE.MathUtils.lerp(headRef.current.rotation.z, 0, limbLerp)
          );
        }
        if (leftLegRef.current) {
          leftLegRef.current.rotation.set(
            THREE.MathUtils.damp(leftLegRef.current.rotation.x, -1.42 + sitBreath * 0.01, 12, delta),
            0,
            THREE.MathUtils.lerp(leftLegRef.current.rotation.z, -0.07 + sitSway * 0.01, limbLerp)
          );
          leftLegRef.current.position.set(-legX * 1.15, isClassicPreset ? 0.50 : 0.62, 0.08);
        }
        if (rightLegRef.current) {
          rightLegRef.current.rotation.set(
            THREE.MathUtils.damp(rightLegRef.current.rotation.x, -1.42 + sitBreath * 0.01, 12, delta),
            0,
            THREE.MathUtils.lerp(rightLegRef.current.rotation.z, 0.07 - sitSway * 0.01, limbLerp)
          );
          rightLegRef.current.position.set(legX * 1.15, isClassicPreset ? 0.50 : 0.62, 0.08);
        }
        if (leftArmRef.current) {
          leftArmRef.current.rotation.set(
            THREE.MathUtils.damp(leftArmRef.current.rotation.x, -0.35 + sitBreath * 0.02, 10, delta),
            0,
            THREE.MathUtils.damp(leftArmRef.current.rotation.z, -0.20 - sitSway * 0.01, 10, delta)
          );
        }
        if (rightArmRef.current) {
          rightArmRef.current.rotation.set(
            THREE.MathUtils.damp(rightArmRef.current.rotation.x, -0.35 + sitBreath * 0.02, 10, delta),
            0,
            THREE.MathUtils.damp(rightArmRef.current.rotation.z, 0.20 + sitSway * 0.01, 10, delta)
          );
        }
        dampSubJoints(0.18, 0.18, -0.45, -0.45);
      } else {
        if (leftLegRef.current) {
          leftLegRef.current.rotation.x = THREE.MathUtils.damp(
            leftLegRef.current.rotation.x,
            (isClassicPreset ? -Math.PI / 2 : -1.44) + sitBreath * 0.012,
            12,
            delta
          );
          leftLegRef.current.rotation.z = THREE.MathUtils.lerp(
            leftLegRef.current.rotation.z,
            -0.035 + sitSway * 0.01,
            limbLerp
          );
          leftLegRef.current.position.set(
            -legX,
            sitLegBase,
            isClassicPreset ? 0.14 : 0.04
          );
        }
        if (rightLegRef.current) {
          rightLegRef.current.rotation.x = THREE.MathUtils.damp(
            rightLegRef.current.rotation.x,
            (isClassicPreset ? -Math.PI / 2 : -1.44) + sitBreath * 0.012,
            12,
            delta
          );
          rightLegRef.current.rotation.z = THREE.MathUtils.lerp(
            rightLegRef.current.rotation.z,
            0.035 - sitSway * 0.01,
            limbLerp
          );
          rightLegRef.current.position.set(
            legX,
            sitLegBase,
            isClassicPreset ? 0.14 : 0.04
          );
        }

        if (isInactiveIdle) {
          const idleElapsed = inactiveSeconds - 30;
          const cycleTime = idleElapsed % 20;
          const watchEnv = getIdleEnvelope(cycleTime, 0.4, 5.2, 0.9);
          const stretchEnv = getIdleEnvelope(cycleTime, 8.5, 14.0, 1.0);
          const lookEnv = getIdleEnvelope(cycleTime, 14.5, 18.5, 0.8);
          const lookWave = Math.sin(((cycleTime - 14.5) / 4.0) * Math.PI * 2);
          const stretchPulse = Math.sin(t * 3.2) * 0.07 * stretchEnv;

          const targetHeadX = 0.28 * watchEnv - 0.18 * stretchEnv;
          const targetHeadY = 0.26 * watchEnv + 0.34 * lookWave * lookEnv;
          const targetHeadZ = -0.07 * watchEnv + Math.sin(t * 2.4) * 0.08 * stretchEnv;

          const targetTorsoX = -0.06 + 0.04 * watchEnv - 0.12 * stretchEnv;
          const targetTorsoY = 0.07 * watchEnv + 0.11 * lookWave * lookEnv;

          const targetLeftArmX = -0.22 - 0.72 * watchEnv - 1.90 * stretchEnv + stretchPulse;
          const targetLeftArmY = 0.46 * watchEnv;
          const targetLeftArmZ = -0.08 + 0.40 * watchEnv - 0.22 * stretchEnv;

          const targetRightArmX = -0.22 - 1.90 * stretchEnv - stretchPulse;
          const targetRightArmZ = 0.08 + 0.22 * stretchEnv;

          if (bodyBounceRef.current) {
            bodyBounceRef.current.position.y = THREE.MathUtils.lerp(
              bodyBounceRef.current.position.y,
              sitBounceBase,
              idleLerp
            );
          }
          if (headRef.current) {
            headRef.current.position.y = THREE.MathUtils.lerp(
              headRef.current.position.y,
              sitHeadBase,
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
              sitTorsoBase,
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
          dampSubJoints(
            1.40,
            1.40,
            -0.62 - 0.55 * watchEnv + 0.42 * stretchEnv,
            -0.62 + 0.42 * stretchEnv
          );
        } else {
          resetBodyOffsets(true);
          if (rightArmRef.current) {
            rightArmRef.current.rotation.set(
              THREE.MathUtils.damp(
                rightArmRef.current.rotation.x,
                -0.24 + sitBreath * 0.02,
                12,
                delta
              ),
              THREE.MathUtils.damp(rightArmRef.current.rotation.y, sitSway * 0.016, 12, delta),
              THREE.MathUtils.damp(rightArmRef.current.rotation.z, 0.09 - sitSway * 0.012, 12, delta)
            );
          }
          if (leftArmRef.current) {
            leftArmRef.current.rotation.set(
              THREE.MathUtils.damp(
                leftArmRef.current.rotation.x,
                -0.24 + sitBreath * 0.02,
                12,
                delta
              ),
              THREE.MathUtils.damp(leftArmRef.current.rotation.y, sitSway * 0.016, 12, delta),
              THREE.MathUtils.damp(leftArmRef.current.rotation.z, -0.09 - sitSway * 0.012, 12, delta)
            );
          }
          dampSubJoints(1.40, 1.40, -0.68, -0.68);
        }
      }
    } else if (isInactiveIdle) {
      const idleElapsed = inactiveSeconds - 30;
      const cycleTime = idleElapsed % 20;

      const watchEnv = getIdleEnvelope(cycleTime, 0.4, 5.2, 0.9);
      const stretchEnv = getIdleEnvelope(cycleTime, 8.5, 14.0, 1.0);
      const lookEnv = getIdleEnvelope(cycleTime, 14.5, 18.5, 0.8);

      const breatheWave = Math.sin(t * 2.0);
      const watchWristTap = Math.sin(t * 4.5) * 0.045 * watchEnv;
      const stretchPulse = Math.sin(t * 3.2) * 0.08 * stretchEnv;
      const lookWave = Math.sin(((cycleTime - 14.5) / 4.0) * Math.PI * 2);

      if (bodyBounceRef.current) {
        const targetBounceY = breatheWave * 0.008 + 0.020 * stretchEnv;
        const targetBounceX = 0.015 * lookWave * lookEnv;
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
          standTorsoY,
          idleLerp
        );
        torsoRef.current.position.z = THREE.MathUtils.lerp(torsoRef.current.position.z, 0, idleLerp);
        const targetTorsoX = breatheWave * 0.012 + 0.045 * watchEnv - 0.12 * stretchEnv;
        const targetTorsoY = 0.09 * watchEnv + 0.12 * lookWave * lookEnv;
        const targetTorsoZ = 0.025 * lookWave * lookEnv;
        torsoRef.current.rotation.set(
          THREE.MathUtils.lerp(torsoRef.current.rotation.x, targetTorsoX, idleLerp),
          THREE.MathUtils.lerp(torsoRef.current.rotation.y, targetTorsoY, idleLerp),
          THREE.MathUtils.lerp(torsoRef.current.rotation.z, targetTorsoZ, idleLerp)
        );
      }

      if (headRef.current) {
        headRef.current.position.y = THREE.MathUtils.lerp(
          headRef.current.position.y,
          standHeadY,
          idleLerp
        );
        const targetHeadX =
          0.28 * watchEnv + watchWristTap - 0.18 * stretchEnv + breatheWave * 0.012;
        const targetHeadY = 0.25 * watchEnv + 0.36 * lookWave * lookEnv;
        const targetHeadZ = -0.06 * watchEnv + Math.sin(t * 2.4) * 0.08 * stretchEnv;
        headRef.current.rotation.set(
          THREE.MathUtils.lerp(headRef.current.rotation.x, targetHeadX, idleLerp),
          THREE.MathUtils.lerp(headRef.current.rotation.y, targetHeadY, idleLerp),
          THREE.MathUtils.lerp(headRef.current.rotation.z, targetHeadZ, idleLerp)
        );
      }

      if (leftArmRef.current) {
        const targetLeftArmX = -0.90 * watchEnv - 2.25 * stretchEnv + stretchPulse;
        const targetLeftArmY = 0.48 * watchEnv;
        const targetLeftArmZ = -0.06 * (1 - watchEnv - stretchEnv) + 0.40 * watchEnv - 0.24 * stretchEnv;
        leftArmRef.current.rotation.set(
          THREE.MathUtils.lerp(leftArmRef.current.rotation.x, targetLeftArmX, idleLerp),
          THREE.MathUtils.lerp(leftArmRef.current.rotation.y, targetLeftArmY, idleLerp),
          THREE.MathUtils.lerp(leftArmRef.current.rotation.z, targetLeftArmZ, idleLerp)
        );
      }

      if (rightArmRef.current) {
        const targetRightArmX = 0.04 * watchEnv - 2.25 * stretchEnv - stretchPulse;
        const targetRightArmZ = 0.06 * (1 - stretchEnv) + 0.24 * stretchEnv;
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
          THREE.MathUtils.lerp(leftLegRef.current.rotation.z, -0.02, idleLerp)
        );
        leftLegRef.current.position.set(-legX, standLegY, 0);
      }
      if (rightLegRef.current) {
        rightLegRef.current.rotation.set(
          THREE.MathUtils.lerp(rightLegRef.current.rotation.x, 0, idleLerp),
          THREE.MathUtils.lerp(rightLegRef.current.rotation.y, 0, idleLerp),
          THREE.MathUtils.lerp(rightLegRef.current.rotation.z, 0.02, idleLerp)
        );
        rightLegRef.current.position.set(legX, standLegY, 0);
      }
      dampSubJoints(0.02, 0.02, -0.12 - 0.80 * watchEnv, -0.12);
    } else {
      resetBodyOffsets(false);
      if (bodyBounceRef.current) {
        bodyBounceRef.current.position.y = THREE.MathUtils.lerp(
          bodyBounceRef.current.position.y,
          sitBreath * 0.005,
          limbLerp
        );
      }
      if (leftLegRef.current) {
        leftLegRef.current.rotation.set(
          THREE.MathUtils.lerp(leftLegRef.current.rotation.x, 0, limbLerp),
          THREE.MathUtils.lerp(leftLegRef.current.rotation.y, 0, limbLerp),
          THREE.MathUtils.lerp(leftLegRef.current.rotation.z, isClassicPreset ? 0 : -0.018, limbLerp)
        );
        leftLegRef.current.position.set(-legX, standLegY, 0);
      }
      if (rightLegRef.current) {
        rightLegRef.current.rotation.set(
          THREE.MathUtils.lerp(rightLegRef.current.rotation.x, 0, limbLerp),
          THREE.MathUtils.lerp(rightLegRef.current.rotation.y, 0, limbLerp),
          THREE.MathUtils.lerp(rightLegRef.current.rotation.z, isClassicPreset ? 0 : 0.018, limbLerp)
        );
        rightLegRef.current.position.set(legX, standLegY, 0);
      }
      if (rightArmRef.current) {
        rightArmRef.current.rotation.set(
          THREE.MathUtils.lerp(rightArmRef.current.rotation.x, isClassicPreset ? 0 : 0.03, limbLerp),
          THREE.MathUtils.lerp(rightArmRef.current.rotation.y, 0, limbLerp),
          THREE.MathUtils.lerp(rightArmRef.current.rotation.z, isClassicPreset ? 0 : 0.06, limbLerp)
        );
      }
      if (leftArmRef.current) {
        leftArmRef.current.rotation.set(
          THREE.MathUtils.lerp(leftArmRef.current.rotation.x, isClassicPreset ? 0 : 0.03, limbLerp),
          THREE.MathUtils.lerp(leftArmRef.current.rotation.y, 0, limbLerp),
          THREE.MathUtils.lerp(leftArmRef.current.rotation.z, isClassicPreset ? 0 : -0.06, limbLerp)
        );
      }
      dampSubJoints(0.02, 0.02, -0.12, -0.12);
    }
  });

  const showPopcornBucketInHand =
    activeEmote === 'popcorn' ||
    (!!player.popcornMunchUntil && Date.now() < player.popcornMunchUntil);

  // Material selection by outfit / GMod preset (cotton, denim, leather, suit wool, ripstop, knit)
  const torsoFabricStyle: ProceduralFabricStyle = gmodPresetId
    ? gmodPresetId === 'gmod_citizen'
      ? 'denim'
      : gmodPresetId === 'gmod_agent'
      ? 'suit'
      : gmodPresetId === 'gmod_rebel'
      ? 'leather'
      : 'cotton'
    : customArchetype === 'cinema_suit'
    ? 'suit'
    : customArchetype === 'cozy_oversized'
    ? 'knit'
    : customArchetype === 'techwear_vest'
    ? 'ripstop'
    : 'cotton';

  const sleeveFabricStyle: ProceduralFabricStyle = gmodPresetId
    ? torsoFabricStyle
    : customArchetype === 'varsity_jacket'
    ? 'leather'
    : torsoFabricStyle;

  const trousersFabricStyle: ProceduralFabricStyle = gmodPresetId
    ? gmodPresetId === 'gmod_agent' || gmodPresetId === 'gmod_scientist'
      ? 'suit'
      : 'denim'
    : customArchetype === 'cinema_suit'
    ? 'suit'
    : customArchetype === 'techwear_vest'
    ? 'ripstop'
    : 'denim';

  const baseTorsoColor = gmodPresetId
    ? outfitColor
    : customArchetype === 'cinema_suit'
    ? '#1a1d24'
    : customArchetype === 'techwear_vest'
    ? '#222833'
    : outfitColor;

  const sleeveColor = gmodPresetId
    ? outfitColor
    : customArchetype === 'varsity_jacket'
    ? accentColor
    : customArchetype === 'cinema_suit'
    ? '#1a1d24'
    : outfitColor;

  const trousersColor = gmodPresetId
    ? gmodPresetId === 'gmod_citizen'
      ? '#2b3038'
      : gmodPresetId === 'gmod_agent'
      ? '#1a2434'
      : gmodPresetId === 'gmod_rebel'
      ? '#2b3847'
      : '#262b33'
    : customArchetype === 'cinema_suit'
    ? '#15181f'
    : customArchetype === 'techwear_vest'
    ? '#1b2029'
    : '#273549';

  const isDressFootwear =
    gmodPresetId === 'gmod_agent' ||
    gmodPresetId === 'gmod_scientist' ||
    (!gmodPresetId && customArchetype === 'cinema_suit');

  const isCombatBoot =
    gmodPresetId === 'gmod_citizen' ||
    gmodPresetId === 'gmod_rebel' ||
    (!gmodPresetId && customArchetype === 'techwear_vest');

  const footwearColor = gmodPresetId
    ? gmodPresetId === 'gmod_rebel'
      ? '#3e291d'
      : gmodPresetId === 'gmod_scientist'
      ? '#473021'
      : '#16181d'
    : isDressFootwear || isCombatBoot
    ? '#17191f'
    : outfitColor;

  const isFirstPersonLocal = isSelf && !previewMode && !showSelfAvatar;
  const hatCoversTopHair = headwear === 'baseball_cap' || headwear === 'cozy_beanie';

  // Cached Procedural PBR Materials
  const faceMat = useMemo(
    () =>
      isClassicPreset
        ? getHumanSkinBodyMaterial(skinColor)
        : getHumanFaceMaterial(skinColor, gender, facialHair, hairColor, faceVariant),
    [isClassicPreset, skinColor, gender, facialHair, hairColor, faceVariant]
  );

  const skinBodyMat = useMemo(() => getHumanSkinBodyMaterial(skinColor), [skinColor]);
  const hairMat = useMemo(() => getFabricMaterial(hairColor, 'hair'), [hairColor]);
  const torsoClothMat = useMemo(
    () => getFabricMaterial(baseTorsoColor, torsoFabricStyle),
    [baseTorsoColor, torsoFabricStyle]
  );
  const outfitClothMat = useMemo(
    () => getFabricMaterial(outfitColor, torsoFabricStyle),
    [outfitColor, torsoFabricStyle]
  );
  const outfitDarkMat = useMemo(
    () => getFabricMaterial(outfitDarkColor, torsoFabricStyle),
    [outfitDarkColor, torsoFabricStyle]
  );
  const sleeveClothMat = useMemo(
    () => getFabricMaterial(sleeveColor, sleeveFabricStyle),
    [sleeveColor, sleeveFabricStyle]
  );
  const trousersMat = useMemo(
    () => getFabricMaterial(trousersColor, trousersFabricStyle),
    [trousersColor, trousersFabricStyle]
  );
  const leatherBeltMat = useMemo(() => getFabricMaterial('#1c1917', 'leather'), []);
  const footwearUpperMat = useMemo(
    () =>
      getFabricMaterial(
        footwearColor,
        isCombatBoot || isDressFootwear ? 'leather' : 'leather'
      ),
    [footwearColor, isCombatBoot, isDressFootwear]
  );
  const accentClothMat = useMemo(() => getFabricMaterial(accentColor, 'cotton'), [accentColor]);
  const shirtWhiteMat = useMemo(() => getFabricMaterial('#f1f5f9', 'cotton'), []);
  const soleRubberMat = useMemo(
    () => getMatteMaterial(isCombatBoot || isDressFootwear ? '#141519' : '#e5e7eb', 0.86, 0.02),
    [isCombatBoot, isDressFootwear]
  );
  const metalBuckleMat = useMemo(() => getMatteMaterial('#cbd5e1', 0.22, 0.85), []);
  const contactShadowMat = useMemo(() => getSoftContactShadowMaterial(), []);
  const rebelGloveMat = useMemo(
    () => (gmodPresetId === 'gmod_rebel' ? getFabricMaterial('#2b2c25', 'leather') : null),
    [gmodPresetId]
  );

  // Eye coordinates calibrated to the sculpted human skull
  const eyeZ = isFemale ? 0.091 : 0.095;
  const noseZ = isFemale ? 0.098 : 0.102;
  const earX = isFemale ? 0.082 : 0.087;

  return (
    <group ref={groupRef} visible={isAvatarVisible}>
      {/* FLOATING 2D SPRITE NAMETAG & VOICE/EMOTE BADGES */}
      {!previewMode && (
        <>
          <sprite ref={nametagSpriteRef} position={[0, 2.10, 0]} scale={[1.85, 0.56, 1]}>
            <spriteMaterial
              ref={nametagMaterialRef}
              map={nametagTexture}
              transparent
              depthTest={true}
              depthWrite={false}
            />
          </sprite>

          {(isVoiceMuted || isSpeakingVisible) && (
            <sprite ref={muteBadgeSpriteRef} position={[0, 2.42, 0]} scale={[0.26, 0.26, 1]}>
              <spriteMaterial
                ref={muteBadgeMaterialRef}
                map={muteBadgeTexture}
                transparent
                depthTest={true}
                depthWrite={false}
              />
            </sprite>
          )}

          <sprite
            ref={emoteBubbleSpriteRef}
            position={[0, 2.58, 0]}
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

      {/* Speaking Green Aura Contact Ring */}
      {isSpeaking && !isVoiceMuted && !player.isSitting && (
        <mesh
          position={[0, 0.024, 0]}
          rotation={[-Math.PI / 2, 0, 0]}
          geometry={SHARED_SPEAKING_RING_GEO}
          castShadow={false}
          receiveShadow={false}
        >
          <meshBasicMaterial
            color="#22c55e"
            transparent
            opacity={0.48 + Math.min(0.4, speakingLevel * 0.5)}
          />
        </mesh>
      )}

      {/* Soft Feathered Radial Ground Contact Shadow */}
      {!player.isSitting && (
        <mesh
          position={[0, 0.012, 0]}
          rotation={[-Math.PI / 2, 0, 0]}
          geometry={SHARED_SHADOW_CIRCLE_GEO}
          material={contactShadowMat}
          castShadow={false}
          receiveShadow={false}
        />
      )}

      {/* Orient local +Z avatar meshes toward world -Z when in 3D world */}
      <group ref={bodyBounceRef} rotation={[0, previewMode ? 0 : Math.PI, 0]}>
        {/* =================================================================== */}
        {/* HIERARCHICAL TORSO PIVOT GROUP                                      */}
        {/* =================================================================== */}
        <group ref={torsoRef} position={[0, standTorsoY, 0]}>
          {/* 1. PRESERVED 6 CLASSIC ICONIC PRESET TORSOS */}
          {isClassicPreset && (
            <group>
              {classicPresetId === 'blocky_builder' && (
                <group>
                  <mesh geometry={SHARED_VOXEL_BODY_GEO} material={getMatteMaterial('#00a8a8', 0.78, 0.04)} />
                  <mesh
                    position={[0, -0.21, 0.005]}
                    scale={[1.01, 0.1, 1.01]}
                    geometry={SHARED_VOXEL_BODY_GEO}
                    material={getMatteMaterial('#353b6e', 0.82, 0.04)}
                  />
                </group>
              )}
              {classicPresetId === 'blocky_explorer' && (
                <group>
                  <mesh geometry={SHARED_VOXEL_BODY_GEO} material={getMatteMaterial('#5c7339', 0.78, 0.04)} />
                  <mesh
                    position={[0, -0.19, 0.005]}
                    scale={[1.01, 0.09, 1.01]}
                    geometry={SHARED_VOXEL_BODY_GEO}
                    material={getMatteMaterial('#3e2723', 0.7, 0.08)}
                  />
                </group>
              )}
              {classicPresetId === 'brick_classic' && (
                <mesh geometry={SHARED_VOXEL_BODY_GEO} material={getMatteMaterial('#0055bf', 0.35, 0.05)} />
              )}
              {classicPresetId === 'cyber_runner' && (
                <group>
                  <mesh
                    scale={[0.88, 1, 0.88]}
                    geometry={SHARED_PRESET_TORSO_CAPSULE_GEO}
                    material={getMatteMaterial('#111827', 0.45, 0.25)}
                  />
                  <mesh
                    position={[0, 0.28, 0.02]}
                    scale={[0.68, 0.68, 0.58]}
                    geometry={SHARED_RING_TORUS_GEO}
                    material={getMatteMaterial('#ef4444', 0.35, 0.15)}
                  />
                  <mesh
                    position={[0, 0.02, 0.215]}
                    scale={[0.02, 0.44, 0.02]}
                    geometry={SHARED_ROUNDED_BOX_GEO}
                    material={getBasicMaterial('#ef4444')}
                  />
                </group>
              )}
              {classicPresetId === 'star_plumber' && (
                <group>
                  <mesh
                    geometry={SHARED_PRESET_TORSO_CAPSULE_GEO}
                    material={getMatteMaterial('#dc2626', 0.72, 0.05)}
                  />
                  <mesh
                    position={[0, -0.06, 0.01]}
                    scale={[0.232, 0.28, 0.232]}
                    geometry={SHARED_UNIT_CYLINDER_GEO}
                    material={getMatteMaterial('#1d4ed8', 0.78, 0.05)}
                  />
                  {[-0.08, 0.08].map((sx, idx) => (
                    <group key={idx}>
                      <mesh
                        position={[sx, 0.12, 0.19]}
                        rotation={[0, 0, idx === 0 ? 0.1 : -0.1]}
                        scale={[0.045, 0.22, 0.04]}
                        geometry={SHARED_ROUNDED_BOX_GEO}
                        material={getMatteMaterial('#1d4ed8', 0.78, 0.05)}
                      />
                      <mesh
                        position={[sx, 0.04, 0.22]}
                        scale={[0.04, 0.04, 0.02]}
                        geometry={SHARED_UNIT_SPHERE_GEO}
                        material={getMatteMaterial('#facc15', 0.25, 0.6)}
                      />
                    </group>
                  ))}
                </group>
              )}
              {classicPresetId === 'tomb_adventurer' && (
                <group>
                  <mesh
                    scale={[0.88, 1, 0.88]}
                    geometry={SHARED_PRESET_TORSO_CAPSULE_GEO}
                    material={getMatteMaterial('#0d9488', 0.75, 0.04)}
                  />
                  <mesh position={[0, 0.35, 0]} geometry={SHARED_PRESET_NECK_GEO} material={getMatteMaterial('#fcd34d', 0.6, 0.02)} />
                  {[-0.22, 0.22].map((px, idx) => (
                    <mesh
                      key={idx}
                      position={[px, -0.16, 0]}
                      scale={[0.07, 0.12, 0.1]}
                      geometry={SHARED_ROUNDED_BOX_GEO}
                      material={getMatteMaterial('#78350f', 0.55, 0.12)}
                    />
                  ))}
                </group>
              )}
            </group>
          )}

          {/* 2. GMOD / SOURCE ENGINE REALISTIC HUMAN TORSO + LAYERED CLOTHING */}
          {!isClassicPreset && (
            <group>
              {/* Anatomically Sculpted Chest, Ribcage & Sloped Trapezius */}
              <mesh
                geometry={isFemale ? SHARED_HUMAN_TORSO_FEMALE_GEO : SHARED_HUMAN_TORSO_MALE_GEO}
                material={torsoClothMat}
              />

              {/* Seamless Pelvis / Hip Bridge */}
              <mesh
                position={[0, -0.295, 0]}
                geometry={isFemale ? SHARED_HUMAN_PELVIS_FEMALE_GEO : SHARED_HUMAN_PELVIS_MALE_GEO}
                material={trousersMat}
              />

              {/* Pebbled Leather Belt & Brushed Metal Buckle */}
              <mesh
                position={[0, -0.225, 0]}
                scale={isFemale ? [0.95, 1, 0.96] : [1, 1, 1]}
                geometry={SHARED_HUMAN_BELT_GEO}
                material={leatherBeltMat}
              />
              <mesh
                position={[0, -0.225, 0.109]}
                scale={[0.052, 0.038, 0.015]}
                geometry={SHARED_ROUNDED_BOX_GEO}
                material={metalBuckleMat}
              />

              {/* Sculpted Human Neck */}
              <mesh
                position={[0, 0.31, 0.004]}
                geometry={isFemale ? SHARED_HUMAN_NECK_FEMALE_GEO : SHARED_HUMAN_NECK_MALE_GEO}
                material={skinBodyMat}
              />

              {/* Base Collar Trim */}
              <mesh
                position={[0, 0.258, 0.004]}
                rotation={[Math.PI / 2, 0, 0]}
                scale={[0.31, 0.30, 0.40]}
                geometry={SHARED_RING_TORUS_GEO}
                material={
                  gmodPresetId === 'gmod_agent' ||
                  gmodPresetId === 'gmod_scientist' ||
                  (!gmodPresetId && customArchetype === 'cinema_suit')
                    ? shirtWhiteMat
                    : outfitDarkMat
                }
              />

              {/* =============================================================== */}
              {/* A. 4 NEW GMOD / SOURCE ENGINE ICONIC HUMAN PRESET OUTFITS       */}
              {/* =============================================================== */}

              {/* GMOD PRESET 1: CITIZEN 07 (HL2 Blue Denim Work Shirt & Utility Rig) */}
              {gmodPresetId === 'gmod_citizen' && (
                <group>
                  {/* Dark Gray Undershirt V-Neck */}
                  <mesh
                    position={[0, 0.195, 0.105]}
                    scale={[0.088, 0.11, 0.022]}
                    geometry={SHARED_ROUNDED_BOX_GEO}
                    material={getFabricMaterial('#272b33', 'cotton')}
                  />
                  {/* Folded Denim Shirt Collar Flaps */}
                  {[-0.056, 0.056].map((cx, idx) => (
                    <mesh
                      key={idx}
                      position={[cx, 0.242, 0.068]}
                      rotation={[0.25, idx === 0 ? 0.35 : -0.35, idx === 0 ? 0.35 : -0.35]}
                      scale={[0.064, 0.044, 0.018]}
                      geometry={SHARED_ROUNDED_BOX_GEO}
                      material={outfitClothMat}
                    />
                  ))}
                  {/* Button Placket & Subtle Metal Buttons */}
                  <mesh
                    position={[0, -0.02, 0.122]}
                    scale={[0.032, 0.40, 0.014]}
                    geometry={SHARED_ROUNDED_BOX_GEO}
                    material={outfitDarkMat}
                  />
                  {[0.12, 0.03, -0.06, -0.15].map((by, idx) => (
                    <mesh
                      key={idx}
                      position={[0, by, 0.130]}
                      scale={[0.065, 0.065, 0.045]}
                      geometry={SHARED_UNIT_SPHERE_GEO}
                      material={metalBuckleMat}
                    />
                  ))}
                  {/* Twin Utility Chest Pockets */}
                  {[-0.084, 0.084].map((px, idx) => (
                    <group key={idx} position={[px, 0.085, 0.118]}>
                      <mesh
                        scale={[0.082, 0.095, 0.022]}
                        geometry={SHARED_ROUNDED_BOX_GEO}
                        material={outfitDarkMat}
                      />
                      <mesh
                        position={[0, 0.038, 0.008]}
                        scale={[0.086, 0.024, 0.016]}
                        geometry={SHARED_ROUNDED_BOX_GEO}
                        material={outfitClothMat}
                      />
                    </group>
                  ))}
                </group>
              )}

              {/* GMOD PRESET 2: SUIT AGENT (G-Man Navy Pinstripe Double-Breasted Suit) */}
              {gmodPresetId === 'gmod_agent' && (
                <group>
                  {/* Crisp White Dress Shirt & Collars */}
                  <mesh
                    position={[0, 0.105, 0.114]}
                    scale={[0.115, 0.28, 0.020]}
                    geometry={SHARED_ROUNDED_BOX_GEO}
                    material={shirtWhiteMat}
                  />
                  {/* Deep Violet-Navy Necktie */}
                  <mesh
                    position={[0, 0.095, 0.128]}
                    scale={[0.034, 0.25, 0.014]}
                    geometry={SHARED_ROUNDED_BOX_GEO}
                    material={accentClothMat}
                  />
                  <mesh
                    position={[0, 0.222, 0.129]}
                    scale={[0.038, 0.030, 0.018]}
                    geometry={SHARED_ROUNDED_BOX_GEO}
                    material={accentClothMat}
                  />
                  {/* Sharp Tailored Blazer Lapels */}
                  <mesh
                    position={[-0.064, 0.09, 0.120]}
                    rotation={[0, 0, -0.22]}
                    scale={[0.22, 0.92, 0.10]}
                    geometry={SHARED_SOFT_PILL_GEO}
                    material={outfitClothMat}
                  />
                  <mesh
                    position={[0.064, 0.09, 0.120]}
                    rotation={[0, 0, 0.22]}
                    scale={[0.22, 0.92, 0.10]}
                    geometry={SHARED_SOFT_PILL_GEO}
                    material={outfitClothMat}
                  />
                  {/* Suit Jacket Lower Skirt Tails */}
                  <mesh
                    position={[0, -0.23, -0.006]}
                    scale={[0.35, 0.16, 0.22]}
                    geometry={SHARED_ROUNDED_BOX_GEO}
                    material={outfitClothMat}
                  />
                  {/* Suit Buttons */}
                  {[-0.03, -0.11].map((by, idx) => (
                    <mesh
                      key={idx}
                      position={[0.018, by, 0.125]}
                      scale={[0.075, 0.075, 0.045]}
                      geometry={SHARED_UNIT_SPHERE_GEO}
                      material={getMatteMaterial('#0f172a', 0.25, 0.45)}
                    />
                  ))}
                </group>
              )}

              {/* GMOD PRESET 3: REBEL SCOUT (Alyx Distressed Leather Jacket + Layered Rust Tee) */}
              {gmodPresetId === 'gmod_rebel' && (
                <group>
                  {/* Layered Rust/Amber Inner Henley Shirt visible through open jacket */}
                  <mesh
                    position={[0, 0.02, 0.105]}
                    scale={[0.125, 0.40, 0.024]}
                    geometry={SHARED_ROUNDED_BOX_GEO}
                    material={accentClothMat}
                  />
                  {/* Open Leather Jacket Front Flaps with Brass Zippers */}
                  {[-0.088, 0.088].map((lx, idx) => (
                    <group key={idx} position={[lx, 0.02, 0.108]}>
                      <mesh
                        scale={[0.082, 0.42, 0.026]}
                        geometry={SHARED_ROUNDED_BOX_GEO}
                        material={outfitClothMat}
                      />
                      <mesh
                        position={[idx === 0 ? 0.036 : -0.036, 0, 0.012]}
                        scale={[0.008, 0.38, 0.008]}
                        geometry={SHARED_ROUNDED_BOX_GEO}
                        material={metalBuckleMat}
                      />
                    </group>
                  ))}
                  {/* Turned-Up Leather Jacket Collar */}
                  <mesh
                    position={[0, 0.242, -0.018]}
                    rotation={[Math.PI * 0.45, 0, 0]}
                    scale={[0.42, 0.42, 0.56]}
                    geometry={SHARED_RING_TORUS_GEO}
                    material={outfitDarkMat}
                  />
                  {/* Utility Hip Pouch */}
                  <mesh
                    position={[0.165, -0.22, 0.03]}
                    scale={[0.055, 0.095, 0.075]}
                    geometry={SHARED_ROUNDED_BOX_GEO}
                    material={leatherBeltMat}
                  />
                </group>
              )}

              {/* GMOD PRESET 4: LAB SCIENTIST (Kleiner White Lab Coat + Red Tie + ID Badge) */}
              {gmodPresetId === 'gmod_scientist' && (
                <group>
                  {/* Pale Blue Dress Shirt Under Open Lab Coat */}
                  <mesh
                    position={[0, 0.02, 0.114]}
                    scale={[0.125, 0.42, 0.022]}
                    geometry={SHARED_ROUNDED_BOX_GEO}
                    material={getFabricMaterial('#dbeafe', 'cotton')}
                  />
                  {/* Classic Crimson Necktie */}
                  <mesh
                    position={[0, 0.06, 0.127]}
                    scale={[0.032, 0.28, 0.014]}
                    geometry={SHARED_ROUNDED_BOX_GEO}
                    material={accentClothMat}
                  />
                  <mesh
                    position={[0, 0.215, 0.128]}
                    scale={[0.036, 0.028, 0.018]}
                    geometry={SHARED_ROUNDED_BOX_GEO}
                    material={accentClothMat}
                  />
                  {/* White Lab Coat Lapels */}
                  {[-0.078, 0.078].map((lx, idx) => (
                    <mesh
                      key={idx}
                      position={[lx, 0.06, 0.120]}
                      rotation={[0, 0, idx === 0 ? -0.16 : 0.16]}
                      scale={[0.24, 0.95, 0.10]}
                      geometry={SHARED_SOFT_PILL_GEO}
                      material={outfitClothMat}
                    />
                  ))}
                  {/* Extended Knee-Length Open Lab Coat Skirts */}
                  <mesh
                    position={[0, -0.32, -0.025]}
                    scale={[0.36, 0.34, 0.19]}
                    geometry={SHARED_ROUNDED_BOX_GEO}
                    material={outfitClothMat}
                  />
                  {[-0.105, 0.105].map((sx, idx) => (
                    <mesh
                      key={idx}
                      position={[sx, -0.32, 0.055]}
                      scale={[0.125, 0.34, 0.085]}
                      geometry={SHARED_ROUNDED_BOX_GEO}
                      material={outfitClothMat}
                    />
                  ))}
                  {/* Research Facility Laminated Chest ID Badge */}
                  <group position={[-0.102, 0.095, 0.128]}>
                    <mesh
                      scale={[0.048, 0.062, 0.008]}
                      geometry={SHARED_ROUNDED_BOX_GEO}
                      material={getMatteMaterial('#ffffff', 0.25, 0.1)}
                    />
                    <mesh
                      position={[0, 0.018, 0.005]}
                      scale={[0.044, 0.014, 0.004]}
                      geometry={SHARED_ROUNDED_BOX_GEO}
                      material={getBasicMaterial('#dc2626')}
                    />
                    <mesh
                      position={[0, 0.034, 0.002]}
                      scale={[0.016, 0.012, 0.010]}
                      geometry={SHARED_ROUNDED_BOX_GEO}
                      material={metalBuckleMat}
                    />
                  </group>
                </group>
              )}

              {/* =============================================================== */}
              {/* B. 5 LAYERED CUSTOM OUTFIT ARCHETYPES (Textured PBR Fabrics)    */}
              {/* =============================================================== */}

              {!gmodPresetId && customArchetype === 'street_hoodie' && (
                <group>
                  <mesh
                    position={[0, 0.242, -0.022]}
                    rotation={[Math.PI * 0.44, 0, 0]}
                    scale={[0.45, 0.45, 0.56]}
                    geometry={SHARED_RING_TORUS_GEO}
                    material={outfitClothMat}
                  />
                  <mesh
                    position={[0, 0.185, -0.125]}
                    scale={[1.15, 0.70, 0.68]}
                    geometry={SHARED_UNIT_SPHERE_GEO}
                    material={outfitDarkMat}
                  />
                  <mesh
                    position={[0, -0.095, 0.106]}
                    scale={[0.23, 0.12, 0.040]}
                    geometry={SHARED_ROUNDED_BOX_GEO}
                    material={outfitDarkMat}
                  />
                  {[-0.042, 0.042].map((xPos, idx) => (
                    <group key={idx} position={[xPos, 0.11, 0.120]}>
                      <mesh
                        scale={[0.085, 0.44, 0.085]}
                        geometry={SHARED_SOFT_PILL_GEO}
                        material={accentClothMat}
                      />
                      <mesh
                        position={[0, -0.078, 0]}
                        scale={[0.11, 0.16, 0.11]}
                        geometry={SHARED_UNIT_SPHERE_GEO}
                        material={metalBuckleMat}
                      />
                    </group>
                  ))}
                  <mesh
                    position={[0, -0.195, 0]}
                    scale={isFemale ? [0.315, 0.046, 0.205] : [0.345, 0.046, 0.215]}
                    geometry={SHARED_ROUNDED_BOX_GEO}
                    material={outfitDarkMat}
                  />
                </group>
              )}

              {!gmodPresetId && customArchetype === 'varsity_jacket' && (
                <group>
                  <mesh
                    position={[0, 0.252, 0.004]}
                    rotation={[Math.PI / 2, 0, 0]}
                    scale={[0.37, 0.35, 0.44]}
                    geometry={SHARED_RING_TORUS_GEO}
                    material={accentClothMat}
                  />
                  <mesh
                    position={[0, 0.01, 0.118]}
                    scale={[0.032, 0.38, 0.016]}
                    geometry={SHARED_ROUNDED_BOX_GEO}
                    material={accentClothMat}
                  />
                  {[0.14, 0.05, -0.04, -0.13].map((yPos, idx) => (
                    <mesh
                      key={idx}
                      position={[0, yPos, 0.128]}
                      scale={[0.09, 0.09, 0.06]}
                      geometry={SHARED_UNIT_SPHERE_GEO}
                      material={metalBuckleMat}
                    />
                  ))}
                  <mesh
                    position={[-0.082, 0.095, 0.118]}
                    scale={[0.066, 0.076, 0.016]}
                    geometry={SHARED_ROUNDED_BOX_GEO}
                    material={accentClothMat}
                  />
                  <mesh
                    position={[0, -0.195, 0]}
                    scale={isFemale ? [0.32, 0.050, 0.205] : [0.35, 0.050, 0.218]}
                    geometry={SHARED_ROUNDED_BOX_GEO}
                    material={getFabricMaterial('#18181b', 'cotton')}
                  />
                  <mesh
                    position={[0, -0.195, 0]}
                    scale={isFemale ? [0.325, 0.016, 0.209] : [0.356, 0.016, 0.222]}
                    geometry={SHARED_ROUNDED_BOX_GEO}
                    material={accentClothMat}
                  />
                </group>
              )}

              {!gmodPresetId && customArchetype === 'cinema_suit' && (
                <group>
                  <mesh
                    position={[0, 0.07, 0.114]}
                    scale={[0.122, 0.32, 0.020]}
                    geometry={SHARED_ROUNDED_BOX_GEO}
                    material={shirtWhiteMat}
                  />
                  <mesh
                    position={[-0.064, 0.075, 0.120]}
                    rotation={[0, 0, -0.18]}
                    scale={[0.22, 0.86, 0.10]}
                    geometry={SHARED_SOFT_PILL_GEO}
                    material={outfitClothMat}
                  />
                  <mesh
                    position={[0.064, 0.075, 0.120]}
                    rotation={[0, 0, 0.18]}
                    scale={[0.22, 0.86, 0.10]}
                    geometry={SHARED_SOFT_PILL_GEO}
                    material={outfitClothMat}
                  />
                  {/* Silk Tie */}
                  <mesh
                    position={[0, 0.08, 0.128]}
                    scale={[0.032, 0.25, 0.014]}
                    geometry={SHARED_ROUNDED_BOX_GEO}
                    material={accentClothMat}
                  />
                  <mesh
                    position={[0.095, 0.10, 0.118]}
                    rotation={[0, 0, -0.12]}
                    scale={[0.044, 0.020, 0.015]}
                    geometry={SHARED_ROUNDED_BOX_GEO}
                    material={accentClothMat}
                  />
                </group>
              )}

              {!gmodPresetId && customArchetype === 'cozy_oversized' && (
                <group>
                  <mesh
                    position={[0, 0.256, 0.004]}
                    rotation={[Math.PI / 2, 0, 0]}
                    scale={[0.38, 0.38, 0.72]}
                    geometry={SHARED_RING_TORUS_GEO}
                    material={outfitClothMat}
                  />
                  {[0.11, 0.0, -0.11].map((ribY, idx) => (
                    <mesh
                      key={idx}
                      position={[0, ribY, 0]}
                      scale={
                        isFemale
                          ? [0.335 - idx * 0.012, 0.032, 0.214]
                          : [0.38 - idx * 0.012, 0.032, 0.228]
                      }
                      geometry={SHARED_ROUNDED_BOX_GEO}
                      material={outfitClothMat}
                    />
                  ))}
                  <mesh
                    position={[0, 0.02, 0.118]}
                    scale={[0.048, 0.36, 0.014]}
                    geometry={SHARED_ROUNDED_BOX_GEO}
                    material={accentClothMat}
                  />
                </group>
              )}

              {!gmodPresetId && customArchetype === 'techwear_vest' && (
                <group>
                  <mesh
                    position={[0, 0.03, 0.006]}
                    scale={isFemale ? [0.35, 0.35, 0.225] : [0.395, 0.36, 0.238]}
                    geometry={SHARED_ROUNDED_BOX_GEO}
                    material={getFabricMaterial('#11161f', 'ripstop')}
                  />
                  {[-0.088, 0.088].map((xPos, idx) => (
                    <mesh
                      key={idx}
                      position={[xPos, 0.19, 0.055]}
                      rotation={[0.32, 0, 0]}
                      scale={[0.044, 0.15, 0.036]}
                      geometry={SHARED_ROUNDED_BOX_GEO}
                      material={leatherBeltMat}
                    />
                  ))}
                  {[-0.080, 0.080].map((xPos, idx) => (
                    <mesh
                      key={idx}
                      position={[xPos, -0.04, 0.128]}
                      scale={[0.088, 0.105, 0.034]}
                      geometry={SHARED_ROUNDED_BOX_GEO}
                      material={outfitClothMat}
                    />
                  ))}
                  <mesh
                    position={[0, 0.11, 0.130]}
                    scale={[0.19, 0.018, 0.014]}
                    geometry={SHARED_ROUNDED_BOX_GEO}
                    material={getBasicMaterial(accentColor)}
                  />
                </group>
              )}

              {/* =============================================================== */}
              {/* 6 BACK BLING OPTIONS (Snugly aligned to anatomical back)        */}
              {/* =============================================================== */}
              {backBling === 'mini_backpack' && (
                <group position={[0, 0.04, -0.148]}>
                  <mesh scale={[0.24, 0.30, 0.12]} geometry={SHARED_ROUNDED_BOX_GEO} material={outfitClothMat} />
                  <mesh
                    position={[0, -0.045, -0.052]}
                    scale={[0.18, 0.14, 0.055]}
                    geometry={SHARED_ROUNDED_BOX_GEO}
                    material={accentClothMat}
                  />
                  <mesh
                    position={[0, 0.16, 0]}
                    scale={[0.20, 0.20, 0.20]}
                    geometry={SHARED_RING_TORUS_GEO}
                    material={leatherBeltMat}
                  />
                </group>
              )}

              {backBling === 'popcorn_bucket_pack' && (
                <group position={[0, 0.05, -0.175]} rotation={[-0.08, 0, 0]}>
                  <mesh geometry={SHARED_POPCORN_BUCKET_GEO} material={getMatteMaterial('#dc2626', 0.55, 0.05)} />
                  <mesh
                    position={[0, 0.108, 0]}
                    rotation={[Math.PI / 2, 0, 0]}
                    scale={[0.52, 0.52, 0.42]}
                    geometry={SHARED_RING_TORUS_GEO}
                    material={shirtWhiteMat}
                  />
                  {[
                    [0, 0.13, 0, 0.50],
                    [-0.045, 0.12, 0.032, 0.42],
                    [0.045, 0.12, 0.028, 0.44],
                    [-0.032, 0.12, -0.04, 0.40],
                    [0.04, 0.13, -0.032, 0.42]
                  ].map(([px, py, pz, s], idx) => (
                    <mesh
                      key={idx}
                      position={[px, py, pz]}
                      scale={[s, s, s]}
                      geometry={SHARED_UNIT_SPHERE_GEO}
                      material={getMatteMaterial('#fde047', 0.72, 0.02)}
                    />
                  ))}
                </group>
              )}

              {backBling === 'cape' && (
                <group position={[0, 0.21, -0.115]}>
                  {[-0.105, 0.105].map((xPos, idx) => (
                    <mesh
                      key={idx}
                      position={[xPos, 0.015, 0.02]}
                      scale={[0.24, 0.20, 0.24]}
                      geometry={SHARED_UNIT_SPHERE_GEO}
                      material={metalBuckleMat}
                    />
                  ))}
                  <mesh
                    position={[0, -0.34, -0.045]}
                    rotation={[0.14, 0, 0]}
                    scale={[0.36, 0.68, 0.028]}
                    geometry={SHARED_ROUNDED_BOX_GEO}
                    material={outfitClothMat}
                  />
                </group>
              )}

              {backBling === 'guitar_case' && (
                <group position={[0, 0.08, -0.148]} rotation={[0, 0, -0.4]}>
                  <mesh
                    position={[0, -0.11, 0]}
                    scale={[0.23, 0.24, 0.09]}
                    geometry={SHARED_ROUNDED_BOX_GEO}
                    material={leatherBeltMat}
                  />
                  <mesh
                    position={[0, 0.03, 0]}
                    scale={[0.17, 0.16, 0.084]}
                    geometry={SHARED_ROUNDED_BOX_GEO}
                    material={leatherBeltMat}
                  />
                  <mesh
                    position={[0, 0.24, 0]}
                    scale={[0.068, 0.34, 0.066]}
                    geometry={SHARED_ROUNDED_BOX_GEO}
                    material={leatherBeltMat}
                  />
                  <mesh
                    position={[0, -0.11, -0.048]}
                    scale={[0.11, 0.032, 0.016]}
                    geometry={SHARED_ROUNDED_BOX_GEO}
                    material={accentClothMat}
                  />
                </group>
              )}

              {backBling === 'angel_cyber_wings' && (
                <group position={[0, 0.08, -0.125]}>
                  {[-1, 1].map((side) => (
                    <group
                      key={side}
                      position={[side * 0.072, 0, 0]}
                      rotation={[0, -side * 0.24, side * 0.26]}
                    >
                      <mesh
                        position={[side * 0.21, 0.11, 0]}
                        rotation={[0, 0, -side * 1.15]}
                        scale={[0.36, 1.10, 0.24]}
                        geometry={SHARED_SOFT_PILL_GEO}
                        material={getMatteMaterial(accentColor, 0.34, 0.28)}
                      />
                      <mesh
                        position={[side * 0.18, 0.0, 0]}
                        rotation={[0, 0, -side * 1.3]}
                        scale={[0.30, 0.90, 0.22]}
                        geometry={SHARED_SOFT_PILL_GEO}
                        material={getMatteMaterial(outfitColor, 0.45, 0.2)}
                      />
                      <mesh
                        position={[side * 0.13, -0.10, 0]}
                        rotation={[0, 0, -side * 1.45]}
                        scale={[0.24, 0.68, 0.18]}
                        geometry={SHARED_SOFT_PILL_GEO}
                        material={getMatteMaterial(accentColor, 0.34, 0.28)}
                      />
                    </group>
                  ))}
                </group>
              )}
            </group>
          )}

          {/* ================================================================= */}
          {/* HIERARCHICAL HEAD PIVOT GROUP                                     */}
          {/* ================================================================= */}
          <group ref={headRef} position={[0, standHeadY, 0]} visible={!isFirstPersonLocal}>
            {/* 1. PRESERVED 6 CLASSIC PRESET HEADS */}
            {isClassicPreset && (
              <group>
                {classicPresetId === 'blocky_builder' && (
                  <group>
                    <mesh geometry={SHARED_VOXEL_HEAD_GEO} material={getMatteMaterial('#c68958', 0.65, 0.02)} />
                    <mesh
                      position={[0, 0.12, 0]}
                      scale={[1.02, 0.46, 1.02]}
                      geometry={SHARED_VOXEL_HEAD_GEO}
                      material={getMatteMaterial('#3e2723', 0.55, 0.04)}
                    />
                    {[-0.09, 0.09].map((eyeX, idx) => (
                      <group key={idx} position={[eyeX, 0.02, 0.212]}>
                        <mesh scale={[0.07, 0.045, 0.01]} geometry={SHARED_VOXEL_HEAD_GEO} material={getMatteMaterial('#5b3c8f', 0.3, 0.05)} />
                        <mesh
                          position={[idx === 0 ? -0.05 : 0.05, 0, 0]}
                          scale={[0.035, 0.045, 0.01]}
                          geometry={SHARED_VOXEL_HEAD_GEO}
                          material={getBasicMaterial('#ffffff')}
                        />
                      </group>
                    ))}
                    <mesh position={[0, -0.04, 0.213]} scale={[0.07, 0.06, 0.01]} geometry={SHARED_VOXEL_HEAD_GEO} material={getMatteMaterial('#a0673d', 0.65, 0.02)} />
                    <mesh position={[0, -0.11, 0.212]} scale={[0.2, 0.045, 0.01]} geometry={SHARED_VOXEL_HEAD_GEO} material={getMatteMaterial('#4e342e', 0.65, 0.02)} />
                  </group>
                )}
                {classicPresetId === 'blocky_explorer' && (
                  <group>
                    <mesh geometry={SHARED_VOXEL_HEAD_GEO} material={getMatteMaterial('#e5a676', 0.62, 0.02)} />
                    <mesh
                      position={[0, 0.12, 0]}
                      scale={[1.02, 0.46, 1.02]}
                      geometry={SHARED_VOXEL_HEAD_GEO}
                      material={getMatteMaterial('#d97736', 0.5, 0.05)}
                    />
                    <mesh
                      position={[-0.22, -0.16, 0.02]}
                      scale={[0.1, 0.48, 0.14]}
                      geometry={SHARED_VOXEL_HEAD_GEO}
                      material={getMatteMaterial('#d97736', 0.5, 0.05)}
                    />
                    {[-0.09, 0.09].map((eyeX, idx) => (
                      <group key={idx} position={[eyeX, 0.02, 0.212]}>
                        <mesh scale={[0.065, 0.045, 0.01]} geometry={SHARED_VOXEL_HEAD_GEO} material={getMatteMaterial('#16a34a', 0.3, 0.05)} />
                        <mesh
                          position={[idx === 0 ? -0.05 : 0.05, 0, 0]}
                          scale={[0.035, 0.045, 0.01]}
                          geometry={SHARED_VOXEL_HEAD_GEO}
                          material={getBasicMaterial('#ffffff')}
                        />
                      </group>
                    ))}
                    <mesh position={[0, -0.09, 0.212]} scale={[0.09, 0.025, 0.01]} geometry={SHARED_VOXEL_HEAD_GEO} material={getMatteMaterial('#d97777', 0.55, 0.02)} />
                  </group>
                )}
                {classicPresetId === 'brick_classic' && (
                  <group>
                    <mesh geometry={SHARED_BRICK_HEAD_GEO} material={getMatteMaterial('#ffeb3b', 0.3, 0.06)} />
                    <mesh position={[0, 0.21, 0]} geometry={SHARED_BRICK_STUD_GEO} material={getMatteMaterial('#ffeb3b', 0.3, 0.06)} />
                    {[-0.07, 0.07].map((eyeX, idx) => (
                      <mesh key={idx} position={[eyeX, 0.04, 0.185]} scale={[0.032, 0.032, 0.02]} geometry={SHARED_UNIT_SPHERE_GEO} material={getBasicMaterial('#18181b')} />
                    ))}
                    <mesh
                      position={[0, -0.06, 0.182]}
                      rotation={[0, 0, Math.PI]}
                      scale={[0.08, 0.04, 0.02]}
                      geometry={SHARED_HALF_TORUS_GEO}
                      material={getBasicMaterial('#18181b')}
                    />
                  </group>
                )}
                {classicPresetId === 'cyber_runner' && (
                  <group>
                    <mesh scale={[0.92, 0.95, 0.92]} geometry={SHARED_PRESET_HEAD_SQUIRCLE_GEO} material={getMatteMaterial('#fde6d8', 0.58, 0.02)} />
                    <mesh position={[0, 0.03, 0.06]} scale={[0.85, 0.45, 0.85]} geometry={SHARED_PRESET_VISOR_ARC_GEO} material={getMatteMaterial('#09090b', 0.12, 0.9)} />
                    <mesh position={[0, 0.03, 0.22]} scale={[0.26, 0.015, 0.01]} geometry={SHARED_ROUNDED_BOX_GEO} material={getBasicMaterial('#ef4444')} />
                    <mesh position={[0, 0.04, -0.02]} geometry={SHARED_PRESET_HAIR_DOME_GEO} material={getMatteMaterial('#09090b', 0.4, 0.08)} />
                    <mesh
                      position={[0, 0.14, -0.20]}
                      rotation={[0.42, 0, 0]}
                      scale={[0.62, 0.92, 0.55]}
                      geometry={SHARED_SOFT_PILL_GEO}
                      material={getMatteMaterial('#09090b', 0.4, 0.08)}
                    />
                  </group>
                )}
                {classicPresetId === 'star_plumber' && (
                  <group>
                    <mesh geometry={SHARED_PRESET_HEAD_SQUIRCLE_GEO} material={getMatteMaterial('#fed7aa', 0.58, 0.02)} />
                    <group position={[0, 0.09, 0]}>
                      <mesh scale={[1.06, 0.95, 1.06]} geometry={SHARED_PRESET_CAP_DOME_GEO} material={getMatteMaterial('#dc2626', 0.65, 0.05)} />
                      <mesh
                        position={[0, 0.02, 0.19]}
                        rotation={[0.2, 0, 0]}
                        scale={[0.24, 0.025, 0.14]}
                        geometry={SHARED_ROUNDED_BOX_GEO}
                        material={getMatteMaterial('#dc2626', 0.65, 0.05)}
                      />
                    </group>
                    <mesh position={[0, 0.01, 0.21]} scale={[0.09, 0.075, 0.08]} geometry={SHARED_UNIT_SPHERE_GEO} material={getMatteMaterial('#fed7aa', 0.58, 0.02)} />
                    <mesh position={[0, -0.05, 0.21]} geometry={SHARED_MUSTACHE_GEO} material={getMatteMaterial('#1e293b', 0.5, 0.05)} />
                    {[-0.08, 0.08].map((eyeX, idx) => (
                      <mesh key={idx} position={[eyeX, 0.07, 0.205]} scale={[0.028, 0.045, 0.02]} geometry={SHARED_UNIT_SPHERE_GEO} material={getBasicMaterial('#2563eb')} />
                    ))}
                  </group>
                )}
                {classicPresetId === 'tomb_adventurer' && (
                  <group>
                    <mesh scale={[0.92, 0.95, 0.92]} geometry={SHARED_PRESET_HEAD_SQUIRCLE_GEO} material={getMatteMaterial('#fcd34d', 0.58, 0.02)} />
                    {[-0.08, 0.08].map((eyeX, idx) => (
                      <group key={idx} position={[eyeX, 0.025, 0.202]}>
                        <mesh geometry={SHARED_PRESET_EYE_PUPIL_GEO} material={getMatteMaterial('#0f172a', 0.15, 0.1)} />
                        <mesh position={[0.006, 0.010, 0.012]} geometry={SHARED_PRESET_EYE_SHINE_GEO} material={getBasicMaterial('#ffffff')} />
                        <mesh
                          position={[idx === 0 ? -0.014 : 0.014, 0.018, 0.010]}
                          rotation={[0, 0, idx === 0 ? -0.65 : 0.65]}
                          geometry={SHARED_PRESET_EYELASH_GEO}
                          material={getBasicMaterial('#0f172a')}
                        />
                      </group>
                    ))}
                    <mesh position={[0, 0.04, -0.02]} geometry={SHARED_PRESET_HAIR_DOME_GEO} material={getMatteMaterial('#5c3a21', 0.45, 0.06)} />
                    <mesh
                      position={[0, -0.18, -0.21]}
                      scale={[0.09, 0.55, 0.09]}
                      geometry={SHARED_SOFT_PILL_GEO}
                      material={getMatteMaterial('#5c3a21', 0.45, 0.06)}
                    />
                  </group>
                )}
              </group>
            )}

            {/* 2. GMOD / SOURCE ENGINE SCULPTED HUMAN HEAD + TEXTURED FACE */}
            {!isClassicPreset && (
              <group>
                {/* Sculpted Anatomical Human Cranium & Jawline with Procedural 512px Face Texture */}
                <mesh
                  geometry={isFemale ? SHARED_HUMAN_HEAD_FEMALE_GEO : SHARED_HUMAN_HEAD_MALE_GEO}
                  material={faceMat}
                />

                {/* Simple Clean Ears */}
                {[-earX, earX].map((ex, idx) => (
                  <mesh
                    key={idx}
                    position={[ex, 0.002, -0.004]}
                    rotation={[0.06, idx === 0 ? -0.22 : 0.22, 0]}
                    scale={[0.42, 1.05, 0.65]}
                    geometry={SHARED_HUMAN_EAR_GEO}
                    material={skinBodyMat}
                  />
                ))}

                {/* Minimal Clean Stylized Nose Bump (No sharp bridge or nostrils) */}
                <mesh
                  position={[0, -0.010, noseZ]}
                  scale={isFemale ? [0.76, 0.66, 0.70] : [0.88, 0.72, 0.76]}
                  geometry={SHARED_HUMAN_NOSE_TIP_GEO}
                  material={skinBodyMat}
                />

                {/* Simple, Friendly Stylized Eyes (Clean dark glossy eyes + soft color tint + catchlight) */}
                {[-0.030, 0.030].map((ex, idx) => (
                  <group
                    key={idx}
                    ref={idx === 0 ? leftEyeBlinkRef : rightEyeBlinkRef}
                    position={[ex, 0.015, eyeZ]}
                  >
                    {/* Main clean dark expressive eye oval */}
                    <mesh
                      scale={[0.92, 1.08, 0.44]}
                      geometry={SHARED_HUMAN_EYE_IRIS_GEO}
                      material={getMatteMaterial('#16181f', 0.18, 0.08)}
                    />
                    {/* Subtle colored iris accent at lower half so Eye Color option still shines gently */}
                    <mesh
                      position={[0, -0.0028, 0.0024]}
                      scale={[0.88, 0.78, 0.42]}
                      geometry={SHARED_HUMAN_EYE_PUPIL_GEO}
                      material={getMatteMaterial(irisColor, 0.22, 0.06)}
                    />
                    {/* Friendly crisp specular catchlight */}
                    <mesh
                      position={[0.0036, 0.0044, 0.0056]}
                      geometry={SHARED_HUMAN_EYE_SHINE_GEO}
                      material={getBasicMaterial('#ffffff')}
                    />
                  </group>
                ))}

                {/* Simple Clean Eyebrows */}
                {[-0.030, 0.030].map((bx, idx) => (
                  <mesh
                    key={idx}
                    position={[bx, 0.038, eyeZ + 0.002]}
                    rotation={[0, idx === 0 ? -0.18 : 0.18, Math.PI / 2 + (idx === 0 ? 0.06 : -0.06)]}
                    scale={isFemale ? [0.74, 0.88, 0.72] : [0.94, 0.96, 0.82]}
                    geometry={SHARED_HUMAN_BROW_GEO}
                    material={hairMat}
                  />
                ))}

                {/* Simple Friendly Gentle Smile Arc (Always clean & non-scary) */}
                <mesh
                  position={[0, -0.033, noseZ - 0.009]}
                  rotation={[0.14, 0, Math.PI * 1.14]}
                  geometry={SHARED_SIMPLE_SMILE_GEO}
                  material={getMatteMaterial('#5a3228', 0.55, 0.02)}
                />

                {/* Simple Voice-Reactive Talking Mouth (Clean dark oval, no teeth) */}
                <group ref={jawRef} position={[0, -0.050, noseZ - 0.008]} visible={false}>
                  <mesh
                    geometry={SHARED_HUMAN_MOUTH_OPEN_GEO}
                    material={getMatteMaterial('#3d1c20', 0.50, 0.02)}
                  />
                </group>

                {/* Simple Clean Facial Hair Shapes */}
                {!isFemale && (facialHair === 'mustache' || facialHair === 'goatee' || facialHair === 'full_beard') && (
                  <mesh
                    position={[0, -0.037, noseZ - 0.004]}
                    rotation={[0, 0, Math.PI / 2]}
                    scale={[0.80, 1.0, 0.70]}
                    geometry={SHARED_HUMAN_MUSTACHE_GEO}
                    material={hairMat}
                  />
                )}
                {!isFemale && facialHair === 'goatee' && (
                  <mesh
                    position={[0, -0.082, noseZ - 0.022]}
                    scale={[0.98, 0.98, 0.82]}
                    geometry={SHARED_HUMAN_GOATEE_GEO}
                    material={hairMat}
                  />
                )}
                {!isFemale && facialHair === 'full_beard' && (
                  <group>
                    <mesh
                      position={[0, -0.078, noseZ - 0.020]}
                      scale={[1.18, 1.08, 0.90]}
                      geometry={SHARED_HUMAN_GOATEE_GEO}
                      material={hairMat}
                    />
                    <mesh
                      position={[0, -0.066, 0.016]}
                      rotation={[Math.PI * 0.46, 0, -Math.PI * 0.06]}
                      geometry={SHARED_HUMAN_BEARD_JAW_GEO}
                      material={hairMat}
                    />
                  </group>
                )}

                {/* =============================================================== */}
                {/* 7 REALISTIC HAIRSTYLES (Refitted to 0.172x0.210 Human Skull)    */}
                {/* =============================================================== */}
                {hairStyle !== 'none' && (
                  <group>
                    {!hatCoversTopHair && (
                      <mesh
                        position={[0, 0.026, -0.008]}
                        scale={[0.98, 1.02, 1.12]}
                        geometry={SHARED_HUMAN_HAIR_CAP_GEO}
                        material={hairMat}
                      />
                    )}
                    {/* Natural Back-of-Skull Hairline Volume (Covers Rear Seam) */}
                    <mesh
                      position={[0, 0.008, -0.076]}
                      scale={[0.84, 0.92, 0.52]}
                      geometry={SHARED_UNIT_SPHERE_GEO}
                      material={hairMat}
                    />

                    {hairStyle === 'textured_quiff' && !hatCoversTopHair && (
                      <group position={[0, 0.105, 0.028]}>
                        <mesh
                          position={[0, 0.008, 0.012]}
                          rotation={[-0.26, 0, 0]}
                          scale={[0.78, 0.36, 0.65]}
                          geometry={SHARED_UNIT_SPHERE_GEO}
                          material={hairMat}
                        />
                        <mesh
                          position={[-0.042, -0.004, 0.006]}
                          rotation={[-0.22, 0, 0.25]}
                          scale={[0.46, 0.28, 0.56]}
                          geometry={SHARED_UNIT_SPHERE_GEO}
                          material={hairMat}
                        />
                        <mesh
                          position={[0.042, -0.004, 0.006]}
                          rotation={[-0.22, 0, -0.25]}
                          scale={[0.46, 0.28, 0.56]}
                          geometry={SHARED_UNIT_SPHERE_GEO}
                          material={hairMat}
                        />
                      </group>
                    )}

                    {hairStyle === 'soft_bob' && (
                      <group>
                        {[-0.088, 0.088].map((hx, idx) => (
                          <mesh
                            key={idx}
                            position={[hx, -0.028, -0.012]}
                            rotation={[0, 0, idx === 0 ? 0.08 : -0.08]}
                            scale={[0.32, 0.72, 0.58]}
                            geometry={SHARED_SOFT_PILL_GEO}
                            material={hairMat}
                          />
                        ))}
                        <mesh
                          position={[0, -0.036, -0.085]}
                          scale={[0.92, 0.90, 0.52]}
                          geometry={SHARED_UNIT_SPHERE_GEO}
                          material={hairMat}
                        />
                      </group>
                    )}

                    {hairStyle === 'long_ponytail' && (
                      <group>
                        <mesh
                          position={[0, 0.042, -0.108]}
                          rotation={[Math.PI * 0.28, 0, 0]}
                          scale={[0.14, 0.14, 0.14]}
                          geometry={SHARED_RING_TORUS_GEO}
                          material={accentClothMat}
                        />
                        <mesh
                          position={[0, -0.055, -0.132]}
                          rotation={[0.20, 0, 0]}
                          scale={[0.42, 0.85, 0.40]}
                          geometry={SHARED_SOFT_PILL_GEO}
                          material={hairMat}
                        />
                        <mesh
                          position={[0, -0.155, -0.148]}
                          rotation={[0.08, 0, 0]}
                          scale={[0.32, 0.65, 0.30]}
                          geometry={SHARED_SOFT_PILL_GEO}
                          material={hairMat}
                        />
                      </group>
                    )}

                    {hairStyle === 'wavy_curtains' && !hatCoversTopHair && (
                      <group>
                        {[-0.058, 0.058].map((cx, idx) => (
                          <mesh
                            key={idx}
                            position={[cx, 0.048, 0.068]}
                            rotation={[0.14, idx === 0 ? 0.35 : -0.35, idx === 0 ? 0.42 : -0.42]}
                            scale={[0.22, 0.40, 0.24]}
                            geometry={SHARED_SOFT_PILL_GEO}
                            material={hairMat}
                          />
                        ))}
                      </group>
                    )}

                    {hairStyle === 'space_buns' && !hatCoversTopHair && (
                      <group>
                        {[-0.088, 0.088].map((bx, idx) => (
                          <mesh
                            key={idx}
                            position={[bx, 0.118, -0.016]}
                            scale={[0.46, 0.46, 0.46]}
                            geometry={SHARED_UNIT_SPHERE_GEO}
                            material={hairMat}
                          />
                        ))}
                      </group>
                    )}

                    {hairStyle === 'curly_afro_puff' && !hatCoversTopHair && (
                      <group position={[0, 0.072, -0.012]}>
                        {[
                          [0, 0.058, 0, 0.62],
                          [-0.062, 0.025, 0.014, 0.50],
                          [0.062, 0.025, 0.014, 0.50],
                          [0, 0.036, 0.050, 0.48],
                          [0, 0.028, -0.054, 0.54],
                          [-0.054, 0.008, -0.044, 0.46],
                          [0.054, 0.008, -0.044, 0.46]
                        ].map(([px, py, pz, s], idx) => (
                          <mesh
                            key={idx}
                            position={[px, py, pz]}
                            scale={[s, s, s]}
                            geometry={SHARED_UNIT_SPHERE_GEO}
                            material={hairMat}
                          />
                        ))}
                      </group>
                    )}

                    {hairStyle === 'messy_fringe' && !hatCoversTopHair && (
                      <group position={[0, 0.088, 0.048]}>
                        {[-0.045, -0.015, 0.015, 0.045].map((fx, idx) => (
                          <mesh
                            key={idx}
                            position={[fx, -Math.abs(fx) * 0.2, 0.012 - Math.abs(fx) * 0.2]}
                            rotation={[0.45, 0, -fx * 3.5]}
                            scale={[0.18, 0.28, 0.16]}
                            geometry={SHARED_SOFT_PILL_GEO}
                            material={hairMat}
                          />
                        ))}
                      </group>
                    )}
                  </group>
                )}

                {/* GMOD REBEL SCOUT SIGNATURE HEADBAND */}
                {gmodPresetId === 'gmod_rebel' && (
                  <mesh
                    position={[0, 0.065, -0.004]}
                    rotation={[Math.PI / 2 - 0.18, 0, 0]}
                    scale={[0.96, 1.12, 1.0]}
                    geometry={SHARED_HUMAN_HEADBAND_GEO}
                    material={accentClothMat}
                  />
                )}

                {/* =============================================================== */}
                {/* 5 EYEWEAR OPTIONS (Refitted to Realistic Human Bridge)          */}
                {/* =============================================================== */}
                {eyewear === 'retro_3d_glasses' && (
                  <group position={[0, 0.014, noseZ + 0.004]}>
                    <mesh scale={[0.152, 0.042, 0.012]} geometry={SHARED_ROUNDED_BOX_GEO} material={shirtWhiteMat} />
                    <mesh position={[-0.036, 0, 0.006]} scale={[0.050, 0.028, 0.008]} geometry={SHARED_ROUNDED_BOX_GEO} material={getBasicMaterial('#ef4444')} />
                    <mesh position={[0.036, 0, 0.006]} scale={[0.050, 0.028, 0.008]} geometry={SHARED_ROUNDED_BOX_GEO} material={getBasicMaterial('#06b6d4')} />
                  </group>
                )}

                {eyewear === 'wayfarer_sunglasses' && (
                  <group position={[0, 0.014, noseZ + 0.004]}>
                    <mesh position={[0, 0.007, 0]} scale={[0.154, 0.012, 0.014]} geometry={SHARED_ROUNDED_BOX_GEO} material={getMatteMaterial('#0f172a', 0.25, 0.2)} />
                    {[-0.037, 0.037].map((gx, idx) => (
                      <mesh
                        key={idx}
                        position={[gx, -0.002, 0.002]}
                        scale={[0.056, 0.034, 0.012]}
                        geometry={SHARED_ROUNDED_BOX_GEO}
                        material={getMatteMaterial('#09090b', 0.08, 0.85)}
                      />
                    ))}
                  </group>
                )}

                {eyewear === 'round_wire_glasses' && (
                  <group position={[0, 0.014, noseZ + 0.003]}>
                    {[-0.033, 0.033].map((gx, idx) => (
                      <mesh key={idx} position={[gx, 0, 0]} geometry={SHARED_HUMAN_WIRE_RIM_GEO} material={metalBuckleMat} />
                    ))}
                    <mesh position={[0, 0.002, 0]} scale={[0.026, 0.005, 0.005]} geometry={SHARED_ROUNDED_BOX_GEO} material={metalBuckleMat} />
                    {/* Side temple arms back to ears */}
                    {[-0.058, 0.058].map((tx, idx) => (
                      <mesh
                        key={idx}
                        position={[tx * 1.38, 0.002, -0.052]}
                        rotation={[0, idx === 0 ? -0.22 : 0.22, 0]}
                        scale={[0.004, 0.004, 0.11]}
                        geometry={SHARED_ROUNDED_BOX_GEO}
                        material={metalBuckleMat}
                      />
                    ))}
                  </group>
                )}

                {eyewear === 'cyber_visor' && (
                  <group position={[0, 0.016, -0.004]}>
                    <mesh geometry={SHARED_HUMAN_VISOR_ARC_GEO} material={getMatteMaterial('#09090b', 0.08, 0.92)} />
                    {[-0.034, 0, 0.034].map((vx, idx) => (
                      <mesh
                        key={idx}
                        position={[vx, 0, 0.106]}
                        scale={[0.022, 0.008, 0.006]}
                        geometry={SHARED_ROUNDED_BOX_GEO}
                        material={getBasicMaterial(accentColor)}
                      />
                    ))}
                  </group>
                )}

                {/* =============================================================== */}
                {/* 6 HEADWEAR OPTIONS (Refitted to Realistic Human Skull)          */}
                {/* =============================================================== */}
                {headwear === 'baseball_cap' && (
                  <group position={[0, 0.032, -0.006]}>
                    <mesh scale={[0.98, 1.0, 1.12]} geometry={SHARED_HUMAN_CAP_DOME_GEO} material={outfitClothMat} />
                    <mesh
                      position={[0, 0.020, 0.112]}
                      rotation={[0.14, 0, 0]}
                      scale={[0.155, 0.016, 0.105]}
                      geometry={SHARED_ROUNDED_BOX_GEO}
                      material={accentClothMat}
                    />
                    <mesh position={[0, 0.108, 0]} scale={[0.11, 0.07, 0.11]} geometry={SHARED_UNIT_SPHERE_GEO} material={accentClothMat} />
                  </group>
                )}

                {headwear === 'cozy_beanie' && (
                  <group position={[0, 0.040, -0.006]}>
                    <mesh scale={[1.0, 1.06, 1.14]} geometry={SHARED_HUMAN_CAP_DOME_GEO} material={getFabricMaterial(outfitColor, 'knit')} />
                    <mesh
                      position={[0, 0.018, 0]}
                      rotation={[Math.PI / 2, 0, 0]}
                      scale={[0.47, 0.52, 0.56]}
                      geometry={SHARED_RING_TORUS_GEO}
                      material={getFabricMaterial(accentColor, 'knit')}
                    />
                    <mesh position={[0, 0.122, -0.012]} scale={[0.32, 0.32, 0.32]} geometry={SHARED_UNIT_SPHERE_GEO} material={getFabricMaterial(accentColor, 'knit')} />
                  </group>
                )}

                {headwear === 'forehead_3d_glasses' && (
                  <group position={[0, 0.088, 0.088]} rotation={[-0.38, 0, 0]}>
                    <mesh scale={[0.156, 0.044, 0.014]} geometry={SHARED_ROUNDED_BOX_GEO} material={shirtWhiteMat} />
                    <mesh position={[-0.038, 0, 0.007]} scale={[0.048, 0.028, 0.008]} geometry={SHARED_ROUNDED_BOX_GEO} material={getBasicMaterial('#ef4444')} />
                    <mesh position={[0.038, 0, 0.007]} scale={[0.048, 0.028, 0.008]} geometry={SHARED_ROUNDED_BOX_GEO} material={getBasicMaterial('#06b6d4')} />
                  </group>
                )}

                {headwear === 'headphones' && (
                  <group position={[0, 0.014, -0.006]}>
                    <mesh geometry={SHARED_HUMAN_HEADPHONE_BAND_GEO} material={getMatteMaterial('#18181b', 0.35, 0.45)} />
                    {[-0.104, 0.104].map((hx, idx) => (
                      <group key={idx} position={[hx, -0.010, 0]}>
                        <mesh
                          rotation={[0, 0, Math.PI / 2]}
                          scale={[0.042, 0.028, 0.048]}
                          geometry={SHARED_UNIT_CYLINDER_GEO}
                          material={getMatteMaterial('#18181b', 0.38, 0.35)}
                        />
                        <mesh
                          position={[idx === 0 ? -0.015 : 0.015, 0, 0]}
                          rotation={[0, Math.PI / 2, 0]}
                          scale={[0.15, 0.15, 0.15]}
                          geometry={SHARED_RING_TORUS_GEO}
                          material={accentClothMat}
                        />
                      </group>
                    ))}
                  </group>
                )}

                {headwear === 'crown' && (
                  <group position={[0, 0.132, -0.006]}>
                    <mesh scale={[0.072, 0.036, 0.072]} geometry={SHARED_UNIT_CYLINDER_GEO} material={getMatteMaterial('#fbbf24', 0.22, 0.85)} />
                    {[0, 1, 2, 3, 4, 5].map((ptIdx) => {
                      const angle = (ptIdx / 6) * Math.PI * 2;
                      return (
                        <mesh
                          key={ptIdx}
                          position={[Math.cos(angle) * 0.064, 0.034, Math.sin(angle) * 0.064]}
                          geometry={SHARED_CONE_POINT_GEO}
                          material={getMatteMaterial('#fbbf24', 0.22, 0.85)}
                        />
                      );
                    })}
                  </group>
                )}
              </group>
            )}
          </group>

          {/* ================================================================= */}
          {/* HIERARCHICAL LEFT ARM SHOULDER & ELBOW PIVOT                      */}
          {/* ================================================================= */}
          <group ref={leftArmRef} position={[-armX, isClassicPreset ? 0.20 : 0.195, 0]}>
            {isClassicPreset && (
              <group>
                {classicPresetId === 'blocky_builder' && (
                  <group>
                    <mesh position={[0, -0.19, 0]} geometry={SHARED_VOXEL_ARM_MALE_GEO} material={getMatteMaterial('#c68958', 0.65, 0.02)} />
                    <mesh position={[0, -0.08, 0]} scale={[1.02, 0.45, 1.02]} geometry={SHARED_VOXEL_ARM_MALE_GEO} material={getMatteMaterial('#00a8a8', 0.78, 0.04)} />
                  </group>
                )}
                {classicPresetId === 'blocky_explorer' && (
                  <group>
                    <mesh position={[0, -0.19, 0]} geometry={SHARED_VOXEL_ARM_SLIM_GEO} material={getMatteMaterial('#e5a676', 0.62, 0.02)} />
                    <mesh position={[0, -0.08, 0]} scale={[1.02, 0.45, 1.02]} geometry={SHARED_VOXEL_ARM_SLIM_GEO} material={getMatteMaterial('#5c7339', 0.78, 0.04)} />
                  </group>
                )}
                {classicPresetId === 'brick_classic' && (
                  <mesh position={[0, -0.19, 0]} geometry={SHARED_VOXEL_ARM_MALE_GEO} material={getMatteMaterial('#ffeb3b', 0.3, 0.06)} />
                )}
                {classicPresetId === 'cyber_runner' && (
                  <group>
                    <mesh position={[0, -0.19, 0]} scale={[0.88, 1, 0.88]} geometry={SHARED_PRESET_ARM_CAPSULE_GEO} material={getMatteMaterial('#111827', 0.45, 0.25)} />
                    <mesh position={[0, -0.38, 0]} scale={[0.9, 0.9, 0.9]} geometry={SHARED_PRESET_HAND_SPHERE_GEO} material={getMatteMaterial('#18181b', 0.4, 0.2)} />
                  </group>
                )}
                {classicPresetId === 'star_plumber' && (
                  <group>
                    <mesh position={[0, -0.19, 0]} geometry={SHARED_PRESET_ARM_CAPSULE_GEO} material={getMatteMaterial('#dc2626', 0.72, 0.05)} />
                    <mesh position={[0, -0.38, 0]} scale={[1.08, 1.08, 1.08]} geometry={SHARED_PRESET_HAND_SPHERE_GEO} material={shirtWhiteMat} />
                  </group>
                )}
                {classicPresetId === 'tomb_adventurer' && (
                  <group>
                    <mesh position={[0, -0.19, 0]} scale={[0.88, 1, 0.88]} geometry={SHARED_PRESET_ARM_CAPSULE_GEO} material={getMatteMaterial('#fcd34d', 0.58, 0.02)} />
                    <mesh position={[0, -0.38, 0]} scale={[0.92, 0.92, 0.92]} geometry={SHARED_PRESET_HAND_SPHERE_GEO} material={getMatteMaterial('#78350f', 0.55, 0.12)} />
                  </group>
                )}
              </group>
            )}

            {/* GMod Realistic Articulated Left Arm + 5-Fingered Hand */}
            {!isClassicPreset && (
              <group scale={isFemale ? [0.86, 1, 0.86] : [1, 1, 1]}>
                <mesh geometry={SHARED_SHOULDER_DELTOID_GEO} material={sleeveClothMat} />
                <mesh geometry={SHARED_UPPER_ARM_SCULPT_GEO} material={sleeveClothMat} />
                <group ref={leftElbowRef} position={[0, -0.285, 0]}>
                  <mesh geometry={SHARED_ELBOW_JOINT_GEO} material={sleeveClothMat} />
                  <mesh geometry={SHARED_FOREARM_SCULPT_GEO} material={sleeveClothMat} />
                  <mesh
                    position={[0, -0.242, 0]}
                    rotation={[Math.PI / 2, 0, 0]}
                    geometry={SHARED_WRIST_CUFF_GEO}
                    material={
                      gmodPresetId === 'gmod_agent' || (!gmodPresetId && customArchetype === 'cinema_suit')
                        ? shirtWhiteMat
                        : outfitDarkMat
                    }
                  />
                  <AnatomicalHand side="left" skinMat={skinBodyMat} gloveMat={rebelGloveMat} />

                  {/* G-MAN / SUIT AGENT ICONIC BLACK BRIEFCASE (Carried naturally in left hand) */}
                  {gmodPresetId === 'gmod_agent' && !showPopcornBucketInHand && (
                    <group position={[-0.025, -0.46, 0.015]} rotation={[0, Math.PI / 2, 0]}>
                      {/* Briefcase Body */}
                      <mesh
                        scale={[0.34, 0.24, 0.075]}
                        geometry={SHARED_ROUNDED_BOX_GEO}
                        material={leatherBeltMat}
                      />
                      {/* Brushed Metal Handle */}
                      <mesh
                        position={[0, 0.135, 0]}
                        scale={[0.10, 0.022, 0.022]}
                        geometry={SHARED_ROUNDED_BOX_GEO}
                        material={metalBuckleMat}
                      />
                      {/* Twin Silver Latches */}
                      {[-0.095, 0.095].map((lx, lIdx) => (
                        <mesh
                          key={lIdx}
                          position={[lx, 0.122, 0]}
                          scale={[0.026, 0.018, 0.082]}
                          geometry={SHARED_ROUNDED_BOX_GEO}
                          material={metalBuckleMat}
                        />
                      ))}
                    </group>
                  )}
                </group>
              </group>
            )}

            {showPopcornBucketInHand && (
              <group position={[-0.02, isClassicPreset ? -0.35 : -0.52, 0.22]}>
                <mesh geometry={SHARED_POPCORN_BUCKET_GEO} material={getMatteMaterial('#dc2626', 0.55, 0.05)} />
                <group ref={popcornParticlesRef}>
                  {[0, 1, 2].map((pIdx) => (
                    <mesh
                      key={pIdx}
                      position={[0, 0.18, 0]}
                      scale={[0.34, 0.34, 0.34]}
                      geometry={SHARED_UNIT_SPHERE_GEO}
                      material={getBasicMaterial('#fde047')}
                    />
                  ))}
                </group>
              </group>
            )}
          </group>

          {/* ================================================================= */}
          {/* HIERARCHICAL RIGHT ARM SHOULDER & ELBOW PIVOT                     */}
          {/* ================================================================= */}
          <group ref={rightArmRef} position={[armX, isClassicPreset ? 0.20 : 0.195, 0]}>
            {isClassicPreset && (
              <group>
                {classicPresetId === 'blocky_builder' && (
                  <group>
                    <mesh position={[0, -0.19, 0]} geometry={SHARED_VOXEL_ARM_MALE_GEO} material={getMatteMaterial('#c68958', 0.65, 0.02)} />
                    <mesh position={[0, -0.08, 0]} scale={[1.02, 0.45, 1.02]} geometry={SHARED_VOXEL_ARM_MALE_GEO} material={getMatteMaterial('#00a8a8', 0.78, 0.04)} />
                  </group>
                )}
                {classicPresetId === 'blocky_explorer' && (
                  <group>
                    <mesh position={[0, -0.19, 0]} geometry={SHARED_VOXEL_ARM_SLIM_GEO} material={getMatteMaterial('#e5a676', 0.62, 0.02)} />
                    <mesh position={[0, -0.08, 0]} scale={[1.02, 0.45, 1.02]} geometry={SHARED_VOXEL_ARM_SLIM_GEO} material={getMatteMaterial('#5c7339', 0.78, 0.04)} />
                  </group>
                )}
                {classicPresetId === 'brick_classic' && (
                  <mesh position={[0, -0.19, 0]} geometry={SHARED_VOXEL_ARM_MALE_GEO} material={getMatteMaterial('#ffeb3b', 0.3, 0.06)} />
                )}
                {classicPresetId === 'cyber_runner' && (
                  <group>
                    <mesh position={[0, -0.19, 0]} scale={[0.88, 1, 0.88]} geometry={SHARED_PRESET_ARM_CAPSULE_GEO} material={getMatteMaterial('#111827', 0.45, 0.25)} />
                    <mesh position={[0, -0.38, 0]} scale={[0.9, 0.9, 0.9]} geometry={SHARED_PRESET_HAND_SPHERE_GEO} material={getMatteMaterial('#18181b', 0.4, 0.2)} />
                  </group>
                )}
                {classicPresetId === 'star_plumber' && (
                  <group>
                    <mesh position={[0, -0.19, 0]} geometry={SHARED_PRESET_ARM_CAPSULE_GEO} material={getMatteMaterial('#dc2626', 0.72, 0.05)} />
                    <mesh position={[0, -0.38, 0]} scale={[1.08, 1.08, 1.08]} geometry={SHARED_PRESET_HAND_SPHERE_GEO} material={shirtWhiteMat} />
                  </group>
                )}
                {classicPresetId === 'tomb_adventurer' && (
                  <group>
                    <mesh position={[0, -0.19, 0]} scale={[0.88, 1, 0.88]} geometry={SHARED_PRESET_ARM_CAPSULE_GEO} material={getMatteMaterial('#fcd34d', 0.58, 0.02)} />
                    <mesh position={[0, -0.38, 0]} scale={[0.92, 0.92, 0.92]} geometry={SHARED_PRESET_HAND_SPHERE_GEO} material={getMatteMaterial('#78350f', 0.55, 0.12)} />
                  </group>
                )}
              </group>
            )}

            {/* GMod Realistic Articulated Right Arm + 5-Fingered Hand */}
            {!isClassicPreset && (
              <group scale={isFemale ? [0.86, 1, 0.86] : [1, 1, 1]}>
                <mesh geometry={SHARED_SHOULDER_DELTOID_GEO} material={sleeveClothMat} />
                <mesh geometry={SHARED_UPPER_ARM_SCULPT_GEO} material={sleeveClothMat} />
                <group ref={rightElbowRef} position={[0, -0.285, 0]}>
                  <mesh geometry={SHARED_ELBOW_JOINT_GEO} material={sleeveClothMat} />
                  <mesh geometry={SHARED_FOREARM_SCULPT_GEO} material={sleeveClothMat} />
                  <mesh
                    position={[0, -0.242, 0]}
                    rotation={[Math.PI / 2, 0, 0]}
                    geometry={SHARED_WRIST_CUFF_GEO}
                    material={
                      gmodPresetId === 'gmod_agent' || (!gmodPresetId && customArchetype === 'cinema_suit')
                        ? shirtWhiteMat
                        : outfitDarkMat
                    }
                  />
                  <AnatomicalHand side="right" skinMat={skinBodyMat} gloveMat={rebelGloveMat} />
                </group>
              </group>
            )}
          </group>
        </group>

        {/* =================================================================== */}
        {/* HIERARCHICAL LEFT & RIGHT HIP / KNEE / BOOT PIVOTS (Flush at Y = 0) */}
        {/* =================================================================== */}
        {[
          { side: 'left' as const, x: -legX, legRef: leftLegRef, kneeRef: leftKneeRef },
          { side: 'right' as const, x: legX, legRef: rightLegRef, kneeRef: rightKneeRef }
        ].map(({ side, x, legRef, kneeRef }) => (
          <group key={side} ref={legRef} position={[x, standLegY, 0]}>
            {isClassicPreset && (
              <group>
                {classicPresetId === 'blocky_builder' && (
                  <group>
                    <mesh position={[0, -0.19, 0]} geometry={SHARED_VOXEL_LEG_GEO} material={getMatteMaterial('#353b6e', 0.82, 0.04)} />
                    <mesh position={[0, -0.42, 0]} scale={[1.01, 0.16, 1.01]} geometry={SHARED_VOXEL_LEG_GEO} material={getMatteMaterial('#475569', 0.6, 0.08)} />
                  </group>
                )}
                {classicPresetId === 'blocky_explorer' && (
                  <group>
                    <mesh position={[0, -0.19, 0]} geometry={SHARED_VOXEL_LEG_GEO} material={getMatteMaterial('#4a3728', 0.8, 0.04)} />
                    <mesh position={[0, -0.42, 0]} scale={[1.01, 0.16, 1.01]} geometry={SHARED_VOXEL_LEG_GEO} material={getMatteMaterial('#374151', 0.6, 0.08)} />
                  </group>
                )}
                {classicPresetId === 'brick_classic' && (
                  <mesh position={[0, -0.19, 0]} geometry={SHARED_VOXEL_LEG_GEO} material={getMatteMaterial('#4caf50', 0.35, 0.06)} />
                )}
                {classicPresetId === 'cyber_runner' && (
                  <group scale={[0.88, 1, 0.88]}>
                    <mesh position={[0, -0.17, 0]} geometry={SHARED_PRESET_LEG_CAPSULE_GEO} material={getMatteMaterial('#111827', 0.45, 0.25)} />
                    <mesh position={[0, -0.37, 0.035]} scale={[1.05, 1.05, 1.0]} geometry={SHARED_PRESET_SNEAKER_GEO} material={getMatteMaterial('#09090b', 0.3, 0.2)} />
                  </group>
                )}
                {classicPresetId === 'star_plumber' && (
                  <group>
                    <mesh position={[0, -0.17, 0]} geometry={SHARED_PRESET_LEG_CAPSULE_GEO} material={getMatteMaterial('#1d4ed8', 0.78, 0.05)} />
                    <mesh position={[0, -0.37, 0.035]} scale={[1.1, 1.1, 1.05]} geometry={SHARED_PRESET_SNEAKER_GEO} material={getMatteMaterial('#78350f', 0.45, 0.12)} />
                  </group>
                )}
                {classicPresetId === 'tomb_adventurer' && (
                  <group scale={[0.88, 1, 0.88]}>
                    <mesh position={[0, -0.08, 0]} scale={[0.95, 0.45, 0.95]} geometry={SHARED_PRESET_LEG_CAPSULE_GEO} material={getMatteMaterial('#b45309', 0.78, 0.04)} />
                    <mesh position={[0, -0.22, 0]} scale={[0.9, 0.4, 0.9]} geometry={SHARED_PRESET_LEG_CAPSULE_GEO} material={getMatteMaterial('#fcd34d', 0.58, 0.02)} />
                    <mesh position={[0, -0.37, 0.035]} scale={[1.05, 1.05, 1.0]} geometry={SHARED_PRESET_SNEAKER_GEO} material={getMatteMaterial('#27272a', 0.4, 0.15)} />
                  </group>
                )}
              </group>
            )}

            {/* GMod Realistic Articulated Human Leg + Boots / Dress Shoes / Sneakers */}
            {!isClassicPreset && (
              <group scale={isFemale ? [0.88, 1, 0.88] : [1, 1, 1]}>
                <mesh geometry={SHARED_HIP_SOCKET_GEO} material={trousersMat} />
                <mesh geometry={SHARED_THIGH_SCULPT_GEO} material={trousersMat} />

                {/* Cargo Pocket Detail for Citizen / Rebel / Techwear */}
                {(gmodPresetId === 'gmod_citizen' ||
                  gmodPresetId === 'gmod_rebel' ||
                  (!gmodPresetId && customArchetype === 'techwear_vest')) && (
                  <mesh
                    position={[side === 'left' ? -0.072 : 0.072, -0.21, 0.01]}
                    scale={[0.024, 0.11, 0.088]}
                    geometry={SHARED_ROUNDED_BOX_GEO}
                    material={trousersMat}
                  />
                )}

                <group ref={kneeRef} position={[0, -0.41, 0]}>
                  <mesh geometry={SHARED_KNEE_CAP_GEO} material={trousersMat} />

                  {/* Tactical Knee Pads for Rebel Scout */}
                  {gmodPresetId === 'gmod_rebel' && (
                    <mesh
                      position={[0, 0.005, 0.056]}
                      scale={[0.078, 0.084, 0.026]}
                      geometry={SHARED_ROUNDED_BOX_GEO}
                      material={leatherBeltMat}
                    />
                  )}

                  <mesh geometry={SHARED_CALF_SCULPT_GEO} material={trousersMat} />
                  <mesh
                    position={[0, -0.375, 0]}
                    rotation={[Math.PI / 2, 0, 0]}
                    geometry={SHARED_ANKLE_HEM_GEO}
                    material={trousersMat}
                  />

                  {/* Grounded Footwear (Sole bottom at world Y = 0.000) */}
                  <group position={[0, -0.442, 0.028]}>
                    {isCombatBoot && (
                      <mesh
                        position={[0, 0.056, -0.028]}
                        geometry={SHARED_BOOT_SHAFT_GEO}
                        material={footwearUpperMat}
                      />
                    )}
                    <mesh geometry={SHARED_BOOT_UPPER_GEO} material={footwearUpperMat} />
                    {!isCombatBoot && !isDressFootwear && (
                      <mesh
                        position={[0, 0.032, -0.026]}
                        rotation={[Math.PI / 2, 0, 0]}
                        geometry={SHARED_SNEAKER_COLLAR_GEO}
                        material={accentClothMat}
                      />
                    )}
                    <mesh
                      position={[0, -0.008, 0.068]}
                      scale={[1.0, 0.56, 0.92]}
                      geometry={SHARED_BOOT_TOE_GEO}
                      material={isCombatBoot || isDressFootwear ? footwearUpperMat : soleRubberMat}
                    />
                    {!isDressFootwear &&
                      [0.026, 0.052, 0.076].map((lz, lIdx) => (
                        <mesh
                          key={lIdx}
                          position={[0, 0.041 - lIdx * 0.004, lz]}
                          scale={[0.052, 0.008, 0.010]}
                          geometry={SHARED_ROUNDED_BOX_GEO}
                          material={isCombatBoot ? leatherBeltMat : shirtWhiteMat}
                        />
                      ))}
                    <mesh
                      position={[0, -0.034, 0]}
                      geometry={SHARED_BOOT_SOLE_GEO}
                      material={soleRubberMat}
                    />
                  </group>
                </group>
              </group>
            )}
          </group>
        ))}
      </group>
    </group>
  );
};
