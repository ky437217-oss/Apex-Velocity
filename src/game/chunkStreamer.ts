import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { TrackData } from './trackGeometry';
import { terrainHeightAt } from './perlinNoise';
import { generatePoissonTrackScatter, type PoissonScatterPoint } from './poissonScatter';
import { applyWindShader } from './windShader';

export interface ChunkStreamerSystem {
  group: THREE.Group;
  update: (focusX: number, focusZ: number, time: number, onChunkLoaded?: (chunkRoot: THREE.Object3D) => void) => void;
  dispose: () => void;
}

const GRID_COUNT = 8; // 8x8 chunks across 2400x2400 world
const CHUNK_SIZE = 300;
const HALF_WORLD = (GRID_COUNT * CHUNK_SIZE) / 2; // 1200

function createDesertScrubClumpGeometry(): THREE.BufferGeometry {
  const blades: THREE.BufferGeometry[] = [];
  const bladeCount = 7;
  for (let i = 0; i < bladeCount; i++) {
    const angle = (i / bladeCount) * Math.PI * 2 + (i % 2) * 0.25;
    const h = 1.15 + (i % 3) * 0.28;
    const w = 0.22 + (i % 2) * 0.08;
    const g = new THREE.PlaneGeometry(w, h, 1, 4);
    g.translate(0, h / 2, 0);
    // Arch blades slightly outward from root
    const pos = g.attributes.position;
    for (let v = 0; v < pos.count; v++) {
      const py = pos.getY(v) / h;
      pos.setZ(v, py * py * 0.32);
    }
    g.computeVertexNormals();
    g.rotateY(angle);
    g.translate(Math.cos(angle) * 0.14, 0, Math.sin(angle) * 0.14);
    blades.push(g);
  }
  const merged = mergeGeometries(blades, false);
  for (const b of blades) b.dispose();
  return merged;
}

function createBollardGeometry(): THREE.BufferGeometry {
  const geo = new THREE.CylinderGeometry(0.18, 0.24, 1.45, 12, 1);
  geo.translate(0, 0.725, 0);
  return geo;
}

function createBollardEmissiveMap(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, 64, 128);
  ctx.fillStyle = '#38bdf8';
  ctx.fillRect(0, 14, 64, 24);
  ctx.fillStyle = '#f59e0b';
  ctx.fillRect(0, 44, 64, 8);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createChunkTerrainTile(cx: number, cz: number, isNight: boolean): THREE.BufferGeometry {
  const centerX = -HALF_WORLD + (cx + 0.5) * CHUNK_SIZE;
  const centerZ = -HALF_WORLD + (cz + 0.5) * CHUNK_SIZE;
  const segs = 24;
  const geo = new THREE.PlaneGeometry(CHUNK_SIZE, CHUNK_SIZE, segs, segs);
  geo.rotateX(-Math.PI / 2);

  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const wx = centerX + pos.getX(i);
    const wz = centerZ + pos.getZ(i);
    pos.setY(i, terrainHeightAt(wx, wz, isNight));
  }
  geo.computeVertexNormals();
  geo.computeTangents();
  return geo;
}

interface StreamedChunk {
  key: string;
  cx: number;
  cz: number;
  root: THREE.Group;
  geometries: THREE.BufferGeometry[];
}

/**
 * Spatial Grid Chunk Streaming Manager dividing the 2400x2400m circuit world into
 * 8x8 (300m) terrain & Poisson-scattered instanced foliage/prop chunks.
 * Dynamically builds chunks within load radius and unloads/disposes distant chunks.
 */
