import * as THREE from 'three';

// 1. Vibrant Red Velvet Runner Carpet Texture (Y = 0.02 Center Runner from Spawn to Z = 0)
export function createLobbyCarpetTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  // Rich crimson-red velvet base
  const grad = ctx.createLinearGradient(0, 0, 512, 0);
  grad.addColorStop(0, '#7f1d1d');
  grad.addColorStop(0.08, '#b91c1c');
  grad.addColorStop(0.5, '#dc2626');
  grad.addColorStop(0.92, '#b91c1c');
  grad.addColorStop(1, '#7f1d1d');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);

  // Subtle woven royal damask / diamond motif along the red velvet runner
  const step = 64;
  for (let x = 32; x < 480; x += step) {
    for (let y = 0; y < 512; y += step) {
      ctx.save();
      ctx.translate(x + step / 2, y + step / 2);
      ctx.rotate(Math.PI / 4);

      ctx.strokeStyle = 'rgba(254, 202, 202, 0.14)';
      ctx.lineWidth = 2;
      ctx.strokeRect(-14, -14, 28, 28);

      ctx.fillStyle = 'rgba(250, 204, 21, 0.18)';
      ctx.fillRect(-5, -5, 10, 10);
      ctx.restore();
    }
  }

  // Gold embroidered inner trim lines near the left and right edges
  ctx.fillStyle = '#facc15';
  ctx.fillRect(18, 0, 6, 512);
  ctx.fillRect(488, 0, 6, 512);

  // Fine velvet pile grain
  const imgData = ctx.getImageData(0, 0, 512, 512);
  const data = imgData.data;
  for (let i = 0; i < data.length; i += 4) {
    const noise = (Math.random() - 0.5) * 14;
    data[i] = Math.min(255, Math.max(0, data[i] + noise));
    data[i + 1] = Math.min(255, Math.max(0, data[i + 1] + noise));
    data[i + 2] = Math.min(255, Math.max(0, data[i + 2] + noise));
  }
  ctx.putImageData(imgData, 0, 0);

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(1, 8);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

