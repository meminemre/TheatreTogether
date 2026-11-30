import React, { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { Instances, Instance } from '@react-three/drei';
import {
  createLobbyCarpetTexture,
  createPolishedMarbleFloorTexture,
  createDarkWoodTexture,
  createGlowingSignTexture,
  createTheaterCarpetTexture,
  createTilesTexture,
  createMoviePosterTexture
} from '../../utils/proceduralTextures';
import {
  BoothControlState,
  CinemaLightingMode,
  CinemaState,
  MutablePlayerTarget,
  OkeyTableState,
  QueueItem,
  SeatInfo,
  SideDoorsMode,
  SurroundSoundMode,
  TheaterOccupancy
} from '../../types/cinema';
import { theaterSurroundSound } from '../../audio/theaterSurroundSound';
import { playSitSound } from '../../audio/soundEffects';
import {
  Okey101Table3D,
  OKEY_SEATS_CONFIG,
  OKEY_TABLE_WORLD_POS
} from './Okey101Table3D';

// Interactive popcorn bucket position on the Concession & Ticket Stand on the left lobby side (facing +X inward toward center walkway)
export const POPCORN_BUCKET_WORLD_POS: [number, number, number] = [-10.1, 1.3, 12.25];

// Projection Balcony console & quick-access portal coordinates
export const BOOTH_CONSOLE_WORLD_POS: [number, number, number] = [0.0, 7.8, -2.55];
export const BOOTH_ACCESS_LOWER_POS: [number, number, number] = [-12.6, 0.0, -0.85];
export const BOOTH_ACCESS_TIER6_POS: [number, number, number] = [-7.8, 5.1, -0.85];
export const BOOTH_ACCESS_UPPER_POS: [number, number, number] = [-4.65, 7.8, -0.85];

export interface BoothAimedButtonInfo {
  id: string;
  label: string;
  localX: number;
  localZ: number;
  w: number;
  h: number;
}

class BoothConsoleAimController {
  private aimedButton: BoothAimedButtonInfo | null = null;
  private handlers: Record<string, () => void> = {};

  public setHandlers(handlers: Record<string, () => void>) {
    this.handlers = handlers;
  }

  public setAimedButton(btn: BoothAimedButtonInfo | null) {
    this.aimedButton = btn;
  }

  public getAimedButton(): BoothAimedButtonInfo | null {
    return this.aimedButton;
  }

  public triggerAimedButton(): boolean {
    if (!this.aimedButton) return false;
    const fn = this.handlers[this.aimedButton.id];
    if (fn) {
      playSitSound();
      fn();
      return true;
    }
    return false;
  }
}

export const boothConsoleAimController = new BoothConsoleAimController();

const BOOTH_BUTTON_LAYOUT: BoothAimedButtonInfo[] = [
  // Left Wing Panel (panel center X = -1.64)
  { id: 'left_light_auto', label: 'IŞIK: OTO MOD', localX: -1.64 - 0.375, localZ: -0.1, w: 0.22, h: 0.21 },
  { id: 'left_light_dim', label: 'IŞIK: FİLM (KARART)', localX: -1.64 - 0.125, localZ: -0.1, w: 0.22, h: 0.21 },
  { id: 'left_light_intermission', label: 'IŞIK: LOŞ (MOLA IŞIĞI)', localX: -1.64 + 0.125, localZ: -0.1, w: 0.22, h: 0.21 },
  { id: 'left_light_bright', label: 'IŞIK: TAM AYDINLIK', localX: -1.64 + 0.375, localZ: -0.1, w: 0.22, h: 0.21 },
  { id: 'left_ltcgi_0', label: 'LTCGI EKRAN IŞIĞI: %0 (KAPALI)', localX: -1.64 - 0.375, localZ: 0.2, w: 0.22, h: 0.21 },
  { id: 'left_ltcgi_50', label: 'LTCGI EKRAN IŞIĞI: %50', localX: -1.64 - 0.125, localZ: 0.2, w: 0.22, h: 0.21 },
  { id: 'left_ltcgi_85', label: 'LTCGI EKRAN IŞIĞI: %85', localX: -1.64 + 0.125, localZ: 0.2, w: 0.22, h: 0.21 },
  { id: 'left_ltcgi_100', label: 'LTCGI EKRAN IŞIĞI: %100', localX: -1.64 + 0.375, localZ: 0.2, w: 0.22, h: 0.21 },

  // Center Master Touch-Deck Panel (panel center X = 0.0)
  { id: 'center_top_play', label: 'OYNAT / DURAKLAT', localX: 0.68, localZ: -0.24, w: 0.64, h: 0.15 },
  { id: 'center_play_pause', label: '⏸ DURAKLAT / ▶ OYNAT', localX: -0.75, localZ: -0.01, w: 0.47, h: 0.19 },
  { id: 'center_skip', label: '⏭ VİDEOYU ATLA (SIRADAKİ)', localX: -0.25, localZ: -0.01, w: 0.47, h: 0.19 },
  { id: 'center_break', label: '🍿 +5 DK MOLA BAŞLAT', localX: 0.25, localZ: -0.01, w: 0.47, h: 0.19 },
  { id: 'center_autoplay', label: 'OTO-GEÇİŞ: AÇ / KAPAT', localX: 0.75, localZ: -0.01, w: 0.47, h: 0.19 },
  { id: 'center_sintel', label: '🎬 SINTEL (4K) OYNAT', localX: -0.75, localZ: 0.22, w: 0.47, h: 0.18 },
  { id: 'center_bbb', label: '🐰 BIG BUCK BUNNY OYNAT', localX: -0.25, localZ: 0.22, w: 0.47, h: 0.18 },
  { id: 'center_retro', label: '🎞️ RETRO SİNEMA OYNAT', localX: 0.25, localZ: 0.22, w: 0.47, h: 0.18 },
  { id: 'center_skip_bottom', label: '⏭ SIRADAKİ FİLME GEÇ', localX: 0.75, localZ: 0.22, w: 0.47, h: 0.18 },

  // Right Wing Panel (panel center X = +1.64)
  { id: 'right_audio_stereo', label: 'SES: 2.0 STEREO', localX: 1.64 - 0.32, localZ: -0.1, w: 0.29, h: 0.21 },
  { id: 'right_audio_5_1', label: 'SES: 5.1 SURROUND', localX: 1.64 + 0.0, localZ: -0.1, w: 0.29, h: 0.21 },
  { id: 'right_audio_7_1', label: 'SES: 7.1 IMAX SURROUND', localX: 1.64 + 0.32, localZ: -0.1, w: 0.29, h: 0.21 },
  { id: 'right_doors_auto', label: 'KAPI: OTOMATİK SENSÖRLÜ', localX: 1.64 - 0.32, localZ: 0.2, w: 0.29, h: 0.21 },
  { id: 'right_doors_open', label: 'KAPI: SÜREKLİ AÇIK TUT', localX: 1.64 + 0.0, localZ: 0.2, w: 0.29, h: 0.21 },
  { id: 'right_break_5m', label: '+5 DK MOLA BAŞLAT', localX: 1.64 + 0.32, localZ: 0.2, w: 0.29, h: 0.21 }
];

// Shared static geometries & lightweight materials for ultra-low CPU/GPU draw calls
const SEAT_PEDESTAL_GEO = new THREE.CylinderGeometry(0.08, 0.12, 0.36, 8);
const SEAT_CUSHION_GEO = new THREE.BoxGeometry(0.78, 0.14, 0.68);
const SEAT_BACKREST_GEO = new THREE.BoxGeometry(0.76, 0.84, 0.16);
const SEAT_HEADREST_GEO = new THREE.BoxGeometry(0.62, 0.22, 0.18);
const SEAT_ARMREST_GEO = new THREE.BoxGeometry(0.11, 0.09, 0.62);
const SEAT_CUPHOLDER_GEO = new THREE.CylinderGeometry(0.055, 0.05, 0.11, 10);

// VIP Cinema Daybed / Lounge Bed shared geometries
const BED_BASE_GEO = new THREE.BoxGeometry(2.1, 0.18, 2.15);
const BED_MATTRESS_GEO = new THREE.BoxGeometry(1.98, 0.18, 2.02);
const BED_BLANKET_GEO = new THREE.BoxGeometry(2.0, 0.2, 1.18);
const BED_BOLSTER_GEO = new THREE.BoxGeometry(0.84, 0.26, 0.42);
const BED_SIDETABLE_GEO = new THREE.CylinderGeometry(0.28, 0.24, 0.46, 12);

const SEAT_PEDESTAL_MAT = new THREE.MeshLambertMaterial({ color: '#141418' });
const SEAT_CUSHION_MAT = new THREE.MeshLambertMaterial({ color: '#ffffff' });
const SEAT_BACKREST_MAT = new THREE.MeshLambertMaterial({ color: '#ffffff' });
const SEAT_HEADREST_MAT = new THREE.MeshLambertMaterial({ color: '#18181b' });
const SEAT_ARMREST_MAT = new THREE.MeshLambertMaterial({ color: '#222228' });
const SEAT_CUPHOLDER_MAT = new THREE.MeshStandardMaterial({
  color: '#09090b',
  roughness: 0.3,
  metalness: 0.8
});

const BED_FRAME_MAT = new THREE.MeshStandardMaterial({
  color: '#1c1917',
  roughness: 0.55,
  metalness: 0.15
});
const BED_PILLOW_MAT = new THREE.MeshLambertMaterial({ color: '#f8fafc' });

const STEP_BOX_GEO = new THREE.BoxGeometry(1, 1, 1);
const SCONCE_FRAME_GEO = new THREE.BoxGeometry(0.1, 0.9, 0.35);
const SCONCE_GLOW_GEO = new THREE.BoxGeometry(0.06, 0.7, 0.25);
const SCONCE_FRAME_MAT = new THREE.MeshLambertMaterial({ color: '#d97776' });
const LED_AMBER_MAT = new THREE.MeshBasicMaterial({ color: '#f59e0b' });
const LED_CYAN_MAT = new THREE.MeshBasicMaterial({ color: '#38bdf8' });
const LED_EMERALD_MAT = new THREE.MeshBasicMaterial({ color: '#10b981' });

// Retro-Modern Lobby Neon Strip Materials (#ff2a6d hot pink & #05d9e8 electric cyan)
const NEON_PINK_MAT = new THREE.MeshBasicMaterial({ color: '#ff2a6d' });
const NEON_CYAN_MAT = new THREE.MeshBasicMaterial({ color: '#05d9e8' });
const WARM_SPOTLIGHT_BULB_MAT = new THREE.MeshBasicMaterial({ color: '#fffaed' });
const CHROME_METAL_MAT = new THREE.MeshStandardMaterial({
  color: '#f1f5f9',
  metalness: 0.95,
  roughness: 0.12
});
const BRUSHED_METAL_MAT = new THREE.MeshStandardMaterial({
  color: '#cbd5e1',
  metalness: 0.85,
  roughness: 0.22
});
const PADDED_LEATHER_DOOR_MAT = new THREE.MeshStandardMaterial({
  color: '#181216',
  roughness: 0.62,
  metalness: 0.12
});
const RED_VELVET_ROPE_MAT = new THREE.MeshStandardMaterial({
  color: '#be123c',
  roughness: 0.65,
  metalness: 0.08
});
const RED_VELVET_DRAPE_MAT = new THREE.MeshStandardMaterial({
  color: '#9f1239',
  roughness: 0.7,
  metalness: 0.05
});
const GOLD_BRASS_MAT = new THREE.MeshStandardMaterial({
  color: '#fbbf24',
  metalness: 0.88,
  roughness: 0.2
});
const MATTE_ACOUSTIC_WALL_MAT = new THREE.MeshLambertMaterial({
  color: '#06080f',
  side: THREE.DoubleSide
});

function createVelvetRopeGeometry(
  start: [number, number, number],
  end: [number, number, number],
  sag = 0.16
): THREE.TubeGeometry {
  const p0 = new THREE.Vector3(...start);
  const p2 = new THREE.Vector3(...end);
  const mid = new THREE.Vector3().addVectors(p0, p2).multiplyScalar(0.5);
  mid.y -= sag;
  const curve = new THREE.CatmullRomCurve3([p0, mid, p2]);
  return new THREE.TubeGeometry(curve, 14, 0.028, 8, false);
}

interface CinemaMapProps {
  onSeatSelect?: (seat: SeatInfo) => void;
  onPopcornInteract?: () => void;
  onBoothConsoleInteract?: () => void;
  occupiedSeats?: Record<string, string>;
  currentSeatId?: string | null;
  selfId?: string;
  playersRef?: React.MutableRefObject<Record<string, MutablePlayerTarget>>;
  isVideoPlaying?: boolean;
  lightingMode?: CinemaLightingMode;
  boothState?: BoothControlState;
  onUpdateBoothState?: (updates: Partial<BoothControlState>) => void;
  cinemaState?: CinemaState;
  queue?: QueueItem[];
  onPlayVideo?: (videoId: string, title: string, url: string) => void;
  onAddToQueue?: (videoId: string, title: string, url: string) => void;
  onSkipVideo?: () => void;
  onTogglePlayback?: () => void;
  onTriggerBreak5m?: () => void;
  doorsOpenAmountRef?: React.MutableRefObject<number>;
  occupancy?: TheaterOccupancy;
  okeyState?: OkeyTableState;
}

/**
 * 6 Steep IMAX Stadium Risers (+0.85m vertical elevation per row) behind the Front-Row VIP Cinema Beds:
 * Guarantees 100% unobstructed sightlines over the heads of seated players in front!
 */
export const TIERS = [
  { tier: 1, z: -13.6, y: 0.85, zMin: -14.7, zMax: -12.5 },
  { tier: 2, z: -11.4, y: 1.70, zMin: -12.5, zMax: -10.3 },
  { tier: 3, z: -9.2, y: 2.55, zMin: -10.3, zMax: -8.1 },
  { tier: 4, z: -7.0, y: 3.40, zMin: -8.1, zMax: -5.9 },
  { tier: 5, z: -4.8, y: 4.25, zMin: -5.9, zMax: -3.7 },
  { tier: 6, z: -2.6, y: 5.10, zMin: -3.7, zMax: -1.5 }
];

// Double VIP Cinema Bed Loungers in the Front Lounge Tier (Z = -17.2, Y = 0.0)
export const VIP_BED_UNITS = [
  { id: 'bed-unit-1', centerX: -7.2, z: -17.2 },
  { id: 'bed-unit-2', centerX: -2.5, z: -17.2 },
  { id: 'bed-unit-3', centerX: 2.5, z: -17.2 },
  { id: 'bed-unit-4', centerX: 7.2, z: -17.2 }
];

/**
 * Map elevation & stadium riser calculation:
 * Supports:
 * - Grand Lobby (Z >= 0 -> Y = 0)
 * - Open-Front VIP Control Balcony at Top-Rear of Auditorium (Y = 7.80, Z in [-3.3, -0.15], X in [-5.8, 5.8])
 * - Left & Right Balcony Access Stairs connecting Tier 6 (Y = 5.10) up into the Control Balcony (Y = 7.80)
 * - Left & Right Side-Aisle Entrances & Stepped Stadium Aisles (X in [-12.2, -7.8] and [7.8, 12.2])
 * - 6 Steep IMAX Stadium Risers (+0.85m per row)
 * - Front VIP Cinema Bed Lounge Floor (Z in [-24.2, -14.7] -> Y = 0)
 * - Deep Recessed IMAX Stage Platform (Z < -24.2 -> Y = 0.75)
 */
export function getFloorHeight(x: number, z: number, currentY = 0): number {
  // 1. Grand Lobby: Z >= 0 (Floor strictly at Y = 0)
  if (z >= 0) {
    return 0;
  }

  // 2. Open-Front VIP Control Balcony at Top-Rear of Auditorium (Y = 7.80, X in [-5.25, +5.25], Z in [-3.22, -0.18])
  if (currentY >= 6.4 && Math.abs(x) <= 5.25 && z >= -3.22 && z <= -0.18) {
    return 7.8;
  }

  // 3. Mezzanine Balcony Access Stairs along rear wall (Z in [-1.45, -0.18], |X| from 7.20 -> 5.20, Y from 5.10 -> 7.80)
  // Guard prevents upward teleportation if player walks underneath from Tier 6 center.
  if (currentY >= 4.4 && z >= -1.45 && z <= -0.18 && Math.abs(x) >= 5.08 && Math.abs(x) <= 7.32) {
    const stairProgress = Math.max(0, Math.min(1, (7.20 - Math.abs(x)) / 2.0));
    const stairY = 5.1 + stairProgress * 2.7;
    if (currentY >= 6.4 || Math.abs(stairY - currentY) <= 1.25) {
      return stairY;
    }
  }

  // 4. Deep Recessed IMAX Stage Platform (Z < -24.2)
  if (z < -24.2) {
    return 0.75;
  }

  // 5. Front VIP Cinema Bed Lounge & Front Cross-Aisle (Z <= -14.7 -> Floor strictly at Y = 0)
  if (z <= -14.7) {
    return 0;
  }

  // 6. Flat Side Entrance Aisles from Left Door (X = -10) and Right Door (X = +10) strictly at Y = 0
  if (Math.abs(x) >= 8.4) {
    return 0;
  }

  // 7. Continuous Top-Rear Tier 6 Deck & Corner Landings (Z in [-1.5, 0], |X| <= 8.4)
  // Connects both Center Stairs and Left/Right Side Stairs seamlessly at Y = 5.10 with zero cliff drop.
  if (z > -1.5) {
    return 5.1;
  }

  // 8. Continuous Stair Ramp Collider for Center Stairs (|X| <= 1.0) and Side Stairs (|X| in [7.0, 8.4]):
  // Smoothly slopes from VIP floor (Y = 0 at Z = -14.7) up to Tier 6 deck (Y = 5.10 at Z = -1.5)
  const isCenterAisle = Math.abs(x) <= 1.0;
  const isSideAisle = Math.abs(x) >= 7.0 && Math.abs(x) <= 8.4;
  if ((isCenterAisle || isSideAisle) && z >= -14.7 && z <= -1.5) {
    return ((z - -14.7) / 13.2) * 5.1;
  }

  // 9. 6 Steep IMAX Stadium Seating Risers (+0.85m elevation per tier)
  for (const t of TIERS) {
    if (z <= t.zMax && z >= t.zMin) {
      return t.y;
    }
  }

  return 0;
}

// Bounding-box collision logic for TheatreTogether layout (Doors NEVER lock; always passable)
let globalSideDoorsMode: SideDoorsMode = 'auto';
export function setGlobalDoorsLocked(_locked: boolean, _mode?: SideDoorsMode) {
  // Doors are permanently unlocked per user request: "kapı kilitlenmesin hiçbir şekilde"
  globalSideDoorsMode = 'auto';
}

export function checkPlayerCollision(x: number, z: number, currentY = 0): boolean {
  // Exterior walls boundary: X is [-14.3, 14.3]
  if (x < -14.3 || x > 14.3) return false;

  // Elevated Open-Front Control Balcony & Upper Mezzanine Stairs (Y >= 6.3)
  if (currentY >= 6.3) {
    const inBalcony = Math.abs(x) <= 5.12 && z >= -3.05 && z <= -0.22;
    const onBalconyStairs =
      Math.abs(x) >= 5.02 && Math.abs(x) <= 7.45 && z >= -1.38 && z <= -0.22;
    return inBalcony || onBalconyStairs;
  }

  // Tier 6 Rear Deck & Lower Mezzanine Stair Transition Guard (4.4 <= Y < 6.3)
  if (currentY >= 4.4) {
    // Protective outer balustrade along |X| = 8.4 separating Tier 6 Corner Landings from Y = 0 hallways
    if (z >= -1.55 && Math.abs(x) > 8.28) {
      return false;
    }
    // Closed stair flank wall beneath upper mezzanine steps (forces clean entry from the foot at |X| >= 6.7)
    if (z >= -1.46 && Math.abs(x) >= 4.95 && Math.abs(x) <= 6.65 && currentY < 5.5) {
      return false;
    }
  }

  // 1. Grand Lobby bounds: Z from 0.4 to 24.5
  if (z > 0.4 && z <= 24.5) {
    // Collide with Left-Side Popcorn & Drink Concession Stand (X in [-13.8, -9.8], Z in [10.0, 17.0])
    if (x >= -13.8 && x <= -9.8 && z >= 10.0 && z <= 17.0) {
      return false;
    }
    // Collide with Right-Side Okey 101 Table Center (X = 10.4, Z = 13.5, radius 0.88m)
    if (
      Math.hypot(x - OKEY_TABLE_WORLD_POS[0], z - OKEY_TABLE_WORLD_POS[2]) < 0.88
    ) {
      return false;
    }
    return true;
  }

  // 2. Automated Side-Aisle Acoustic Double Doorways at Z = 0 (Left Door at X = -10.0, Right Door at X = +10.0)
  if (z >= -0.42 && z <= 0.42) {
    const inLeftDoorway = x >= -11.85 && x <= -8.15;
    const inRightDoorway = x >= 8.15 && x <= 11.85;
    return inLeftDoorway || inRightDoorway;
  }

  // 3. Main IMAX Auditorium bounds: Z from -25.0 to -0.42
  if (z < -0.42 && z >= -25.0) {
    return true;
  }

  return false;
}

// Complete Seating Configuration:
// - 8 VIP Front-Row Cinema Bed Loungers (Row 0, Z = -17.2, Y = 0.0, isBed = true)
// - 48 Steep Stadium VIP Recliners across 6 Risers (Flanking the Center Staircase)
// - 2 Open-Front VIP Control Balcony Director's Seats (Row 7, Y = 7.80, Z = -1.65)
export const SEATS_CONFIG: SeatInfo[] = [];

// 1. Populate VIP Front-Row Cinema Beds (isBed: true)
VIP_BED_UNITS.forEach((unit, unitIdx) => {
  SEATS_CONFIG.push({
    id: `bed-${unitIdx + 1}-L`,
    tier: 0,
    row: 0,
    col: unitIdx * 2 + 1,
    position: [unit.centerX - 0.48, 0.0, unit.z],
    rotation: 0,
    isBed: true,
    label: `VIP Cinema Bed ${unitIdx + 1}A`
  });
  SEATS_CONFIG.push({
    id: `bed-${unitIdx + 1}-R`,
    tier: 0,
    row: 0,
    col: unitIdx * 2 + 2,
    position: [unit.centerX + 0.48, 0.0, unit.z],
    rotation: 0,
    isBed: true,
    label: `VIP Cinema Bed ${unitIdx + 1}B`
  });
});

// 2. Populate 6 Steep Stadium Risers (+0.85m per row) with Center Stairs (|X| <= 0.95) and Side Stairs
const LEFT_SEATS_X = [-5.8, -4.4, -3.0, -1.6];
const RIGHT_SEATS_X = [1.6, 3.0, 4.4, 5.8];

TIERS.forEach((t) => {
  const rowOffset = t.tier % 2 === 0 ? 0.12 : -0.12;

  LEFT_SEATS_X.forEach((baseX, colIdx) => {
    const x = baseX + rowOffset;
    SEATS_CONFIG.push({
      id: `seat-r${t.tier}-L${colIdx + 1}`,
      tier: t.tier,
      row: t.tier,
      col: colIdx + 1,
      position: [x, t.y, t.z],
      rotation: 0,
      isBed: false,
      label: `Row ${t.tier} • Seat L${colIdx + 1}`
    });
  });

  RIGHT_SEATS_X.forEach((baseX, colIdx) => {
    const x = baseX + rowOffset;
    SEATS_CONFIG.push({
      id: `seat-r${t.tier}-R${colIdx + 1}`,
      tier: t.tier,
      row: t.tier,
      col: colIdx + 5,
      position: [x, t.y, t.z],
      rotation: 0,
      isBed: false,
      label: `Row ${t.tier} • Seat R${colIdx + 1}`
    });
  });
});

// 3. Populate 2 VIP Director's Chairs inside the Open-Front Control Balcony (Y = 7.80, Z = -1.65)
[
  { id: 'balcony-vip-L', x: -2.35, label: 'VIP Balcony Director Seat L' },
  { id: 'balcony-vip-R', x: 2.35, label: 'VIP Balcony Director Seat R' }
].forEach((bSeat, idx) => {
  SEATS_CONFIG.push({
    id: bSeat.id,
    tier: 7,
    row: 7,
    col: idx + 1,
    position: [bSeat.x, 7.8, -1.65],
    rotation: 0,
    isBed: false,
    label: bSeat.label
  });
});

const STADIUM_RECLINER_SEATS = SEATS_CONFIG.filter((s) => !s.isBed && !s.isOkeySeat);
const CINEMA_BED_SEATS = SEATS_CONFIG.filter((s) => s.isBed);

// 4. Populate 4 Turkish Café Okey 101 Table Chairs in the Lobby opposite the Popcorn Stand
OKEY_SEATS_CONFIG.forEach((oSeat) => {
  SEATS_CONFIG.push(oSeat);
});

// Recessed Ceiling Spotlight Grid Coordinates in the Grand Lobby (Z > 0)
const LOBBY_SPOTLIGHT_GRID: [number, number][] = [
  [-10.0, 3.5],
  [0.0, 3.5],
  [10.0, 3.5],
  [-8.5, 9.5],
  [0.0, 9.5],
  [8.5, 9.5],
  [0.0, 15.0],
  [8.5, 15.0],
  [-8.5, 20.5],
  [0.0, 20.5],
  [8.5, 20.5]
];

// Velvet Stanchion Posts guiding the T-shaped Lobby Red Carpet to the Left (X=-10) and Right (X=+10) Auditorium Entrances
const STANCHION_POSTS: [number, number][] = [
  [-2.85, 22.0],
  [-2.85, 17.5],
  [-2.85, 13.0],
  [-2.85, 8.5],
  [-2.85, 5.2],
  [-6.8, 5.2],
  [2.85, 22.0],
  [2.85, 17.5],
  [2.85, 13.0],
  [2.85, 8.5],
  [2.85, 5.2],
  [6.8, 5.2]
];

const STANCHION_ROPE_PAIRS: [[number, number, number], [number, number, number]][] = [
  [
    [-2.85, 0.88, 22.0],
    [-2.85, 0.88, 17.5]
  ],
  [
    [-2.85, 0.88, 17.5],
    [-2.85, 0.88, 13.0]
  ],
  [
    [-2.85, 0.88, 8.5],
    [-2.85, 0.88, 5.2]
  ],
  [
    [-2.85, 0.88, 5.2],
    [-6.8, 0.88, 5.2]
  ],
  [
    [2.85, 0.88, 22.0],
    [2.85, 0.88, 17.5]
  ],
  [
    [2.85, 0.88, 17.5],
    [2.85, 0.88, 13.0]
  ],
  [
    [2.85, 0.88, 13.0],
    [2.85, 0.88, 8.5]
  ],
  [
    [2.85, 0.88, 8.5],
    [2.85, 0.88, 5.2]
  ],
  [
    [2.85, 0.88, 5.2],
    [6.8, 0.88, 5.2]
  ]
];

export const CinemaMap: React.FC<CinemaMapProps> = ({
  onSeatSelect,
  onPopcornInteract,
  onBoothConsoleInteract,
  occupiedSeats = {},
  currentSeatId,
  playersRef,
  isVideoPlaying = false,
  lightingMode = 'auto',
  boothState,
  onUpdateBoothState,
  cinemaState,
  queue = [],
  onPlayVideo,
  onAddToQueue,
  onSkipVideo,
  onTogglePlayback,
  onTriggerBreak5m,
  doorsOpenAmountRef,
  occupancy,
  okeyState
}) => {
  const { camera, gl } = useThree();

  // Refs for Left (X = -10, Z = 0) and Right (X = +10, Z = 0) Automated Acoustic Double Doors
  const leftEntranceLeftLeafRef = useRef<THREE.Group>(null);
  const leftEntranceRightLeafRef = useRef<THREE.Group>(null);
  const rightEntranceLeftLeafRef = useRef<THREE.Group>(null);
  const rightEntranceRightLeafRef = useRef<THREE.Group>(null);
  const leftDoorOpenAngleRef = useRef<number>(0);
  const rightDoorOpenAngleRef = useRef<number>(0);

  // Emissive Wall Sconce material reference (Zero dynamic light overhead)
  const sconceGlowMatRef = useRef<THREE.MeshBasicMaterial>(null);

  // 3D Crosshair Aim Highlight Ring on the Sloped Projection Booth Console
  const aimHighlightMeshRef = useRef<THREE.Mesh>(null);
  const camRayDirRef = useRef<THREE.Vector3>(new THREE.Vector3());

  useEffect(() => {
    boothConsoleAimController.setHandlers({
      left_light_auto: () => onUpdateBoothState?.({ lightingOverride: 'auto' }),
      left_light_dim: () => onUpdateBoothState?.({ lightingOverride: 'dim' }),
      left_light_intermission: () => onUpdateBoothState?.({ lightingOverride: 'intermission' }),
      left_light_bright: () => onUpdateBoothState?.({ lightingOverride: 'bright' }),
      left_ltcgi_0: () => onUpdateBoothState?.({ ltcgiIntensity: 0.0 }),
      left_ltcgi_50: () => onUpdateBoothState?.({ ltcgiIntensity: 0.5 }),
      left_ltcgi_85: () => onUpdateBoothState?.({ ltcgiIntensity: 0.85 }),
      left_ltcgi_100: () => onUpdateBoothState?.({ ltcgiIntensity: 1.0 }),

      center_top_play: () => onTogglePlayback?.(),
      center_play_pause: () => onTogglePlayback?.(),
      center_skip: () => onSkipVideo?.(),
      center_break: () => onTriggerBreak5m?.(),
      center_autoplay: () =>
        onUpdateBoothState?.({ autoPlayNext: !(boothState?.autoPlayNext ?? true) }),
      center_sintel: () =>
        onPlayVideo?.(
          'eRsGyueVLvQ',
          'Sintel — Third Open Movie by Blender Foundation',
          'https://www.youtube.com/watch?v=eRsGyueVLvQ'
        ),
      center_bbb: () =>
        onPlayVideo?.(
          'aqz-KE-bpKQ',
          'Big Buck Bunny 60fps 4K — Blender Open Movie',
          'https://www.youtube.com/watch?v=aqz-KE-bpKQ'
        ),
      center_retro: () =>
        onPlayVideo?.(
          'cWGEvYd8y_c',
          '1980s Retro Drive-In Movie Theater Intro & Countdowns',
          'https://www.youtube.com/watch?v=cWGEvYd8y_c'
        ),
      center_skip_bottom: () => onSkipVideo?.(),

      right_audio_stereo: () => {
        onUpdateBoothState?.({ audioSurroundMode: 'stereo' });
        theaterSurroundSound.setSurroundMode('stereo');
      },
      right_audio_5_1: () => {
        onUpdateBoothState?.({ audioSurroundMode: 'surround_5_1' });
        theaterSurroundSound.setSurroundMode('surround_5_1');
      },
      right_audio_7_1: () => {
        onUpdateBoothState?.({ audioSurroundMode: 'surround_7_1' });
        theaterSurroundSound.setSurroundMode('surround_7_1');
      },
      right_doors_auto: () => onUpdateBoothState?.({ doorsMode: 'auto', doorsLocked: false }),
      right_doors_open: () =>
        onUpdateBoothState?.({ doorsMode: 'locked_open', doorsLocked: false }),
      right_break_5m: () => onTriggerBreak5m?.()
    });
  }, [
    boothState?.autoPlayNext,
    onUpdateBoothState,
    onTogglePlayback,
    onSkipVideo,
    onTriggerBreak5m,
    onPlayVideo
  ]);

  // Procedural textures
  const lobbyCarpetTex = useMemo(() => createLobbyCarpetTexture(), []);
  const polishedMarbleTex = useMemo(() => createPolishedMarbleFloorTexture(), []);
  const darkWoodTex = useMemo(() => createDarkWoodTexture(), []);
  const theaterCarpetTex = useMemo(() => createTheaterCarpetTexture(), []);
  const tilesTex = useMemo(() => createTilesTexture(), []);

  // Glowing Neon & Warm Marquee Signs
  const concessionsSignTex = useMemo(
    () =>
      createGlowingSignTexture(
        'POPCORN & DRINKS',
        'FRESH HOT POPCORN • ICE COLD SODA • VIP SNACKS',
        {
          bgColor: '#160d08',
          borderColor: '#fbbf24',
          textColor: '#fffaed',
          glowColor: '#f59e0b'
        }
      ),
    []
  );

  const auditoriumLeftSignTex = useMemo(
    () =>
      createGlowingSignTexture('AUDITORIUM L', 'LEFT AISLE • IMAX 7.1 • VIP BEDS', {
        bgColor: '#14050c',
        borderColor: '#ff2a6d',
        textColor: '#fffaed',
        glowColor: '#ff2a6d'
      }),
    []
  );

  const auditoriumRightSignTex = useMemo(
    () =>
      createGlowingSignTexture('AUDITORIUM R', 'RIGHT AISLE • IMAX 7.1 • VIP BEDS', {
        bgColor: '#06121e',
        borderColor: '#05d9e8',
        textColor: '#fffaed',
        glowColor: '#05d9e8'
      }),
    []
  );

  const centerLobbyMuralsTex = useMemo(
    () =>
      createGlowingSignTexture(
        'GRAND IMAX THEATRE',
        'ENTER VIA LEFT OR RIGHT SIDE AISLE DOORS',
        {
          bgColor: '#0f0c1b',
          borderColor: '#fbbf24',
          textColor: '#fffaed',
          glowColor: '#f59e0b'
        }
      ),
    []
  );

  const boothEnterSignTex = useMemo(
    () =>
      createGlowingSignTexture(
        'PROJEKSİYON BALKONU',
        '[E] HIZLI GEÇİŞ • MERDİVEN VEYA ASANSÖR',
        {
          bgColor: '#07131f',
          borderColor: '#38bdf8',
          textColor: '#f0f9ff',
          glowColor: '#0ea5e9'
        }
      ),
    []
  );

  const boothExitSignTex = useMemo(
    () =>
      createGlowingSignTexture(
        'SALONA İN',
        '[E] ZEMİN KATA DÖN • VEYA MERDİVENDEN İN',
        {
          bgColor: '#07131f',
          borderColor: '#10b981',
          textColor: '#ecfdf5',
          glowColor: '#10b981'
        }
      ),
    []
  );

  // Materials
  const polishedMarbleMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        map: polishedMarbleTex,
        roughness: 0.14,
        metalness: 0.35
      }),
    [polishedMarbleTex]
  );

  const redVelvetRunnerMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        map: lobbyCarpetTex,
        roughness: 0.72,
        metalness: 0.05
      }),
    [lobbyCarpetTex]
  );

  const darkWoodMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        map: darkWoodTex,
        roughness: 0.42,
        metalness: 0.12
      }),
    [darkWoodTex]
  );

  const theaterCarpetMat = useMemo(
    () => new THREE.MeshLambertMaterial({ map: theaterCarpetTex }),
    [theaterCarpetTex]
  );
  const tilesMat = useMemo(
    () => new THREE.MeshStandardMaterial({ map: tilesTex, roughness: 0.25, metalness: 0.2 }),
    [tilesTex]
  );

  const ropeGeometries = useMemo(
    () => STANCHION_ROPE_PAIRS.map(([a, b]) => createVelvetRopeGeometry(a, b, 0.17)),
    []
  );

  const poster1 = useMemo(
    () =>
      createMoviePosterTexture('THEATRE TOGETHER', 'IMAX 7.1 Surround', 'Watch With Friends', {
        bg1: '#0f172a',
        bg2: '#1e1b4b',
        accent: '#05d9e8',
        text: '#ffffff'
      }),
    []
  );

  const poster2 = useMemo(
    () =>
      createMoviePosterTexture('SYNTH OVERDRIVE', 'Neon Dreamers', 'Feel The Velocity', {
        bg1: '#431407',
        bg2: '#831843',
        accent: '#ff2a6d',
        text: '#fef08a'
      }),
    []
  );

  const poster3 = useMemo(
    () =>
      createMoviePosterTexture('COSMIC ODYSSEY', 'Event Horizon', 'Beyond The Stars', {
        bg1: '#090d16',
        bg2: '#581c87',
        accent: '#c084fc',
        text: '#f8fafc'
      }),
    []
  );

  const poster4 = useMemo(
    () =>
      createMoviePosterTexture('SPATIAL ACOUSTICS', 'VIP Cinema Beds', 'Grab The Popcorn', {
        bg1: '#14532d',
        bg2: '#164e63',
        accent: '#22c55e',
        text: '#ffffff'
      }),
    []
  );

  const posterConfigs = useMemo(
    () => [
      { pos: [-14.72, 3.6, 5.5] as [number, number, number], rotY: Math.PI / 2, tex: poster1 },
      { pos: [-14.72, 3.6, 20.5] as [number, number, number], rotY: Math.PI / 2, tex: poster2 },
      { pos: [14.72, 3.6, 6.5] as [number, number, number], rotY: -Math.PI / 2, tex: poster3 },
      { pos: [14.72, 3.6, 17.5] as [number, number, number], rotY: -Math.PI / 2, tex: poster4 }
    ],
    [poster1, poster2, poster3, poster4]
  );

  /**
   * 60 FPS Client-Side Automation Loop:
   * 1. Proximity Sensor Automated Left (X = -10, Z = 0) & Right (X = +10, Z = 0) Acoustic Double Doors (2.8m sensor radius, lerp to 85°)
   * 2. Automated Auditorium House / Wall Sconce Lighting (fades to 0.02 when video plays, restores to 0.65 on pause/break)
   */
  useFrame((_, rawDelta) => {
    const delta = Math.min(rawDelta, 0.05);
    // User requested: "Kapı kilitlemeyide kaldır kapı kilitlenmesin hiçbir şekilde"
    const doorsMode: SideDoorsMode =
      boothState?.doorsMode === 'locked_open' ? 'locked_open' : 'auto';
    setGlobalDoorsLocked(false, doorsMode);

    // 1. Check proximity of local player or any multiplayer peer to Left Door [-10, 0, 0] and Right Door [10, 0, 0]
    let minLeftDist = Infinity;
    let minRightDist = Infinity;
    if (playersRef?.current) {
      for (const id in playersRef.current) {
        const p = playersRef.current[id];
        if (p) {
          const dL = Math.hypot(p.targetPos.x - -10.0, p.targetPos.z - 0);
          const dR = Math.hypot(p.targetPos.x - 10.0, p.targetPos.z - 0);
          if (dL < minLeftDist) minLeftDist = dL;
          if (dR < minRightDist) minRightDist = dR;
        }
      }
    }
    const camLeftDist = Math.hypot(camera.position.x - -10.0, camera.position.z - 0);
    const camRightDist = Math.hypot(camera.position.x - 10.0, camera.position.z - 0);
    if (camLeftDist < minLeftDist) minLeftDist = camLeftDist;
    if (camRightDist < minRightDist) minRightDist = camRightDist;

    const shouldOpenLeft = minLeftDist < 3.8;
    const shouldOpenRight = minRightDist < 3.8;

    const maxOpenRadians = THREE.MathUtils.degToRad(85);
    const targetLeftAngle = shouldOpenLeft ? maxOpenRadians : 0.0;
    const targetRightAngle = shouldOpenRight ? maxOpenRadians : 0.0;

    leftDoorOpenAngleRef.current = THREE.MathUtils.damp(
      leftDoorOpenAngleRef.current,
      targetLeftAngle,
      7.5,
      delta
    );
    rightDoorOpenAngleRef.current = THREE.MathUtils.damp(
      rightDoorOpenAngleRef.current,
      targetRightAngle,
      7.5,
      delta
    );

    const openFraction = THREE.MathUtils.clamp(
      Math.max(leftDoorOpenAngleRef.current, rightDoorOpenAngleRef.current) / maxOpenRadians,
      0,
      1
    );
    if (doorsOpenAmountRef) {
      doorsOpenAmountRef.current = openFraction;
    }

    if (leftEntranceLeftLeafRef.current) {
      leftEntranceLeftLeafRef.current.rotation.y = leftDoorOpenAngleRef.current;
    }
    if (leftEntranceRightLeafRef.current) {
      leftEntranceRightLeafRef.current.rotation.y = -leftDoorOpenAngleRef.current;
    }
    if (rightEntranceLeftLeafRef.current) {
      rightEntranceLeftLeafRef.current.rotation.y = rightDoorOpenAngleRef.current;
    }
    if (rightEntranceRightLeafRef.current) {
      rightEntranceRightLeafRef.current.rotation.y = -rightDoorOpenAngleRef.current;
    }

    // 2. Automated & Synchronized House / Sconce Lights inside the Auditorium
    const override = boothState?.lightingOverride ?? 'auto';
    if (override === 'auto' && lightingMode === 'concert_mode') {
      if (sconceGlowMatRef.current) {
        const t = Date.now() * 0.001;
        const hue = (t * 0.15) % 1;
        sconceGlowMatRef.current.color.setHSL(hue, 0.95, 0.58);
      }
    } else {
      let targetHouseIntensity = 0.65;
      if (override === 'dim') {
        targetHouseIntensity = 0.02;
      } else if (override === 'intermission') {
        targetHouseIntensity = 0.65;
      } else if (override === 'bright') {
        targetHouseIntensity = 1.35;
      } else if (lightingMode === 'cinema_dim') {
        targetHouseIntensity = 0.08;
      } else if (lightingMode === 'maintenance') {
        targetHouseIntensity = 1.35;
      } else {
        targetHouseIntensity = isVideoPlaying ? 0.02 : 0.65;
      }

      if (sconceGlowMatRef.current) {
        const glowScalar = THREE.MathUtils.clamp(targetHouseIntensity / 0.65, 0.08, 1.0);
        sconceGlowMatRef.current.color.setRGB(
          0.99 * glowScalar,
          0.92 * glowScalar,
          0.52 * glowScalar
        );
      }
    }

    // 3. Crosshair Raycast onto Sloped Projection Booth Console ([0, 8.76, -2.63], rotX = 0.24)
    let matchedBtn: BoothAimedButtonInfo | null = null;
    if (
      camera.position.y >= 6.4 &&
      camera.position.z <= 1.2 &&
      camera.position.z >= -4.8 &&
      Math.abs(camera.position.x) <= 4.5
    ) {
      camera.getWorldDirection(camRayDirRef.current);
      const cosA = Math.cos(-0.24);
      const sinA = Math.sin(-0.24);
      const relX = camera.position.x - 0.0;
      const relY = camera.position.y - 8.76;
      const relZ = camera.position.z - -2.63;

      const locOy = relY * cosA - relZ * sinA;
      const locOz = relY * sinA + relZ * cosA;
      const locDy = camRayDirRef.current.y * cosA - camRayDirRef.current.z * sinA;
      const locDz = camRayDirRef.current.y * sinA + camRayDirRef.current.z * cosA;

      if (Math.abs(locDy) > 0.01) {
        const t = (0.052 - locOy) / locDy;
        if (t > 0.15 && t < 5.2) {
          const hitX = relX + camRayDirRef.current.x * t;
          const hitZ = locOz + locDz * t;

          if (Math.abs(hitX) <= 2.38 && Math.abs(hitZ) <= 0.52) {
            let bestScore = Infinity;
            for (const b of BOOTH_BUTTON_LAYOUT) {
              const halfW = b.w * 0.5 + 0.045;
              const halfH = b.h * 0.5 + 0.045;
              const dx = Math.abs(hitX - b.localX);
              const dz = Math.abs(hitZ - b.localZ);
              if (dx <= halfW && dz <= halfH) {
                const distSq = dx * dx + dz * dz;
                if (distSq < bestScore) {
                  bestScore = distSq;
                  matchedBtn = b;
                }
              }
            }
          }
        }
      }
    }

    boothConsoleAimController.setAimedButton(matchedBtn);
    if (aimHighlightMeshRef.current) {
      if (matchedBtn) {
        aimHighlightMeshRef.current.visible = true;
        aimHighlightMeshRef.current.position.set(matchedBtn.localX, 0.054, matchedBtn.localZ);
        aimHighlightMeshRef.current.scale.set(
          matchedBtn.w + 0.024,
          0.006,
          matchedBtn.h + 0.024
        );
      } else {
        aimHighlightMeshRef.current.visible = false;
      }
    }
  });

  const activeLightingOverride = boothState?.lightingOverride ?? 'auto';
  const activeLtcgiPct = Math.round((boothState?.ltcgiIntensity ?? 0.85) * 100);
  const activeAudioMode = boothState?.audioSurroundMode ?? 'surround_7_1';
  const activeDoorsMode: SideDoorsMode =
    boothState?.doorsMode === 'locked_open' ? 'locked_open' : 'auto';
  const isPlayingNow = Boolean(
    cinemaState?.playing && !cinemaState?.isPaused && !cinemaState?.scheduledBreak?.isActive
  );
  const isBreakActive = Boolean(cinemaState?.scheduledBreak?.isActive);
  const isAutoPlayOn = Boolean(boothState?.autoPlayNext ?? true);

  // =========================================================================
  // FLUSH-MOUNTED 4K RETINA PROJECTION DESK DISPLAY TEXTURES (Zero Floating UI)
  // =========================================================================
  const maxAnisotropy = useMemo(() => {
    try {
      return Math.min(16, gl.capabilities.getMaxAnisotropy() || 8);
    } catch {
      return 8;
    }
  }, [gl]);

  const boothTextures = useMemo(() => {
    const leftCanvas = document.createElement('canvas');
    leftCanvas.width = 1024;
    leftCanvas.height = 720;
    const leftTex = new THREE.CanvasTexture(leftCanvas);
    leftTex.colorSpace = THREE.SRGBColorSpace;
    leftTex.anisotropy = maxAnisotropy;
    leftTex.minFilter = THREE.LinearFilter;
    leftTex.magFilter = THREE.LinearFilter;

    const centerCanvas = document.createElement('canvas');
    centerCanvas.width = 2048;
    centerCanvas.height = 720;
    const centerTex = new THREE.CanvasTexture(centerCanvas);
    centerTex.colorSpace = THREE.SRGBColorSpace;
    centerTex.anisotropy = maxAnisotropy;
    centerTex.minFilter = THREE.LinearFilter;
    centerTex.magFilter = THREE.LinearFilter;

    const rightCanvas = document.createElement('canvas');
    rightCanvas.width = 1024;
    rightCanvas.height = 720;
    const rightTex = new THREE.CanvasTexture(rightCanvas);
    rightTex.colorSpace = THREE.SRGBColorSpace;
    rightTex.anisotropy = maxAnisotropy;
    rightTex.minFilter = THREE.LinearFilter;
    rightTex.magFilter = THREE.LinearFilter;

    return {
      leftCanvas,
      leftTex,
      centerCanvas,
      centerTex,
      rightCanvas,
      rightTex
    };
  }, [maxAnisotropy]);

  // Redraw crisp Retina 3D desk panels whenever playback, queue, lighting, LTCGI, or audio state changes
  useEffect(() => {
    const drawRoundedRect = (
      ctx: CanvasRenderingContext2D,
      x: number,
      y: number,
      w: number,
      h: number,
      r: number
    ) => {
      ctx.beginPath();
      ctx.moveTo(x + r, y);
      ctx.lineTo(x + w - r, y);
      ctx.quadraticCurveTo(x + w, y, x + w, y + r);
      ctx.lineTo(x + w, y + h - r);
      ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
      ctx.lineTo(x + r, y + h);
      ctx.quadraticCurveTo(x, y + h, x, y + h - r);
      ctx.lineTo(x, y + r);
      ctx.quadraticCurveTo(x, y, x + r, y);
      ctx.closePath();
    };

    // -----------------------------------------------------------------------
    // 1. LEFT WING PANEL (1024 x 720 -> 1.04m x 0.74m)
    // -----------------------------------------------------------------------
    {
      const { leftCanvas, leftTex } = boothTextures;
      const ctx = leftCanvas.getContext('2d');
      if (ctx) {
        const CW = leftCanvas.width;
        const CH = leftCanvas.height;
        const PW = 1.04;
        const PH = 0.74;

        ctx.fillStyle = '#070b14';
        ctx.fillRect(0, 0, CW, CH);

        // Outer neon frame
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
        ctx.lineWidth = 6;
        drawRoundedRect(ctx, 10, 10, CW - 20, CH - 20, 24);
        ctx.stroke();

        // Section 1 Header
        ctx.fillStyle = '#38bdf8';
        ctx.font = 'bold 28px Inter, system-ui, sans-serif';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText('SALON IŞIK MODU', 42, 58);

        // Section 2 Header
        ctx.fillStyle = '#c084fc';
        ctx.fillText(`LTCGI EKRAN IŞIĞI (%${activeLtcgiPct})`, 42, 405);

        const leftButtons = [
          { x: -0.375, z: -0.1, w: 0.22, h: 0.21, label: 'OTO', sub: 'Otomatik', active: activeLightingOverride === 'auto', color: '#38bdf8' },
          { x: -0.125, z: -0.1, w: 0.22, h: 0.21, label: 'FİLM', sub: 'Karart', active: activeLightingOverride === 'dim', color: '#a855f7' },
          { x: 0.125, z: -0.1, w: 0.22, h: 0.21, label: 'LOŞ', sub: 'Mola Işığı', active: activeLightingOverride === 'intermission', color: '#f59e0b' },
          { x: 0.375, z: -0.1, w: 0.22, h: 0.21, label: 'TAM', sub: 'Aydınlık', active: activeLightingOverride === 'bright', color: '#facc15' },
          { x: -0.375, z: 0.2, w: 0.22, h: 0.21, label: '%0', sub: 'Kapalı', active: activeLtcgiPct <= 5, color: '#64748b' },
          { x: -0.125, z: 0.2, w: 0.22, h: 0.21, label: '%50', sub: 'Orta', active: activeLtcgiPct > 5 && activeLtcgiPct <= 60, color: '#38bdf8' },
          { x: 0.125, z: 0.2, w: 0.22, h: 0.21, label: '%85', sub: 'Sinema', active: activeLtcgiPct > 60 && activeLtcgiPct < 95, color: '#a855f7' },
          { x: 0.375, z: 0.2, w: 0.22, h: 0.21, label: '%100', sub: 'Maks', active: activeLtcgiPct >= 95, color: '#05d9e8' }
        ];

        for (const b of leftButtons) {
          const cx = ((b.x + PW / 2) / PW) * CW;
          const cy = ((b.z + PH / 2) / PH) * CH;
          const rw = (b.w / PW) * CW;
          const rh = (b.h / PH) * CH;
          const rx = cx - rw / 2;
          const ry = cy - rh / 2;

          ctx.fillStyle = b.active ? b.color : '#111827';
          drawRoundedRect(ctx, rx, ry, rw, rh, 18);
          ctx.fill();

          ctx.lineWidth = b.active ? 5 : 3;
          ctx.strokeStyle = b.active ? '#ffffff' : 'rgba(148, 163, 184, 0.35)';
          ctx.stroke();

          ctx.fillStyle = b.active ? '#030712' : '#f8fafc';
          ctx.font = 'bold 34px Inter, system-ui, sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(b.label, cx, cy - 14);

          ctx.fillStyle = b.active ? '#0f172a' : '#94a3b8';
          ctx.font = '600 21px Inter, system-ui, sans-serif';
          ctx.fillText(b.sub, cx, cy + 28);
        }

        leftTex.needsUpdate = true;
      }
    }

    // -----------------------------------------------------------------------
    // 2. CENTER TOUCH-DECK PANEL (2048 x 720 -> 2.12m x 0.74m)
    // -----------------------------------------------------------------------
    {
      const { centerCanvas, centerTex } = boothTextures;
      const ctx = centerCanvas.getContext('2d');
      if (ctx) {
        const CW = centerCanvas.width;
        const CH = centerCanvas.height;
        const PW = 2.12;
        const PH = 0.74;

        ctx.fillStyle = '#060a12';
        ctx.fillRect(0, 0, CW, CH);

        ctx.strokeStyle = 'rgba(5, 217, 232, 0.55)';
        ctx.lineWidth = 6;
        drawRoundedRect(ctx, 10, 10, CW - 20, CH - 20, 26);
        ctx.stroke();

        // Top Header Background Box (z = -0.24, height = 0.18m)
        const headerY = ((-0.24 + PH / 2) / PH) * CH;
        const headerH = (0.18 / PH) * CH;
        ctx.fillStyle = '#0f172a';
        drawRoundedRect(ctx, 36, headerY - headerH / 2, CW - 72, headerH, 20);
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = 'rgba(255,255,255,0.12)';
        ctx.stroke();

        // Status Dot & Label
        ctx.fillStyle = isBreakActive ? '#f59e0b' : isPlayingNow ? '#10b981' : '#f59e0b';
        ctx.beginPath();
        ctx.arc(82, headerY - 24, 14, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#38bdf8';
        ctx.font = 'bold 24px Inter, system-ui, sans-serif';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        const statusStr = isBreakActive
          ? 'MOLA AKTİF  •  IMAX PROJEKSİYON KONSOLU'
          : isPlayingNow
          ? 'OYNATILIYOR  •  IMAX PROJEKSİYON KONSOLU'
          : 'DURAKLATILDI  •  IMAX PROJEKSİYON KONSOLU';
        ctx.fillText(statusStr, 112, headerY - 24);

        // Movie Title
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 34px Inter, system-ui, sans-serif';
        const rawTitle = cinemaState?.title || 'Sintel — Blender Open Movie';
        const cleanTitle = rawTitle.length > 44 ? rawTitle.slice(0, 42) + '...' : rawTitle;
        ctx.fillText(cleanTitle, 68, headerY + 24);

        // Queue Badge
        ctx.fillStyle = '#94a3b8';
        ctx.font = '600 24px Inter, system-ui, sans-serif';
        ctx.fillText(`Sırada: ${queue.length} Video`, 1050, headerY + 24);

        // All interactive buttons on Center Touch-Deck ([E] key activation)
        const centerButtons = [
          // Top-right Quick Play/Pause Status Button (x = +0.68, z = -0.24, w = 0.64, h = 0.15)
          {
            x: 0.68,
            z: -0.24,
            w: 0.64,
            h: 0.15,
            title: '[E] TUŞU İLE KONTROL ET',
            sub: 'İstediğin Tuşa Bakıp [E] Bas',
            bg: '#0284c7',
            border: '#7dd3fc',
            textColor: '#ffffff'
          },
          // Row 2: Transport Controls (z = -0.01, h = 0.19)
          {
            x: -0.75,
            z: -0.01,
            w: 0.47,
            h: 0.19,
            title: isPlayingNow ? '⏸ DURAKLAT [E]' : '▶ OYNAT [E]',
            sub: isPlayingNow ? 'Filmi Durdur' : 'Filmi Başlat',
            bg: isPlayingNow ? '#d97706' : '#059669',
            border: '#ffffff',
            textColor: '#ffffff'
          },
          {
            x: -0.25,
            z: -0.01,
            w: 0.47,
            h: 0.19,
            title: '⏭ VİDEOYU ATLA [E]',
            sub: `Sıradaki Video (${queue.length})`,
            bg: '#1e293b',
            border: '#38bdf8',
            textColor: '#f8fafc'
          },
          {
            x: 0.25,
            z: -0.01,
            w: 0.47,
            h: 0.19,
            title: '🍿 +5 DK MOLA [E]',
            sub: isBreakActive ? 'Mola Devam Ediyor' : 'Anında Fuaye Molası',
            bg: isBreakActive ? '#b91c1c' : '#78350f',
            border: '#fbbf24',
            textColor: '#fef3c7'
          },
          {
            x: 0.75,
            z: -0.01,
            w: 0.47,
            h: 0.19,
            title: isAutoPlayOn ? 'OTO-GEÇİŞ: AÇIK' : 'OTO-GEÇİŞ: KAPALI',
            sub: '[E] Kuyruk Oto-İlerleme',
            bg: isAutoPlayOn ? '#065f46' : '#1f2937',
            border: isAutoPlayOn ? '#34d399' : '#64748b',
            textColor: '#ffffff'
          },
          // Row 3: Quick Video Presets (z = +0.22, h = 0.18)
          {
            x: -0.75,
            z: 0.22,
            w: 0.47,
            h: 0.18,
            title: '🎬 SINTEL 4K [E]',
            sub: cinemaState?.videoId === 'eRsGyueVLvQ' ? '● Şu An Oynatılıyor' : 'Hemen Oynat',
            bg: cinemaState?.videoId === 'eRsGyueVLvQ' ? '#0284c7' : '#0f172a',
            border: '#38bdf8',
            textColor: '#ffffff'
          },
          {
            x: -0.25,
            z: 0.22,
            w: 0.47,
            h: 0.18,
            title: '🐰 BIG BUCK BUNNY [E]',
            sub: cinemaState?.videoId === 'aqz-KE-bpKQ' ? '● Şu An Oynatılıyor' : 'Hemen Oynat (60FPS)',
            bg: cinemaState?.videoId === 'aqz-KE-bpKQ' ? '#0284c7' : '#0f172a',
            border: '#38bdf8',
            textColor: '#ffffff'
          },
          {
            x: 0.25,
            z: 0.22,
            w: 0.47,
            h: 0.18,
            title: '🎞️ RETRO SİNEMA [E]',
            sub: cinemaState?.videoId === 'cWGEvYd8y_c' ? '● Şu An Oynatılıyor' : 'Hemen Oynat',
            bg: cinemaState?.videoId === 'cWGEvYd8y_c' ? '#0284c7' : '#0f172a',
            border: '#38bdf8',
            textColor: '#ffffff'
          },
          {
            x: 0.75,
            z: 0.22,
            w: 0.47,
            h: 0.18,
            title: '⏭ SIRADAKİ FİLM [E]',
            sub: 'Kuyruktaki Filme Geç',
            bg: '#0891b2',
            border: '#67e8f9',
            textColor: '#ffffff'
          }
        ];

        for (const b of centerButtons) {
          const cx = ((b.x + PW / 2) / PW) * CW;
          const cy = ((b.z + PH / 2) / PH) * CH;
          const rw = (b.w / PW) * CW;
          const rh = (b.h / PH) * CH;
          const rx = cx - rw / 2;
          const ry = cy - rh / 2;

          ctx.fillStyle = b.bg;
          drawRoundedRect(ctx, rx, ry, rw, rh, 18);
          ctx.fill();

          ctx.lineWidth = 4;
          ctx.strokeStyle = b.border;
          ctx.stroke();

          ctx.fillStyle = b.textColor;
          ctx.font = 'bold 30px Inter, system-ui, sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(b.title, cx, cy - 14);

          ctx.fillStyle = 'rgba(241, 245, 249, 0.85)';
          ctx.font = '600 21px Inter, system-ui, sans-serif';
          ctx.fillText(b.sub, cx, cy + 24);
        }

        centerTex.needsUpdate = true;
      }
    }

    // -----------------------------------------------------------------------
    // 3. RIGHT WING PANEL (1024 x 720 -> 1.04m x 0.74m)
    // -----------------------------------------------------------------------
    {
      const { rightCanvas, rightTex } = boothTextures;
      const ctx = rightCanvas.getContext('2d');
      if (ctx) {
        const CW = rightCanvas.width;
        const CH = rightCanvas.height;
        const PW = 1.04;
        const PH = 0.74;

        ctx.fillStyle = '#070b14';
        ctx.fillRect(0, 0, CW, CH);

        ctx.strokeStyle = 'rgba(16, 185, 129, 0.45)';
        ctx.lineWidth = 6;
        drawRoundedRect(ctx, 10, 10, CW - 20, CH - 20, 24);
        ctx.stroke();

        ctx.fillStyle = '#10b981';
        ctx.font = 'bold 28px Inter, system-ui, sans-serif';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText('7.1 SURROUND SES SİSTEMİ', 42, 58);

        ctx.fillStyle = '#f59e0b';
        ctx.fillText('SALON KAPILARI & ANINDA MOLA', 42, 405);

        const rightButtons = [
          { x: -0.32, z: -0.1, w: 0.29, h: 0.21, label: 'STEREO', sub: '2.0 Standart', active: activeAudioMode === 'stereo', color: '#38bdf8' },
          { x: 0.0, z: -0.1, w: 0.29, h: 0.21, label: '5.1 SES', sub: 'Sinema', active: activeAudioMode === 'surround_5_1', color: '#10b981' },
          { x: 0.32, z: -0.1, w: 0.29, h: 0.21, label: '7.1 IMAX', sub: 'Tam Uzamsal', active: activeAudioMode === 'surround_7_1', color: '#05d9e8' },
          { x: -0.32, z: 0.2, w: 0.29, h: 0.21, label: 'KAPI: OTO', sub: 'Sensörlü', active: activeDoorsMode === 'auto', color: '#10b981' },
          { x: 0.0, z: 0.2, w: 0.29, h: 0.21, label: 'KAPI: AÇIK', sub: 'Sürekli Açık', active: activeDoorsMode === 'locked_open', color: '#38bdf8' },
          { x: 0.32, z: 0.2, w: 0.29, h: 0.21, label: '+5DK MOLA', sub: 'Ara Başlat', active: isBreakActive, color: '#f59e0b' }
        ];

        for (const b of rightButtons) {
          const cx = ((b.x + PW / 2) / PW) * CW;
          const cy = ((b.z + PH / 2) / PH) * CH;
          const rw = (b.w / PW) * CW;
          const rh = (b.h / PH) * CH;
          const rx = cx - rw / 2;
          const ry = cy - rh / 2;

          ctx.fillStyle = b.active ? b.color : '#111827';
          drawRoundedRect(ctx, rx, ry, rw, rh, 18);
          ctx.fill();

          ctx.lineWidth = b.active ? 5 : 3;
          ctx.strokeStyle = b.active ? '#ffffff' : 'rgba(148, 163, 184, 0.35)';
          ctx.stroke();

          ctx.fillStyle = b.active ? '#030712' : '#f8fafc';
          ctx.font = 'bold 31px Inter, system-ui, sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(b.label, cx, cy - 14);

          ctx.fillStyle = b.active ? '#0f172a' : '#94a3b8';
          ctx.font = '600 21px Inter, system-ui, sans-serif';
          ctx.fillText(b.sub, cx, cy + 28);
        }

        rightTex.needsUpdate = true;
      }
    }
  }, [
    boothTextures,
    activeLightingOverride,
    activeLtcgiPct,
    activeAudioMode,
    activeDoorsMode,
    isPlayingNow,
    isBreakActive,
    isAutoPlayOn,
    cinemaState?.title,
    cinemaState?.videoId,
    queue.length
  ]);

  // Dynamic 3D Lobby Occupancy Monitor Canvas Texture (1024 x 512)
  const occupancyTexture = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 1024;
    canvas.height = 512;
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = maxAnisotropy;
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    return { canvas, tex };
  }, [maxAnisotropy]);

  useEffect(() => {
    const { canvas, tex } = occupancyTexture;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const CW = canvas.width;
    const CH = canvas.height;

    const drawRounded = (x: number, y: number, w: number, h: number, r: number) => {
      ctx.beginPath();
      ctx.moveTo(x + r, y);
      ctx.lineTo(x + w - r, y);
      ctx.quadraticCurveTo(x + w, y, x + w, y + r);
      ctx.lineTo(x + w, y + h - r);
      ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
      ctx.lineTo(x + r, y + h);
      ctx.quadraticCurveTo(x, y + h, x, y + h - r);
      ctx.lineTo(x, y + r);
      ctx.quadraticCurveTo(x, y, x + r, y);
      ctx.closePath();
    };

    // Deep obsidian background
    ctx.fillStyle = '#070b14';
    ctx.fillRect(0, 0, CW, CH);

    // Subtle background grid
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.04)';
    ctx.lineWidth = 1;
    for (let x = 32; x < CW; x += 32) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, CH);
      ctx.stroke();
    }
    for (let y = 32; y < CH; y += 32) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(CW, y);
      ctx.stroke();
    }

    // Outer cyber borders
    ctx.strokeStyle = 'rgba(5, 217, 232, 0.55)';
    ctx.lineWidth = 6;
    drawRounded(8, 8, CW - 16, CH - 16, 20);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255, 42, 109, 0.35)';
    ctx.lineWidth = 2;
    drawRounded(16, 16, CW - 32, CH - 32, 16);
    ctx.stroke();

    // Top Header Bar
    ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
    drawRounded(28, 24, CW - 56, 64, 12);
    ctx.fill();

    // Static Status Indicator Dot
    ctx.fillStyle = '#10b981';
    ctx.beginPath();
    ctx.arc(58, 56, 9, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 24px Inter, system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('CANLI DOLULUK PANELİ  •  LIVE OCCUPANCY', 80, 56);

    ctx.textAlign = 'right';
    ctx.font = 'bold 20px monospace';
    ctx.fillStyle = '#38bdf8';
    ctx.fillText(`TOPLAM: ${occupancy?.total ?? 1} KİŞİ`, CW - 48, 56);

    // Meter Cards
    const cardY = 104;
    const cardW = 464;
    const cardH = 310;

    // Card 1: Auditorium Seated (Emerald Green)
    const card1X = 32;
    ctx.fillStyle = '#062419';
    drawRounded(card1X, cardY, cardW, cardH, 16);
    ctx.fill();

    ctx.strokeStyle = 'rgba(16, 185, 129, 0.65)';
    ctx.lineWidth = 4;
    drawRounded(card1X, cardY, cardW, cardH, 16);
    ctx.stroke();

    ctx.fillStyle = '#059669';
    drawRounded(card1X + 24, cardY + 20, cardW - 48, 42, 8);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 20px Inter, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('🪑 SALONDA OTURANLAR', card1X + cardW / 2, cardY + 41);

    ctx.fillStyle = '#34d399';
    ctx.font = 'bold 118px monospace';
    ctx.shadowColor = '#10b981';
    ctx.shadowBlur = 18;
    ctx.fillText(String(occupancy?.auditoriumSeated ?? 0), card1X + cardW / 2, cardY + 175);
    ctx.shadowBlur = 0;

    ctx.fillStyle = '#a7f3d0';
    ctx.font = '600 20px Inter, system-ui, sans-serif';
    ctx.fillText('Koltukta / Yatakta İzleyenler', card1X + cardW / 2, cardY + 245);
    ctx.fillStyle = '#6ee7b7';
    ctx.font = '16px monospace';
    ctx.fillText('SEATED IN AUDITORIUM', card1X + cardW / 2, cardY + 276);

    // Card 2: Lobby Wandering (Cyan)
    const card2X = 528;
    ctx.fillStyle = '#082338';
    drawRounded(card2X, cardY, cardW, cardH, 16);
    ctx.fill();

    ctx.strokeStyle = 'rgba(56, 189, 248, 0.65)';
    ctx.lineWidth = 4;
    drawRounded(card2X, cardY, cardW, cardH, 16);
    ctx.stroke();

    ctx.fillStyle = '#0284c7';
    drawRounded(card2X + 24, cardY + 20, cardW - 48, 42, 8);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 20px Inter, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('🚶 LOBİDE GEZENLER', card2X + cardW / 2, cardY + 41);

    ctx.fillStyle = '#38bdf8';
    ctx.font = 'bold 118px monospace';
    ctx.shadowColor = '#0284c7';
    ctx.shadowBlur = 18;
    ctx.fillText(String(occupancy?.lobbyWandering ?? 1), card2X + cardW / 2, cardY + 175);
    ctx.shadowBlur = 0;

    ctx.fillStyle = '#bae6fd';
    ctx.font = '600 20px Inter, system-ui, sans-serif';
    ctx.fillText('Fuaye & Büfe Alanında Gezenler', card2X + cardW / 2, cardY + 245);
    ctx.fillStyle = '#7dd3fc';
    ctx.font = '16px monospace';
    ctx.fillText('WANDERING IN LOBBY', card2X + cardW / 2, cardY + 276);

    // Footer info bar
    ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
    drawRounded(28, 432, CW - 56, 56, 10);
    ctx.fill();

    ctx.fillStyle = '#94a3b8';
    ctx.font = '500 18px Inter, system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('📍 Konum: Ana Lobi Giriş Holü • Salon A Girişi', 52, 460);

    ctx.textAlign = 'right';
    ctx.fillStyle = '#facc15';
    ctx.fillText('🍿 Taze Mısır & İçecekler Büfede Mevcut', CW - 52, 460);

    tex.needsUpdate = true;
  }, [occupancy, occupancyTexture]);

  return (
    <group>
      {/* ========================================================================= */}
      {/* 1. BRIGHT, WARM & DETAILED GRAND CINEMA ENTRANCE LOBBY (Z: 0 to 25)       */}
      {/* ========================================================================= */}

      {/* 1A. Polished Dark Marble Tile Base Floor (Y = 0) */}
      <mesh position={[0, 0, 12.5]} rotation={[-Math.PI / 2, 0, 0]} material={polishedMarbleMat}>
        <planeGeometry args={[30, 25]} />
      </mesh>

      {/* 1B. T-Shaped Red Velvet Runner Carpet Routing Players to Left (X=-10) & Right (X=+10) Doors */}
      {/* Main Stem from Lobby Entrance (Z = 24.8) to Crossbar Junction (Z = 4.6) */}
      <mesh position={[0, 0.02, 14.7]} rotation={[-Math.PI / 2, 0, 0]} material={redVelvetRunnerMat}>
        <planeGeometry args={[5.2, 20.2]} />
      </mesh>
      <mesh position={[-2.62, 0.023, 14.7]} rotation={[-Math.PI / 2, 0, 0]} material={GOLD_BRASS_MAT}>
        <planeGeometry args={[0.1, 20.2]} />
      </mesh>
      <mesh position={[2.62, 0.023, 14.7]} rotation={[-Math.PI / 2, 0, 0]} material={GOLD_BRASS_MAT}>
        <planeGeometry args={[0.1, 20.2]} />
      </mesh>

      {/* Horizontal T-Crossbar Runner (X: -12.0 to +12.0, Z: 1.0 to 4.8) */}
      <mesh position={[0, 0.021, 2.9]} rotation={[-Math.PI / 2, 0, 0]} material={redVelvetRunnerMat}>
        <planeGeometry args={[24.0, 3.8]} />
      </mesh>
      <mesh position={[0, 0.024, 4.82]} rotation={[-Math.PI / 2, 0, 0]} material={GOLD_BRASS_MAT}>
        <planeGeometry args={[24.0, 0.09]} />
      </mesh>
      <mesh position={[0, 0.024, 0.98]} rotation={[-Math.PI / 2, 0, 0]} material={GOLD_BRASS_MAT}>
        <planeGeometry args={[16.4, 0.09]} />
      </mesh>

      {/* Left & Right Doorway Carpet Approaches (at X = -10.0 and X = +10.0, Z = -1.2 to +1.2) */}
      <mesh position={[-10.0, 0.022, 0.0]} rotation={[-Math.PI / 2, 0, 0]} material={redVelvetRunnerMat}>
        <planeGeometry args={[3.6, 2.4]} />
      </mesh>
      <mesh position={[10.0, 0.022, 0.0]} rotation={[-Math.PI / 2, 0, 0]} material={redVelvetRunnerMat}>
        <planeGeometry args={[3.6, 2.4]} />
      </mesh>

      {/* 1C. Fully Enclosed Architectural Lobby Ceiling (Y = 8.5) + Full Roof Enclosure at Y = 16.5 */}
      <mesh position={[0, 8.5, 12.5]} rotation={[Math.PI / 2, 0, 0]}>
        <planeGeometry args={[30, 25]} />
        <meshStandardMaterial color="#1a1829" roughness={0.6} side={THREE.DoubleSide} />
      </mesh>
      {/* Upper Roof Shell Over Lobby (Y = 16.5) so no exterior gap ever exists */}
      <mesh position={[0, 16.5, 12.5]} rotation={[Math.PI / 2, 0, 0]} material={MATTE_ACOUSTIC_WALL_MAT}>
        <planeGeometry args={[30.4, 25.4]} />
      </mesh>

      {[3.5, 9.5, 15.0, 20.5].map((beamZ, idx) => (
        <mesh key={`cbeam-z-${idx}`} position={[0, 8.42, beamZ]}>
          <boxGeometry args={[29.4, 0.14, 0.35]} />
          <meshStandardMaterial color="#27233a" roughness={0.5} />
        </mesh>
      ))}
      {[-8.5, 0, 8.5].map((beamX, idx) => (
        <mesh key={`cbeam-x-${idx}`} position={[beamX, 8.42, 12.5]}>
          <boxGeometry args={[0.35, 0.14, 24.4]} />
          <meshStandardMaterial color="#27233a" roughness={0.5} />
        </mesh>
      ))}

      {/* Recessed Ceiling Spotlight Rows + Floor Light Pools */}
      {LOBBY_SPOTLIGHT_GRID.map(([sx, sz], idx) => (
        <group key={`spot-${idx}`}>
          <mesh position={[sx, 8.34, sz]} material={CHROME_METAL_MAT}>
            <cylinderGeometry args={[0.36, 0.42, 0.08, 16]} />
          </mesh>
          <mesh position={[sx, 8.29, sz]} rotation={[Math.PI / 2, 0, 0]} material={WARM_SPOTLIGHT_BULB_MAT}>
            <circleGeometry args={[0.28, 16]} />
          </mesh>
          <mesh position={[sx, 0.026, sz]} rotation={[-Math.PI / 2, 0, 0]}>
            <circleGeometry args={[2.1, 20]} />
            <meshBasicMaterial
              color="#fde68a"
              transparent
              opacity={0.075}
              blending={THREE.AdditiveBlending}
              depthWrite={false}
            />
          </mesh>
        </group>
      ))}

      {/* Single Central Ceiling Point Light Illuminating the Grand Lobby (Low GPU Fragment Cost) */}
      <pointLight position={[0, 7.6, 12.5]} intensity={20} distance={28} color="#fffaed" />

      {/* 1D. Retro-Modern Neon Strip Accents Along Lobby Ceiling Perimeter */}
      <mesh position={[-14.65, 8.15, 12.5]} material={NEON_PINK_MAT}>
        <boxGeometry args={[0.08, 0.08, 24.2]} />
      </mesh>
      <mesh position={[14.65, 8.15, 12.5]} material={NEON_PINK_MAT}>
        <boxGeometry args={[0.08, 0.08, 24.2]} />
      </mesh>
      <mesh position={[0, 8.15, 24.65]} material={NEON_CYAN_MAT}>
        <boxGeometry args={[29.2, 0.08, 0.08]} />
      </mesh>
      <mesh position={[0, 8.15, 0.38]} material={NEON_CYAN_MAT}>
        <boxGeometry args={[29.2, 0.08, 0.08]} />
      </mesh>

      {/* 1E. Full-Height Lobby Perimeter Walls (Y: 0 to 16.5) & Warm Wainscoting */}
      <mesh position={[-15, 8.25, 12.5]}>
        <boxGeometry args={[0.5, 16.5, 25]} />
        <meshStandardMaterial color="#1f1b2e" roughness={0.5} />
      </mesh>
      <mesh position={[15, 8.25, 12.5]}>
        <boxGeometry args={[0.5, 16.5, 25]} />
        <meshStandardMaterial color="#1f1b2e" roughness={0.5} />
      </mesh>
      <mesh position={[0, 8.25, 25]}>
        <boxGeometry args={[30.5, 16.5, 0.5]} />
        <meshStandardMaterial color="#1f1b2e" roughness={0.5} />
      </mesh>

      <mesh position={[-14.7, 1.1, 12.5]} material={darkWoodMat}>
        <boxGeometry args={[0.12, 2.2, 24.6]} />
      </mesh>
      <mesh position={[14.7, 1.1, 12.5]} material={darkWoodMat}>
        <boxGeometry args={[0.12, 2.2, 24.6]} />
      </mesh>

      {/* ========================================================================= */}
      {/* 2. CHROME STANCHIONS & VELVET ROPES FLANKING THE T-SHAPED RED CARPET      */}
      {/* ========================================================================= */}

      {STANCHION_POSTS.map(([px, pz], idx) => (
        <group key={`stanchion-${idx}`} position={[px, 0, pz]}>
          <mesh position={[0, 0.03, 0]} material={CHROME_METAL_MAT}>
            <cylinderGeometry args={[0.22, 0.25, 0.06, 14]} />
          </mesh>
          <mesh position={[0, 0.5, 0]} material={CHROME_METAL_MAT}>
            <cylinderGeometry args={[0.038, 0.038, 0.92, 12]} />
          </mesh>
          <mesh position={[0, 0.99, 0]} material={GOLD_BRASS_MAT}>
            <sphereGeometry args={[0.075, 12, 12]} />
          </mesh>
        </group>
      ))}

      {ropeGeometries.map((ropeGeo, idx) => (
        <mesh key={`v-rope-${idx}`} geometry={ropeGeo} material={RED_VELVET_ROPE_MAT} />
      ))}

      {/* ========================================================================= */}
      {/* 3. FIXED U-SHAPED POPCORN & DRINK CONCESSION STAND (FACING +X WALKWAY)    */}
      {/* ========================================================================= */}
      {/* rotation={[0, -Math.PI / 2, 0]} maps local -Z directly to +X (center lobby walkway)! */}
      <group position={[-11.2, 0, 13.5]} rotation={[0, -Math.PI / 2, 0]}>
        <mesh position={[0, 0.015, 0]} rotation={[-Math.PI / 2, 0, 0]} material={tilesMat}>
          <planeGeometry args={[6.8, 4.2]} />
        </mesh>
        {/* Front Counter Bar at local Z = -1.1 -> World X = -10.1 (Facing Center Walkway) */}
        <mesh position={[0, 0.6, -1.1]} material={darkWoodMat}>
          <boxGeometry args={[6.4, 1.2, 1.05]} />
        </mesh>
        {/* Left & Right Side Wings extending back toward the Left Wall (World X = -11.4 to -12.6) */}
        <mesh position={[-2.6, 0.6, 0.2]} material={darkWoodMat}>
          <boxGeometry args={[1.1, 1.2, 2.4]} />
        </mesh>
        <mesh position={[2.6, 0.6, 0.2]} material={darkWoodMat}>
          <boxGeometry args={[1.1, 1.2, 2.4]} />
        </mesh>
        {/* Front Counter Neon Trim Strips facing +X */}
        <mesh position={[0, 0.06, -1.64]} material={NEON_PINK_MAT}>
          <boxGeometry args={[6.42, 0.06, 0.04]} />
        </mesh>
        <mesh position={[0, 1.12, -1.64]} material={NEON_CYAN_MAT}>
          <boxGeometry args={[6.42, 0.05, 0.04]} />
        </mesh>
        {/* Polished Cream Countertops */}
        <mesh position={[0, 1.2, -1.1]}>
          <boxGeometry args={[6.5, 0.09, 1.15]} />
          <meshStandardMaterial color="#fffaed" roughness={0.18} metalness={0.15} />
        </mesh>
        <mesh position={[-2.6, 1.2, 0.2]}>
          <boxGeometry args={[1.2, 0.09, 2.5]} />
          <meshStandardMaterial color="#fffaed" roughness={0.18} metalness={0.15} />
        </mesh>
        <mesh position={[2.6, 1.2, 0.2]}>
          <boxGeometry args={[1.2, 0.09, 2.5]} />
          <meshStandardMaterial color="#fffaed" roughness={0.18} metalness={0.15} />
        </mesh>
        {/* Overhead Sign Support Columns */}
        <mesh position={[-2.85, 2.6, -1.1]} material={BRUSHED_METAL_MAT}>
          <cylinderGeometry args={[0.07, 0.07, 2.8, 12]} />
        </mesh>
        <mesh position={[2.85, 2.6, -1.1]} material={BRUSHED_METAL_MAT}>
          <cylinderGeometry args={[0.07, 0.07, 2.8, 12]} />
        </mesh>

        {/* GLOWING POPCORN MACHINE ON TOP OF COUNTER (Facing +X toward players) */}
        <group position={[-2.15, 1.25, -1.1]}>
          <mesh position={[0, 0.18, 0]}>
            <boxGeometry args={[0.95, 0.36, 0.85]} />
            <meshStandardMaterial color="#dc2626" roughness={0.3} metalness={0.2} />
          </mesh>
          {[
            [-0.42, -0.38],
            [0.42, -0.38],
            [-0.42, 0.38],
            [0.42, 0.38]
          ].map(([px, pz], idx) => (
            <mesh key={idx} position={[px, 0.78, pz]} material={CHROME_METAL_MAT}>
              <cylinderGeometry args={[0.025, 0.025, 0.88, 8]} />
            </mesh>
          ))}
          <mesh position={[0, 0.78, 0]}>
            <boxGeometry args={[0.88, 0.82, 0.78]} />
            <meshStandardMaterial
              color="#fffaed"
              transparent
              opacity={0.28}
              roughness={0.08}
              metalness={0.1}
              depthWrite={false}
            />
          </mesh>
          {[
            [0, 0.48, 0, 0.68, 0.24, 0.58],
            [-0.18, 0.64, 0.08, 0.28, 0.22, 0.26],
            [0.16, 0.66, -0.06, 0.3, 0.24, 0.28],
            [0.02, 0.75, 0.04, 0.24, 0.18, 0.24],
            [-0.12, 0.72, -0.12, 0.2, 0.16, 0.2]
          ].map(([cx, cy, cz, sx, sy, sz], cIdx) => (
            <mesh key={`pop-cube-${cIdx}`} position={[cx, cy, cz]}>
              <boxGeometry args={[sx, sy, sz]} />
              <meshBasicMaterial color={cIdx % 2 === 0 ? '#fde047' : '#facc15'} />
            </mesh>
          ))}
          <mesh position={[0, 0.98, 0]} material={CHROME_METAL_MAT}>
            <cylinderGeometry args={[0.2, 0.17, 0.22, 12]} />
          </mesh>
          <mesh position={[0, 1.24, 0]}>
            <boxGeometry args={[1.0, 0.14, 0.9]} />
            <meshStandardMaterial color="#b91c1c" roughness={0.3} />
          </mesh>
          <mesh position={[0, 1.24, -0.46]} rotation={[0, Math.PI, 0]}>
            <planeGeometry args={[0.86, 0.09]} />
            <meshBasicMaterial color="#fef08a" />
          </mesh>
        </group>

        {/* INTERACTIVE POPCORN BUCKET PROP ON COUNTER (World: [-10.1, 1.25, 12.25]) */}
        <group
          position={[-1.25, 1.25, -1.1]}
          onClick={(e) => {
            e.stopPropagation();
            onPopcornInteract?.();
          }}
          onPointerOver={(e) => {
            e.stopPropagation();
            document.body.style.cursor = 'pointer';
          }}
          onPointerOut={() => {
            document.body.style.cursor = 'auto';
          }}
        >
          <mesh position={[0, 0.01, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry args={[0.24, 0.32, 20]} />
            <meshBasicMaterial color="#f59e0b" transparent opacity={0.75} />
          </mesh>
          <mesh position={[0, 0.2, 0]}>
            <cylinderGeometry args={[0.2, 0.14, 0.38, 12]} />
            <meshStandardMaterial color="#dc2626" roughness={0.4} />
          </mesh>
          <mesh position={[0, 0.39, 0]} rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[0.2, 0.02, 6, 16]} />
            <meshStandardMaterial color="#f8fafc" />
          </mesh>
          <mesh position={[0, 0.42, 0]}>
            <sphereGeometry args={[0.18, 10, 10]} scale={[1, 0.7, 1]} />
            <meshBasicMaterial color="#fde047" />
          </mesh>
        </group>

        {/* Cash Register & POS Terminal Facing Approaching Players (+X) */}
        <group position={[0.1, 1.25, -1.1]}>
          <mesh position={[0, 0.12, 0]} material={BRUSHED_METAL_MAT}>
            <boxGeometry args={[0.62, 0.24, 0.46]} />
          </mesh>
          <mesh position={[0, 0.34, -0.06]} rotation={[-0.22, 0, 0]}>
            <boxGeometry args={[0.48, 0.28, 0.04]} />
            <meshBasicMaterial color="#05d9e8" />
          </mesh>
        </group>

        {/* Soda Fountain Taps Facing Approaching Players (+X) */}
        <group position={[1.9, 1.25, -1.1]}>
          <mesh position={[0, 0.38, 0]} material={BRUSHED_METAL_MAT}>
            <boxGeometry args={[0.85, 0.76, 0.65]} />
          </mesh>
          {[-0.24, -0.08, 0.08, 0.24].map((xPos, i) => (
            <mesh key={i} position={[xPos, 0.42, -0.34]}>
              <boxGeometry args={[0.1, 0.2, 0.08]} />
              <meshBasicMaterial color={['#ff2a6d', '#05d9e8', '#22c55e', '#facc15'][i]} />
            </mesh>
          ))}
        </group>

        {/* Overhead Glowing 'POPCORN & DRINKS' Marquee Sign Facing Inward (+X) */}
        <group position={[0, 4.15, -1.1]}>
          <mesh material={BRUSHED_METAL_MAT}>
            <boxGeometry args={[6.4, 1.35, 0.28]} />
          </mesh>
          <mesh position={[0, 0, -0.15]} rotation={[0, Math.PI, 0]}>
            <planeGeometry args={[6.2, 1.22]} />
            <meshBasicMaterial map={concessionsSignTex} />
          </mesh>
          <mesh position={[0, 0, 0.15]}>
            <planeGeometry args={[6.2, 1.22]} />
            <meshBasicMaterial map={concessionsSignTex} />
          </mesh>
          <mesh position={[0, 0.7, 0]} material={NEON_PINK_MAT}>
            <boxGeometry args={[6.46, 0.05, 0.32]} />
          </mesh>
          <mesh position={[0, -0.7, 0]} material={NEON_CYAN_MAT}>
            <boxGeometry args={[6.46, 0.05, 0.32]} />
          </mesh>
        </group>
      </group>

      {/* ========================================================================= */}
      {/* 3B. TURKISH "OKEY 101" 4-PLAYER TABLETOP GAME ZONE (OPPOSITE POPCORN)     */}
      {/* ========================================================================= */}
      {okeyState && (
        <Okey101Table3D
          okeyState={okeyState}
          currentSeatId={currentSeatId}
          onSelectOkeySeat={onSeatSelect}
        />
      )}

      {/* ========================================================================= */}
      {/* 4. 4 ILLUMINATED MOVIE POSTER LIGHTBOXES ON LOBBY SIDE WALLS              */}
      {/* ========================================================================= */}

      {posterConfigs.map((cfg, idx) => (
        <group key={`poster-box-${idx}`} position={cfg.pos} rotation={[0, cfg.rotY, 0]}>
          <mesh position={[0, 0, -0.02]}>
            <boxGeometry args={[2.56, 3.66, 0.04]} />
            <meshBasicMaterial color={idx % 2 === 0 ? '#05d9e8' : '#ff2a6d'} />
          </mesh>
          <mesh material={BRUSHED_METAL_MAT}>
            <boxGeometry args={[2.38, 3.48, 0.12]} />
          </mesh>
          <mesh position={[0, 0, 0.07]}>
            <planeGeometry args={[2.16, 3.24]} />
            <meshBasicMaterial map={cfg.tex} />
          </mesh>
        </group>
      ))}

      {/* ========================================================================= */}
      {/* 5. FULL-HEIGHT REAR PARTITION WALL (Z = 0, Y = 0..16.5) & SIDE ENTRANCES  */}
      {/* ========================================================================= */}

      {/* Solid Center Partition Wall (X: -8.35 to +8.35, Y: 0 to 16.5 — 100% Sealed, NO Center Doorway!) */}
      <mesh position={[0, 8.25, 0]}>
        <boxGeometry args={[16.7, 16.5, 0.55]} />
        <meshStandardMaterial color="#141122" roughness={0.65} side={THREE.DoubleSide} />
      </mesh>

      {/* Far-Left Outer Partition Wall (X: -15.0 to -11.65, Y: 0 to 16.5) */}
      <mesh position={[-13.325, 8.25, 0]}>
        <boxGeometry args={[3.35, 16.5, 0.55]} />
        <meshStandardMaterial color="#141122" roughness={0.65} side={THREE.DoubleSide} />
      </mesh>

      {/* Far-Right Outer Partition Wall (X: +11.65 to +15.0, Y: 0 to 16.5) */}
      <mesh position={[13.325, 8.25, 0]}>
        <boxGeometry args={[3.35, 16.5, 0.55]} />
        <meshStandardMaterial color="#141122" roughness={0.65} side={THREE.DoubleSide} />
      </mesh>

      {/* Upper Header Wall Above Left Doorway (X: -11.65 to -8.35, Y: 4.0 to 16.5) */}
      <mesh position={[-10.0, 10.25, 0]}>
        <boxGeometry args={[3.3, 12.5, 0.55]} />
        <meshStandardMaterial color="#141122" roughness={0.65} side={THREE.DoubleSide} />
      </mesh>

      {/* Upper Header Wall Above Right Doorway (X: +8.35 to +11.65, Y: 4.0 to 16.5) */}
      <mesh position={[10.0, 10.25, 0]}>
        <boxGeometry args={[3.3, 12.5, 0.55]} />
        <meshStandardMaterial color="#141122" roughness={0.65} side={THREE.DoubleSide} />
      </mesh>

      {/* Center Lobby Feature Sign on the Closed Center Wall (Z = +0.32) */}
      <group position={[0, 4.4, 0.34]}>
        <mesh material={BRUSHED_METAL_MAT}>
          <boxGeometry args={[7.2, 1.35, 0.18]} />
        </mesh>
        <mesh position={[0, 0, 0.1]}>
          <planeGeometry args={[7.0, 1.2]} />
          <meshBasicMaterial map={centerLobbyMuralsTex} />
        </mesh>
        <mesh position={[0, 0.7, 0.06]} material={NEON_PINK_MAT}>
          <boxGeometry args={[7.24, 0.05, 0.1]} />
        </mesh>
        <mesh position={[0, -0.7, 0.06]} material={NEON_CYAN_MAT}>
          <boxGeometry args={[7.24, 0.05, 0.1]} />
        </mesh>
      </group>

      {/* Real-Time Theater & Lobby Occupancy Monitor on the Center Wall (Z = 0.35) */}
      <group position={[0, 2.15, 0.35]}>
        <mesh material={BRUSHED_METAL_MAT}>
          <boxGeometry args={[4.8, 2.2, 0.12]} />
        </mesh>
        <mesh position={[0, 0, 0.07]}>
          <planeGeometry args={[4.66, 2.06]} />
          <meshBasicMaterial map={occupancyTexture.tex} />
        </mesh>
        <mesh position={[0, 1.11, 0.06]} material={NEON_CYAN_MAT}>
          <boxGeometry args={[4.82, 0.04, 0.06]} />
        </mesh>
        <mesh position={[0, -1.11, 0.06]} material={NEON_PINK_MAT}>
          <boxGeometry args={[4.82, 0.04, 0.06]} />
        </mesh>
      </group>

      {/* LEFT & RIGHT SIDE-AISLE AUTOMATED ACOUSTIC DOUBLE DOORS (X = -10.0 & X = +10.0, Z = 0) */}
      {[
        {
          centerX: -10.0,
          signTex: auditoriumLeftSignTex,
          leftRef: leftEntranceLeftLeafRef,
          rightRef: leftEntranceRightLeafRef
        },
        {
          centerX: 10.0,
          signTex: auditoriumRightSignTex,
          leftRef: rightEntranceLeftLeafRef,
          rightRef: rightEntranceRightLeafRef
        }
      ].map((doorCfg, dIdx) => (
        <group key={`side-door-${dIdx}`} position={[doorCfg.centerX, 0, 0]}>
          {/* Brushed Steel Door Frame & Proximity Sensor Bar */}
          <mesh position={[-1.72, 2.0, 0]} material={BRUSHED_METAL_MAT}>
            <boxGeometry args={[0.16, 4.0, 0.6]} />
          </mesh>
          <mesh position={[1.72, 2.0, 0]} material={BRUSHED_METAL_MAT}>
            <boxGeometry args={[0.16, 4.0, 0.6]} />
          </mesh>
          <mesh position={[0, 4.02, 0]} material={BRUSHED_METAL_MAT}>
            <boxGeometry args={[3.6, 0.16, 0.62]} />
          </mesh>
          <mesh position={[0, 4.02, 0.32]}>
            <boxGeometry args={[0.42, 0.05, 0.04]} />
            <meshBasicMaterial
              color={activeDoorsMode === 'locked_open' ? '#38bdf8' : '#10b981'}
            />
          </mesh>

          {/* Left Leaf of Double Door */}
          <group position={[-1.64, 0, 0]} ref={doorCfg.leftRef}>
            <mesh position={[0.81, 1.96, 0]} material={PADDED_LEATHER_DOOR_MAT}>
              <boxGeometry args={[1.62, 3.92, 0.14]} />
            </mesh>
            <mesh position={[1.59, 1.96, 0]} material={GOLD_BRASS_MAT}>
              <boxGeometry args={[0.04, 3.92, 0.16]} />
            </mesh>
            <mesh position={[1.05, 2.55, 0]} rotation={[Math.PI / 2, 0, 0]} material={GOLD_BRASS_MAT}>
              <cylinderGeometry args={[0.24, 0.24, 0.17, 16]} />
            </mesh>
            <mesh position={[1.05, 2.55, 0]} rotation={[Math.PI / 2, 0, 0]}>
              <cylinderGeometry args={[0.19, 0.19, 0.18, 16]} />
              <meshBasicMaterial color="#38bdf8" transparent opacity={0.35} />
            </mesh>
            <mesh position={[0.85, 1.12, 0.1]} material={CHROME_METAL_MAT}>
              <boxGeometry args={[1.25, 0.06, 0.06]} />
            </mesh>
            <mesh position={[0.85, 1.12, -0.1]} material={CHROME_METAL_MAT}>
              <boxGeometry args={[1.25, 0.06, 0.06]} />
            </mesh>
          </group>

          {/* Right Leaf of Double Door */}
          <group position={[1.64, 0, 0]} ref={doorCfg.rightRef}>
            <mesh position={[-0.81, 1.96, 0]} material={PADDED_LEATHER_DOOR_MAT}>
              <boxGeometry args={[1.62, 3.92, 0.14]} />
            </mesh>
            <mesh position={[-1.59, 1.96, 0]} material={GOLD_BRASS_MAT}>
              <boxGeometry args={[0.04, 3.92, 0.16]} />
            </mesh>
            <mesh position={[-1.05, 2.55, 0]} rotation={[Math.PI / 2, 0, 0]} material={GOLD_BRASS_MAT}>
              <cylinderGeometry args={[0.24, 0.24, 0.17, 16]} />
            </mesh>
            <mesh position={[-1.05, 2.55, 0]} rotation={[Math.PI / 2, 0, 0]}>
              <cylinderGeometry args={[0.19, 0.19, 0.18, 16]} />
              <meshBasicMaterial color="#38bdf8" transparent opacity={0.35} />
            </mesh>
            <mesh position={[-0.85, 1.12, 0.1]} material={CHROME_METAL_MAT}>
              <boxGeometry args={[1.25, 0.06, 0.06]} />
            </mesh>
            <mesh position={[-0.85, 1.12, -0.1]} material={CHROME_METAL_MAT}>
              <boxGeometry args={[1.25, 0.06, 0.06]} />
            </mesh>
          </group>

          {/* Velvet Drapes Flanking the Side Doorway */}
          <group position={[-2.15, 2.0, 0.3]}>
            {[-0.18, 0.0, 0.18].map((foldX, fIdx) => (
              <mesh key={`lfold-${fIdx}`} position={[foldX, 0, 0]} material={RED_VELVET_DRAPE_MAT}>
                <cylinderGeometry args={[0.14, 0.18, 4.0, 12]} />
              </mesh>
            ))}
          </group>
          <group position={[2.15, 2.0, 0.3]}>
            {[-0.18, 0.0, 0.18].map((foldX, fIdx) => (
              <mesh key={`rfold-${fIdx}`} position={[foldX, 0, 0]} material={RED_VELVET_DRAPE_MAT}>
                <cylinderGeometry args={[0.14, 0.18, 4.0, 12]} />
              </mesh>
            ))}
          </group>

          {/* Glowing 'AUDITORIUM L / R' Marquee Sign Above Side Doorway */}
          <group position={[0, 4.85, 0.36]}>
            <mesh material={BRUSHED_METAL_MAT}>
              <boxGeometry args={[4.4, 1.05, 0.2]} />
            </mesh>
            <mesh position={[0, 0, 0.11]}>
              <planeGeometry args={[4.2, 0.92]} />
              <meshBasicMaterial map={doorCfg.signTex} />
            </mesh>
          </group>
        </group>
      ))}

      {/* ========================================================================= */}
      {/* 6. SEALED IMAX AUDITORIUM SHELL (Z: 0 to -29, X: -15 to 15, Y: 0..16.5)   */}
      {/* ========================================================================= */}

      {/* Auditorium Base Floor (Strictly at Y = 0) */}
      <mesh position={[0, 0, -14.5]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[30, 29]} />
        <meshLambertMaterial color="#04060c" />
      </mesh>

      {/* Front VIP Lounge Carpet Area Under Cinema Beds (Z: -14.7 to -24.2, Y = 0.01) */}
      <mesh position={[0, 0.01, -19.45]} rotation={[-Math.PI / 2, 0, 0]} material={theaterCarpetMat}>
        <planeGeometry args={[28, 9.5]} />
      </mesh>

      {/* Continuous Enclosed Dark Acoustic Auditorium Ceiling (Y = 16.5, Z = 0 to -29) */}
      <mesh position={[0, 16.5, -14.5]} rotation={[Math.PI / 2, 0, 0]} material={MATTE_ACOUSTIC_WALL_MAT}>
        <planeGeometry args={[30.4, 29.4]} />
      </mesh>

      {/* Full-Height Matte-Black Acoustic Side Walls (Y: 0 to 16.5) */}
      <mesh position={[-15, 8.25, -14.5]}>
        <boxGeometry args={[0.5, 16.5, 29]} />
        <meshLambertMaterial color="#070a12" side={THREE.DoubleSide} />
      </mesh>
      <mesh position={[15, 8.25, -14.5]}>
        <boxGeometry args={[0.5, 16.5, 29]} />
        <meshLambertMaterial color="#070a12" side={THREE.DoubleSide} />
      </mesh>

      {/* Acoustic Wall Baffle Ribs Along Left & Right Auditorium Walls */}
      {[-4, -8, -12, -16, -20, -24].map((ribZ, rIdx) => (
        <group key={`acoustic-rib-${rIdx}`}>
          <mesh position={[-14.7, 8.0, ribZ]}>
            <boxGeometry args={[0.2, 15.2, 1.4]} />
            <meshLambertMaterial color="#0c111d" />
          </mesh>
          <mesh position={[14.7, 8.0, ribZ]}>
            <boxGeometry args={[0.2, 15.2, 1.4]} />
            <meshLambertMaterial color="#0c111d" />
          </mesh>
        </group>
      ))}

      {/* Front IMAX Proscenium Wall Behind Curved Screen (Z = -27.5, Y: 0 to 16.5) */}
      <mesh position={[0, 8.25, -27.5]}>
        <boxGeometry args={[30.5, 16.5, 0.5]} />
        <meshLambertMaterial color="#020409" side={THREE.DoubleSide} />
      </mesh>



      {[-4, -9, -14, -19, -23.5].map((sconceZ, sIdx) => (
        <group key={`sconce-${sIdx}`}>
          <group position={[-14.6, 6.8, sconceZ]}>
            <mesh geometry={SCONCE_FRAME_GEO} material={SCONCE_FRAME_MAT} />
            <mesh position={[0.06, 0, 0]} geometry={SCONCE_GLOW_GEO}>
              <meshBasicMaterial ref={sIdx === 0 ? sconceGlowMatRef : undefined} color="#fef08a" />
            </mesh>
          </group>
          <group position={[14.6, 6.8, sconceZ]}>
            <mesh geometry={SCONCE_FRAME_GEO} material={SCONCE_FRAME_MAT} />
            <mesh position={[-0.06, 0, 0]} geometry={SCONCE_GLOW_GEO}>
              <meshBasicMaterial color="#fef08a" />
            </mesh>
          </group>
        </group>
      ))}



      {/* ========================================================================= */}
      {/* 8. DEEP RECESSED IMAX STAGE PLATFORM (Z = -25.5, Y = 0 to 0.75)           */}
      {/* ========================================================================= */}

      <group position={[0, 0.375, -25.5]}>
        <mesh scale={[26.4, 0.75, 2.8]} geometry={STEP_BOX_GEO}>
          <meshLambertMaterial color="#09090e" />
        </mesh>
        <mesh position={[0, 0.38, 0]} scale={[26.6, 0.04, 2.9]} geometry={STEP_BOX_GEO}>
          <meshStandardMaterial color="#18181f" roughness={0.4} metalness={0.2} />
        </mesh>
        <mesh position={[0, 0.38, 1.44]} scale={[24.0, 0.03, 0.05]} geometry={STEP_BOX_GEO} material={LED_CYAN_MAT} />
      </group>

      {/* ========================================================================= */}
      {/* 9. VIP FRONT-ROW CINEMA BEDS (LOUNGE DAYBEDS AT Z = -17.2, Y = 0.0)       */}
      {/* ========================================================================= */}

      {VIP_BED_UNITS.map((unit, uIdx) => {
        const leftSeatId = `bed-${uIdx + 1}-L`;
        const rightSeatId = `bed-${uIdx + 1}-R`;
        const isCurrentBed = currentSeatId === leftSeatId || currentSeatId === rightSeatId;
        const isOccupiedL = !!occupiedSeats[leftSeatId];
        const isOccupiedR = !!occupiedSeats[rightSeatId];

        return (
          <group key={unit.id} position={[unit.centerX, 0, unit.z]}>
            <mesh position={[0, 0.018, 0]} rotation={[-Math.PI / 2, 0, 0]}>
              <planeGeometry args={[2.35, 2.35]} />
              <meshBasicMaterial
                color={isCurrentBed ? '#38bdf8' : '#f59e0b'}
                transparent
                opacity={isCurrentBed ? 0.35 : 0.14}
              />
            </mesh>

            {/* Dark Walnut & Brass Padded Daybed Frame (Top of Mattress at Y = 0.28) */}
            <mesh position={[0, 0.09, 0]} geometry={BED_BASE_GEO} material={BED_FRAME_MAT} />

            {/* Plush Ivory-Velvet Double Mattress */}
            <mesh
              position={[0, 0.23, 0]}
              geometry={BED_MATTRESS_GEO}
              onClick={(e) => {
                e.stopPropagation();
                const targetSeat = CINEMA_BED_SEATS.find(
                  (s) => s.id === (!isOccupiedL ? leftSeatId : rightSeatId)
                );
                if (targetSeat) onSeatSelect?.(targetSeat);
              }}
              onPointerOver={(e) => {
                e.stopPropagation();
                document.body.style.cursor = 'pointer';
              }}
              onPointerOut={() => {
                document.body.style.cursor = 'auto';
              }}
            >
              <meshLambertMaterial color={isCurrentBed ? '#bae6fd' : '#e2e8f0'} />
            </mesh>

            {/* Quilted Crimson / Royal Velvet Throw Blanket Across Foot of Bed */}
            <mesh
              position={[0, 0.25, -0.44]}
              geometry={BED_BLANKET_GEO}
              onClick={(e) => {
                e.stopPropagation();
                const targetSeat = CINEMA_BED_SEATS.find(
                  (s) => s.id === (!isOccupiedL ? leftSeatId : rightSeatId)
                );
                if (targetSeat) onSeatSelect?.(targetSeat);
              }}
            >
              <meshLambertMaterial
                color={isCurrentBed ? '#0284c7' : isOccupiedL || isOccupiedR ? '#7f1d1d' : '#9f1239'}
              />
            </mesh>

            {/* Angled Headboard & Dual Reclining Bolster Pillows */}
            <mesh position={[0, 0.48, 1.02]}>
              <boxGeometry args={[2.1, 0.68, 0.16]} />
              <meshStandardMaterial color="#27272a" roughness={0.6} />
            </mesh>
            <mesh
              position={[-0.48, 0.44, 0.78]}
              rotation={[-0.38, 0, 0]}
              geometry={BED_BOLSTER_GEO}
              material={BED_PILLOW_MAT}
            />
            <mesh
              position={[0.48, 0.44, 0.78]}
              rotation={[-0.38, 0, 0]}
              geometry={BED_BOLSTER_GEO}
              material={BED_PILLOW_MAT}
            />

            {/* Side Cocktail Table with Illuminated Coaster */}
            <group position={[1.38, 0, 0.4]}>
              <mesh position={[0, 0.23, 0]} geometry={BED_SIDETABLE_GEO} material={BED_FRAME_MAT} />
              <mesh position={[0, 0.47, 0]} rotation={[-Math.PI / 2, 0, 0]} material={GOLD_BRASS_MAT}>
                <ringGeometry args={[0.08, 0.24, 16]} />
              </mesh>
              <mesh position={[0, 0.475, 0]} rotation={[-Math.PI / 2, 0, 0]} material={LED_CYAN_MAT}>
                <circleGeometry args={[0.08, 12]} />
              </mesh>
            </group>
          </group>
        );
      })}

      {/* ========================================================================= */}
      {/* 10. 6 STEEP IMAX STADIUM RISERS (+0.85m PER ROW FOR CLEAR SIGHTLINES)     */}
      {/* ========================================================================= */}

      {/* Continuous Solid Rear Riser Backing Deck (Z: -1.5 to 0, X: -8.4 to +8.4, Y: 0 to 5.10) */}
      {/* Extends cleanly across both Side Stairs so Tier 6 Corner Landings have zero cliff drop */}
      <mesh
        position={[0, 2.55, -0.75]}
        scale={[16.8, 5.1, 1.5]}
        geometry={STEP_BOX_GEO}
        material={theaterCarpetMat}
      />

      {/* Protective Outer Balustrades on Left & Right Tier 6 Side Landings (|X| = 8.36, Y = 5.10) */}
      {[-1, 1].map((side) => (
        <group key={`tier6-landing-guard-${side}`} position={[side * 8.34, 5.1, -0.82]}>
          <mesh position={[0, 0.45, 0]} scale={[0.1, 0.9, 1.38]} geometry={STEP_BOX_GEO}>
            <meshStandardMaterial color="#0f172a" roughness={0.5} metalness={0.55} />
          </mesh>
          <mesh position={[0, 0.92, 0]} scale={[0.14, 0.04, 1.42]} geometry={STEP_BOX_GEO} material={CHROME_METAL_MAT} />
          <mesh position={[0, 0.88, 0]} scale={[0.12, 0.025, 1.34]} geometry={STEP_BOX_GEO} material={LED_CYAN_MAT} />
          {/* Subtle Glowing Floor Guide Leading Into Mezzanine Stairs */}
          <mesh position={[-side * 0.52, 0.014, 0]} scale={[0.92, 0.012, 0.06]} geometry={STEP_BOX_GEO} material={LED_CYAN_MAT} />
        </group>
      ))}

      {TIERS.map((t, tierIdx) => {
        const depth = t.zMax - t.zMin;
        const centerZ = (t.zMax + t.zMin) / 2;
        const prevTierY = tierIdx === 0 ? 0 : TIERS[tierIdx - 1].y;
        const tierElevation = t.y - prevTierY; // 0.85m rise
        const numSubSteps = 4;
        const stepRise = tierElevation / numSubSteps; // ~0.2125m rise per step
        const stepDepth = depth / numSubSteps; // 0.55m depth per step
        const subSteps = [0, 1, 2, 3];

        return (
          <group key={t.tier}>
            {/* 1. Left Stadium Seating Block Riser (X: -7.0 to -1.0 -> width 6.0m, exact tier elevation) */}
            <mesh
              position={[-4.0, t.y / 2, centerZ]}
              scale={[6.0, t.y, depth]}
              geometry={STEP_BOX_GEO}
              material={theaterCarpetMat}
            />

            {/* 2. Right Stadium Seating Block Riser (X: +1.0 to +7.0 -> width 6.0m, exact tier elevation) */}
            <mesh
              position={[4.0, t.y / 2, centerZ]}
              scale={[6.0, t.y, depth]}
              geometry={STEP_BOX_GEO}
              material={theaterCarpetMat}
            />

            {/* 3. Subdivided Center Stairs Aisle (X: -1.0 to +1.0 -> width 2.0m, 4 steps per row) */}
            {subSteps.map((s) => {
              const subStepY = prevTierY + (s + 1) * stepRise;
              const subStepCenterZ = t.zMin + (s + 0.5) * stepDepth;
              const subStepFrontEdgeZ = t.zMin + s * stepDepth + 0.05;

              return (
                <group key={`center-step-${t.tier}-${s}`}>
                  <mesh
                    position={[0, subStepY / 2, subStepCenterZ]}
                    scale={[2.0, subStepY, stepDepth]}
                    geometry={STEP_BOX_GEO}
                    material={redVelvetRunnerMat}
                  />
                  {/* Amber LED Safety Strip along tread front edge */}
                  <mesh
                    position={[0, subStepY + 0.015, subStepFrontEdgeZ]}
                    scale={[1.9, 0.03, 0.1]}
                    geometry={STEP_BOX_GEO}
                    material={LED_AMBER_MAT}
                  />
                </group>
              );
            })}

            {/* 4. Subdivided Left Side Stairs Aisle (X: -8.4 to -7.0 -> width 1.4m, 4 steps per row) */}
            {subSteps.map((s) => {
              const subStepY = prevTierY + (s + 1) * stepRise;
              const subStepCenterZ = t.zMin + (s + 0.5) * stepDepth;
              const subStepFrontEdgeZ = t.zMin + s * stepDepth + 0.05;

              return (
                <group key={`left-step-${t.tier}-${s}`}>
                  <mesh
                    position={[-7.7, subStepY / 2, subStepCenterZ]}
                    scale={[1.4, subStepY, stepDepth]}
                    geometry={STEP_BOX_GEO}
                    material={redVelvetRunnerMat}
                  />
                  <mesh
                    position={[-7.7, subStepY + 0.015, subStepFrontEdgeZ]}
                    scale={[1.3, 0.03, 0.1]}
                    geometry={STEP_BOX_GEO}
                    material={LED_AMBER_MAT}
                  />
                </group>
              );
            })}

            {/* 5. Subdivided Right Side Stairs Aisle (X: +7.0 to +8.4 -> width 1.4m, 4 steps per row) */}
            {subSteps.map((s) => {
              const subStepY = prevTierY + (s + 1) * stepRise;
              const subStepCenterZ = t.zMin + (s + 0.5) * stepDepth;
              const subStepFrontEdgeZ = t.zMin + s * stepDepth + 0.05;

              return (
                <group key={`right-step-${t.tier}-${s}`}>
                  <mesh
                    position={[7.7, subStepY / 2, subStepCenterZ]}
                    scale={[1.4, subStepY, stepDepth]}
                    geometry={STEP_BOX_GEO}
                    material={redVelvetRunnerMat}
                  />
                  <mesh
                    position={[7.7, subStepY + 0.015, subStepFrontEdgeZ]}
                    scale={[1.3, 0.03, 0.1]}
                    geometry={STEP_BOX_GEO}
                    material={LED_AMBER_MAT}
                  />
                </group>
              );
            })}

            {/* 6. Flat Side Entrance Walkways from Lobby Doors (Strictly at Y = 0) */}
            <mesh
              position={[-11.5, 0.005, centerZ]}
              scale={[6.0, 0.01, depth]}
              geometry={STEP_BOX_GEO}
              material={theaterCarpetMat}
            />
            <mesh
              position={[11.5, 0.005, centerZ]}
              scale={[6.0, 0.01, depth]}
              geometry={STEP_BOX_GEO}
              material={theaterCarpetMat}
            />
          </group>
        );
      })}

      {/* ========================================================================= */}
      {/* 11. OPEN-FRONT VIP CONTROL BALCONY (Y = 7.8) & CONFLICT-FREE MEZZANINE    */}
      {/* ========================================================================= */}

      {/* Left & Right 9-Step Mezzanine Balcony Stairs strictly along rear wall (Z in [-1.42, -0.22]) */}
      {/* Rises cleanly ONLY above Tier 6 Deck (Y = 5.10 -> 7.80, |X| = 7.20 -> 5.20), zero clipping! */}
      {[-1, 1].map((side) => {
        const numSteps = 9;
        const stepRun = 2.0 / numSteps;
        const stepRise = 2.7 / numSteps;
        return (
          <group key={`mezzanine-staircase-${side}`}>
            {Array.from({ length: numSteps }).map((_, stepIdx) => {
              const stepHeight = (stepIdx + 1) * stepRise;
              const stepTopY = 5.1 + stepHeight;
              const stepCenterX = side * (7.2 - (stepIdx + 0.5) * stepRun);
              const stepOuterEdgeX = side * (7.2 - stepIdx * stepRun - 0.025);
              return (
                <group key={`mezz-step-${side}-${stepIdx}`}>
                  {/* Step Block seated strictly on Y = 5.10 deck */}
                  <mesh
                    position={[stepCenterX, 5.1 + stepHeight / 2, -0.82]}
                    scale={[stepRun + 0.015, stepHeight, 1.2]}
                    geometry={STEP_BOX_GEO}
                    material={theaterCarpetMat}
                  />
                  {/* Crisp Cyan LED Tread Nosing */}
                  <mesh
                    position={[stepOuterEdgeX, stepTopY + 0.012, -0.82]}
                    scale={[0.045, 0.024, 1.14]}
                    geometry={STEP_BOX_GEO}
                    material={LED_CYAN_MAT}
                  />
                </group>
              );
            })}

            {/* Closed Front Architectural Stringer Wall under upper steps (separates Tier 6 cleanly) */}
            <mesh
              position={[side * 5.95, 5.1 + 1.35, -1.44]}
              scale={[1.55, 2.7, 0.08]}
              geometry={STEP_BOX_GEO}
            >
              <meshStandardMaterial color="#0b1120" roughness={0.55} metalness={0.45} />
            </mesh>

            {/* Sloped Front Safety Handrail along Mezzanine Stairs (Z = -1.44, Y = 5.1 -> 7.8) */}
            <mesh
              position={[side * 6.2, 5.1 + 1.35 + 0.88, -1.44]}
              rotation={[0, 0, -side * Math.atan2(2.7, 2.0)]}
              scale={[3.38, 0.045, 0.075]}
              geometry={STEP_BOX_GEO}
              material={CHROME_METAL_MAT}
            />
            <mesh
              position={[side * 6.2, 5.1 + 1.35 + 0.84, -1.47]}
              rotation={[0, 0, -side * Math.atan2(2.7, 2.0)]}
              scale={[3.34, 0.02, 0.02]}
              geometry={STEP_BOX_GEO}
              material={LED_CYAN_MAT}
            />
            {/* Handrail Vertical Baluster Posts */}
            {[0, 0.5, 1].map((frac, pIdx) => {
              const postX = side * (7.2 - frac * 2.0);
              const postBaseY = 5.1 + frac * 2.7;
              return (
                <mesh
                  key={`post-${side}-${pIdx}`}
                  position={[postX, postBaseY + 0.44, -1.44]}
                  scale={[0.06, 0.88, 0.06]}
                  geometry={STEP_BOX_GEO}
                  material={BRUSHED_METAL_MAT}
                />
              );
            })}
          </group>
        );
      })}

      {/* 3D Illuminated Quick-Access Portal Kiosk on Ground Floor (Left of Left Auditorium Door, X = -12.6, Y = 0) */}
      <group position={[-12.6, 0, -0.46]}>
        <mesh position={[0, 1.35, 0]} scale={[1.72, 2.7, 0.14]} geometry={STEP_BOX_GEO}>
          <meshStandardMaterial color="#0b1120" roughness={0.4} metalness={0.65} />
        </mesh>
        <mesh position={[0, 2.72, 0.03]} scale={[1.76, 0.06, 0.18]} geometry={STEP_BOX_GEO} material={CHROME_METAL_MAT} />
        <mesh position={[-0.84, 1.35, 0.06]} scale={[0.04, 2.6, 0.04]} geometry={STEP_BOX_GEO} material={LED_CYAN_MAT} />
        <mesh position={[0.84, 1.35, 0.06]} scale={[0.04, 2.6, 0.04]} geometry={STEP_BOX_GEO} material={LED_CYAN_MAT} />
        <mesh position={[0, 1.98, -0.085]} rotation={[0, Math.PI, 0]}>
          <planeGeometry args={[1.48, 0.52]} />
          <meshBasicMaterial map={boothEnterSignTex} toneMapped={false} />
        </mesh>
        {/* Floor Indicator Pad in Front of Kiosk */}
        <mesh position={[0, 0.015, -0.45]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[1.5, 0.72]} />
          <meshBasicMaterial color="#38bdf8" transparent opacity={0.18} />
        </mesh>
      </group>

      {/* OPEN-FRONT VIP CONTROL & PROJECTION BALCONY (Y = 7.8, Z = -3.25 to -0.25, X = -5.25 to +5.25) */}
      <group position={[0, 7.8, 0]}>
        {/* Balcony Floor Slab (Y = 7.62 to 7.80) */}
        <mesh position={[0, -0.09, -1.75]} scale={[10.5, 0.18, 3.0]} geometry={STEP_BOX_GEO}>
          <meshStandardMaterial color="#111827" roughness={0.45} metalness={0.35} />
        </mesh>

        {/* Balcony Plush Carpet Runner */}
        <mesh position={[0, 0.008, -1.75]} rotation={[-Math.PI / 2, 0, 0]} material={theaterCarpetMat}>
          <planeGeometry args={[10.2, 2.8]} />
        </mesh>

        {/* Low Minimalist Matte-Black Front Safety Railing (Height = 0.90m, Z = -3.20) */}
        <mesh position={[0, 0.45, -3.2]} scale={[10.5, 0.9, 0.12]} geometry={STEP_BOX_GEO}>
          <meshStandardMaterial color="#0f172a" roughness={0.48} metalness={0.62} />
        </mesh>
        <mesh position={[0, 0.91, -3.2]} scale={[10.56, 0.04, 0.16]} geometry={STEP_BOX_GEO} material={CHROME_METAL_MAT} />
        <mesh position={[0, 0.88, -3.27]} scale={[10.35, 0.025, 0.02]} geometry={STEP_BOX_GEO} material={LED_CYAN_MAT} />

        {/* Aligned Side Balustrades (Z = -3.22 to -1.42) — Leaves Mezzanine Stair Entry (Z = -1.42..-0.22) 100% Open */}
        {[-1, 1].map((side) => (
          <group key={`balcony-side-rail-${side}`} position={[side * 5.2, 0, -2.32]}>
            <mesh position={[0, 0.45, 0]} scale={[0.12, 0.9, 1.82]} geometry={STEP_BOX_GEO}>
              <meshStandardMaterial color="#0f172a" roughness={0.48} metalness={0.62} />
            </mesh>
            <mesh position={[0, 0.91, 0]} scale={[0.16, 0.04, 1.86]} geometry={STEP_BOX_GEO} material={CHROME_METAL_MAT} />
            <mesh position={[side * 0.07, 0.88, 0]} scale={[0.02, 0.025, 1.8]} geometry={STEP_BOX_GEO} material={LED_CYAN_MAT} />
          </group>
        ))}

        {/* Upper Balcony Quick-Exit Wall Panel ([E] -> Return to Auditorium Floor) */}
        <group position={[-4.65, 0, -0.34]}>
          <mesh position={[0, 1.35, 0]} scale={[1.38, 1.65, 0.08]} geometry={STEP_BOX_GEO}>
            <meshStandardMaterial color="#0b1120" roughness={0.42} metalness={0.65} />
          </mesh>
          <mesh position={[0, 1.52, -0.055]} rotation={[0, Math.PI, 0]}>
            <planeGeometry args={[1.24, 0.44]} />
            <meshBasicMaterial map={boothExitSignTex} toneMapped={false} />
          </mesh>
          <mesh position={[0, 0.015, -0.45]} rotation={[-Math.PI / 2, 0, 0]}>
            <planeGeometry args={[1.2, 0.64]} />
            <meshBasicMaterial color="#10b981" transparent opacity={0.18} />
          </mesh>
        </group>

        {/* PHYSICAL 3D MASTER CONTROL DESK ALONG FRONT BALCONY RAILING ([0, 7.8, -2.65]) */}
        <group position={[0, 0, -2.65]}>
          {/* Lower Pedestal Desk Base (Top at Y = 0.70m — completely underneath sloped deck so it never clips screens) */}
          <mesh position={[0, 0.35, -0.04]} scale={[4.46, 0.7, 0.72]} geometry={STEP_BOX_GEO}>
            <meshStandardMaterial color="#0f172a" roughness={0.35} metalness={0.65} />
          </mesh>

          {/* =============================================================== */}
          {/* FLUSH-MOUNTED SLOPED 4K RETINA PROJECTION CONSOLE DECK          */}
          {/* Mounted directly ON the panel (Zero floating HTML / Zero blur)  */}
          {/* =============================================================== */}
          <group position={[0, 0.96, 0.02]} rotation={[0.24, 0, 0]}>
            {/* Sloped Desk Metal Chassis Slab */}
            <mesh scale={[4.5, 0.08, 0.84]} geometry={STEP_BOX_GEO}>
              <meshStandardMaterial color="#1e293b" roughness={0.25} metalness={0.75} />
            </mesh>

            {/* Front Cyan Accent Trim Along Desk Lip (Positioned below screen surface so it never blocks bottom edge) */}
            <mesh position={[0, 0.02, 0.425]} scale={[4.48, 0.014, 0.016]} geometry={STEP_BOX_GEO} material={LED_CYAN_MAT} />

            {/* ------------------------------------------------------------- */}
            {/* 1. LEFT WING FLUSH PANEL: LIGHTING & LTCGI (X = -1.64)        */}
            {/* ------------------------------------------------------------- */}
            <group position={[-1.64, 0, 0]}>
              <mesh position={[0, 0.042, 0]} scale={[1.06, 0.012, 0.76]} geometry={STEP_BOX_GEO}>
                <meshStandardMaterial color="#090d16" roughness={0.2} metalness={0.8} />
              </mesh>
              <mesh position={[0, 0.052, 0]} rotation={[-Math.PI / 2, 0, 0]}>
                <planeGeometry args={[1.04, 0.74]} />
                <meshBasicMaterial map={boothTextures.leftTex} toneMapped={false} />
              </mesh>
            </group>

            {/* ------------------------------------------------------------- */}
            {/* 2. CENTER MASTER TOUCH-DECK PANEL (X = 0.0, 2.12m x 0.74m)    */}
            {/* ------------------------------------------------------------- */}
            <group position={[0, 0, 0]}>
              <mesh position={[0, 0.042, 0]} scale={[2.14, 0.012, 0.76]} geometry={STEP_BOX_GEO}>
                <meshStandardMaterial color="#090d16" roughness={0.2} metalness={0.85} />
              </mesh>
              <mesh position={[0, 0.052, 0]} rotation={[-Math.PI / 2, 0, 0]}>
                <planeGeometry args={[2.12, 0.74]} />
                <meshBasicMaterial map={boothTextures.centerTex} toneMapped={false} />
              </mesh>
            </group>

            {/* ------------------------------------------------------------- */}
            {/* 3. RIGHT WING FLUSH PANEL: 7.1 AUDIO & DOORS (X = +1.64)      */}
            {/* ------------------------------------------------------------- */}
            <group position={[1.64, 0, 0]}>
              <mesh position={[0, 0.042, 0]} scale={[1.06, 0.012, 0.76]} geometry={STEP_BOX_GEO}>
                <meshStandardMaterial color="#090d16" roughness={0.2} metalness={0.8} />
              </mesh>
              <mesh position={[0, 0.052, 0]} rotation={[-Math.PI / 2, 0, 0]}>
                <planeGeometry args={[1.04, 0.74]} />
                <meshBasicMaterial map={boothTextures.rightTex} toneMapped={false} />
              </mesh>
            </group>

            {/* 3D Crosshair Aimed Button Glowing Target Frame ([E] Key Selection Indicator) */}
            <mesh
              ref={aimHighlightMeshRef}
              visible={false}
              position={[0, 0.054, 0]}
              scale={[0.48, 0.006, 0.2]}
              geometry={STEP_BOX_GEO}
            >
              <meshBasicMaterial
                color="#38bdf8"
                transparent
                opacity={0.42}
                depthWrite={false}
                toneMapped={false}
              />
            </mesh>
          </group>
        </group>
      </group>

      {/* ========================================================================= */}
      {/* 12. INSTANCED STADIUM VIP RECLINERS WITH HEADRESTS & CUPHOLDERS           */}
      {/* ========================================================================= */}
      {/* Top surface of seat cushion is at seat.position[1] + 0.42 */}
      <Instances
        limit={STADIUM_RECLINER_SEATS.length}
        geometry={SEAT_PEDESTAL_GEO}
        material={SEAT_PEDESTAL_MAT}
      >
        {STADIUM_RECLINER_SEATS.map((seat) => (
          <Instance
            key={`ped-${seat.id}`}
            position={[seat.position[0], seat.position[1] + 0.18, seat.position[2]]}
          />
        ))}
      </Instances>

      <Instances
        limit={STADIUM_RECLINER_SEATS.length}
        geometry={SEAT_CUSHION_GEO}
        material={SEAT_CUSHION_MAT}
      >
        {STADIUM_RECLINER_SEATS.map((seat) => {
          const isOccupied = !!occupiedSeats[seat.id];
          const isCurrent = currentSeatId === seat.id;
          const color = isCurrent ? '#38bdf8' : isOccupied ? '#7f1d1d' : '#b91c1c';
          return (
            <Instance
              key={`cush-${seat.id}`}
              position={[seat.position[0], seat.position[1] + 0.35, seat.position[2]]}
              color={color}
              onClick={(e) => {
                e.stopPropagation();
                onSeatSelect?.(seat);
              }}
            />
          );
        })}
      </Instances>

      <Instances
        limit={STADIUM_RECLINER_SEATS.length}
        geometry={SEAT_BACKREST_GEO}
        material={SEAT_BACKREST_MAT}
      >
        {STADIUM_RECLINER_SEATS.map((seat) => {
          const isOccupied = !!occupiedSeats[seat.id];
          const isCurrent = currentSeatId === seat.id;
          const color = isCurrent ? '#0284c7' : isOccupied ? '#651717' : '#991b1b';
          return (
            <Instance
              key={`back-${seat.id}`}
              position={[seat.position[0], seat.position[1] + 0.78, seat.position[2] + 0.26]}
              rotation={[0.12, 0, 0]}
              color={color}
            />
          );
        })}
      </Instances>

      {/* Contoured VIP Headrests */}
      <Instances
        limit={STADIUM_RECLINER_SEATS.length}
        geometry={SEAT_HEADREST_GEO}
        material={SEAT_HEADREST_MAT}
      >
        {STADIUM_RECLINER_SEATS.map((seat) => (
          <Instance
            key={`head-${seat.id}`}
            position={[seat.position[0], seat.position[1] + 1.08, seat.position[2] + 0.28]}
            rotation={[0.08, 0, 0]}
          />
        ))}
      </Instances>

      {/* Curved Armrests */}
      <Instances
        limit={STADIUM_RECLINER_SEATS.length * 2}
        geometry={SEAT_ARMREST_GEO}
        material={SEAT_ARMREST_MAT}
      >
        {STADIUM_RECLINER_SEATS.flatMap((seat) => [
          <Instance
            key={`armL-${seat.id}`}
            position={[seat.position[0] - 0.42, seat.position[1] + 0.52, seat.position[2]]}
          />,
          <Instance
            key={`armR-${seat.id}`}
            position={[seat.position[0] + 0.42, seat.position[1] + 0.52, seat.position[2]]}
          />
        ])}
      </Instances>

      {/* Cylindrical Cupholders Integrated at the Front of Right Armrests */}
      <Instances
        limit={STADIUM_RECLINER_SEATS.length}
        geometry={SEAT_CUPHOLDER_GEO}
        material={SEAT_CUPHOLDER_MAT}
      >
        {STADIUM_RECLINER_SEATS.map((seat) => (
          <Instance
            key={`cup-${seat.id}`}
            position={[seat.position[0] + 0.42, seat.position[1] + 0.53, seat.position[2] - 0.34]}
          />
        ))}
      </Instances>

      {currentSeatId &&
        (() => {
          const activeSeat = SEATS_CONFIG.find((s) => s.id === currentSeatId);
          if (!activeSeat) return null;
          return (
            <mesh
              position={[
                activeSeat.position[0],
                activeSeat.position[1] + 0.02,
                activeSeat.position[2]
              ]}
              rotation={[-Math.PI / 2, 0, 0]}
            >
              <ringGeometry args={[0.45, 0.55, 20]} />
              <meshBasicMaterial color="#38bdf8" />
            </mesh>
          );
        })()}
    </group>
  );
};