export function createTerrainAndPropChunkStreamer(options: {
  track: TrackData;
  isNight: boolean;
  terrainMaterial: THREE.Material;
}): ChunkStreamerSystem {
  const { track, isNight, terrainMaterial } = options;
  const group = new THREE.Group();

  // Poisson-disc scatter off-track desert scrub / coastal bollards & rocks across full world
  const scatterPrimary = generatePoissonTrackScatter({
    track,
    isNight,
    halfExtent: HALF_WORLD - 40,
    minDist: 20,
    minTrackClearance: 28,
    maxPoints: 1120,
    seed: isNight ? 90210 : 42077,
    excludeBay: true,
  });

  const scatterBoulders = generatePoissonTrackScatter({
    track,
    isNight,
    halfExtent: HALF_WORLD - 50,
    minDist: 42,
    minTrackClearance: 36,
    maxPoints: 380,
    seed: isNight ? 77123 : 88341,
    excludeBay: true,
  });

  // Bucket Poisson points into 8x8 chunk cells
  const primaryByChunk = new Map<string, PoissonScatterPoint[]>();
  const bouldersByChunk = new Map<string, PoissonScatterPoint[]>();
  const bucketKey = (x: number, z: number) => {
    const cx = Math.max(0, Math.min(GRID_COUNT - 1, Math.floor((x + HALF_WORLD) / CHUNK_SIZE)));
    const cz = Math.max(0, Math.min(GRID_COUNT - 1, Math.floor((z + HALF_WORLD) / CHUNK_SIZE)));
    return `${cx}_${cz}`;
  };

  for (const pt of scatterPrimary) {
    const k = bucketKey(pt.x, pt.z);
    let arr = primaryByChunk.get(k);
    if (!arr) {
      arr = [];
      primaryByChunk.set(k, arr);
    }
    arr.push(pt);
  }
  for (const pt of scatterBoulders) {
    const k = bucketKey(pt.x, pt.z);
    let arr = bouldersByChunk.get(k);
    if (!arr) {
      arr = [];
      bouldersByChunk.set(k, arr);
    }
    arr.push(pt);
  }

  // Shared chunk instanced geometries & wind-animated PBR materials
  const scrubGeo = createDesertScrubClumpGeometry();
  const scrubMat = new THREE.MeshStandardMaterial({
    color: isNight ? 0x15803d : 0x7c8a3c,
    roughness: 0.72,
    metalness: 0.02,
    side: THREE.DoubleSide,
  });
  const updateScrubWind = applyWindShader(scrubMat, {
    strength: 0.34,
    heightMax: 1.5,
    rootY: 0,
    flutterFreq: 2.8,
    cacheTag: 'scrub_wind_v1',
  });

  const bollardEmissive = createBollardEmissiveMap();
  const bollardGeo = createBollardGeometry();
  const bollardMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    emissive: 0xffffff,
    emissiveMap: bollardEmissive,
    emissiveIntensity: 1.4,
    roughness: 0.38,
    metalness: 0.75,
  });

  const boulderGeo = new THREE.IcosahedronGeometry(1.4, 2);
  const bPos = boulderGeo.attributes.position;
  for (let i = 0; i < bPos.count; i++) {
    const vx = bPos.getX(i);
    const vy = bPos.getY(i);
    const vz = bPos.getZ(i);
    const s = 1 + Math.sin(vx * 2.4 + vz * 1.9) * 0.18;
    bPos.setXYZ(i, vx * s, vy * 0.68, vz * s);
  }
  boulderGeo.computeVertexNormals();
  const boulderMat = new THREE.MeshStandardMaterial({
    color: isNight ? 0x334155 : 0x8b5e3c,
    roughness: isNight ? 0.6 : 0.9,
    metalness: isNight ? 0.25 : 0.04,
  });

  const activeChunks = new Map<string, StreamedChunk>();
  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();

  const buildChunk = (cx: number, cz: number): StreamedChunk => {
    const key = `${cx}_${cz}`;
    const root = new THREE.Group();
    const centerX = -HALF_WORLD + (cx + 0.5) * CHUNK_SIZE;
    const centerZ = -HALF_WORLD + (cz + 0.5) * CHUNK_SIZE;
    const geometries: THREE.BufferGeometry[] = [];

    const tileGeo = createChunkTerrainTile(cx, cz, isNight);
    geometries.push(tileGeo);
    const tileMesh = new THREE.Mesh(tileGeo, terrainMaterial);
    tileMesh.position.set(centerX, 0, centerZ);
    tileMesh.receiveShadow = true;
    root.add(tileMesh);

    const primPts = primaryByChunk.get(key);
    if (primPts && primPts.length > 0) {
      if (isNight) {
        const bollards = new THREE.InstancedMesh(bollardGeo, bollardMat, primPts.length);
        bollards.castShadow = true;
        bollards.receiveShadow = true;
        for (let i = 0; i < primPts.length; i++) {
          const p = primPts[i];
          dummy.position.set(p.x, p.y, p.z);
          dummy.rotation.set(0, p.yaw, 0);
          dummy.scale.setScalar(p.scale);
          dummy.updateMatrix();
          bollards.setMatrixAt(i, dummy.matrix);
        }
        bollards.instanceMatrix.needsUpdate = true;
        bollards.computeBoundingSphere();
        root.add(bollards);
      } else {
        const scrub = new THREE.InstancedMesh(scrubGeo, scrubMat, primPts.length);
        scrub.castShadow = true;
        const scrubPalette = [0x65a30d, 0x84cc16, 0xa16207, 0x4d7c0f];
        for (let i = 0; i < primPts.length; i++) {
          const p = primPts[i];
          dummy.position.set(p.x, p.y, p.z);
          dummy.rotation.set(0, p.yaw, 0);
          dummy.scale.setScalar(p.scale * 1.15);
          dummy.updateMatrix();
          scrub.setMatrixAt(i, dummy.matrix);
          tint.setHex(scrubPalette[p.variant % scrubPalette.length]);
          scrub.setColorAt(i, tint);
        }
        scrub.instanceMatrix.needsUpdate = true;
        if (scrub.instanceColor) scrub.instanceColor.needsUpdate = true;
        scrub.computeBoundingSphere();
        root.add(scrub);
      }
    }

    const rockPts = bouldersByChunk.get(key);
    if (rockPts && rockPts.length > 0) {
      const rocks = new THREE.InstancedMesh(boulderGeo, boulderMat, rockPts.length);
      rocks.castShadow = true;
      rocks.receiveShadow = true;
      for (let i = 0; i < rockPts.length; i++) {
        const p = rockPts[i];
        dummy.position.set(p.x, p.y + 0.25 * p.scale, p.z);
        dummy.rotation.set((p.variant - 1.5) * 0.2, p.yaw, 0);
        dummy.scale.set(p.scale * 1.35, p.scale * 0.9, p.scale * 1.15);
        dummy.updateMatrix();
        rocks.setMatrixAt(i, dummy.matrix);
      }
      rocks.instanceMatrix.needsUpdate = true;
      rocks.computeBoundingSphere();
      root.add(rocks);
    }

    group.add(root);
    return { key, cx, cz, root, geometries };
  };

  // Pre-warm central 5x5 chunks around starting circuit so initial view has full horizon
  for (let cz = 2; cz <= 5; cz++) {
    for (let cx = 2; cx <= 5; cx++) {
      const chunk = buildChunk(cx, cz);
      activeChunks.set(chunk.key, chunk);
    }
  }

  const loadRadius = 3;
  const unloadRadius = 4;

  const update = (
    focusX: number,
    focusZ: number,
    time: number,
    onChunkLoaded?: (chunkRoot: THREE.Object3D) => void
  ) => {
    updateScrubWind(time);

    const fcx = Math.max(0, Math.min(GRID_COUNT - 1, Math.floor((focusX + HALF_WORLD) / CHUNK_SIZE)));
    const fcz = Math.max(0, Math.min(GRID_COUNT - 1, Math.floor((focusZ + HALF_WORLD) / CHUNK_SIZE)));

    // Stream in up to 2 newly needed chunks per frame for stutter-free frame pacing
    let builtThisFrame = 0;
    for (let dz = -loadRadius; dz <= loadRadius && builtThisFrame < 2; dz++) {
      const cz = fcz + dz;
      if (cz < 0 || cz >= GRID_COUNT) continue;
      for (let dx = -loadRadius; dx <= loadRadius && builtThisFrame < 2; dx++) {
        const cx = fcx + dx;
        if (cx < 0 || cx >= GRID_COUNT) continue;
        const key = `${cx}_${cz}`;
        if (!activeChunks.has(key)) {
          const chunk = buildChunk(cx, cz);
          activeChunks.set(key, chunk);
          onChunkLoaded?.(chunk.root);
          builtThisFrame += 1;
        }
      }
    }

    // Unload & dispose chunks beyond unloadRadius
    for (const [key, chunk] of activeChunks.entries()) {
      if (Math.abs(chunk.cx - fcx) > unloadRadius || Math.abs(chunk.cz - fcz) > unloadRadius) {
        group.remove(chunk.root);
        for (const g of chunk.geometries) g.dispose();
        activeChunks.delete(key);
      }
    }
  };

  const dispose = () => {
    for (const chunk of activeChunks.values()) {
      group.remove(chunk.root);
      for (const g of chunk.geometries) g.dispose();
    }
    activeChunks.clear();
    scrubGeo.dispose();
    scrubMat.dispose();
    bollardGeo.dispose();
    bollardMat.dispose();
    bollardEmissive.dispose();
    boulderGeo.dispose();
    boulderMat.dispose();
  };

  return { group, update, dispose };
}
