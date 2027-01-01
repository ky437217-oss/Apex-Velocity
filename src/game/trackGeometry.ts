import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { TrackId } from '../shared/types';
import { TRACKS } from '../shared/carSpecs';
import {
  applyParallaxOcclusion,
  createAsphaltParallaxMaps,
  createCurbParallaxMaps,
} from './parallaxMaterial';
import { buildTrackFoliage } from './foliageBuilder';
import {
  createAsphaltRoughnessMap,
  createBoostPadEmissiveMap,
  createContainerEmissiveMap,
  createGantryBannerEmissiveMap,
  createTerrainPbrMaps,
  createWaterWaveNormalMap,
} from './pbrMaterials';
import { terrainHeightAt } from './perlinNoise';
import { createSplatTerrainMaterial } from './splatTerrainMaterial';
import { createTerrainAndPropChunkStreamer } from './chunkStreamer';
import { applyWindShader } from './windShader';

export interface TrackSample {
  t: number;
  point: THREE.Vector3;
  tangent: THREE.Vector3;
  normal: THREE.Vector3; // right-hand lateral vector in XZ plane
}

export interface BoostPad {
  t: number;
  position: THREE.Vector3;
  tangent: THREE.Vector3;
  lateralOffset: number;
}

export interface PickupSpawn {
  id: number;
  kind: 'coin' | 'diamond';
  t: number;
  position: THREE.Vector3;
}

export interface TrackData {
  id: TrackId;
  curve: THREE.CatmullRomCurve3;
  samples: TrackSample[];
  totalLength: number;
  roadWidth: number;
  boostPads: BoostPad[];
  pickups: PickupSpawn[];
}

const SAMPLE_COUNT = 600;

function getControlPoints(trackId: TrackId): THREE.Vector3[] {
  if (trackId === 'neon_harbor') {
    return [
      new THREE.Vector3(0, 0, -140),
      new THREE.Vector3(110, 0, -140),
      new THREE.Vector3(165, 0, -85),
      new THREE.Vector3(160, 0, -10),
      new THREE.Vector3(95, 0, 20),
      new THREE.Vector3(95, 0, 95),
      new THREE.Vector3(155, 0, 145),
      new THREE.Vector3(85, 0, 185),
      new THREE.Vector3(-15, 0, 155),
      new THREE.Vector3(-90, 0, 175),
      new THREE.Vector3(-165, 0, 120),
      new THREE.Vector3(-140, 0, 35),
      new THREE.Vector3(-170, 0, -45),
      new THREE.Vector3(-130, 0, -125),
    ];
  }

  // 'solaris_gp' - flowing Grand Prix circuit
  return [
    new THREE.Vector3(0, 0, -160),
    new THREE.Vector3(140, 0, -160),
    new THREE.Vector3(210, 0, -105),
    new THREE.Vector3(195, 0, -15),
    new THREE.Vector3(110, 0, 35),
    new THREE.Vector3(145, 0, 125),
    new THREE.Vector3(65, 0, 185),
    new THREE.Vector3(-45, 0, 145),
    new THREE.Vector3(-135, 0, 170),
    new THREE.Vector3(-200, 0, 95),
    new THREE.Vector3(-160, 0, -5),
    new THREE.Vector3(-185, 0, -95),
    new THREE.Vector3(-120, 0, -155),
  ];
}

const trackCache = new Map<TrackId, TrackData>();

export function getTrackData(trackId: TrackId): TrackData {
  const cached = trackCache.get(trackId);
  if (cached) return cached;

  const meta = TRACKS[trackId];
  const curve = new THREE.CatmullRomCurve3(getControlPoints(trackId), true, 'catmullrom', 0.45);
  const totalLength = curve.getLength();
  const samples: TrackSample[] = [];

  for (let i = 0; i < SAMPLE_COUNT; i++) {
    const t = i / SAMPLE_COUNT;
    const point = curve.getPointAt(t);
    point.y = 0;
    const tangent = curve.getTangentAt(t).setY(0).normalize();
    const normal = new THREE.Vector3(-tangent.z, 0, tangent.x).normalize();
    samples.push({ t, point, tangent, normal });
  }

  const boostTs = trackId === 'solaris_gp' ? [0.06, 0.34, 0.62, 0.87] : [0.05, 0.29, 0.57, 0.83];
  const boostPads: BoostPad[] = boostTs.map((t, idx) => {
    const p = curve.getPointAt(t).setY(0);
    const tan = curve.getTangentAt(t).setY(0).normalize();
    const norm = new THREE.Vector3(-tan.z, 0, tan.x).normalize();
    const lateralOffset = idx % 2 === 0 ? -2.8 : 2.8;
    p.addScaledVector(norm, lateralOffset);
    return { t, position: p, tangent: tan, lateralOffset };
  });

  const pickups: PickupSpawn[] = [];
  let pid = 0;
  // Place 28 Gold Coins in clusters along racing lines
  const coinClusters = [0.09, 0.17, 0.25, 0.39, 0.48, 0.66, 0.76, 0.91];
  for (let c = 0; c < coinClusters.length; c++) {
    const baseT = coinClusters[c];
    const side = c % 2 === 0 ? -3.4 : 3.4;
    const countInCluster = c % 2 === 0 ? 4 : 3;
    for (let k = 0; k < countInCluster; k++) {
      const t = (baseT + k * 0.011) % 1;
      const p = curve.getPointAt(t).setY(0);
      const tan = curve.getTangentAt(t).setY(0).normalize();
      const norm = new THREE.Vector3(-tan.z, 0, tan.x).normalize();
      p.addScaledVector(norm, side * (1 - k * 0.12));
      pickups.push({ id: pid++, kind: 'coin', t, position: p });
    }
  }

  // Place 6 Rare Cyan Diamonds on outer apexes & high-speed lines
  const diamondTs = [0.13, 0.31, 0.44, 0.59, 0.72, 0.85];
  for (let d = 0; d < diamondTs.length; d++) {
    const t = diamondTs[d];
    const p = curve.getPointAt(t).setY(0);
    const tan = curve.getTangentAt(t).setY(0).normalize();
    const norm = new THREE.Vector3(-tan.z, 0, tan.x).normalize();
    const lateral = d % 2 === 0 ? 5.6 : -5.6;
    p.addScaledVector(norm, lateral);
    pickups.push({ id: pid++, kind: 'diamond', t, position: p });
  }

  const data: TrackData = {
    id: trackId,
    curve,
    samples,
    totalLength,
    roadWidth: meta.roadWidth,
    boostPads,
    pickups,
  };
  trackCache.set(trackId, data);
  return data;
}

