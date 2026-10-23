import React, { useMemo } from 'react';
import * as THREE from 'three';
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
import { SeatInfo } from '../../types/cinema';

// Interactive popcorn bucket position on the U-shaped Concession & Ticket Stand on the left lobby side
export const POPCORN_BUCKET_WORLD_POS: [number, number, number] = [-8.1, 1.3, 13.75];

// Shared static geometries & lightweight materials for ultra-low CPU/GPU draw calls
const SEAT_PEDESTAL_GEO = new THREE.CylinderGeometry(0.07, 0.1, 0.45, 8);
const SEAT_CUSHION_GEO = new THREE.BoxGeometry(0.74, 0.14, 0.66);
const SEAT_BACKREST_GEO = new THREE.BoxGeometry(0.74, 0.82, 0.15);
const SEAT_ARMREST_GEO = new THREE.BoxGeometry(0.1, 0.09, 0.6);

const SEAT_PEDESTAL_MAT = new THREE.MeshLambertMaterial({ color: '#18181b' });
const SEAT_CUSHION_MAT = new THREE.MeshLambertMaterial({ color: '#ffffff' });
const SEAT_BACKREST_MAT = new THREE.MeshLambertMaterial({ color: '#ffffff' });
const SEAT_ARMREST_MAT = new THREE.MeshLambertMaterial({ color: '#27272a' });

const STEP_BOX_GEO = new THREE.BoxGeometry(1, 1, 1);
const SCONCE_FRAME_GEO = new THREE.BoxGeometry(0.1, 0.9, 0.35);
const SCONCE_GLOW_GEO = new THREE.BoxGeometry(0.06, 0.7, 0.25);
const SCONCE_FRAME_MAT = new THREE.MeshLambertMaterial({ color: '#d97776' });
const SCONCE_GLOW_MAT = new THREE.MeshBasicMaterial({ color: '#fef08a' });
const LED_AMBER_MAT = new THREE.MeshBasicMaterial({ color: '#f59e0b' });
const LED_CYAN_MAT = new THREE.MeshBasicMaterial({ color: '#38bdf8' });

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

// Helper to build a sagging catenary velvet rope between two 3D stanchion posts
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
  occupiedSeats?: Record<string, string>; // seatId -> username
  currentSeatId?: string | null;
}

// 6 Tiered Amphitheater Rows (Left & Right Seating Banks flanking a flat Central Aisle):
export const TIERS = [
  { tier: 1, z: -18.0, y: 0.0, zMin: -19.2, zMax: -16.8 },
  { tier: 2, z: -15.6, y: 0.25, zMin: -16.8, zMax: -14.4 },
  { tier: 3, z: -13.2, y: 0.5, zMin: -14.4, zMax: -12.0 },
  { tier: 4, z: -10.8, y: 0.75, zMin: -12.0, zMax: -9.6 },
  { tier: 5, z: -8.4, y: 1.0, zMin: -9.6, zMax: -7.2 },
  { tier: 6, z: -6.0, y: 1.25, zMin: -7.2, zMax: -4.6 }
];

// Map elevation & riser calculation (Grounded at Y=0)
export function getFloorHeight(x: number, z: number): number {
  // 1. Grand Lobby: Z >= 0
  if (z >= 0) {
    return 0;
  }

  // 2. Raised Stage at Front of Auditorium (Z < -26.2)
  if (z < -26.2) {
    return 1.0;
  }

  // 3. Central Entrance Aisle (X in [-1.65, 1.65]), Back Concourse (Z > -4.6), & Side Walkways
  if (z > -4.6 || (x >= -1.65 && x <= 1.65) || x > 6.4 || x < -13.2) {
    return 0;
  }

  // 4. 6 Tiered Amphitheater Seating Banks (Left Bank X in [-13.2, -1.65], Right Bank X in [1.65, 6.4])
  for (const t of TIERS) {
    if (z <= t.zMax && z >= t.zMin) {
      return t.y;
    }
  }

  return 0;
}

// Accurate bounding-box collision logic for TheatreTogether layout
export function checkPlayerCollision(x: number, z: number): boolean {
  // Exterior walls boundary: X is [-14.4, 14.4]
  if (x < -14.4 || x > 14.4) return false;

  // 1. Grand Lobby bounds: Z from 0.4 to 24.5
  if (z > 0.4 && z <= 24.5) {
    // Detailed U-Shaped Concession & Ticket Stand on Left Lobby Side (X in [-11.5, -7.2], Z in [9.2, 15.8])
    if (x >= -11.5 && x <= -7.2 && z >= 9.2 && z <= 15.8) {
      return false;
    }
    return true;
  }

  // 2. Open Doorway at Z = 0:
  if (z >= -0.4 && z <= 0.4) {
    if (x >= -2.35 && x <= 2.35) {
      return true;
    }
    return false;
  }

  // 3. Main Theater Room bounds: Z from -26.2 to -0.4
  if (z < -0.4 && z >= -26.2) {
    return true;
  }

  return false;
}

// Seat configuration sitting flush on top of the 6 solid amphitheater risers
export const SEATS_CONFIG: SeatInfo[] = [];

const LEFT_BANK_X = [-11.2, -9.4, -7.6, -5.8, -4.0, -2.4];
const CENTER_RIGHT_BANK_X = [2.4, 4.1, 5.4];

TIERS.forEach((t) => {
  LEFT_BANK_X.forEach((x, col) => {
    SEATS_CONFIG.push({
      id: `seat-r${t.tier}-L${col + 1}`,
      tier: t.tier,
      row: t.tier,
      col: col + 1,
      position: [x, t.y, t.z],
      rotation: 0
    });
  });
  CENTER_RIGHT_BANK_X.forEach((x, col) => {
    SEATS_CONFIG.push({
      id: `seat-r${t.tier}-R${col + 1}`,
      tier: t.tier,
      row: t.tier,
      col: col + 7,
      position: [x, t.y, t.z],
      rotation: 0
    });
  });
});

