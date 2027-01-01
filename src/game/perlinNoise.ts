// Deterministic Gradient Perlin Noise (2D & 3D) + FBM & Terrain Elevation

const PERM_BASE = new Uint8Array(256);
(() => {
  for (let i = 0; i < 256; i++) PERM_BASE[i] = i;
  let seed = 133742;
  for (let i = 255; i > 0; i--) {
    seed = (seed * 16807) % 2147483647;
    const j = seed % (i + 1);
    const tmp = PERM_BASE[i];
    PERM_BASE[i] = PERM_BASE[j];
    PERM_BASE[j] = tmp;
  }
})();

const PERM = new Uint8Array(512);
for (let i = 0; i < 512; i++) {
  PERM[i] = PERM_BASE[i & 255];
}

function fade(t: number): number {
  return t * t * t * (t * (t * 6 - 15) + 10);
}

function lerp(a: number, b: number, t: number): number {
  return a + t * (b - a);
}

function grad2(hash: number, x: number, y: number): number {
  switch (hash & 7) {
    case 0: return x + y;
    case 1: return -x + y;
    case 2: return x - y;
    case 3: return -x - y;
    case 4: return x;
    case 5: return -x;
    case 6: return y;
    default: return -y;
  }
}

function grad3(hash: number, x: number, y: number, z: number): number {
  const h = hash & 15;
  const u = h < 8 ? x : y;
  const v = h < 4 ? y : h === 12 || h === 14 ? x : z;
  return ((h & 1) === 0 ? u : -u) + ((h & 2) === 0 ? v : -v);
}

export function perlin2(x: number, y: number): number {
  const xi = Math.floor(x) & 255;
  const yi = Math.floor(y) & 255;
  const xf = x - Math.floor(x);
  const yf = y - Math.floor(y);

  const u = fade(xf);
  const v = fade(yf);

  const aa = PERM[PERM[xi] + yi];
  const ab = PERM[PERM[xi] + yi + 1];
  const ba = PERM[PERM[xi + 1] + yi];
  const bb = PERM[PERM[xi + 1] + yi + 1];

  const x1 = lerp(grad2(aa, xf, yf), grad2(ba, xf - 1, yf), u);
  const x2 = lerp(grad2(ab, xf, yf - 1), grad2(bb, xf - 1, yf - 1), u);
  return lerp(x1, x2, v);
}

export function perlin3(x: number, y: number, z: number): number {
  const xi = Math.floor(x) & 255;
  const yi = Math.floor(y) & 255;
  const zi = Math.floor(z) & 255;
  const xf = x - Math.floor(x);
  const yf = y - Math.floor(y);
  const zf = z - Math.floor(z);

  const u = fade(xf);
  const v = fade(yf);
  const w = fade(zf);

  const a = PERM[xi] + yi;
  const aa = PERM[a] + zi;
  const ab = PERM[a + 1] + zi;
  const b = PERM[xi + 1] + yi;
  const ba = PERM[b] + zi;
  const bb = PERM[b + 1] + zi;

  const x1 = lerp(grad3(PERM[aa], xf, yf, zf), grad3(PERM[ba], xf - 1, yf, zf), u);
  const x2 = lerp(grad3(PERM[ab], xf, yf - 1, zf), grad3(PERM[bb], xf - 1, yf - 1, zf), u);
  const y1 = lerp(x1, x2, v);

  const x3 = lerp(
    grad3(PERM[aa + 1], xf, yf, zf - 1),
    grad3(PERM[ba + 1], xf - 1, yf, zf - 1),
    u
  );
  const x4 = lerp(
    grad3(PERM[ab + 1], xf, yf - 1, zf - 1),
    grad3(PERM[bb + 1], xf - 1, yf - 1, zf - 1),
    u
  );
  const y2 = lerp(x3, x4, v);

  return lerp(y1, y2, w);
}

export function fbm2(x: number, y: number, octaves = 4, lacunarity = 2.0, gain = 0.5): number {
  let sum = 0;
  let amp = 0.5;
  let freq = 1.0;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += amp * perlin2(x * freq, y * freq);
    norm += amp;
    freq *= lacunarity;
    amp *= gain;
  }
  return sum / Math.max(1e-6, norm);
}

export function ridgedFbm2(x: number, y: number, octaves = 4): number {
  let sum = 0;
  let amp = 0.5;
  let freq = 1.0;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    const n = 1 - Math.abs(perlin2(x * freq, y * freq));
    sum += amp * n * n;
    norm += amp;
    freq *= 2.1;
    amp *= 0.5;
  }
  return sum / Math.max(1e-6, norm);
}

/**
 * Computes Perlin FBM terrain elevation at world (x, z), keeping the racing
 * corridor flat at y = -0.05 while rising into sculpted dunes, canyons, or
 * harbor breakwaters outside the track perimeter.
 */
export function terrainHeightAt(x: number, z: number, isNight: boolean): number {
  const r = Math.hypot(x, z);
  if (r < 232) return -0.05;

  const blend = Math.min(1, (r - 232) / 180);
  const smooth = blend * blend * (3 - 2 * blend);

  if (isNight) {
    // Keep harbor bay open on the south/east dock basin (z > 240)
    if (z > 240) return -0.05;
    const quayBase = fbm2(x * 0.0045 + 3.1, z * 0.0045 - 1.7, 4) * 7.5;
    const seawallStep = Math.max(0, ridgedFbm2(x * 0.008, z * 0.008, 3) - 0.35) * 9.0;
    return -0.05 + Math.max(0, quayBase + seawallStep + 2.2) * smooth;
  }

  const macroDunes = fbm2(x * 0.0038 + 7.2, z * 0.0038 + 2.4, 5) * 26.0;
  const canyonRidges = Math.pow(ridgedFbm2(x * 0.0065 - 4.5, z * 0.0065 + 5.1, 4), 1.35) * 22.0;
  const windRipples = perlin2(x * 0.024, z * 0.024) * 1.4;
  return -0.05 + Math.max(-0.5, macroDunes + canyonRidges + windRipples + 7.0) * smooth;
}
