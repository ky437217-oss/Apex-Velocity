import * as THREE from 'three';

export interface PbrTextureSet {
  map?: THREE.Texture;
  normalMap: THREE.DataTexture;
  roughnessMap: THREE.DataTexture;
}

function hash2(x: number, y: number): number {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

function smoothNoise(x: number, y: number, period: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const x0 = ((xi % period) + period) % period;
  const y0 = ((yi % period) + period) % period;
  const x1 = (x0 + 1) % period;
  const y1 = (y0 + 1) % period;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const a = hash2(x0, y0);
  const b = hash2(x1, y0);
  const c = hash2(x0, y1);
  const d = hash2(x1, y1);
  return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
}

function normalFromHeights(
  heights: Float32Array,
  size: number,
  strength: number,
  repeatX = 1,
  repeatY = 1
): THREE.DataTexture {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    const ym = (y - 1 + size) % size;
    const yp = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;
      const dx = (heights[y * size + xm] - heights[y * size + xp]) * strength;
      const dy = (heights[ym * size + x] - heights[yp * size + x]) * strength;
      const dz = 1.0;
      const inv = 1.0 / Math.sqrt(dx * dx + dy * dy + dz * dz);
      const i = (y * size + x) * 4;
      data[i] = Math.round((dx * inv * 0.5 + 0.5) * 255);
      data[i + 1] = Math.round((dy * inv * 0.5 + 0.5) * 255);
      data[i + 2] = Math.round((dz * inv * 0.5 + 0.5) * 255);
      data[i + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

function grayscaleTexture(
  values: Float32Array,
  size: number,
  repeatX = 1,
  repeatY = 1
): THREE.DataTexture {
  const data = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    const v = Math.max(0, Math.min(255, Math.round(values[i] * 255)));
    data[i * 4] = v;
    data[i * 4 + 1] = v;
    data[i * 4 + 2] = v;
    data[i * 4 + 3] = 255;
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

/**
 * 2x2 Twill Carbon Fiber PBR Map Set (sRGB weave albedo + linear normal & roughness)
 */
export function createCarbonPbrMaps(): PbrTextureSet & { map: THREE.CanvasTexture } {
  const size = 64;
  const heights = new Float32Array(size * size);
  const rough = new Float32Array(size * size);

  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const cell = 8;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const cx = Math.floor(x / cell);
      const cy = Math.floor(y / cell);
      const diag = (cx + cy) % 2 === 0;
      const lx = (x % cell) / cell;
      const ly = (y % cell) / cell;

      // Fiber bundle crown height
      const crown = diag
        ? Math.sin(lx * Math.PI) * 0.7 + Math.sin(ly * Math.PI) * 0.25
        : Math.sin(ly * Math.PI) * 0.7 + Math.sin(lx * Math.PI) * 0.25;
      heights[y * size + x] = crown;
      // Smooth glossy resin over rough fiber valleys
      rough[y * size + x] = diag ? 0.26 + (1 - crown) * 0.2 : 0.42 + (1 - crown) * 0.22;

      const shade = Math.round((diag ? 28 : 16) + crown * 18);
      ctx.fillStyle = `rgb(${shade},${shade + 3},${shade + 9})`;
      ctx.fillRect(x, y, 1, 1);
    }
  }

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(6, 6);

  return {
    map,
    normalMap: normalFromHeights(heights, size, 2.2, 6, 6),
    roughnessMap: grayscaleTexture(rough, size, 6, 6),
  };
}

/**
 * Semi-slick racing tire tread normal & roughness maps (linear data space)
 */
export function createTirePbrMaps(): PbrTextureSet {
  const size = 128;
  const heights = new Float32Array(size * size);
  const rough = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      // Longitudinal slick grooves + angled shoulder sipes
      const groove =
        Math.abs(u - 0.34) < 0.032 || Math.abs(u - 0.66) < 0.032 ? 0.15 : 0.92;
      const sipePhase = (v * 14 + Math.abs(u - 0.5) * 4) % 1;
      const sipe = Math.abs(u - 0.5) > 0.22 && sipePhase < 0.14 ? 0.3 : 1.0;
      const grain = smoothNoise(u * 48, v * 48, 48) * 0.12;
      const h = Math.min(groove, sipe) * 0.85 + grain;
      heights[y * size + x] = h;
      rough[y * size + x] = 0.72 + (1 - h) * 0.22;
    }
  }

  return {
    normalMap: normalFromHeights(heights, size, 2.4, 1, 3),
    roughnessMap: grayscaleTexture(rough, size, 1, 3),
  };
}

