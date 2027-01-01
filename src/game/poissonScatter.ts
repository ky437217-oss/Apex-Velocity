import type { TrackData } from './trackGeometry';
import { terrainHeightAt } from './perlinNoise';

export interface PoissonScatterPoint {
  x: number;
  y: number;
  z: number;
  scale: number;
  yaw: number;
  variant: number;
}

function createRng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * Bridson's 2D Fast Poisson-Disc Sampling inside [-halfExtent, halfExtent]^2
 * guaranteeing natural blue-noise spacing >= minDist and safe track corridor
 * clearance without clumping.
 */
export function generatePoissonTrackScatter(options: {
  track: TrackData;
  isNight: boolean;
  halfExtent: number;
  minDist: number;
  minTrackClearance: number;
  maxPoints: number;
  seed: number;
  excludeBay?: boolean;
}): PoissonScatterPoint[] {
  const {
    track,
    isNight,
    halfExtent,
    minDist,
    minTrackClearance,
    maxPoints,
    seed,
    excludeBay = true,
  } = options;

  const rng = createRng(seed);
  const cellSize = minDist / Math.SQRT2;
  const domainSize = halfExtent * 2;
  const gridW = Math.ceil(domainSize / cellSize);
  const grid = new Int32Array(gridW * gridW).fill(-1);

  const rawPoints: Array<{ x: number; z: number }> = [];
  const active: number[] = [];

  const clearanceSq = minTrackClearance * minTrackClearance;
  const minDistSq = minDist * minDist;

  const isSafeFromTrack = (px: number, pz: number): boolean => {
    if (excludeBay && isNight && pz > 230) return false;
    for (let i = 0; i < track.samples.length; i += 3) {
      const sp = track.samples[i].point;
      const dx = px - sp.x;
      const dz = pz - sp.z;
      if (dx * dx + dz * dz < clearanceSq) {
        return false;
      }
    }
    return true;
  };

  const tryInsert = (px: number, pz: number): boolean => {
    if (px < -halfExtent || px >= halfExtent || pz < -halfExtent || pz >= halfExtent) {
      return false;
    }
    const gx = Math.floor((px + halfExtent) / cellSize);
    const gz = Math.floor((pz + halfExtent) / cellSize);
    if (gx < 0 || gx >= gridW || gz < 0 || gz >= gridW) return false;

    for (let dz = -2; dz <= 2; dz++) {
      const nz = gz + dz;
      if (nz < 0 || nz >= gridW) continue;
      for (let dx = -2; dx <= 2; dx++) {
        const nx = gx + dx;
        if (nx < 0 || nx >= gridW) continue;
        const idx = grid[nz * gridW + nx];
        if (idx !== -1) {
          const p = rawPoints[idx];
          const ddx = px - p.x;
          const ddz = pz - p.z;
          if (ddx * ddx + ddz * ddz < minDistSq) return false;
        }
      }
    }

    if (!isSafeFromTrack(px, pz)) return false;

    const newIdx = rawPoints.length;
    rawPoints.push({ x: px, z: pz });
    active.push(newIdx);
    grid[gz * gridW + gx] = newIdx;
    return true;
  };

  // Seed initial points safely across outer track corridor rings
  for (let attempt = 0; attempt < 48 && active.length < 10; attempt++) {
    const angle = rng() * Math.PI * 2;
    const rad = 110 + rng() * (halfExtent - 130);
    tryInsert(Math.cos(angle) * rad, Math.sin(angle) * rad);
  }

  const kCandidates = 18;
  while (active.length > 0 && rawPoints.length < maxPoints) {
    const activePick = Math.floor(rng() * active.length);
    const origin = rawPoints[active[activePick]];
    let found = false;

    for (let k = 0; k < kCandidates; k++) {
      const theta = rng() * Math.PI * 2;
      const dist = minDist * (1 + rng());
      const cx = origin.x + Math.cos(theta) * dist;
      const cz = origin.z + Math.sin(theta) * dist;
      if (tryInsert(cx, cz)) {
        found = true;
        break;
      }
    }

    if (!found) {
      active[activePick] = active[active.length - 1];
      active.pop();
    }
  }

  return rawPoints.map((p, i) => ({
    x: p.x,
    y: terrainHeightAt(p.x, p.z, isNight),
    z: p.z,
    scale: 0.78 + rng() * 0.56,
    yaw: rng() * Math.PI * 2,
    variant: i % 4,
  }));
}