// Recessed Ceiling Spotlight Grid Coordinates in the Grand Lobby (Z > 0)
const LOBBY_SPOTLIGHT_GRID: [number, number][] = [
  [-8.5, 4.0],
  [0.0, 4.0],
  [8.5, 4.0],
  [-8.5, 9.5],
  [0.0, 9.5],
  [8.5, 9.5],
  [-8.5, 15.0],
  [8.5, 15.0],
  [-8.5, 20.5],
  [0.0, 20.5],
  [8.5, 20.5]
];

// Chrome Stanchion Post Positions Guiding Players Along the Unobstructed Central Red Carpet
const STANCHION_POSTS: [number, number][] = [
  // Left Queue Line (with open gap between Z=15.5 and Z=9.5 leading to the Left-Side Concession Stand)
  [-2.85, 22.0],
  [-2.85, 18.8],
  [-2.85, 15.5],
  [-2.85, 9.5],
  [-2.85, 6.0],
  [-2.85, 2.4],
  // Right Queue Line (straight from Entrance Z=22 to Auditorium Doorway Z=2.4)
  [2.85, 22.0],
  [2.85, 18.0],
  [2.85, 14.0],
  [2.85, 10.0],
  [2.85, 6.0],
  [2.85, 2.4]
];

const STANCHION_ROPE_PAIRS: [[number, number, number], [number, number, number]][] = [
  // Left side ropes (gap between 15.5 and 9.5 left open for Concession Stand access)
  [
    [-2.85, 0.88, 22.0],
    [-2.85, 0.88, 18.8]
  ],
  [
    [-2.85, 0.88, 18.8],
    [-2.85, 0.88, 15.5]
  ],
  [
    [-2.85, 0.88, 9.5],
    [-2.85, 0.88, 6.0]
  ],
  [
    [-2.85, 0.88, 6.0],
    [-2.85, 0.88, 2.4]
  ],
  // Right side ropes
  [
    [2.85, 0.88, 22.0],
    [2.85, 0.88, 18.0]
  ],
  [
    [2.85, 0.88, 18.0],
    [2.85, 0.88, 14.0]
  ],
  [
    [2.85, 0.88, 14.0],
    [2.85, 0.88, 10.0]
  ],
  [
    [2.85, 0.88, 10.0],
    [2.85, 0.88, 6.0]
  ],
  [
    [2.85, 0.88, 6.0],
    [2.85, 0.88, 2.4]
  ]
];