/**
 * Cross-drilled steel brake rotor albedo + radial brushed roughness & normal maps
 */
export function createBrakeRotorPbrMaps(): PbrTextureSet & { map: THREE.CanvasTexture } {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#738296';
  ctx.fillRect(0, 0, size, size);

  const heights = new Float32Array(size * size);
  const rough = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = x - 64;
      const dy = y - 64;
      const r = Math.sqrt(dx * dx + dy * dy);
      const ring = Math.sin(r * 1.4) * 0.15 + 0.75;
      heights[y * size + x] = ring;
      rough[y * size + x] = 0.22 + (1 - ring) * 0.25;
    }
  }

  for (let r = 20; r < 60; r += 3) {
    ctx.strokeStyle = r % 2 === 0 ? '#94a3b8' : '#475569';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(64, 64, r, 0, Math.PI * 2);
    ctx.stroke();
  }

  ctx.fillStyle = '#0f172a';
  for (let a = 0; a < 12; a++) {
    const baseAngle = (a / 12) * Math.PI * 2;
    for (let k = 0; k < 3; k++) {
      const rr = 34 + k * 9;
      const ang = baseAngle + k * 0.14;
      const cx = 64 + Math.cos(ang) * rr;
      const cy = 64 + Math.sin(ang) * rr;
      ctx.beginPath();
      ctx.arc(cx, cy, 2.0, 0, Math.PI * 2);
      ctx.fill();
      for (let oy = -2; oy <= 2; oy++) {
        for (let ox = -2; ox <= 2; ox++) {
          if (ox * ox + oy * oy <= 4) {
            const px = Math.max(0, Math.min(size - 1, Math.round(cx + ox)));
            const py = Math.max(0, Math.min(size - 1, Math.round(cy + oy)));
            heights[py * size + px] = 0.05;
            rough[py * size + px] = 0.85;
          }
        }
      }
    }
  }

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  return {
    map,
    normalMap: normalFromHeights(heights, size, 2.4, 1, 1),
    roughnessMap: grayscaleTexture(rough, size, 1, 1),
  };
}

/**
 * Polished showroom epoxy-concrete floor & brushed turntable PBR maps
 */
export function createShowroomFloorPbrMaps(maxAniso: number): PbrTextureSet {
  const size = 256;
  const heights = new Float32Array(size * size);
  const rough = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const n1 = smoothNoise(u * 12, v * 12, 12);
      const n2 = smoothNoise(u * 32, v * 32, 32);
      const seam = u < 0.015 || v < 0.015 ? 0.12 : 0.85;
      const h = seam * (0.72 + n1 * 0.18 + n2 * 0.1);
      heights[y * size + x] = h;
      rough[y * size + x] = seam < 0.5 ? 0.78 : 0.22 + n1 * 0.24;
    }
  }

  const normalMap = normalFromHeights(heights, size, 1.8, 12, 12);
  const roughnessMap = grayscaleTexture(rough, size, 12, 12);
  normalMap.anisotropy = maxAniso;
  roughnessMap.anisotropy = maxAniso;
  return { normalMap, roughnessMap };
}

export function createBrushedMetalMaps(): PbrTextureSet {
  const size = 128;
  const heights = new Float32Array(size * size);
  const rough = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const dx = u - 0.5;
      const dy = v - 0.5;
      const rad = Math.sqrt(dx * dx + dy * dy);
      const brush = smoothNoise(rad * 64, Math.atan2(dy, dx) * 4, 64);
      heights[y * size + x] = brush;
      rough[y * size + x] = 0.18 + brush * 0.22;
    }
  }

  return {
    normalMap: normalFromHeights(heights, size, 1.4, 1, 1),
    roughnessMap: grayscaleTexture(rough, size, 1, 1),
  };
}

