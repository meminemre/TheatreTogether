import * as THREE from 'three';
import { AvatarFacialHair } from '../../types/cinema';

export type ProceduralFabricStyle =
  | 'cotton'
  | 'denim'
  | 'leather'
  | 'suit'
  | 'ripstop'
  | 'knit'
  | 'hair';

export type FaceCharacterVariant = 'standard' | 'agent' | 'scientist' | 'rebel';

// Deterministic PRNG so procedural grain/pores/weave never flicker across mounts
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashString(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function parseHexToRgb(hex: string): [number, number, number] {
  try {
    const c = new THREE.Color(hex);
    return [Math.round(c.r * 255), Math.round(c.g * 255), Math.round(c.b * 255)];
  } catch {
    return [224, 184, 152];
  }
}

function rgba(r: number, g: number, b: number, a: number): string {
  return `rgba(${Math.max(0, Math.min(255, Math.round(r)))},${Math.max(
    0,
    Math.min(255, Math.round(g))
  )},${Math.max(0, Math.min(255, Math.round(b)))},${a})`;
}

// ============================================================================
// 1. SHARED MICRO-BUMP MAPS (Linear Color Space, Cached Once)
// ============================================================================
const BUMP_MAP_CACHE = new Map<string, THREE.CanvasTexture>();

function getSkinBumpTexture(): THREE.CanvasTexture {
  const existing = BUMP_MAP_CACHE.get('skin_pores');
  if (existing) return existing;

  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const rand = mulberry32(1337);

  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, size, size);

  // Fine organic skin micro-texture & subtle pore breakup
  for (let i = 0; i < 4200; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const v = Math.floor(110 + rand() * 36);
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.fillRect(x, y, 1.5, 1.5);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  tex.needsUpdate = true;
  BUMP_MAP_CACHE.set('skin_pores', tex);
  return tex;
}

function getFabricBumpTexture(style: ProceduralFabricStyle): THREE.CanvasTexture {
  const existing = BUMP_MAP_CACHE.get(style);
  if (existing) return existing;

  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const rand = mulberry32(hashString(`bump_${style}`));

  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, size, size);

  if (style === 'cotton') {
    for (let y = 0; y < size; y += 2) {
      for (let x = 0; x < size; x += 2) {
        const checker = ((x >> 1) + (y >> 1)) % 2 === 0 ? 10 : -10;
        const n = Math.floor(128 + checker + (rand() - 0.5) * 18);
        ctx.fillStyle = `rgb(${n},${n},${n})`;
        ctx.fillRect(x, y, 2, 2);
      }
    }
  } else if (style === 'denim') {
    // Diagonal denim twill ridges
    for (let y = 0; y < size; y += 2) {
      for (let x = 0; x < size; x += 2) {
        const diag = ((x + y) % 8) < 4 ? 18 : -14;
        const slub = rand() > 0.94 ? 24 : 0;
        const n = Math.max(40, Math.min(220, Math.floor(128 + diag + slub + (rand() - 0.5) * 16)));
        ctx.fillStyle = `rgb(${n},${n},${n})`;
        ctx.fillRect(x, y, 2, 2);
      }
    }
  } else if (style === 'leather') {
    // Pebbled leather grain cells + soft crease lines
    for (let i = 0; i < 1900; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const r = 1.6 + rand() * 3.2;
      const g = ctx.createRadialGradient(x, y, 0.2, x, y, r);
      g.addColorStop(0, 'rgba(175,175,175,0.65)');
      g.addColorStop(0.75, 'rgba(130,130,130,0.4)');
      g.addColorStop(1, 'rgba(80,80,80,0.55)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = 'rgba(65,65,65,0.32)';
    ctx.lineWidth = 1.1;
    for (let i = 0; i < 24; i++) {
      const x0 = rand() * size;
      const y0 = rand() * size;
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.quadraticCurveTo(x0 + (rand() - 0.5) * 60, y0 + (rand() - 0.5) * 45, x0 + (rand() - 0.5) * 90, y0 + (rand() - 0.5) * 70);
      ctx.stroke();
    }
  } else if (style === 'suit') {
    // Fine worsted suiting vertical rib
    for (let x = 0; x < size; x += 2) {
      const v = x % 16 === 0 ? 156 : x % 4 === 0 ? 136 : 118;
      ctx.fillStyle = `rgb(${v},${v},${v})`;
      ctx.fillRect(x, 0, 2, size);
    }
    for (let i = 0; i < 1200; i++) {
      const v = Math.floor(115 + rand() * 26);
      ctx.fillStyle = `rgba(${v},${v},${v},0.45)`;
      ctx.fillRect(rand() * size, rand() * size, 2, 2);
    }
  } else if (style === 'ripstop') {
    // Tactical micro-grid nylon
    ctx.strokeStyle = 'rgba(175,175,175,0.55)';
    ctx.lineWidth = 1;
    for (let i = 0; i < size; i += 8) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, size);
      ctx.moveTo(0, i);
      ctx.lineTo(size, i);
      ctx.stroke();
    }
  } else if (style === 'knit') {
    // Ribbed sweater knit columns
    for (let x = 0; x < size; x += 8) {
      const grad = ctx.createLinearGradient(x, 0, x + 8, 0);
      grad.addColorStop(0, '#626262');
      grad.addColorStop(0.5, '#b6b6b6');
      grad.addColorStop(1, '#626262');
      ctx.fillStyle = grad;
      ctx.fillRect(x, 0, 8, size);
    }
    ctx.strokeStyle = 'rgba(70,70,70,0.4)';
    ctx.lineWidth = 1.2;
    for (let y = 0; y < size; y += 6) {
      for (let x = 0; x < size; x += 8) {
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + 4, y + 4);
        ctx.lineTo(x + 8, y);
        ctx.stroke();
      }
    }
  } else if (style === 'hair') {
    // Directional vertical brushed hair strands
    for (let i = 0; i < 700; i++) {
      const x = rand() * size;
      const v = Math.floor(85 + rand() * 95);
      ctx.fillStyle = `rgba(${v},${v},${v},0.55)`;
      ctx.fillRect(x, 0, 1 + rand() * 1.6, size);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  const rep = style === 'leather' ? 2 : style === 'suit' ? 3 : 2.5;
  tex.repeat.set(rep, rep);
  tex.needsUpdate = true;
  BUMP_MAP_CACHE.set(style, tex);
  return tex;
}

// ============================================================================
// 2. PROCEDURAL FABRIC / LEATHER / DENIM / HAIR PBR MATERIALS (Cached)
// ============================================================================
const FABRIC_MATERIAL_CACHE = new Map<string, THREE.MeshStandardMaterial>();

function createFabricAlbedoTexture(color: string, style: ProceduralFabricStyle): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const [r, g, b] = parseHexToRgb(color);
  const rand = mulberry32(hashString(`albedo_${color}_${style}`));

  ctx.fillStyle = rgba(r, g, b, 1);
  ctx.fillRect(0, 0, size, size);

  if (style === 'cotton') {
    // Soft organic cotton heather weave
    for (let i = 0; i < 3200; i++) {
      const delta = (rand() - 0.5) * 20;
      ctx.fillStyle = rgba(r + delta, g + delta, b + delta, 0.35);
      ctx.fillRect(rand() * size, rand() * size, 2, 2);
    }
    // Subtle horizontal weave threads
    for (let y = 0; y < size; y += 4) {
      const d = (rand() - 0.5) * 10;
      ctx.fillStyle = rgba(r + d, g + d, b + d, 0.16);
      ctx.fillRect(0, y, size, 1);
    }
  } else if (style === 'denim') {
    // Authentic diagonal denim twill with subtle pale warp threads
    for (let y = 0; y < size; y += 2) {
      for (let x = 0; x < size; x += 2) {
        const diag = (x + y) % 8;
        if (diag < 3) {
          ctx.fillStyle = rgba(r + 22, g + 24, b + 28, 0.22);
          ctx.fillRect(x, y, 2, 2);
        } else if (diag === 5) {
          ctx.fillStyle = rgba(r - 18, g - 18, b - 16, 0.24);
          ctx.fillRect(x, y, 2, 2);
        }
      }
    }
    // Denim slub streaks
    for (let i = 0; i < 120; i++) {
      const x = rand() * size;
      const y = rand() * size;
      ctx.fillStyle = rgba(r + 28, g + 30, b + 34, 0.14);
      ctx.fillRect(x, y, 10 + rand() * 24, 1.2);
    }
  } else if (style === 'leather') {
    // Rich worn leather tonal mottling & pebbled highlights
    for (let i = 0; i < 40; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const rad = 20 + rand() * 48;
      const delta = (rand() - 0.45) * 28;
      const grad = ctx.createRadialGradient(x, y, 2, x, y, rad);
      grad.addColorStop(0, rgba(r + delta, g + delta * 0.9, b + delta * 0.8, 0.22));
      grad.addColorStop(1, rgba(r, g, b, 0));
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(x, y, rad, 0, Math.PI * 2);
      ctx.fill();
    }
    for (let i = 0; i < 1200; i++) {
      const delta = (rand() - 0.5) * 26;
      ctx.fillStyle = rgba(r + delta, g + delta, b + delta, 0.24);
      ctx.fillRect(rand() * size, rand() * size, 2.2, 2.2);
    }
  } else if (style === 'suit') {
    // Fine woven wool + refined pinstripe
    for (let i = 0; i < 1800; i++) {
      const delta = (rand() - 0.5) * 14;
      ctx.fillStyle = rgba(r + delta, g + delta, b + delta, 0.28);
      ctx.fillRect(rand() * size, rand() * size, 1.5, 2.5);
    }
    for (let x = 0; x < size; x += 16) {
      ctx.fillStyle = rgba(r + 34, g + 36, b + 42, 0.24);
      ctx.fillRect(x, 0, 1.2, size);
    }
  } else if (style === 'ripstop') {
    // Tactical micro-grid cloth
    ctx.strokeStyle = rgba(r + 20, g + 22, b + 24, 0.2);
    ctx.lineWidth = 1;
    for (let i = 0; i < size; i += 8) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, size);
      ctx.moveTo(0, i);
      ctx.lineTo(size, i);
      ctx.stroke();
    }
  } else if (style === 'knit') {
    // Cozy sweater vertical ribs
    for (let x = 0; x < size; x += 8) {
      ctx.fillStyle = rgba(r - 18, g - 18, b - 18, 0.25);
      ctx.fillRect(x, 0, 2, size);
      ctx.fillStyle = rgba(r + 16, g + 16, b + 16, 0.22);
      ctx.fillRect(x + 3, 0, 2, size);
    }
  } else if (style === 'hair') {
    // Multi-tone natural hair fibers
    for (let i = 0; i < 650; i++) {
      const x = rand() * size;
      const delta = (rand() - 0.45) * 44;
      ctx.fillStyle = rgba(r + delta, g + delta * 0.92, b + delta * 0.85, 0.36);
      ctx.fillRect(x, 0, 1 + rand() * 2.2, size);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  const rep = style === 'leather' ? 2 : style === 'suit' ? 3 : 2.5;
  tex.repeat.set(rep, rep);
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

export function getFabricMaterial(
  color: string,
  style: ProceduralFabricStyle
): THREE.MeshStandardMaterial {
  const key = `${style}_${color}`;
  const existing = FABRIC_MATERIAL_CACHE.get(key);
  if (existing) return existing;

  const map = createFabricAlbedoTexture(color, style);
  const bumpMap = getFabricBumpTexture(style);

  const presets: Record<
    ProceduralFabricStyle,
    { roughness: number; metalness: number; bumpScale: number }
  > = {
    cotton: { roughness: 0.88, metalness: 0.02, bumpScale: 0.0045 },
    denim: { roughness: 0.83, metalness: 0.03, bumpScale: 0.0065 },
    leather: { roughness: 0.40, metalness: 0.12, bumpScale: 0.0075 },
    suit: { roughness: 0.72, metalness: 0.05, bumpScale: 0.0032 },
    ripstop: { roughness: 0.60, metalness: 0.10, bumpScale: 0.0052 },
    knit: { roughness: 0.93, metalness: 0.01, bumpScale: 0.0095 },
    hair: { roughness: 0.44, metalness: 0.08, bumpScale: 0.006 }
  };

  const cfg = presets[style];
  const mat = new THREE.MeshStandardMaterial({
    map,
    bumpMap,
    bumpScale: cfg.bumpScale,
    roughness: cfg.roughness,
    metalness: cfg.metalness
  });

  FABRIC_MATERIAL_CACHE.set(key, mat);
  return mat;
}

// ============================================================================
// 3. PROCEDURAL GMOD / SOURCE ENGINE REALISTIC HUMAN FACE TEXTURE (512x512)
// Mapped to sculpted LatheGeometry head where u = 0.5 faces dead-center +Z.
// ============================================================================
const FACE_MATERIAL_CACHE = new Map<string, THREE.MeshStandardMaterial>();
const SKIN_BODY_MATERIAL_CACHE = new Map<string, THREE.MeshStandardMaterial>();

export function getHumanSkinBodyMaterial(skinColor: string): THREE.MeshStandardMaterial {
  const existing = SKIN_BODY_MATERIAL_CACHE.get(skinColor);
  if (existing) return existing;

  const mat = new THREE.MeshStandardMaterial({
    color: skinColor,
    bumpMap: getSkinBumpTexture(),
    bumpScale: 0.0018,
    roughness: 0.58,
    metalness: 0.02
  });
  SKIN_BODY_MATERIAL_CACHE.set(skinColor, mat);
  return mat;
}

export function getHumanFaceMaterial(
  skinColor: string,
  gender: 'male' | 'female',
  facialHair: AvatarFacialHair,
  hairColor: string,
  variant: FaceCharacterVariant = 'standard'
): THREE.MeshStandardMaterial {
  const key = `simple_v2_${skinColor}_${gender}_${facialHair}_${hairColor}_${variant}`;
  const existing = FACE_MATERIAL_CACHE.get(key);
  if (existing) return existing;

  const W = 256;
  const H = 256;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;

  const [sr, sg, sb] = parseHexToRgb(skinColor);
  const [hr, hg, hb] = parseHexToRgb(hairColor);
  const isFemale = gender === 'female';

  // 1. Clean, Smooth, Friendly Base Skin Tone (No pores, wrinkles, sockets, or painted lips)
  const baseGrad = ctx.createLinearGradient(0, 0, 0, H);
  baseGrad.addColorStop(0.0, rgba(sr + 3, sg + 2, sb + 1, 1));
  baseGrad.addColorStop(0.65, rgba(sr, sg, sb, 1));
  baseGrad.addColorStop(1.0, rgba(sr - 10, sg - 10, sb - 9, 1));
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, W, H);

  const cx = W * 0.5; // u = 0.5 is dead-center +Z face front

  // 2. Gentle Warm Cheek Blush (Soft & friendly, zero uncanny anatomy)
  [-24, 24].forEach((dx) => {
    const cheek = ctx.createRadialGradient(cx + dx, 146, 2, cx + dx, 146, 17);
    cheek.addColorStop(
      0,
      rgba(Math.min(255, sr + 24), Math.max(0, sg - 12), Math.max(0, sb - 10), isFemale ? 0.24 : 0.11)
    );
    cheek.addColorStop(1, rgba(sr, sg, sb, 0));
    ctx.fillStyle = cheek;
    ctx.beginPath();
    ctx.arc(cx + dx, 146, 17, 0, Math.PI * 2);
    ctx.fill();
  });

  // 3. Clean Soft Stubble Tint (Only when stubble is selected on male)
  if (!isFemale && facialHair === 'stubble') {
    const jawGrad = ctx.createRadialGradient(cx, 198, 8, cx, 194, 52);
    jawGrad.addColorStop(0, rgba(hr * 0.85, hg * 0.85, hb * 0.85, 0.24));
    jawGrad.addColorStop(0.7, rgba(hr * 0.85, hg * 0.85, hb * 0.85, 0.14));
    jawGrad.addColorStop(1, rgba(hr * 0.85, hg * 0.85, hb * 0.85, 0));
    ctx.fillStyle = jawGrad;
    ctx.beginPath();
    ctx.ellipse(cx, 196, 48, 36, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  const faceTex = new THREE.CanvasTexture(canvas);
  faceTex.colorSpace = THREE.SRGBColorSpace;
  faceTex.needsUpdate = true;

  const mat = new THREE.MeshStandardMaterial({
    map: faceTex,
    roughness: 0.64,
    metalness: 0.01
  });

  FACE_MATERIAL_CACHE.set(key, mat);
  return mat;
}

// ============================================================================
// 4. SOFT RADIAL CONTACT SHADOW MATERIAL (Zero Floating Feel)
// ============================================================================
let cachedContactShadowMat: THREE.MeshBasicMaterial | null = null;
export function getSoftContactShadowMaterial(): THREE.MeshBasicMaterial {
  if (cachedContactShadowMat) return cachedContactShadowMat;
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const g = ctx.createRadialGradient(size / 2, size / 2, 6, size / 2, size / 2, size / 2);
  g.addColorStop(0.0, 'rgba(0,0,0,0.52)');
  g.addColorStop(0.45, 'rgba(0,0,0,0.32)');
  g.addColorStop(0.8, 'rgba(0,0,0,0.08)');
  g.addColorStop(1.0, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  cachedContactShadowMat = new THREE.MeshBasicMaterial({
    map: tex,
    transparent: true,
    depthWrite: false
  });
  return cachedContactShadowMat;
}

// ============================================================================
// 5. SCULPTED ANATOMICAL HUMAN GEOMETRIES (GMod / Source Engine Proportions)
// Built once at module load via LatheGeometry + anatomical vertex sculpting.
// ============================================================================

/**
 * Realistic Human Skull & Jaw Geometry (~0.245m tall, ~0.172m wide, ~0.210m deep).
 * LatheGeometry starts at phiStart = -Math.PI so u = 0.5 faces dead-center +Z.
 */
export function createHumanHeadGeometry(isFemale: boolean): THREE.BufferGeometry {
  // Evenly distributed Y profile from chin (-0.118) to crown (+0.128)
  const profile: [number, number][] = [
    [0.001, -0.118],
    [0.036, -0.110],
    [0.062, -0.092],
    [0.077, -0.066],
    [0.084, -0.038],
    [0.087, -0.010],
    [0.089, 0.018],
    [0.091, 0.048],
    [0.088, 0.078],
    [0.075, 0.104],
    [0.046, 0.121],
    [0.001, 0.128]
  ];

  const points = profile.map(([r, y]) => new THREE.Vector2(r, y));
  const geo = new THREE.LatheGeometry(points, 30, -Math.PI, Math.PI * 2);
  const pos = geo.attributes.position;

  const widthScale = isFemale ? 0.92 : 0.97;
  const depthScale = isFemale ? 1.11 : 1.15;

  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i) * widthScale;
    let y = pos.getY(i);
    let z = pos.getZ(i) * depthScale;

    // 1. Clean back-of-head fullness (z < 0, y > -0.02)
    if (z < 0 && y > -0.02) {
      const occiput = Math.exp(-Math.pow((y - 0.032) / 0.078, 2));
      z -= occiput * 0.010;
    }

    // 2. Smooth, friendly jawline taper toward chin (no harsh cheekbones, brow ridge, or eye holes)
    if (y < -0.02) {
      const t = Math.min(1, (-0.02 - y) / 0.098);
      const jawNarrow = isFemale ? 0.22 : 0.14;
      x *= 1 - t * jawNarrow;
      if (z < 0) {
        z *= 1 - t * 0.28;
      }
    }

    pos.setXYZ(i, x, y, z);
  }

  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

/**
 * Realistic Anatomical Human Torso (Trapezius slope -> Chest -> Ribcage -> Waist -> Hips).
 * Local Y spans -0.25 (hip seam) to +0.27 (neck base).
 */
export function createHumanTorsoGeometry(isFemale: boolean): THREE.BufferGeometry {
  const profile: [number, number][] = isFemale
    ? [
        [0.145, -0.25],
        [0.162, -0.21],
        [0.155, -0.15],
        [0.132, -0.07], // Natural waist taper
        [0.146, 0.02],
        [0.164, 0.11], // Chest
        [0.172, 0.18], // Upper shoulder base
        [0.130, 0.235], // Trapezius slope
        [0.068, 0.270], // Neck base
        [0.001, 0.275]
      ]
    : [
        [0.156, -0.25],
        [0.164, -0.20],
        [0.160, -0.12],
        [0.168, -0.02], // Athletic waist
        [0.188, 0.09], // Ribcage / Pecs
        [0.202, 0.185], // Broad shoulders
        [0.148, 0.242], // Trapezius muscle slope
        [0.076, 0.272], // Neck base
        [0.001, 0.278]
      ];

  const points = profile.map(([r, y]) => new THREE.Vector2(r, y));
  const geo = new THREE.LatheGeometry(points, 24, -Math.PI, Math.PI * 2);
  const pos = geo.attributes.position;

  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    const y = pos.getY(i);
    // Flatten torso depth to natural human ribcage proportion (wider X than Z)
    let z = pos.getZ(i) * (isFemale ? 0.64 : 0.62);

    // Subtle chest contour in front (+Z)
    if (z > 0 && y > -0.04 && y < 0.21) {
      const chestH = Math.exp(-Math.pow((y - (isFemale ? 0.085 : 0.105)) / 0.068, 2));
      const chestW = Math.exp(-Math.pow(x / 0.14, 2));
      z += chestH * chestW * (isFemale ? 0.028 : 0.016);
    }

    // Subtle upper back curvature & lower back S-curve
    if (z < 0) {
      const upperBack = Math.exp(-Math.pow((y - 0.11) / 0.09, 2));
      const lowerBack = Math.exp(-Math.pow((y + 0.11) / 0.07, 2));
      z -= upperBack * 0.012;
      z += lowerBack * 0.010;
    }

    pos.setXYZ(i, x, y, z);
  }

  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

/**
 * Anatomical Sculpted Limb Segment (Thigh, Calf, Upper Arm, Forearm, or Neck)
 * built with smooth muscle tapering via LatheGeometry.
 */
export function createSculptedLimbGeometry(
  profilePairs: [number, number][],
  radialSegments = 16,
  zScale = 1.0
): THREE.BufferGeometry {
  const points = profilePairs.map(([r, y]) => new THREE.Vector2(r, y));
  const geo = new THREE.LatheGeometry(points, radialSegments, -Math.PI, Math.PI * 2);
  if (zScale !== 1.0) {
    geo.scale(1, 1, zScale);
  }
  geo.computeVertexNormals();
  return geo;
}