export const CinemaMap: React.FC<CinemaMapProps> = ({
  onSeatSelect,
  onPopcornInteract,
  occupiedSeats = {},
  currentSeatId
}) => {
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
        'CONCESSIONS & TICKETS',
        'FRESH POPCORN • ICE COLD DRINKS • VIP ADMISSION',
        {
          bgColor: '#160d08',
          borderColor: '#fbbf24',
          textColor: '#fffaed',
          glowColor: '#f59e0b'
        }
      ),
    []
  );

  const auditoriumSignTex = useMemo(
    () =>
      createGlowingSignTexture('AUDITORIUM 1', 'NOW SHOWING • DOLBY ATMOS 3D CINEMA', {
        bgColor: '#14050c',
        borderColor: '#ff2a6d',
        textColor: '#fffaed',
        glowColor: '#ff2a6d'
      }),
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

  // Pre-compute catenary velvet rope geometries
  const ropeGeometries = useMemo(
    () => STANCHION_ROPE_PAIRS.map(([a, b]) => createVelvetRopeGeometry(a, b, 0.17)),
    []
  );

  // 4 Backlit Movie Posters for Lobby Lightboxes
  const poster1 = useMemo(
    () =>
      createMoviePosterTexture('THEATRE TOGETHER', 'Social 3D Cinema', 'Watch With Friends', {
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
      createMoviePosterTexture('SPATIAL ACOUSTICS', 'Dolby Atmos Experience', 'Grab The Popcorn', {
        bg1: '#14532d',
        bg2: '#164e63',
        accent: '#22c55e',
        text: '#ffffff'
      }),
    []
  );

  const posterConfigs = useMemo(
    () => [
      { pos: [-14.72, 3.6, 6.5] as [number, number, number], rotY: Math.PI / 2, tex: poster1 },
      { pos: [-14.72, 3.6, 17.5] as [number, number, number], rotY: Math.PI / 2, tex: poster2 },
      { pos: [14.72, 3.6, 6.5] as [number, number, number], rotY: -Math.PI / 2, tex: poster3 },
      { pos: [14.72, 3.6, 17.5] as [number, number, number], rotY: -Math.PI / 2, tex: poster4 }
    ],
    [poster1, poster2, poster3, poster4]
  );

  return (
    <group>
      {/* ========================================================================= */}
      {/* 1. BRIGHT, WARM & DETAILED GRAND CINEMA ENTRANCE LOBBY (Z: 0 to 25)       */}
      {/* ========================================================================= */}

      {/* 1A. Polished Dark Marble Tile Base Floor (Y = 0) */}
      <mesh position={[0, 0, 12.5]} rotation={[-Math.PI / 2, 0, 0]} material={polishedMarbleMat}>
        <planeGeometry args={[30, 25]} />
      </mesh>

      {/* 1B. Vibrant Red Velvet Runner Carpet (Strictly at Y = 0.02 from Entrance Z=24.8 to Doorway Z=0) */}
      <mesh position={[0, 0.02, 12.4]} rotation={[-Math.PI / 2, 0, 0]} material={redVelvetRunnerMat}>
        <planeGeometry args={[5.2, 24.8]} />
      </mesh>

      {/* Polished Gold Brass Edging Strips along Red Velvet Runner (Y = 0.023) */}
      <mesh position={[-2.62, 0.023, 12.4]} rotation={[-Math.PI / 2, 0, 0]} material={GOLD_BRASS_MAT}>
        <planeGeometry args={[0.1, 24.8]} />
      </mesh>
      <mesh position={[2.62, 0.023, 12.4]} rotation={[-Math.PI / 2, 0, 0]} material={GOLD_BRASS_MAT}>
        <planeGeometry args={[0.1, 24.8]} />
      </mesh>

      {/* 1C. Architectural Lobby Ceiling & Recessed Grid Beams (Y = 8.5) */}
      <mesh position={[0, 8.5, 12.5]} rotation={[Math.PI / 2, 0, 0]}>
        <planeGeometry args={[30, 25]} />
        <meshStandardMaterial color="#1a1829" roughness={0.6} />
      </mesh>

      {/* Recessed Ceiling Coffer Grid Beams */}
      {[4.0, 9.5, 15.0, 20.5].map((beamZ, idx) => (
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
          {/* Brushed Chrome Spotlight Housing Ring */}
          <mesh position={[sx, 8.34, sz]} material={CHROME_METAL_MAT}>
            <cylinderGeometry args={[0.36, 0.42, 0.08, 16]} />
          </mesh>
          {/* Glowing Golden-Ivory Bulb Core */}
          <mesh position={[sx, 8.29, sz]} material={WARM_SPOTLIGHT_BULB_MAT}>
            <cylinderGeometry args={[0.28, 0.28, 0.04, 16]} />
          </mesh>
          {/* Warm Pool of Light on the Polished Floor (Y = 0.025) */}
          <mesh position={[sx, 0.025, sz]} rotation={[-Math.PI / 2, 0, 0]}>
            <circleGeometry args={[2.3, 24]} />
            <meshBasicMaterial
              color="#fffaed"
              transparent
              opacity={0.11}
              depthWrite={false}
            />
          </mesh>
        </group>
      ))}

      {/* Multi-Source Warm Golden-Ivory Lobby Ceiling Lights */}
      <pointLight position={[0, 7.6, 20.5]} intensity={35} distance={26} color="#fffaed" />
      <pointLight position={[-8.5, 7.6, 15.0]} intensity={28} distance={24} color="#fffaed" />
      <pointLight position={[8.5, 7.6, 15.0]} intensity={28} distance={24} color="#fffaed" />
      <pointLight position={[0, 7.6, 8.5]} intensity={35} distance={26} color="#fffaed" />
      <pointLight position={[-8.5, 7.6, 5.0]} intensity={24} distance={22} color="#fed7aa" />
      <pointLight position={[8.5, 7.6, 5.0]} intensity={24} distance={22} color="#fed7aa" />

      {/* 1D. Glowing Neon Light Strips (#ff2a6d and #05d9e8) along Ceiling Coves & Baseboards */}
      {/* Left & Right Ceiling Cove Neon Strips (#ff2a6d Hot Pink) */}
      <mesh position={[-14.7, 8.28, 12.5]} material={NEON_PINK_MAT}>
        <boxGeometry args={[0.12, 0.1, 24.6]} />
      </mesh>
      <mesh position={[14.7, 8.28, 12.5]} material={NEON_PINK_MAT}>
        <boxGeometry args={[0.12, 0.1, 24.6]} />
      </mesh>
      {/* Front & Back Ceiling Cove Neon Strips (#05d9e8 Electric Cyan) */}
      <mesh position={[0, 8.28, 0.32]} material={NEON_CYAN_MAT}>
        <boxGeometry args={[29.4, 0.1, 0.12]} />
      </mesh>
      <mesh position={[0, 8.28, 24.7]} material={NEON_CYAN_MAT}>
        <boxGeometry args={[29.4, 0.1, 0.12]} />
      </mesh>

      {/* Left & Right Baseboard Neon Strips (#05d9e8 Electric Cyan) */}
      <mesh position={[-14.72, 0.12, 12.5]} material={NEON_CYAN_MAT}>
        <boxGeometry args={[0.1, 0.09, 24.6]} />
      </mesh>
      <mesh position={[14.72, 0.12, 12.5]} material={NEON_CYAN_MAT}>
        <boxGeometry args={[0.1, 0.09, 24.6]} />
      </mesh>
      {/* Back Wall & Dividing Wall Baseboard Neon Strips (#ff2a6d Hot Pink) */}
      <mesh position={[-8.75, 0.12, 0.28]} material={NEON_PINK_MAT}>
        <boxGeometry args={[12.0, 0.09, 0.1]} />
      </mesh>
      <mesh position={[8.75, 0.12, 0.28]} material={NEON_PINK_MAT}>
        <boxGeometry args={[12.0, 0.09, 0.1]} />
      </mesh>
      <mesh position={[-8.5, 0.12, 24.72]} material={NEON_PINK_MAT}>
        <boxGeometry args={[11.5, 0.09, 0.1]} />
      </mesh>
      <mesh position={[8.5, 0.12, 24.72]} material={NEON_PINK_MAT}>
        <boxGeometry args={[11.5, 0.09, 0.1]} />
      </mesh>

      {/* 1E. Warm Architectural Lobby Walls */}
      {/* Lobby Back Entrance Wall (Z = 25) */}
      <mesh position={[0, 4.25, 25]}>
        <boxGeometry args={[30, 8.5, 0.4]} />
        <meshStandardMaterial color="#1e1b2e" roughness={0.55} />
      </mesh>

      {/* Grand Glass Double Entrance Doors & Brass Frame (Z = 24.75) */}
      <group position={[0, 2.0, 24.75]}>
        <mesh position={[0, 2.05, 0]} material={GOLD_BRASS_MAT}>
          <boxGeometry args={[5.4, 0.18, 0.18]} />
        </mesh>
        <mesh position={[-2.6, 0, 0]} material={GOLD_BRASS_MAT}>
          <boxGeometry args={[0.18, 4.0, 0.18]} />
        </mesh>
        <mesh position={[2.6, 0, 0]} material={GOLD_BRASS_MAT}>
          <boxGeometry args={[0.18, 4.0, 0.18]} />
        </mesh>
        <mesh position={[-1.25, 0, 0]}>
          <boxGeometry args={[2.35, 3.9, 0.08]} />
          <meshStandardMaterial color="#38bdf8" transparent opacity={0.32} roughness={0.1} metalness={0.5} />
        </mesh>
        <mesh position={[1.25, 0, 0]}>
          <boxGeometry args={[2.35, 3.9, 0.08]} />
          <meshStandardMaterial color="#38bdf8" transparent opacity={0.32} roughness={0.1} metalness={0.5} />
        </mesh>
        <mesh position={[-0.22, 0, -0.08]} material={GOLD_BRASS_MAT}>
          <cylinderGeometry args={[0.035, 0.035, 0.9, 10]} />
        </mesh>
        <mesh position={[0.22, 0, -0.08]} material={GOLD_BRASS_MAT}>
          <cylinderGeometry args={[0.035, 0.035, 0.9, 10]} />
        </mesh>
      </group>

      {/* Lobby Left & Right Walls (X = -15 and X = 15) */}
      <mesh position={[-15, 4.25, 12.5]}>
        <boxGeometry args={[0.4, 8.5, 25]} />
        <meshStandardMaterial color="#1e1b2e" roughness={0.55} />
      </mesh>
      <mesh position={[15, 4.25, 12.5]}>
        <boxGeometry args={[0.4, 8.5, 25]} />
        <meshStandardMaterial color="#1e1b2e" roughness={0.55} />
      </mesh>

      {/* ========================================================================= */}
      {/* 2. DETAILED U-SHAPED CONCESSION & TICKET STAND (Left Lobby Side X = -9.2) */}
      {/* ========================================================================= */}
      <group position={[-9.2, 0, 12.5]} rotation={[0, -Math.PI / 2, 0]}>
        {/* Decorative Chequered Tile Inlay Mat Under U-Shaped Stand (Y = 0.024) */}
        <mesh position={[0, 0.024, 0]} rotation={[-Math.PI / 2, 0, 0]} material={tilesMat}>
          <planeGeometry args={[7.4, 4.2]} />
        </mesh>

        {/* U-Shaped Counter Base — Dark Walnut Wood + Brushed Metal Trim */}
        {/* Front Counter Bar (Facing Auditorium / Center Lobby at local Z = -1.1 -> World Z = 13.9) */}
        <mesh position={[0, 0.58, -1.1]} material={darkWoodMat}>
          <boxGeometry args={[6.2, 1.16, 0.95]} />
        </mesh>
        {/* Left U-Wing Counter (Local X = -2.6, Z = 0.15) */}
        <mesh position={[-2.6, 0.58, 0.15]} material={darkWoodMat}>
          <boxGeometry args={[1.0, 1.16, 2.4]} />
        </mesh>
        {/* Right U-Wing Counter (Local X = 2.6, Z = 0.15) */}
        <mesh position={[2.6, 0.58, 0.15]} material={darkWoodMat}>
          <boxGeometry args={[1.0, 1.16, 2.4]} />
        </mesh>

        {/* Brushed Metal Architectural Kickplates & Trim Rails on U-Counter */}
        <mesh position={[0, 0.1, -1.59]} material={BRUSHED_METAL_MAT}>
          <boxGeometry args={[6.26, 0.16, 0.04]} />
        </mesh>
        <mesh position={[0, 0.62, -1.59]} material={BRUSHED_METAL_MAT}>
          <boxGeometry args={[6.26, 0.08, 0.04]} />
        </mesh>
        <mesh position={[0, 1.06, -1.59]} material={BRUSHED_METAL_MAT}>
          <boxGeometry args={[6.26, 0.08, 0.04]} />
        </mesh>
        {/* Side Wing Brushed Metal Trim */}
        <mesh position={[-3.11, 0.62, 0.0]} material={BRUSHED_METAL_MAT}>
          <boxGeometry args={[0.04, 0.08, 2.9]} />
        </mesh>
        <mesh position={[3.11, 0.62, 0.0]} material={BRUSHED_METAL_MAT}>
          <boxGeometry args={[0.04, 0.08, 2.9]} />
        </mesh>

        {/* Polished Cream-Ivory Marble U-Shaped Countertop (Y = 1.2) */}
        {/* Front Countertop */}
        <mesh position={[0, 1.2, -1.1]}>
          <boxGeometry args={[6.5, 0.09, 1.15]} />
          <meshStandardMaterial color="#fffaed" roughness={0.18} metalness={0.15} />
        </mesh>
        {/* Left Wing Countertop */}
        <mesh position={[-2.6, 1.2, 0.2]}>
          <boxGeometry args={[1.2, 0.09, 2.5]} />
          <meshStandardMaterial color="#fffaed" roughness={0.18} metalness={0.15} />
        </mesh>
        {/* Right Wing Countertop */}
        <mesh position={[2.6, 1.2, 0.2]}>
          <boxGeometry args={[1.2, 0.09, 2.5]} />
          <meshStandardMaterial color="#fffaed" roughness={0.18} metalness={0.15} />
        </mesh>

        {/* Brushed Metal Canopy Support Pillars at Left & Right Corners */}
        <mesh position={[-2.85, 2.6, -1.1]} material={BRUSHED_METAL_MAT}>
          <cylinderGeometry args={[0.07, 0.07, 2.8, 12]} />
        </mesh>
        <mesh position={[2.85, 2.6, -1.1]} material={BRUSHED_METAL_MAT}>
          <cylinderGeometry args={[0.07, 0.07, 2.8, 12]} />
        </mesh>

        {/* GLOWING POPCORN MACHINE ON TOP OF COUNTER (Left-Front: X = -2.15, Z = -1.1) */}
        <group position={[-2.15, 1.25, -1.1]}>
          {/* Red & Chrome Base Cabinet */}
          <mesh position={[0, 0.18, 0]}>
            <boxGeometry args={[0.95, 0.36, 0.85]} />
            <meshStandardMaterial color="#dc2626" roughness={0.3} metalness={0.2} />
          </mesh>
          {/* 4 Polished Chrome Corner Posts */}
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
          {/* Transparent Glass Display Box */}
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
          {/* Internal Warm Yellow Glowing Popcorn Cubes */}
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
          {/* Hanging Stainless Kettle Inside Glass Box */}
          <mesh position={[0, 0.98, 0]} material={CHROME_METAL_MAT}>
            <cylinderGeometry args={[0.2, 0.17, 0.22, 12]} />
          </mesh>
          {/* Warm Internal Point Light Illuminating the Popcorn Machine */}
          <pointLight position={[0, 0.85, 0]} intensity={8} distance={5} color="#fde047" />
          {/* Classic Red & Gold Canopy Top */}
          <mesh position={[0, 1.24, 0]}>
            <boxGeometry args={[1.0, 0.14, 0.9]} />
            <meshStandardMaterial color="#b91c1c" roughness={0.3} />
          </mesh>
          <mesh position={[0, 1.24, -0.46]}>
            <planeGeometry args={[0.86, 0.09]} />
            <meshBasicMaterial color="#fef08a" />
          </mesh>
        </group>

        {/* INTERACTIVE POPCORN BUCKET PROP ON COUNTER (X = -1.25, Z = -1.1) */}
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

        {/* Ticket Terminal & VIP Box Office Register (Center of U-Counter: X = 0.1, Z = -1.1) */}
        <group position={[0.1, 1.25, -1.1]}>
          <mesh position={[0, 0.12, 0]} material={BRUSHED_METAL_MAT}>
            <boxGeometry args={[0.62, 0.24, 0.46]} />
          </mesh>
          <mesh position={[0, 0.34, 0.06]} rotation={[0.22, 0, 0]}>
            <boxGeometry args={[0.48, 0.28, 0.04]} />
            <meshBasicMaterial color="#05d9e8" />
          </mesh>
        </group>

        {/* Soda Fountain & Drink Dispenser (Right of U-Counter: X = 1.9, Z = -1.1) */}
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

        {/* GLOWING OVERHEAD SIGN: 'CONCESSIONS & TICKETS' IN BRIGHT WARM LETTERS */}
        <group position={[0, 4.15, -1.1]}>
          {/* Brushed Metal Sign Backing Frame */}
          <mesh material={BRUSHED_METAL_MAT}>
            <boxGeometry args={[6.4, 1.35, 0.28]} />
          </mesh>
          {/* Front Glowing Sign Face (Facing Auditorium / Doorway) */}
          <mesh position={[0, 0, -0.15]} rotation={[0, Math.PI, 0]}>
            <planeGeometry args={[6.2, 1.22]} />
            <meshBasicMaterial map={concessionsSignTex} />
          </mesh>
          {/* Back Glowing Sign Face (Facing Entrance Doors) */}
          <mesh position={[0, 0, 0.15]}>
            <planeGeometry args={[6.2, 1.22]} />
            <meshBasicMaterial map={concessionsSignTex} />
          </mesh>
          {/* Warm Neon Rim Tube Around Marquee */}
          <mesh position={[0, 0.69, 0]} material={WARM_SPOTLIGHT_BULB_MAT}>
            <boxGeometry args={[6.44, 0.05, 0.32]} />
          </mesh>
          <mesh position={[0, -0.69, 0]} material={WARM_SPOTLIGHT_BULB_MAT}>
            <boxGeometry args={[6.44, 0.05, 0.32]} />
          </mesh>
        </group>
      </group>

      {/* ========================================================================= */}
      {/* 3. CHROME & RED VELVET QUEUE STANCHIONS (Entrance -> Stand -> Doorway)    */}
      {/* ========================================================================= */}
      {STANCHION_POSTS.map(([px, pz], idx) => (
        <group key={`stanchion-${idx}`} position={[px, 0, pz]}>
          {/* Weighted Domed Polished Chrome Base */}
          <mesh position={[0, 0.03, 0]} material={CHROME_METAL_MAT}>
            <cylinderGeometry args={[0.19, 0.22, 0.06, 16]} />
          </mesh>
          {/* Polished Chrome Vertical Post */}
          <mesh position={[0, 0.52, 0]} material={CHROME_METAL_MAT}>
            <cylinderGeometry args={[0.035, 0.035, 0.96, 12]} />
          </mesh>
          {/* Chrome Ring Collar */}
          <mesh position={[0, 0.9, 0]} material={CHROME_METAL_MAT}>
            <cylinderGeometry args={[0.06, 0.06, 0.04, 12]} />
          </mesh>
          {/* Classic Chrome Ball Finial Crown */}
          <mesh position={[0, 1.04, 0]} material={CHROME_METAL_MAT}>
            <sphereGeometry args={[0.065, 12, 12]} />
          </mesh>
        </group>
      ))}

      {/* Interconnected Sagging Red Velvet Queue Ropes */}
      {ropeGeometries.map((ropeGeo, idx) => (
        <mesh key={`rope-${idx}`} geometry={ropeGeo} material={RED_VELVET_ROPE_MAT} />
      ))}

      {/* ========================================================================= */}
      {/* 4. ILLUMINATED MOVIE POSTER LIGHTBOXES (4 Backlit Boxes on Lobby Walls)   */}
      {/* ========================================================================= */}
      {posterConfigs.map((cfg, idx) => (
        <group key={`lightbox-${idx}`} position={cfg.pos} rotation={[0, cfg.rotY, 0]}>
          {/* Outer Brushed Metal Lightbox Frame */}
          <mesh material={BRUSHED_METAL_MAT}>
            <boxGeometry args={[2.55, 3.65, 0.16]} />
          </mesh>
          {/* Internal White Glow Diffuser Panel (MeshBasicMaterial with bright white illumination) */}
          <mesh position={[0, 0, 0.085]}>
            <planeGeometry args={[2.36, 3.46]} />
            <meshBasicMaterial color="#ffffff" />
          </mesh>
          {/* Illuminated Backlit Movie Poster Artwork */}
          <mesh position={[0, 0, 0.092]}>
            <planeGeometry args={[2.22, 3.32]} />
            <meshBasicMaterial map={cfg.tex} />
          </mesh>
          {/* Subtle Warm Wall Wash Light from each Backlit Poster Box */}
          <pointLight position={[0, 0, 0.45]} intensity={6} distance={5.5} color="#fffaed" />
        </group>
      ))}

      {/* ========================================================================= */}
      {/* 5. ENTRANCE & AUDITORIUM 1 DOORWAY FRAMING AT Z = 0                       */}
      {/* ========================================================================= */}

      {/* Dividing Wall - Left Segment */}
      <mesh position={[-8.75, 4.25, 0]}>
        <boxGeometry args={[12.5, 8.5, 0.5]} />
        <meshStandardMaterial color="#171524" roughness={0.6} />
      </mesh>

      {/* Dividing Wall - Right Segment */}
      <mesh position={[8.75, 4.25, 0]}>
        <boxGeometry args={[12.5, 8.5, 0.5]} />
        <meshStandardMaterial color="#171524" roughness={0.6} />
      </mesh>

      {/* Dividing Wall - Top Header Segment */}
      <mesh position={[0, 6.25, 0]}>
        <boxGeometry args={[5.0, 4.5, 0.5]} />
        <meshStandardMaterial color="#171524" roughness={0.6} />
      </mesh>

      {/* Heavy, Draped Red Velvet Curtains Framing the Transition Doorway (Left & Right at Z = 0) */}
      {/* Top Pleated Red Velvet Valance Pelmet Across Doorway */}
      <group position={[0, 3.95, 0.26]}>
        <mesh material={RED_VELVET_DRAPE_MAT}>
          <boxGeometry args={[5.8, 0.55, 0.36]} />
        </mesh>
        {/* Gold Fringe Trim under Valance */}
        <mesh position={[0, -0.29, 0.02]} material={GOLD_BRASS_MAT}>
          <boxGeometry args={[5.76, 0.06, 0.34]} />
        </mesh>
      </group>

      {/* Left Heavy Draped Red Velvet Curtain Assembly */}
      <group position={[-2.45, 2.0, 0.24]}>
        {[-0.28, -0.08, 0.12, 0.28].map((foldX, fIdx) => (
          <mesh key={`lfold-${fIdx}`} position={[foldX, 0, 0]} material={RED_VELVET_DRAPE_MAT}>
            <cylinderGeometry args={[0.16, 0.22, 4.0, 12]} />
          </mesh>
        ))}
        {/* Golden Braided Tie-Back Cord & Tassel */}
        <mesh position={[0.12, -0.25, 0.14]} rotation={[Math.PI / 2, 0, 0]} material={GOLD_BRASS_MAT}>
          <torusGeometry args={[0.26, 0.04, 8, 16]} />
        </mesh>
      </group>

      {/* Right Heavy Draped Red Velvet Curtain Assembly */}
      <group position={[2.45, 2.0, 0.24]}>
        {[-0.28, -0.12, 0.08, 0.28].map((foldX, fIdx) => (
          <mesh key={`rfold-${fIdx}`} position={[foldX, 0, 0]} material={RED_VELVET_DRAPE_MAT}>
            <cylinderGeometry args={[0.16, 0.22, 4.0, 12]} />
          </mesh>
        ))}
        {/* Golden Braided Tie-Back Cord & Tassel */}
        <mesh position={[-0.12, -0.25, 0.14]} rotation={[Math.PI / 2, 0, 0]} material={GOLD_BRASS_MAT}>
          <torusGeometry args={[0.26, 0.04, 8, 16]} />
        </mesh>
      </group>

      {/* BRIGHT GLOWING NEON SIGN: 'AUDITORIUM 1' ABOVE DOORWAY AT Z = 0 */}
      <group position={[0, 4.9, 0.34]}>
        {/* Sign Housing */}
        <mesh material={BRUSHED_METAL_MAT}>
          <boxGeometry args={[5.8, 1.15, 0.22]} />
        </mesh>
        {/* Glowing Neon Sign Face ('AUDITORIUM 1') */}
        <mesh position={[0, 0, 0.12]}>
          <planeGeometry args={[5.6, 1.02]} />
          <meshBasicMaterial map={auditoriumSignTex} />
        </mesh>
        {/* Glowing Neon Outer Tube Accent */}
        <mesh position={[0, 0.59, 0.08]} material={NEON_PINK_MAT}>
          <boxGeometry args={[5.84, 0.05, 0.12]} />
        </mesh>
        <mesh position={[0, -0.59, 0.08]} material={NEON_CYAN_MAT}>
          <boxGeometry args={[5.84, 0.05, 0.12]} />
        </mesh>
      </group>

      {/* Doorway Floor Transition Strip (Y = 0.02) */}
      <mesh position={[0, 0.02, 0]} rotation={[-Math.PI / 2, 0, 0]} material={redVelvetRunnerMat}>
        <planeGeometry args={[5.0, 1.6]} />
      </mesh>

      {/* ========================================================================= */}
      {/* 6. MAIN THEATER AUDITORIUM (Z: 0 to -30, X: -15 to 15, Y: 0 to 8.5)       */}
      {/* ========================================================================= */}

      {/* Auditorium Base Floor (Strictly at Y = 0) */}
      <mesh position={[0, 0, -15]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[30, 30]} />
        <meshLambertMaterial color="#050810" />
      </mesh>

      {/* Back Entry Concourse Carpet (Z: 0 to -4.2, Y = 0.01) */}
      <mesh position={[0, 0.01, -2.1]} rotation={[-Math.PI / 2, 0, 0]} material={theaterCarpetMat}>
        <planeGeometry args={[30, 4.2]} />
      </mesh>

      {/* Wide Right-Side Walking Aisle Carpet (X: +6.0 to +14.5, Z: -4.2 to -26.2, Y = 0.01) */}
      <mesh position={[10.25, 0.01, -15.2]} rotation={[-Math.PI / 2, 0, 0]} material={theaterCarpetMat}>
        <planeGeometry args={[8.5, 22]} />
      </mesh>

      {/* Right-Side Aisle LED Guide Strips (X = 6.2 and X = 12.0, Y = 0.015) */}
      <mesh position={[6.2, 0.015, -13]} rotation={[-Math.PI / 2, 0, 0]} material={LED_AMBER_MAT}>
        <planeGeometry args={[0.08, 18]} />
      </mesh>
      <mesh position={[12.0, 0.015, -13]} rotation={[-Math.PI / 2, 0, 0]} material={LED_AMBER_MAT}>
        <planeGeometry args={[0.08, 18]} />
      </mesh>

      {/* Front Row & Orchestra Floor Carpet (Z: -16.8 to -26.2, X: -13.2 to +6.0, Y = 0.01) */}
      <mesh position={[-3.6, 0.01, -21.5]} rotation={[-Math.PI / 2, 0, 0]} material={theaterCarpetMat}>
        <planeGeometry args={[19.2, 9.4]} />
      </mesh>

      {/* Theater Ceiling (Y = 8.5) */}
      <mesh position={[0, 8.5, -15]} rotation={[Math.PI / 2, 0, 0]}>
        <planeGeometry args={[30, 30]} />
        <meshLambertMaterial color="#020617" />
      </mesh>

      {/* Theater Acoustic Side Walls */}
      <mesh position={[-15, 4.25, -15]}>
        <boxGeometry args={[0.4, 8.5, 30]} />
        <meshLambertMaterial color="#090d16" />
      </mesh>
      <mesh position={[15, 4.25, -15]}>
        <boxGeometry args={[0.4, 8.5, 30]} />
        <meshLambertMaterial color="#090d16" />
      </mesh>

      {/* Front Screen Wall (Z = -30) */}
      <mesh position={[0, 4.25, -30]}>
        <boxGeometry args={[30, 8.5, 0.4]} />
        <meshLambertMaterial color="#030712" />
      </mesh>

      {/* Theater Acoustic Wall Sconces */}
      {[-4, -9, -14, -19, -24].map((sconceZ, sIdx) => (
        <group key={sIdx}>
          <group position={[-14.75, 4.2, sconceZ]}>
            <mesh geometry={SCONCE_FRAME_GEO} material={SCONCE_FRAME_MAT} />
            <mesh position={[0.06, 0, 0]} geometry={SCONCE_GLOW_GEO} material={SCONCE_GLOW_MAT} />
          </group>
          <group position={[14.75, 4.2, sconceZ]}>
            <mesh geometry={SCONCE_FRAME_GEO} material={SCONCE_FRAME_MAT} />
            <mesh position={[-0.06, 0, 0]} geometry={SCONCE_GLOW_GEO} material={SCONCE_GLOW_MAT} />
          </group>
        </group>
      ))}

      {/* ========================================================================= */}
      {/* 6 SOLID TIERED AMPHITHEATER RISERS (SPLIT LEFT & RIGHT OF CENTRAL AISLE)  */}
      {/* ========================================================================= */}

      {TIERS.filter((t) => t.y > 0).map((t) => {
        const depth = t.zMax - t.zMin;
        const centerZ = (t.zMax + t.zMin) / 2;
        return (
          <group key={t.tier}>
            {/* Left Seating Bank Riser (X: -12.8 to -1.65 -> center -7.225, width 11.15) */}
            <mesh
              position={[-7.225, t.y / 2, centerZ]}
              scale={[11.15, t.y, depth]}
              geometry={STEP_BOX_GEO}
              material={theaterCarpetMat}
            />
            {/* Right Seating Bank Riser (X: +1.65 to +6.25 -> center 3.95, width 4.6) */}
            <mesh
              position={[3.95, t.y / 2, centerZ]}
              scale={[4.6, t.y, depth]}
              geometry={STEP_BOX_GEO}
              material={theaterCarpetMat}
            />

            {/* Aisle Edge Step Marker LEDs */}
            <mesh
              position={[-1.68, t.y + 0.015, t.zMin + 0.1]}
              scale={[0.14, 0.03, 0.18]}
              geometry={STEP_BOX_GEO}
              material={LED_AMBER_MAT}
            />
            <mesh
              position={[1.68, t.y + 0.015, t.zMin + 0.1]}
              scale={[0.14, 0.03, 0.18]}
              geometry={STEP_BOX_GEO}
              material={LED_AMBER_MAT}
            />
            <mesh
              position={[6.2, t.y + 0.015, t.z]}
              scale={[0.1, 0.03, 0.8]}
              geometry={STEP_BOX_GEO}
              material={LED_CYAN_MAT}
            />
          </group>
        );
      })}

      {/* Flat Unobstructed Central Aisle Red Carpet Runner (X = 0, Z = 0 to -19.2) */}
      <mesh
        position={[0, 0.014, -9.6]}
        rotation={[-Math.PI / 2, 0, 0]}
        material={redVelvetRunnerMat}
      >
        <planeGeometry args={[3.2, 19.2]} />
      </mesh>

      {/* ========================================================================= */}
      {/* RAISED STAGE AT Z = -28 (Y = 0 to 1.0, Solid Box Resting on Y = 0)         */}
      {/* ========================================================================= */}
      <group position={[0, 0.5, -28.25]}>
        <mesh scale={[26, 1.0, 3.5]} geometry={STEP_BOX_GEO}>
          <meshLambertMaterial color="#1c1917" />
        </mesh>
        <mesh position={[0, 0.51, 0]} scale={[26.2, 0.04, 3.6]} geometry={STEP_BOX_GEO}>
          <meshLambertMaterial color="#451a03" />
        </mesh>
      </group>

      {/* Velvet Stage Side Drapes (Framing left X=-11.5 and right X=+11.5 of the screen) */}
      <group position={[-11.5, 4.3, -29.1]}>
        <mesh scale={[3.2, 6.6, 0.6]} geometry={STEP_BOX_GEO}>
          <meshLambertMaterial color="#881337" />
        </mesh>
      </group>

      <group position={[11.5, 4.3, -29.1]}>
        <mesh scale={[3.2, 6.6, 0.6]} geometry={STEP_BOX_GEO}>
          <meshLambertMaterial color="#881337" />
        </mesh>
      </group>

      {/* Valance Stage Pelmet Above Screen (Y = 7.6 to 8.3, above screen top at Y = 7.5) */}
      <mesh position={[0, 7.95, -29.1]} scale={[26, 0.7, 0.6]} geometry={STEP_BOX_GEO}>
        <meshLambertMaterial color="#881337" />
      </mesh>

      {/* Stage Left & Right Dolby Speaker Stacks (Outside screen width at X = ±9.5) */}
      <group position={[-9.5, 1.9, -28.8]}>
        <mesh scale={[1.4, 1.8, 0.9]} geometry={STEP_BOX_GEO}>
          <meshLambertMaterial color="#09090b" />
        </mesh>
      </group>

      <group position={[9.5, 1.9, -28.8]}>
        <mesh scale={[1.4, 1.8, 0.9]} geometry={STEP_BOX_GEO}>
          <meshLambertMaterial color="#09090b" />
        </mesh>
      </group>

      {/* ========================================================================= */}
      {/* INSTANCED RED VELVET CINEMA SEATS (54 SEATS IN MINIMAL GPU DRAW CALLS)    */}
      {/* ========================================================================= */}

      <Instances limit={SEATS_CONFIG.length} geometry={SEAT_PEDESTAL_GEO} material={SEAT_PEDESTAL_MAT}>
        {SEATS_CONFIG.map((seat) => (
          <Instance
            key={`ped-${seat.id}`}
            position={[seat.position[0], seat.position[1] + 0.225, seat.position[2]]}
          />
        ))}
      </Instances>

      <Instances limit={SEATS_CONFIG.length} geometry={SEAT_CUSHION_GEO} material={SEAT_CUSHION_MAT}>
        {SEATS_CONFIG.map((seat) => {
          const isOccupied = !!occupiedSeats[seat.id];
          const isCurrent = currentSeatId === seat.id;
          const color = isCurrent ? '#38bdf8' : isOccupied ? '#991b1b' : '#b91c1c';
          return (
            <Instance
              key={`cush-${seat.id}`}
              position={[seat.position[0], seat.position[1] + 0.45, seat.position[2]]}
              color={color}
              onClick={(e) => {
                e.stopPropagation();
                onSeatSelect?.(seat);
              }}
              onPointerOver={(e) => {
                e.stopPropagation();
                document.body.style.cursor = 'pointer';
              }}
              onPointerOut={() => {
                document.body.style.cursor = 'auto';
              }}
            />
          );
        })}
      </Instances>

      <Instances limit={SEATS_CONFIG.length} geometry={SEAT_BACKREST_GEO} material={SEAT_BACKREST_MAT}>
        {SEATS_CONFIG.map((seat) => {
          const isOccupied = !!occupiedSeats[seat.id];
          const isCurrent = currentSeatId === seat.id;
          const color = isCurrent ? '#0284c7' : isOccupied ? '#7f1d1d' : '#991b1b';
          return (
            <Instance
              key={`back-${seat.id}`}
              position={[seat.position[0], seat.position[1] + 0.88, seat.position[2] + 0.25]}
              rotation={[0.1, 0, 0]}
              color={color}
              onClick={(e) => {
                e.stopPropagation();
                onSeatSelect?.(seat);
              }}
              onPointerOver={(e) => {
                e.stopPropagation();
                document.body.style.cursor = 'pointer';
              }}
              onPointerOut={() => {
                document.body.style.cursor = 'auto';
              }}
            />
          );
        })}
      </Instances>

      <Instances limit={SEATS_CONFIG.length * 2} geometry={SEAT_ARMREST_GEO} material={SEAT_ARMREST_MAT}>
        {SEATS_CONFIG.flatMap((seat) => [
          <Instance
            key={`armL-${seat.id}`}
            position={[seat.position[0] - 0.41, seat.position[1] + 0.56, seat.position[2]]}
          />,
          <Instance
            key={`armR-${seat.id}`}
            position={[seat.position[0] + 0.41, seat.position[1] + 0.56, seat.position[2]]}
          />
        ])}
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