/**
 * Wet / rubbered-in asphalt roughness map (glossy puddles & racing groove)
 */
export function createAsphaltRoughnessMap(
  theme: 'sunset' | 'night',
  maxAniso: number
): THREE.DataTexture {
  const size = 256;
  const rough = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const n = smoothNoise(u * 8, v * 8, 8) * 0.65 + smoothNoise(u * 24, v * 24, 24) * 0.35;
      // Tire rubber tracks slightly smoother down left/right lanes
      const trackGroove =
        Math.exp(-Math.pow((u - 0.32) * 7, 2)) + Math.exp(-Math.pow((u - 0.68) * 7, 2));
      if (theme === 'night') {
        // Reflective rain puddles in low noise basins
        const puddle = n < 0.38 ? 0.12 : 0.48 + n * 0.26;
        rough[y * size + x] = Math.max(0.1, puddle - trackGroove * 0.12);
      } else {
        rough[y * size + x] = Math.max(0.42, 0.78 - trackGroove * 0.18 + (n - 0.5) * 0.18);
      }
    }
  }

  const tex = grayscaleTexture(rough, size, 1, 75);
  tex.anisotropy = maxAniso;
  return tex;
}

/**
 * Terrain & harbor water PBR texture sets
 */
export function createTerrainPbrMaps(
  theme: 'sunset' | 'night',
  maxAniso: number
): PbrTextureSet & { map: THREE.CanvasTexture } {
  const size = 256;
  const heights = new Float32Array(size * size);
  const rough = new Float32Array(size * size);

  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const n1 = smoothNoise(u * 10, v * 10, 10);
      const n2 = smoothNoise(u * 28, v * 28, 28);
      if (theme === 'night') {
        // Harbor concrete slab grid
        const slab = u % 0.25 < 0.015 || v % 0.25 < 0.015 ? 0.15 : 0.85;
        const h = slab * (0.7 + n1 * 0.2 + n2 * 0.1);
        heights[y * size + x] = h;
        rough[y * size + x] = slab < 0.5 ? 0.85 : 0.42 + n1 * 0.28;
        const c = Math.round(14 + h * 16);
        ctx.fillStyle = `rgb(${c},${c + 6},${c + 15})`;
      } else {
        // Wind-rippled Mojave desert sand & canyon strata
        const ripple = Math.sin(u * Math.PI * 16 + n1 * 4.5) * 0.25 + 0.5;
        const h = ripple * 0.55 + n2 * 0.45;
        heights[y * size + x] = h;
        rough[y * size + x] = 0.82 + (1 - h) * 0.16;
        const r = Math.round(78 + h * 34);
        const g = Math.round(58 + h * 26);
        const b = Math.round(42 + h * 18);
        ctx.fillStyle = `rgb(${r},${g},${b})`;
      }
      ctx.fillRect(x, y, 1, 1);
    }
  }

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(48, 48);
  map.anisotropy = maxAniso;

  const normalMap = normalFromHeights(heights, size, theme === 'night' ? 1.8 : 2.2, 48, 48);
  const roughnessMap = grayscaleTexture(rough, size, 48, 48);
  normalMap.anisotropy = maxAniso;
  roughnessMap.anisotropy = maxAniso;
  return { map, normalMap, roughnessMap };
}

export function createWaterWaveNormalMap(maxAniso: number): THREE.DataTexture {
  const size = 256;
  const heights = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const w1 = Math.sin(u * Math.PI * 12 + v * Math.PI * 6) * 0.35;
      const w2 = Math.cos(u * Math.PI * 8 - v * Math.PI * 14) * 0.3;
      const n = smoothNoise(u * 24, v * 24, 24) * 0.35;
      heights[y * size + x] = 0.5 + (w1 + w2) * 0.35 + n * 0.3;
    }
  }
  const tex = normalFromHeights(heights, size, 1.6, 26, 12);
  tex.anisotropy = maxAniso;
  return tex;
}