export interface TrackProjection {
  t: number;
  point: THREE.Vector3;
  tangent: THREE.Vector3;
  normal: THREE.Vector3;
  lateralDist: number; // signed lateral offset
  absLateral: number;
}

export function projectOntoTrack(
  track: TrackData,
  x: number,
  z: number,
  hintT?: number
): TrackProjection {
  const samples = track.samples;
  const n = samples.length;
  let bestIdx = 0;
  let bestDistSq = Infinity;

  if (hintT !== undefined && Number.isFinite(hintT)) {
    const centerIdx = Math.floor(((hintT % 1) + 1) % 1 * n);
    const windowRadius = 45;
    for (let offset = -windowRadius; offset <= windowRadius; offset++) {
      const idx = (centerIdx + offset + n) % n;
      const s = samples[idx];
      const dx = x - s.point.x;
      const dz = z - s.point.z;
      const dSq = dx * dx + dz * dz;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestIdx = idx;
      }
    }
    // If very far from hint window, fall back to full scan
    if (bestDistSq > 45 * 45) {
      bestDistSq = Infinity;
    }
  }

  if (bestDistSq === Infinity) {
    for (let i = 0; i < n; i++) {
      const s = samples[i];
      const dx = x - s.point.x;
      const dz = z - s.point.z;
      const dSq = dx * dx + dz * dz;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestIdx = i;
      }
    }
  }

  const s = samples[bestIdx];
  const dx = x - s.point.x;
  const dz = z - s.point.z;
  const forwardProj = dx * s.tangent.x + dz * s.tangent.z;
  const tOffset = forwardProj / track.totalLength;
  const t = ((s.t + tOffset) % 1 + 1) % 1;
  const lateralDist = dx * s.normal.x + dz * s.normal.z;

  return {
    t,
    point: s.point,
    tangent: s.tangent,
    normal: s.normal,
    lateralDist,
    absLateral: Math.abs(lateralDist),
  };
}

export function getGridSpawnTransform(
  track: TrackData,
  gridIndex: number
): { x: number; z: number; rotY: number; t: number } {
  // Spawn slightly behind start line (t ~ 0.985 down to 0.94)
  const row = Math.floor(gridIndex / 2);
  const col = gridIndex % 2;
  const t = ((0.985 - row * 0.013) % 1 + 1) % 1;
  const point = track.curve.getPointAt(t).setY(0);
  const tangent = track.curve.getTangentAt(t).setY(0).normalize();
  const normal = new THREE.Vector3(-tangent.z, 0, tangent.x).normalize();
  const lateral = col === 0 ? -3.4 : 3.4;
  point.addScaledVector(normal, lateral);
  const rotY = Math.atan2(tangent.x, tangent.z);
  return { x: point.x, z: point.z, rotY, t };
}

function createAsphaltTexture(theme: 'sunset' | 'night', maxAniso: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = theme === 'night' ? '#171b24' : '#262930';
  ctx.fillRect(0, 0, 512, 512);

  // Subtle asphalt grain
  for (let i = 0; i < 6500; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const v = theme === 'night' ? 20 + Math.random() * 28 : 34 + Math.random() * 34;
    ctx.fillStyle = `rgb(${v},${v},${v + 4})`;
    ctx.fillRect(x, y, 2, 2);
  }

  // Outer solid shoulder lines
  ctx.fillStyle = theme === 'night' ? '#38bdf8' : '#e2e8f0';
  ctx.fillRect(16, 0, 8, 512);
  ctx.fillRect(488, 0, 8, 512);

  // Center dashed lane markings
  ctx.fillStyle = theme === 'night' ? 'rgba(245, 158, 11, 0.7)' : 'rgba(248, 250, 252, 0.55)';
  for (let y = 16; y < 512; y += 64) {
    ctx.fillRect(253, y, 6, 32);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 75);
  tex.anisotropy = maxAniso;
  return tex;
}

function createCurbTexture(theme: 'sunset' | 'night', maxAniso: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  const stripes = 8;
  const h = 512 / stripes;
  for (let i = 0; i < stripes; i++) {
    ctx.fillStyle =
      i % 2 === 0
        ? theme === 'night'
          ? '#F59E0B'
          : '#DC2626'
        : theme === 'night'
          ? '#0F172A'
          : '#F8FAFC';
    ctx.fillRect(0, i * h, 128, h);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 68);
  tex.anisotropy = maxAniso;
  return tex;
}