// 1b. Polished Dark Marble Floor Tiles Texture for Grand Lobby Base Floor
export function createPolishedMarbleFloorTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  // Deep polished obsidian-slate marble base
  ctx.fillStyle = '#131824';
  ctx.fillRect(0, 0, 512, 512);

  const tileSize = 128;
  for (let tx = 0; tx < 512; tx += tileSize) {
    for (let ty = 0; ty < 512; ty += tileSize) {
      const isAlt = ((tx / tileSize) + (ty / tileSize)) % 2 === 0;
      const tileGrad = ctx.createLinearGradient(tx, ty, tx + tileSize, ty + tileSize);
      tileGrad.addColorStop(0, isAlt ? '#1a2030' : '#141926');
      tileGrad.addColorStop(0.5, isAlt ? '#22293c' : '#1b2233');
      tileGrad.addColorStop(1, isAlt ? '#151b28' : '#111622');
      ctx.fillStyle = tileGrad;
      ctx.fillRect(tx + 2, ty + 2, tileSize - 4, tileSize - 4);

      // Subtle natural marble veining (warm ivory & cool silver veins)
      ctx.save();
      ctx.beginPath();
      ctx.rect(tx + 2, ty + 2, tileSize - 4, tileSize - 4);
      ctx.clip();

      ctx.strokeStyle = 'rgba(255, 250, 237, 0.09)';
      ctx.lineWidth = 1.5;
      for (let v = 0; v < 3; v++) {
        ctx.beginPath();
        let vx = tx + Math.random() * tileSize;
        let vy = ty;
        ctx.moveTo(vx, vy);
        for (let s = 1; s <= 4; s++) {
          vx += (Math.random() - 0.5) * 45;
          vy = ty + (s / 4) * tileSize;
          ctx.lineTo(vx, vy);
        }
        ctx.stroke();
      }

      // Secondary fine gold-champagne vein
      ctx.strokeStyle = 'rgba(251, 191, 36, 0.07)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(tx, ty + tileSize * 0.3);
      ctx.bezierCurveTo(
        tx + tileSize * 0.35,
        ty + tileSize * 0.45,
        tx + tileSize * 0.65,
        ty + tileSize * 0.2,
        tx + tileSize,
        ty + tileSize * 0.75
      );
      ctx.stroke();
      ctx.restore();

      // Polished brass-tinted tile grout seam
      ctx.strokeStyle = '#2e364f';
      ctx.lineWidth = 2;
      ctx.strokeRect(tx + 1, ty + 1, tileSize - 2, tileSize - 2);
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(10, 8);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

// 1c. Rich Dark Walnut Wood Texture for U-Shaped Concession & Ticket Stand
export function createDarkWoodTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#2a140b';
  ctx.fillRect(0, 0, 256, 256);

  for (let y = 0; y < 256; y += 3) {
    const shade = Math.sin(y * 0.15) * 12 + (Math.random() - 0.5) * 8;
    const r = Math.min(255, Math.max(0, 48 + shade));
    const g = Math.min(255, Math.max(0, 24 + shade * 0.6));
    const b = Math.min(255, Math.max(0, 14 + shade * 0.4));
    ctx.fillStyle = `rgb(${r}, ${g}, ${b})`;
    ctx.fillRect(0, y, 256, 3);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(2, 1);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

// 1d. Procedural Glowing Sign Texture ('CONCESSIONS & TICKETS' and 'AUDITORIUM 1')
export function createGlowingSignTexture(
  mainText: string,
  subText: string,
  options: {
    bgColor: string;
    borderColor: string;
    textColor: string;
    glowColor: string;
  }
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  // Dark housing backdrop
  ctx.fillStyle = options.bgColor;
  ctx.fillRect(0, 0, 1024, 256);

  // Outer glowing neon tube border
  ctx.save();
  ctx.strokeStyle = options.borderColor;
  ctx.shadowColor = options.glowColor;
  ctx.shadowBlur = 24;
  ctx.lineWidth = 8;
  ctx.strokeRect(18, 18, 1024 - 36, 256 - 36);
  ctx.restore();

  // Inner warm trim border
  ctx.strokeStyle = 'rgba(255, 250, 237, 0.35)';
  ctx.lineWidth = 2;
  ctx.strokeRect(30, 30, 1024 - 60, 256 - 60);

  // Main Glowing Letters
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = options.glowColor;
  ctx.shadowBlur = 28;
  ctx.fillStyle = options.textColor;
  ctx.font = '900 66px sans-serif';
  ctx.fillText(mainText, 512, subText ? 110 : 128);
  // Second pass for bright core
  ctx.shadowBlur = 10;
  ctx.fillText(mainText, 512, subText ? 110 : 128);
  ctx.restore();

  if (subText) {
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = options.borderColor;
    ctx.shadowColor = options.glowColor;
    ctx.shadowBlur = 12;
    ctx.font = '700 24px monospace';
    ctx.fillText(subText, 512, 188);
    ctx.restore();
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

// 2. Main Theater Wine-Red Acoustic Carpet
export function createTheaterCarpetTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  // Dark burgundy velvet
  ctx.fillStyle = '#3f0c10';
  ctx.fillRect(0, 0, 512, 512);

  // Subtle swirl pattern
  ctx.strokeStyle = '#68131b';
  ctx.lineWidth = 4;
  for (let i = 0; i < 512; i += 48) {
    ctx.beginPath();
    ctx.arc(i, 256, 36, 0, Math.PI * 2);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(256, i, 36, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Golden flecks
  ctx.fillStyle = '#b45309';
  for (let k = 0; k < 300; k++) {
    const rx = Math.random() * 512;
    const ry = Math.random() * 512;
    ctx.fillRect(rx, ry, 2, 2);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(8, 8);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

// 3. Concession Chequered Marble Tiles
export function createTilesTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  const tileSize = 64;
  for (let x = 0; x < 256; x += tileSize) {
    for (let y = 0; y < 256; y += tileSize) {
      const isEven = ((x / tileSize) + (y / tileSize)) % 2 === 0;
      ctx.fillStyle = isEven ? '#1e293b' : '#0f172a';
      ctx.fillRect(x, y, tileSize, tileSize);

      // Border seam
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 2;
      ctx.strokeRect(x, y, tileSize, tileSize);
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(4, 4);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

// 4. Illuminated Backlit Movie Posters for Lobby Lightboxes
export function createMoviePosterTexture(
  title: string,
  subtitle: string,
  tagline: string,
  palette: { bg1: string; bg2: string; accent: string; text: string }
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 768; // 2:3 movie poster aspect ratio
  const ctx = canvas.getContext('2d')!;

  // Luminous backlit gradient background
  const grad = ctx.createLinearGradient(0, 0, 512, 768);
  grad.addColorStop(0, palette.bg1);
  grad.addColorStop(0.55, palette.bg2);
  grad.addColorStop(1, '#090d1a');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 768);

  // Subtle internal white lightbox border glow
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
  ctx.lineWidth = 10;
  ctx.strokeRect(8, 8, 512 - 16, 768 - 16);

  // Geometric sci-fi graphic artwork
  ctx.save();
  ctx.translate(256, 310);

  // Glowing sun or portal
  const radialGrad = ctx.createRadialGradient(0, 0, 10, 0, 0, 175);
  radialGrad.addColorStop(0, '#ffffff');
  radialGrad.addColorStop(0.25, palette.accent);
  radialGrad.addColorStop(0.75, 'rgba(0,0,0,0.35)');
  radialGrad.addColorStop(1, 'transparent');
  ctx.fillStyle = radialGrad;
  ctx.beginPath();
  ctx.arc(0, 0, 175, 0, Math.PI * 2);
  ctx.fill();

  // Wireframe perspective grid
  ctx.strokeStyle = palette.accent;
  ctx.lineWidth = 2;
  for (let angle = 0; angle < Math.PI * 2; angle += Math.PI / 8) {
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(Math.cos(angle) * 145, Math.sin(angle) * 145);
    ctx.stroke();
  }

  // Nested triangles
  ctx.strokeStyle = palette.text;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(0, -95);
  ctx.lineTo(85, 65);
  ctx.lineTo(-85, 65);
  ctx.closePath();
  ctx.stroke();
  ctx.restore();

  // Typography
  ctx.textAlign = 'center';

  // "NOW SHOWING" backlit header pill
  ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
  ctx.fillRect(136, 34, 240, 32);
  ctx.fillStyle = '#090d16';
  ctx.font = '900 17px sans-serif';
  ctx.fillText('★ NOW SHOWING ★', 256, 56);

  // Tagline at top
  ctx.fillStyle = '#e2e8f0';
  ctx.font = 'bold 17px sans-serif';
  ctx.fillText(tagline.toUpperCase(), 256, 102);

  // Main Title
  ctx.fillStyle = palette.text;
  ctx.font = '900 42px sans-serif';
  ctx.shadowColor = palette.accent;
  ctx.shadowBlur = 18;
  ctx.fillText(title.toUpperCase(), 256, 555);

  // Subtitle
  ctx.shadowBlur = 0;
  ctx.fillStyle = palette.accent;
  ctx.font = 'bold 22px sans-serif';
  ctx.fillText(subtitle, 256, 600);

  // Cinema badge bottom
  ctx.fillStyle = '#cbd5e1';
  ctx.font = 'bold 14px monospace';
  ctx.fillText('IN THEATERS EVERYWHERE • DOLBY ATMOS 3D', 256, 675);
  ctx.fillStyle = '#fde047';
  ctx.fillText('★★★★★ "AN ABSOLUTE MASTERPIECE"', 256, 712);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}