export function createCoinMintedNormalMap(): THREE.DataTexture {
  const size = 128;
  const heights = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = x - 64;
      const dy = y - 64;
      const r = Math.sqrt(dx * dx + dy * dy) / 64;
      const rim = r > 0.78 && r < 0.94 ? 0.95 : 0.45;
      const star = Math.abs(dx) < 12 && Math.abs(dy) < 28 ? 0.85 : rim;
      heights[y * size + x] = star;
    }
  }
  return normalFromHeights(heights, size, 2.2, 1, 1);
}

/**
 * Emissive Maps (sRGB self-illumination textures)
 */
export function createHeadlightEmissiveMap(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#090d14';
  ctx.fillRect(0, 0, 256, 128);

  // Crisp twin LED DRL blade strips + inner matrix cells
  const grad = ctx.createLinearGradient(0, 0, 256, 0);
  grad.addColorStop(0, '#bae6fd');
  grad.addColorStop(0.5, '#ffffff');
  grad.addColorStop(1, '#7dd3fc');
  ctx.fillStyle = grad;
  ctx.fillRect(10, 18, 236, 22);
  ctx.fillRect(18, 86, 220, 16);

  for (let i = 0; i < 6; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#ffffff' : '#e0f2fe';
    ctx.fillRect(24 + i * 36, 48, 26, 28);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createTaillightEmissiveMap(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#140406';
  ctx.fillRect(0, 0, 256, 64);

  // Segmented OLED racing light bar fins
  ctx.fillStyle = '#ff2e2e';
  ctx.fillRect(8, 24, 240, 16);
  ctx.fillStyle = '#ff8a8a';
  for (let i = 0; i < 16; i++) {
    ctx.fillRect(10 + i * 15, 10, 9, 44);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createBoostPadEmissiveMap(maxAniso: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#03131f';
  ctx.fillRect(0, 0, 256, 512);

  // Glowing side rails
  ctx.fillStyle = '#22d3ee';
  ctx.fillRect(10, 0, 16, 512);
  ctx.fillRect(230, 0, 16, 512);

  // Forward velocity chevrons
  for (let y = 32; y < 512; y += 96) {
    const g = ctx.createLinearGradient(0, y, 0, y + 64);
    g.addColorStop(0, '#a5f3fc');
    g.addColorStop(0.6, '#06b6d4');
    g.addColorStop(1, '#0284c7');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(42, y + 62);
    ctx.lineTo(128, y + 10);
    ctx.lineTo(214, y + 62);
    ctx.lineTo(188, y + 62);
    ctx.lineTo(128, y + 26);
    ctx.lineTo(68, y + 62);
    ctx.closePath();
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  return tex;
}

export function createGantryBannerEmissiveMap(
  theme: 'sunset' | 'night',
  maxAniso: number
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#070a10';
  ctx.fillRect(0, 0, 1024, 256);

  const primary = theme === 'night' ? '#38bdf8' : '#f59e0b';
  const secondary = theme === 'night' ? '#f59e0b' : '#fb7185';
  ctx.fillStyle = primary;
  ctx.fillRect(0, 12, 1024, 14);
  ctx.fillRect(0, 230, 1024, 14);

  // Diagonal telemetry hazard chevrons at edges
  ctx.fillStyle = secondary;
  for (let i = 0; i < 6; i++) {
    ctx.fillRect(28 + i * 24, 54, 12, 148);
    ctx.fillRect(984 - i * 24, 54, 12, 148);
  }

  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 74px Oxanium, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('APEX VELOCITY', 512, 108);

  ctx.fillStyle = primary;
  ctx.font = 'bold 34px Oxanium, sans-serif';
  ctx.fillText(theme === 'night' ? 'NEON HARBOR NIGHT GP' : 'CIRCUIT SOLARIS GP', 512, 178);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  return tex;
}

export function createContainerEmissiveMap(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, 128, 128);

  // Subtle amber & cyan dockyard beacon safety strips
  ctx.fillStyle = '#38bdf8';
  ctx.fillRect(8, 14, 112, 6);
  ctx.fillStyle = '#f59e0b';
  ctx.fillRect(8, 108, 112, 6);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