function createCheckeredTexture(maxAniso: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const cols = 16;
  const rows = 4;
  const cw = 512 / cols;
  const ch = 128 / rows;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      ctx.fillStyle = (r + c) % 2 === 0 ? '#F8FAFC' : '#0B0D11';
      ctx.fillRect(c * cw, r * ch, cw, ch);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  return tex;
}

/**
 * High-poly crowned road ribbon (900 longitudinal x 6 cross-track segments)
 * with a realistic subtle drainage crown at centerline.
 */
function buildCrownedRoadGeometry(
  track: TrackData,
  leftOffset: number,
  rightOffset: number,
  baseY: number,
  segments = 900,
  crossSegs = 6
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const cols = crossSegs + 1;

  for (let i = 0; i <= segments; i++) {
    const t = (i % segments) / segments;
    const pt = track.curve.getPointAt(t).setY(baseY);
    const tan = track.curve.getTangentAt(t).setY(0).normalize();
    const nx = -tan.z;
    const nz = tan.x;

    for (let c = 0; c <= crossSegs; c++) {
      const u = c / crossSegs;
      const lat = THREE.MathUtils.lerp(leftOffset, rightOffset, u);
      const crown = Math.sin(u * Math.PI) * 0.032;
      positions.push(pt.x + nx * lat, baseY + crown, pt.z + nz * lat);
      uvs.push(u, i / segments);
    }
  }

  for (let i = 0; i < segments; i++) {
    for (let c = 0; c < crossSegs; c++) {
      const a = i * cols + c;
      const b = a + 1;
      const d = a + cols;
      const e = d + 1;
      indices.push(a, b, d, b, e, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  geo.computeTangents();
  return geo;
}

/**
 * High-poly 3D beveled FIA rumble-strip curb ribbon (900 longitudinal segments x 4 cross points).
 */
function buildBeveledCurbGeometry(
  track: TrackData,
  innerOffset: number,
  outerOffset: number,
  baseY: number,
  segments = 900
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const profileU = [0, 0.22, 0.78, 1];
  const profileH = [0, 0.065, 0.065, 0.005];
  const cols = profileU.length;

  for (let i = 0; i <= segments; i++) {
    const t = (i % segments) / segments;
    const pt = track.curve.getPointAt(t).setY(baseY);
    const tan = track.curve.getTangentAt(t).setY(0).normalize();
    const nx = -tan.z;
    const nz = tan.x;

    for (let c = 0; c < cols; c++) {
      const u = profileU[c];
      const lat = THREE.MathUtils.lerp(innerOffset, outerOffset, u);
      positions.push(pt.x + nx * lat, baseY + profileH[c], pt.z + nz * lat);
      uvs.push(u, i / segments);
    }
  }

  for (let i = 0; i < segments; i++) {
    for (let c = 0; c < cols - 1; c++) {
      const a = i * cols + c;
      const b = a + 1;
      const d = a + cols;
      const e = d + 1;
      if (innerOffset < outerOffset) {
        indices.push(a, b, d, b, e, d);
      } else {
        indices.push(a, d, b, b, d, e);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  geo.computeTangents();
  return geo;
}

/**
 * Continuous spline-swept Armco steel guardrail built directly from a lateral
 * offset along the closed CatmullRomCurve3 racing spline.
 */
function buildSplineGuardrailGeometry(
  track: TrackData,
  lateralOffset: number,
  railY: number
): THREE.TubeGeometry {
  const pts: THREE.Vector3[] = [];
  const count = 240;
  for (let i = 0; i < count; i++) {
    const t = i / count;
    const p = track.curve.getPointAt(t).setY(railY);
    const tan = track.curve.getTangentAt(t).setY(0).normalize();
    const nx = -tan.z;
    const nz = tan.x;
    p.x += nx * lateralOffset;
    p.z += nz * lateralOffset;
    pts.push(p);
  }
  const offsetCurve = new THREE.CatmullRomCurve3(pts, true, 'catmullrom', 0.45);
  return new THREE.TubeGeometry(offsetCurve, 640, 0.088, 8, true);
}

function createHighPolyBarrierGeometry(): THREE.BufferGeometry {
  // FIA Jersey / Tecpro stepped safety barrier profile extruded along Z
  const s = new THREE.Shape();
  s.moveTo(-0.34, 0);
  s.lineTo(0.34, 0);
  s.lineTo(0.31, 0.22);
  s.lineTo(0.18, 0.42);
  s.lineTo(0.14, 0.94);
  s.lineTo(-0.14, 0.94);
  s.lineTo(-0.18, 0.42);
  s.lineTo(-0.31, 0.22);
  s.closePath();
  const geo = new THREE.ExtrudeGeometry(s, {
    depth: 2.35,
    bevelEnabled: true,
    bevelThickness: 0.045,
    bevelSize: 0.035,
    bevelSegments: 2,
  });
  geo.translate(0, 0, -1.175);
  return geo;
}

function createHighPolyPropGeometry(isNight: boolean): THREE.BufferGeometry {
  if (!isNight) {
    // High-poly sculpted desert mesa rock formation (~1,280 triangles)
    const geo = new THREE.IcosahedronGeometry(8, 3);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      let x = pos.getX(i);
      let y = pos.getY(i);
      let z = pos.getZ(i);
      const strata = Math.sin(y * 1.45) * 0.42 + Math.cos(x * 0.55 + z * 0.45) * 0.85;
      const ridge = Math.abs(Math.sin(x * 0.35 - z * 0.42)) * 1.15;
      const radialScale = 1 + (strata + ridge) * 0.14;
      x *= radialScale * 1.2;
      z *= radialScale;
      // Flatten mesa plateau crown
      y = Math.min(5.2, y * 0.72 + strata * 0.35);
      pos.setXYZ(i, x, y, z);
    }
    geo.computeVertexNormals();
    return geo;
  }

  // Corrugated high-poly harbor shipping container with corner frames & side ribs
  const parts: THREE.BufferGeometry[] = [];
  const pushNonIndexed = (g: THREE.BufferGeometry) => {
    const clean = g.index ? g.toNonIndexed() : g.clone();
    g.dispose();
    parts.push(clean);
  };
  pushNonIndexed(new THREE.BoxGeometry(6.8, 4.8, 13.8));
  for (const sx of [-3.42, 3.42]) {
    for (let rz = -5.6; rz <= 5.61; rz += 1.4) {
      const rib = new THREE.BoxGeometry(0.16, 4.35, 0.42);
      rib.translate(sx, 0, rz);
      pushNonIndexed(rib);
    }
  }
  const topTrim = new THREE.BoxGeometry(7.05, 0.28, 14.1);
  topTrim.translate(0, 2.38, 0);
  pushNonIndexed(topTrim);
  const botTrim = new THREE.BoxGeometry(7.05, 0.28, 14.1);
  botTrim.translate(0, -2.38, 0);
  pushNonIndexed(botTrim);

  const merged = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  return merged;
}


function createTracksideGrandstandGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const addBox = (
    width: number,
    height: number,
    depth: number,
    x: number,
    y: number,
    z: number
  ) => {
    const geometry = new THREE.BoxGeometry(width, height, depth);
    geometry.translate(x, y, z);
    parts.push(geometry);
  };

  // Raised steel deck, five stepped seating rows, roof and support columns.
  addBox(8.8, 0.42, 23.0, 0, 0.28, 0);
  addBox(8.2, 0.18, 22.2, 0, 0.58, 0);
  for (let row = 0; row < 5; row++) {
    const x = -2.8 + row * 1.4;
    const y = 0.92 + row * 0.55;
    addBox(1.28, 0.32, 18.8, x, y, 0);
    addBox(1.22, 0.16, 18.8, x, y + 0.24, 0.68);
  }

  for (const x of [-3.9, 3.9]) {
    for (const z of [-10.6, 10.6]) {
      addBox(0.28, 4.65, 0.28, x, 2.8, z);
    }
  }
  addBox(9.2, 0.42, 24.0, 0, 5.15, 0);
  addBox(9.0, 0.18, 0.28, 0, 4.82, -11.7);
  addBox(9.0, 0.18, 0.28, 0, 4.82, 11.7);

  const merged = mergeGeometries(parts, false);
  for (const part of parts) part.dispose();
  if (!merged) throw new Error('Unable to build trackside grandstand geometry');
  merged.computeBoundingSphere();
  return merged;
}

export function buildTrackSceneObjects(
  trackId: TrackId,
  renderer: THREE.WebGLRenderer,
  sunLightDir: THREE.Vector3
): {
  group: THREE.Group;
  updateTrack: (
    time: number,
    camera: THREE.Camera,
    focusX: number,
    focusZ: number,
    onChunkLoaded?: (chunkRoot: THREE.Object3D) => void
  ) => void;
  disposables: Array<{ dispose: () => void }>;
} {
  const track = getTrackData(trackId);
  const meta = TRACKS[trackId];
  const isNight = meta.theme === 'night';
  const maxAniso = renderer.capabilities.getMaxAnisotropy();

  const group = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];

  // 4-Biome Splat Terrain Material + Spatial 8x8 Chunk Streaming (terrain + Poisson scatter)
  const terrainMaps = createTerrainPbrMaps(meta.theme, maxAniso);
  const splatTerrain = createSplatTerrainMaterial({
    track,
    isNight,
    normalMap: terrainMaps.normalMap,
    roughnessMap: terrainMaps.roughnessMap,
    maxAniso,
  });
  const chunkStreamer = createTerrainAndPropChunkStreamer({
    track,
    isNight,
    terrainMaterial: splatTerrain.material,
  });
  group.add(chunkStreamer.group);
  disposables.push(
    terrainMaps.map,
    terrainMaps.normalMap,
    terrainMaps.roughnessMap,
    ...splatTerrain.disposables,
    chunkStreamer
  );

  // Subtle bay water base sheen on night harbor with clearcoat wave normals
  if (isNight) {
    const waterGeo = new THREE.PlaneGeometry(2400, 600, 48, 24);
    waterGeo.rotateX(-Math.PI / 2);
    waterGeo.computeTangents();
    const waterNormal = createWaterWaveNormalMap(maxAniso);
    const waterMat = new THREE.MeshPhysicalMaterial({
      color: 0x071729,
      normalMap: waterNormal,
      normalScale: new THREE.Vector2(0.45, 0.45),
      roughness: 0.08,
      metalness: 0.84,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06,
      ior: 1.333,
    });
    const water = new THREE.Mesh(waterGeo, waterMat);
    water.position.set(0, -0.03, 520);
    group.add(water);
    disposables.push(waterGeo, waterNormal, waterMat);
  }

  // High-Poly Crowned Spline Road Ribbon (900x6 segments) + Parallax Occlusion Mapping
  const halfW = track.roadWidth / 2;
  const roadGeo = buildCrownedRoadGeometry(track, -halfW, halfW, 0.02, 900, 6);
  const roadTex = createAsphaltTexture(meta.theme, maxAniso);
  const roadRough = createAsphaltRoughnessMap(meta.theme, maxAniso);
  const roadParallax = createAsphaltParallaxMaps(maxAniso);
  const roadMat = new THREE.MeshStandardMaterial({
    map: roadTex,
    roughnessMap: roadRough,
    roughness: 1.0,
    metalness: isNight ? 0.22 : 0.05,
  });
  applyParallaxOcclusion(roadMat, {
    heightMap: roadParallax.heightMap,
    normalMap: roadParallax.normalMap,
    colorRepeat: new THREE.Vector2(1, 75),
    detailRepeat: new THREE.Vector2(8, 460),
    depthScale: 0.032,
    aoStrength: 0.44,
  });
  const roadMesh = new THREE.Mesh(roadGeo, roadMat);
  roadMesh.receiveShadow = true;
  group.add(roadMesh);
  disposables.push(
    roadGeo,
    roadTex,
    roadRough,
    roadParallax.heightMap,
    roadParallax.normalMap,
    roadMat
  );

  // High-Poly 3D Beveled FIA Curbs (900 segments) + Parallax Occlusion Mapping
  const curbTex = createCurbTexture(meta.theme, maxAniso);
  const curbParallax = createCurbParallaxMaps(maxAniso);
  const curbMat = new THREE.MeshStandardMaterial({
    map: curbTex,
    roughness: 0.56,
    metalness: 0.05,
  });
  applyParallaxOcclusion(curbMat, {
    heightMap: curbParallax.heightMap,
    normalMap: curbParallax.normalMap,
    colorRepeat: new THREE.Vector2(1, 68),
    detailRepeat: new THREE.Vector2(1, 68),
    depthScale: 0.058,
    aoStrength: 0.5,
  });
  const leftCurbGeo = buildBeveledCurbGeometry(track, -halfW + 0.08, -halfW - 1.35, 0.025, 900);
  const rightCurbGeo = buildBeveledCurbGeometry(track, halfW - 0.08, halfW + 1.35, 0.025, 900);
  const leftCurb = new THREE.Mesh(leftCurbGeo, curbMat);
  const rightCurb = new THREE.Mesh(rightCurbGeo, curbMat);
  leftCurb.receiveShadow = true;
  rightCurb.receiveShadow = true;
  group.add(leftCurb, rightCurb);
  disposables.push(
    curbTex,
    curbParallax.heightMap,
    curbParallax.normalMap,
    curbMat,
    leftCurbGeo,
    rightCurbGeo
  );

  // Continuous Spline-Swept Steel Armco Guardrails along both sides of the circuit
  const railMat = new THREE.MeshStandardMaterial({
    color: isNight ? 0x64748b : 0x94a3b8,
    roughness: 0.34,
    metalness: 0.82,
  });
  const leftRailGeo = buildSplineGuardrailGeometry(track, -(halfW + 2.75), 0.72);
  const rightRailGeo = buildSplineGuardrailGeometry(track, halfW + 2.75, 0.72);
  const leftRail = new THREE.Mesh(leftRailGeo, railMat);
  const rightRail = new THREE.Mesh(rightRailGeo, railMat);
  leftRail.castShadow = true;
  rightRail.castShadow = true;
  group.add(leftRail, rightRail);
  disposables.push(railMat, leftRailGeo, rightRailGeo);

  // Start / Finish Checkered Strip + Sculpted Overhead Race Gantry with Emissive Scoreboard
  const startPt = track.curve.getPointAt(0).setY(0.058);
  const startTan = track.curve.getTangentAt(0).setY(0).normalize();
  const startRotY = Math.atan2(startTan.x, startTan.z);

  const startLineGeo = new THREE.PlaneGeometry(track.roadWidth, 4.2, 8, 2);
  startLineGeo.rotateX(-Math.PI / 2);
  const startLineTex = createCheckeredTexture(maxAniso);
  const startLineMat = new THREE.MeshStandardMaterial({
    map: startLineTex,
    roughness: 0.5,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const startLine = new THREE.Mesh(startLineGeo, startLineMat);
  startLine.position.copy(startPt);
  startLine.rotation.y = startRotY;
  group.add(startLine);
  disposables.push(startLineGeo, startLineTex, startLineMat);

  const gantry = new THREE.Group();
  gantry.position.copy(startPt).setY(0);
  gantry.rotation.y = startRotY;

  const pillarShape = new THREE.Shape();
  pillarShape.moveTo(-0.7, 0);
  pillarShape.lineTo(0.7, 0);
  pillarShape.lineTo(0.45, 7.6);
  pillarShape.quadraticCurveTo(0.25, 8.9, -0.5, 9.1);
  pillarShape.lineTo(-0.7, 8.1);
  pillarShape.closePath();
  const pillarGeo = new THREE.ExtrudeGeometry(pillarShape, {
    depth: 1.0,
    bevelEnabled: true,
    bevelThickness: 0.1,
    bevelSize: 0.08,
    bevelSegments: 3,
    curveSegments: 16,
  });
  pillarGeo.translate(0, 0, -0.5);
  const gantryMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.35,
    metalness: 0.72,
  });

  const bannerShape = new THREE.Shape();
  const bw = track.roadWidth * 0.5 + 2.4;
  bannerShape.moveTo(-bw, -1.05);
  bannerShape.lineTo(bw, -1.05);
  bannerShape.lineTo(bw - 0.35, 1.05);
  bannerShape.lineTo(-bw + 0.35, 1.05);
  bannerShape.closePath();
  const bannerGeo = new THREE.ExtrudeGeometry(bannerShape, {
    depth: 1.15,
    bevelEnabled: true,
    bevelThickness: 0.12,
    bevelSize: 0.1,
    bevelSegments: 3,
  });
  bannerGeo.translate(0, 0, -0.575);
  const bannerMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    roughness: 0.35,
    metalness: 0.55,
  });

  const gantryScreenTex = createGantryBannerEmissiveMap(meta.theme, maxAniso);
  const screenGeo = new THREE.PlaneGeometry(track.roadWidth + 2.8, 1.78);
  const screenMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: gantryScreenTex,
    emissive: 0xffffff,
    emissiveMap: gantryScreenTex,
    emissiveIntensity: 1.35,
    roughness: 0.25,
  });

  const podGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.3, 20);
  podGeo.rotateX(Math.PI / 2);
  const podMat = new THREE.MeshStandardMaterial({
    color: 0xef4444,
    emissive: 0xdc2626,
    emissiveIntensity: 0.85,
    roughness: 0.2,
  });

  const leftPillar = new THREE.Mesh(pillarGeo, gantryMat);
  leftPillar.position.set(-halfW - 2.35, 0, 0);
  leftPillar.rotation.y = Math.PI;
  leftPillar.castShadow = true;
  const rightPillar = new THREE.Mesh(pillarGeo, gantryMat);
  rightPillar.position.set(halfW + 2.35, 0, 0);
  rightPillar.castShadow = true;
  const topBanner = new THREE.Mesh(bannerGeo, bannerMat);
  topBanner.position.set(0, 8.35, 0);
  topBanner.castShadow = true;

  const frontScreen = new THREE.Mesh(screenGeo, screenMat);
  frontScreen.position.set(0, 8.35, -0.71);
  frontScreen.rotation.y = Math.PI;
  const backScreen = new THREE.Mesh(screenGeo, screenMat);
  backScreen.position.set(0, 8.35, 0.71);
  gantry.add(leftPillar, rightPillar, topBanner, frontScreen, backScreen);

  for (let p = -2; p <= 2; p++) {
    const pod = new THREE.Mesh(podGeo, podMat);
    pod.position.set(p * 1.45, 7.65, -0.68);
    gantry.add(pod);
  }
  group.add(gantry);
  disposables.push(
    pillarGeo,
    gantryMat,
    bannerGeo,
    bannerMat,
    gantryScreenTex,
    screenGeo,
    screenMat,
    podGeo,
    podMat
  );

  // Boost pads along track with textured Emissive Map Chevrons
  const padEmissiveTex = createBoostPadEmissiveMap(maxAniso);
  const padGeo = new THREE.PlaneGeometry(3.2, 6.5, 4, 8);
  padGeo.rotateX(-Math.PI / 2);
  const padMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: padEmissiveTex,
    emissive: 0x38bdf8,
    emissiveMap: padEmissiveTex,
    emissiveIntensity: 1.85,
    roughness: 0.22,
    metalness: 0.35,
  });
  disposables.push(padEmissiveTex, padGeo, padMat);

  for (const pad of track.boostPads) {
    const mesh = new THREE.Mesh(padGeo, padMat);
    mesh.position.copy(pad.position).setY(0.058);
    mesh.rotation.y = Math.atan2(pad.tangent.x, pad.tangent.z);
    group.add(mesh);
  }

  // Wind-Animated Trackside Championship Pennant Flags (InstancedMesh + Wind Shader)
  const flagCount = 14;
  const poleGeo = new THREE.CylinderGeometry(0.05, 0.065, 5.2, 10);
  poleGeo.translate(0, 2.6, 0);
  const poleMat = new THREE.MeshStandardMaterial({
    color: 0xcbd5e1,
    roughness: 0.25,
    metalness: 0.85,
  });
  const flagGeo = new THREE.PlaneGeometry(1.7, 0.95, 8, 4);
  flagGeo.translate(0.85, 4.6, 0);
  const flagMat = new THREE.MeshStandardMaterial({
    color: isNight ? 0x06b6d4 : 0xf59e0b,
    roughness: 0.55,
    metalness: 0.05,
    side: THREE.DoubleSide,
  });
  const updateFlagWind = applyWindShader(flagMat, {
    strength: 0.38,
    heightMax: 1.2,
    rootY: 4.0,
    flutterFreq: 4.6,
    cacheTag: 'gp_flag_wind_v1',
  });
  const flagPoles = new THREE.InstancedMesh(poleGeo, poleMat, flagCount);
  const flagCloths = new THREE.InstancedMesh(flagGeo, flagMat, flagCount);
  flagCloths.castShadow = true;
  const dummy = new THREE.Object3D();

  for (let i = 0; i < flagCount; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const t = (0.94 + Math.floor(i / 2) * 0.015) % 1;
    const pt = track.curve.getPointAt(t).setY(0);
    const tan = track.curve.getTangentAt(t).setY(0).normalize();
    const norm = new THREE.Vector3(-tan.z, 0, tan.x).normalize();
    dummy.position.copy(pt).addScaledVector(norm, side * (halfW + 4.3));
    dummy.rotation.set(0, Math.atan2(tan.x, tan.z), 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    flagPoles.setMatrixAt(i, dummy.matrix);
    flagCloths.setMatrixAt(i, dummy.matrix);
  }
  flagPoles.instanceMatrix.needsUpdate = true;
  flagCloths.instanceMatrix.needsUpdate = true;
  flagPoles.computeBoundingSphere();
  flagCloths.computeBoundingSphere();
  group.add(flagPoles, flagCloths);
  disposables.push(poleGeo, poleMat, flagGeo, flagMat);

  // Instanced High-Poly Beveled FIA Jersey Safety Barriers (280 pairs)
  const postCount = 280;
  const postGeo = createHighPolyBarrierGeometry();
  const postMat = new THREE.MeshStandardMaterial({
    color: isNight ? 0x334155 : 0xcbd5e1,
    roughness: 0.45,
    metalness: 0.4,
  });
  const posts = new THREE.InstancedMesh(postGeo, postMat, postCount * 2);
  posts.castShadow = true;

  for (let i = 0; i < postCount; i++) {
    const t = i / postCount;
    const pt = track.curve.getPointAt(t).setY(0);
    const tan = track.curve.getTangentAt(t).setY(0).normalize();
    const norm = new THREE.Vector3(-tan.z, 0, tan.x).normalize();
    const angle = Math.atan2(tan.x, tan.z);

    dummy.position.copy(pt).addScaledVector(norm, -(halfW + 3.2));
    dummy.rotation.set(0, angle, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    posts.setMatrixAt(i * 2, dummy.matrix);

    dummy.position.copy(pt).addScaledVector(norm, halfW + 3.2);
    dummy.updateMatrix();
    posts.setMatrixAt(i * 2 + 1, dummy.matrix);
  }
  posts.instanceMatrix.needsUpdate = true;
  posts.computeBoundingSphere();
  group.add(posts);
  disposables.push(postGeo, postMat);

  // High-Poly Scenery Props grounded onto Perlin Terrain Elevation
  const propCount = 72;
  const propGeo = createHighPolyPropGeometry(isNight);
  const containerEmissive = isNight ? createContainerEmissiveMap() : null;
  const propMat = new THREE.MeshStandardMaterial({
    color: isNight ? 0x1e293b : 0x8c5a3c,
    emissive: isNight ? 0xffffff : 0x000000,
    emissiveMap: containerEmissive,
    emissiveIntensity: isNight ? 0.9 : 0,
    roughness: isNight ? 0.5 : 0.92,
    metalness: isNight ? 0.35 : 0.04,
  });
  const props = new THREE.InstancedMesh(propGeo, propMat, propCount);
  props.castShadow = true;
  props.receiveShadow = true;

  const palette = isNight
    ? [0x0ea5e9, 0xf59e0b, 0x334155, 0xdc2626]
    : [0x9a6544, 0x7c4d31, 0xb07852, 0x6b452d];
  const colorObj = new THREE.Color();

  for (let i = 0; i < propCount; i++) {
    const angle = (i / propCount) * Math.PI * 2;
    const dist = 260 + (i % 6) * 44;
    const px = Math.cos(angle) * dist + ((i * 37) % 40) - 20;
    const pz = Math.sin(angle) * dist + ((i * 53) % 40) - 20;
    const groundY = terrainHeightAt(px, pz, isNight);
    const scaleXZ = 0.95 + (i % 4) * 0.32;
    const scaleY = isNight ? 0.8 + (i % 3) * 0.55 : 0.6 + (i % 5) * 0.45;
    dummy.position.set(px, groundY + (isNight ? (5 * scaleY) / 2 : 2.2 * scaleY), pz);
    dummy.rotation.set(0, angle + (i % 3) * 0.4, 0);
    dummy.scale.set(scaleXZ, scaleY, scaleXZ);
    dummy.updateMatrix();
    props.setMatrixAt(i, dummy.matrix);
    colorObj.setHex(palette[i % palette.length]);
    props.setColorAt(i, colorObj);
  }
  props.instanceMatrix.needsUpdate = true;
  if (props.instanceColor) props.instanceColor.needsUpdate = true;
  props.computeBoundingSphere();
  group.add(props);
  disposables.push(propGeo, propMat);
  if (containerEmissive) disposables.push(containerEmissive);

  // Trackside Trees & Groves with Backlit Subsurface Leaf Translucency + Wind Shader
  const foliage = buildTrackFoliage(track, meta.theme, sunLightDir, maxAniso);
  group.add(foliage.group);
  disposables.push(...foliage.disposables);


  // Trackside spectator stands, illuminated sponsor strips and instanced crowd.
  // Instances keep draw calls low while making the circuit feel like a live event.
  const grandstandCount = 10;
  const grandstandGeo = createTracksideGrandstandGeometry();
  const grandstandMat = new THREE.MeshStandardMaterial({
    color: isNight ? 0x26364a : 0x46515d,
    roughness: 0.48,
    metalness: 0.58,
  });
  const grandstands = new THREE.InstancedMesh(grandstandGeo, grandstandMat, grandstandCount);
  grandstands.castShadow = true;
  grandstands.receiveShadow = true;

  const signGeo = new THREE.BoxGeometry(0.22, 0.82, 9.4);
  const signColor = isNight ? 0x22d3ee : 0xf59e0b;
  const signMat = new THREE.MeshStandardMaterial({
    color: signColor,
    emissive: signColor,
    emissiveIntensity: isNight ? 1.35 : 0.48,
    roughness: 0.3,
    metalness: 0.42,
  });
  const signs = new THREE.InstancedMesh(signGeo, signMat, grandstandCount);

  const crowdRows = 5;
  const crowdColumns = 8;
  const spectatorCount = grandstandCount * crowdRows * crowdColumns;
  const spectatorGeo = new THREE.CapsuleGeometry(0.16, 0.34, 2, 6);
  const spectatorMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.86 });
  const spectators = new THREE.InstancedMesh(spectatorGeo, spectatorMat, spectatorCount);
  const spectatorHeadGeo = new THREE.SphereGeometry(0.145, 8, 6);
  const spectatorHeadMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.82 });
  const spectatorHeads = new THREE.InstancedMesh(spectatorHeadGeo, spectatorHeadMat, spectatorCount);

  const standTs = [0.04, 0.14, 0.24, 0.34, 0.44, 0.54, 0.64, 0.74, 0.84, 0.94];
  const standUp = new THREE.Vector3(0, 1, 0);
  const standBase = new THREE.Vector3();
  const standLocal = new THREE.Vector3();
  const standOffset = new THREE.Vector3();
  const standRotation = new THREE.Quaternion();
  const standDummy = new THREE.Object3D();
  const signDummy = new THREE.Object3D();
  const spectatorDummy = new THREE.Object3D();
  const headDummy = new THREE.Object3D();
  const spectatorTint = new THREE.Color();
  const headTint = new THREE.Color();
  const spectatorPalette = [0x22d3ee, 0xf59e0b, 0xf8fafc, 0xef4444, 0x84cc16, 0xa78bfa];
  const skinPalette = [0xf0c6a2, 0xd6a17c, 0xb97955, 0x8f5b43];
  let spectatorIndex = 0;

  for (let i = 0; i < grandstandCount; i++) {
    const t = standTs[i];
    const side = i % 2 === 0 ? -1 : 1;
    const point = track.curve.getPointAt(t).setY(0);
    const tangent = track.curve.getTangentAt(t).setY(0).normalize();
    const normal = new THREE.Vector3(-tangent.z, 0, tangent.x).normalize();
    const lateral = halfW + 38 + (i % 3) * 2.5;
    const px = point.x + normal.x * side * lateral;
    const pz = point.z + normal.z * side * lateral;
    const groundY = terrainHeightAt(px, pz, isNight);
    const yaw = Math.atan2(tangent.x, tangent.z);
    const scale = 0.96 + (i % 3) * 0.05;

    standBase.set(px, groundY, pz);
    standRotation.setFromAxisAngle(standUp, yaw);

    standDummy.position.copy(standBase);
    standDummy.quaternion.copy(standRotation);
    standDummy.scale.setScalar(scale);
    standDummy.updateMatrix();
    grandstands.setMatrixAt(i, standDummy.matrix);

    // The sponsor light strip sits on the track-facing side of each stand.
    standOffset.set(side * 3.75, 4.55, 0).multiplyScalar(scale).applyQuaternion(standRotation);
    signDummy.position.copy(standBase).add(standOffset);
    signDummy.quaternion.copy(standRotation);
    signDummy.scale.setScalar(scale);
    signDummy.updateMatrix();
    signs.setMatrixAt(i, signDummy.matrix);

    for (let row = 0; row < crowdRows; row++) {
      for (let column = 0; column < crowdColumns; column++) {
        standLocal.set(
          -2.8 + row * 1.4,
          1.34 + row * 0.55,
          -7.6 + column * 2.15
        );
        standLocal.multiplyScalar(scale).applyQuaternion(standRotation).add(standBase);

        spectatorDummy.position.copy(standLocal);
        spectatorDummy.quaternion.copy(standRotation);
        spectatorDummy.scale.set(1, 1, 1);
        spectatorDummy.updateMatrix();
        spectators.setMatrixAt(spectatorIndex, spectatorDummy.matrix);

        headDummy.position.copy(standLocal).addScaledVector(standUp, 0.43);
        headDummy.quaternion.copy(standRotation);
        headDummy.scale.setScalar(0.92);
        headDummy.updateMatrix();
        spectatorHeads.setMatrixAt(spectatorIndex, headDummy.matrix);

        spectatorTint.setHex(spectatorPalette[(i * 5 + row * 3 + column) % spectatorPalette.length]);
        spectators.setColorAt(spectatorIndex, spectatorTint);
        headTint.setHex(skinPalette[(i + row + column) % skinPalette.length]);
        spectatorHeads.setColorAt(spectatorIndex, headTint);
        spectatorIndex += 1;
      }
    }
  }

  grandstands.instanceMatrix.needsUpdate = true;
  signs.instanceMatrix.needsUpdate = true;
  spectators.instanceMatrix.needsUpdate = true;
  spectatorHeads.instanceMatrix.needsUpdate = true;
  if (spectators.instanceColor) spectators.instanceColor.needsUpdate = true;
  if (spectatorHeads.instanceColor) spectatorHeads.instanceColor.needsUpdate = true;
  grandstands.computeBoundingSphere();
  signs.computeBoundingSphere();
  spectators.computeBoundingSphere();
  spectatorHeads.computeBoundingSphere();

  group.add(grandstands, signs, spectators, spectatorHeads);
  disposables.push(
    grandstandGeo,
    grandstandMat,
    signGeo,
    signMat,
    spectatorGeo,
    spectatorMat,
    spectatorHeadGeo,
    spectatorHeadMat
  );

  const updateTrack = (
    time: number,
    camera: THREE.Camera,
    focusX: number,
    focusZ: number,
    onChunkLoaded?: (chunkRoot: THREE.Object3D) => void
  ) => {
    foliage.update(time, camera);
    updateFlagWind(time);
    chunkStreamer.update(focusX, focusZ, time, onChunkLoaded);
  };

  return { group, updateTrack, disposables };
}
