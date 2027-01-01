import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { CarConfig, ChassisId } from '../shared/types';
import { CHASSIS_PRESETS, RIM_FINISHES, UNDERGLOW_OPTIONS } from '../shared/carSpecs';
import { createClearcoatFlakeMaterial } from './clearcoatFlakeShader';
import {
  createBrakeRotorPbrMaps,
  createCarbonPbrMaps,
  createHeadlightEmissiveMap,
  createTaillightEmissiveMap,
  createTirePbrMaps,
} from './pbrMaterials';

export interface CarMeshRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  wheels: THREE.Group[]; // [FL, FR, RL, RR]
  frontSteerPivots: THREE.Group[]; // [FL, FR]
  brakeLightsMat: THREE.MeshStandardMaterial;
  nitroFlames: THREE.Mesh[];
  reflectiveMaterials: Array<THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial>;
  disposables: Array<{ dispose: () => void }>;
}

function safeComputeTangents(geo: THREE.BufferGeometry): void {
  if (!geo.attributes.position || !geo.attributes.uv) return;
  if (!geo.attributes.normal) {
    geo.computeVertexNormals();
  }
  if (!geo.index) {
    const count = geo.attributes.position.count;
    const indices = new Uint32Array(count);
    for (let i = 0; i < count; i++) {
      indices[i] = i;
    }
    geo.setIndex(new THREE.BufferAttribute(indices, 1));
  }
  geo.computeTangents();
}

function createLiveryTexture(config: CarConfig): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = config.paintColor;
  ctx.fillRect(0, 0, 512, 512);

  // Subtle panel-line depth shading along body edges
  const sideGrad = ctx.createLinearGradient(0, 0, 512, 0);
  sideGrad.addColorStop(0, 'rgba(0,0,0,0.08)');
  sideGrad.addColorStop(0.15, 'rgba(255,255,255,0.03)');
  sideGrad.addColorStop(0.85, 'rgba(255,255,255,0.03)');
  sideGrad.addColorStop(1, 'rgba(0,0,0,0.08)');
  ctx.fillStyle = sideGrad;
  ctx.fillRect(0, 0, 512, 512);

  if (config.livery === 'center_stripe') {
    ctx.fillStyle = config.accentColor;
    ctx.fillRect(216, 0, 80, 512);
    ctx.fillStyle = 'rgba(255,255,255,0.28)';
    ctx.fillRect(208, 0, 4, 512);
    ctx.fillRect(300, 0, 4, 512);
  } else if (config.livery === 'twin_stripe') {
    ctx.fillStyle = config.accentColor;
    ctx.fillRect(198, 0, 38, 512);
    ctx.fillRect(276, 0, 38, 512);
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.fillRect(192, 0, 3, 512);
    ctx.fillRect(317, 0, 3, 512);
  } else if (config.livery === 'apex_number') {
    ctx.fillStyle = config.accentColor;
    ctx.fillRect(0, 0, 512, 95);
    ctx.fillRect(226, 0, 60, 512);

    ctx.fillStyle = '#F8FAFC';
    ctx.beginPath();
    ctx.arc(256, 220, 66, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#0B0D11';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(256, 220, 60, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = '#0B0D11';
    ctx.font = 'bold 66px Oxanium, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(config.carNumber), 256, 224);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createGrilleTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#07090e';
  ctx.fillRect(0, 0, 64, 64);

  ctx.strokeStyle = '#242b38';
  ctx.lineWidth = 1.5;
  for (let y = -8; y < 72; y += 8) {
    for (let x = -8; x < 72; x += 10) {
      const ox = (Math.floor(y / 8) % 2) * 5;
      ctx.strokeRect(x + ox, y, 7, 5);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(5, 2);
  return tex;
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 64, 12, 64, 64, 60);
  grad.addColorStop(0, 'rgba(0,0,0,0.78)');
  grad.addColorStop(0.65, 'rgba(0,0,0,0.34)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

interface ChassisProfileMetrics {
  noseDip: number;
  deckH: number;
  tailH: number;
}

function getChassisMetrics(chassis: ChassisId, hgt: number): ChassisProfileMetrics {
  if (chassis === 'gt') {
    return { noseDip: 0.4, deckH: hgt * 0.6, tailH: hgt * 0.64 };
  }
  if (chassis === 'interceptor') {
    return { noseDip: 0.45, deckH: hgt * 0.61, tailH: hgt * 0.76 };
  }
  return { noseDip: 0.5, deckH: hgt * 0.62, tailH: hgt * 0.67 };
}

/**
 * High-poly parametric lofted supercar chassis (64 longitudinal x 44 circumferential
 * stations = ~5,600 triangles) with compound fender haunches, Coca-Cola waist taper,
 * sculpted hood aero channels, and tucked rocker skirts.
 */
function createSculptedChassisGeometry(
  chassis: ChassisId,
  len: number,
  wid: number,
  hgt: number
): { geometry: THREE.BufferGeometry; metrics: ChassisProfileMetrics } {
  const metrics = getChassisMetrics(chassis, hgt);
  const { noseDip, deckH, tailH } = metrics;
  const halfL = len / 2;
  const halfW = wid / 2;

  const nz = 64;
  const nc = 44;
  const ringStride = nc + 1;

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= nz; i++) {
    const t = i / nz; // 0 = rear (-halfL), 1 = front (+halfL)
    const z = -halfL + t * len;

    // Longitudinal top & bottom silhouette envelope
    let topY: number;
    if (t > 0.74) {
      const k = (t - 0.74) / 0.26;
      const hoodCrown = chassis === 'gt' ? 0.045 : 0.025;
      topY =
        THREE.MathUtils.lerp(deckH, noseDip, Math.pow(k, 1.35)) +
        Math.sin(k * Math.PI) * hoodCrown;
    } else if (t > 0.28) {
      const k = (t - 0.28) / 0.46;
      const shoulder = chassis === 'interceptor' ? (1 - k) * 0.05 : 0;
      topY = THREE.MathUtils.lerp(tailH * 0.96, deckH, k) + shoulder;
    } else {
      const k = t / 0.28;
      topY = THREE.MathUtils.lerp(tailH * 0.92, tailH * 0.96, k) + Math.sin(k * Math.PI) * 0.04;
    }

    // Bottom undertray height (diffuser upsweep at rear, splitter bevel at front)
    const diffuserLift = t < 0.14 ? (1 - t / 0.14) * 0.11 : 0;
    const noseLipLift = t > 0.92 ? ((t - 0.92) / 0.08) * 0.05 : 0;
    const botY = 0.21 + diffuserLift + noseLipLift;

    // Longitudinal planform width: flared front/rear haunches, pinched waist, curved nose
    const rearHaunch = Math.exp(-Math.pow((t - 0.19) / 0.11, 2)) * (chassis === 'gt' ? 0.07 : 0.055);
    const frontHaunch = Math.exp(-Math.pow((t - 0.81) / 0.11, 2)) * 0.05;
    const waistPinch = -Math.exp(-Math.pow((t - 0.5) / 0.16, 2)) * 0.055;
    const noseRound = t > 0.85 ? 1 - Math.pow((t - 0.85) / 0.15, 2.2) * 0.22 : 1;
    const tailRound = t < 0.08 ? 1 - Math.pow((0.08 - t) / 0.08, 2) * 0.08 : 1;
    const wScale = (0.94 + rearHaunch + frontHaunch + waistPinch) * noseRound * tailRound;

    // Taper cap rings smoothly at very ends
    const endCapScale =
      i === 0 || i === nz ? 0.02 : i === 1 || i === nz - 1 ? 0.82 : 1.0;

    const midY = (topY + botY) * 0.5;
    const halfH = (topY - botY) * 0.5;

    for (let j = 0; j <= nc; j++) {
      const theta = (j / nc) * Math.PI * 2;
      const sx = Math.sin(theta); // -1 left .. +1 right
      const cy = -Math.cos(theta); // -1 bottom .. +1 top

      // Superellipse shaping for crisp automotive flanks & crowned deck
      const absX = Math.abs(sx);
      const absY = Math.abs(cy);
      const pX = cy > 0 ? 0.72 : 0.85;
      const pY = 0.74;
      let xNorm = Math.sign(sx) * Math.pow(absX, pX);
      let yNorm = Math.sign(cy) * Math.pow(absY, pY);

      // Lower rocker undercut + beltline shoulder crease
      if (cy < -0.2) {
        xNorm *= 1 - smoothstep(-0.2, -0.95, cy) * 0.13;
      }
      const beltCrease = Math.exp(-Math.pow((cy - 0.34) / 0.18, 2)) * 0.045;
      xNorm *= 1 + beltCrease;

      // Sculpted hood aero channels & fender crown crests on upper surface
      if (cy > 0.35 && t > 0.58) {
        const crownMask = smoothstep(0.35, 0.85, cy) * smoothstep(0.58, 0.76, t);
        const fenderCrest = Math.exp(-Math.pow((absX - 0.72) / 0.22, 2)) * 0.095;
        const centerScoop =
          chassis === 'interceptor'
            ? -Math.exp(-Math.pow(absX / 0.3, 2)) * 0.08
            : Math.exp(-Math.pow(absX / 0.24, 2)) * 0.045;
        yNorm += crownMask * (fenderCrest + centerScoop);
      }

      // Rear haunch muscle over rear quarter panels
      if (cy > 0.2 && t < 0.38) {
        const rearCrest =
          smoothstep(0.2, 0.8, cy) *
          Math.exp(-Math.pow((absX - 0.76) / 0.22, 2)) *
          smoothstep(0.38, 0.2, t) *
          0.11;
        yNorm += rearCrest;
      }

      const px = xNorm * halfW * 0.94 * wScale * endCapScale;
      const py = midY + yNorm * halfH * endCapScale;
      const pz = i === 0 ? z - 0.03 : i === nz ? z + 0.05 : z;

      positions.push(px, py, pz);
      uvs.push(0.5 + (px / wid) * 0.48, t);
    }
  }

  for (let i = 0; i < nz; i++) {
    for (let j = 0; j < nc; j++) {
      const a = i * ringStride + j;
      const b = (i + 1) * ringStride + j;
      const c = i * ringStride + (j + 1);
      const d = (i + 1) * ringStride + (j + 1);
      indices.push(a, c, b, c, d, b);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometry.computeTangents();
  return { geometry, metrics };
}

/**
 * High-poly wrap-around teardrop glass canopy (36 x 32 smooth segments) with
 * raked panoramic windshield and tumblehome side windows.
 */
function createSculptedCanopyGeometry(
  chassis: ChassisId,
  cabinLen: number,
  cabinWidth: number,
  deckH: number,
  hgt: number
): THREE.BufferGeometry {
  const nz = 36;
  const nc = 32;
  const ringStride = nc + 1;
  const halfLen = cabinLen * 0.56;
  const halfW = cabinWidth * 0.53;

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= nz; i++) {
    const t = i / nz; // 0 = rear fastback base, 1 = front cowl base
    const z = -halfLen + t * (halfLen * 2);

    // Teardrop crown height profile
    const peakPos = chassis === 'gt' ? 0.42 : 0.48;
    const dFront = t > peakPos ? (t - peakPos) / (1 - peakPos) : (peakPos - t) / peakPos;
    const arcProfile = Math.sqrt(Math.max(0, 1 - Math.pow(dFront, chassis === 'coupe' ? 1.85 : 1.65)));
    const topY = deckH - 0.03 + (hgt - deckH + 0.085) * arcProfile;
    const botY = deckH - 0.05;

    // Teardrop planform: wider at A-pillar, tapering cleanly toward fastback tail
    const planW =
      t < 0.55
        ? 0.62 + 0.38 * smoothstep(0.0, 0.55, t)
        : 1.0 - 0.24 * Math.pow((t - 0.55) / 0.45, 1.5);
    const endCapScale = i === 0 || i === nz ? 0.03 : 1.0;

    const midY = (topY + botY) * 0.5;
    const halfH = Math.max(0.015, (topY - botY) * 0.5);

    for (let j = 0; j <= nc; j++) {
      const theta = (j / nc) * Math.PI * 2;
      const sx = Math.sin(theta);
      const cy = -Math.cos(theta);

      // Tumblehome inward slope on upper glass greenhouse
      const tumblehome = cy > 0 ? 1 - smoothstep(0, 1, cy) * 0.16 : 1;
      const xNorm = Math.sign(sx) * Math.pow(Math.abs(sx), 0.78) * tumblehome;
      const yNorm = Math.sign(cy) * Math.pow(Math.abs(cy), 0.76);

      const px = xNorm * halfW * planW * endCapScale;
      const py = midY + yNorm * halfH * endCapScale;
      positions.push(px, py, z);
      uvs.push(0.5 + px / cabinWidth, t);
    }
  }

  for (let i = 0; i < nz; i++) {
    for (let j = 0; j < nc; j++) {
      const a = i * ringStride + j;
      const b = (i + 1) * ringStride + j;
      const c = i * ringStride + (j + 1);
      const d = (i + 1) * ringStride + (j + 1);
      indices.push(a, c, b, c, d, b);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Compound-curved painted roof panel with subtle aero double-bubble contour.
 */
function createSculptedRoofShellGeometry(
  roofLen: number,
  roofWid: number
): THREE.BufferGeometry {
  const nx = 22;
  const nz = 24;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let iz = 0; iz <= nz; iz++) {
    const vz = iz / nz; // 0 = rear, 1 = front
    const z = (vz - 0.5) * roofLen;
    const wProfile = 0.88 + Math.sin(vz * Math.PI) * 0.12 - (1 - vz) * 0.08;
    const zArch = Math.sin(vz * Math.PI) * 0.042;

    for (let ix = 0; ix <= nx; ix++) {
      const ux = ix / nx; // 0..1 across width
      const xCentered = ux - 0.5;
      const x = xCentered * roofWid * wProfile;
      // Subtle double-bubble aero crown
      const doubleBubble =
        Math.sin(Math.abs(xCentered) * Math.PI * 2) * 0.008 -
        Math.pow(xCentered * 2, 2) * 0.028;
      const y = zArch + doubleBubble;

      positions.push(x, y, z);
      uvs.push(0.5 + xCentered * 0.42, 0.35 + vz * 0.3);
    }
  }

  const stride = nx + 1;
  for (let iz = 0; iz < nz; iz++) {
    for (let ix = 0; ix < nx; ix++) {
      const a = iz * stride + ix;
      const b = (iz + 1) * stride + ix;
      const c = iz * stride + (ix + 1);
      const d = (iz + 1) * stride + (ix + 1);
      // Viewed from +Y: +X is right, +Z is front -> (a, b, c) points +Y
      indices.push(a, b, c, c, b, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function createFenderArchGeometry(outerR: number, innerR: number, width: number): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  const segs = 36;
  const startA = -0.16;
  const endA = Math.PI + 0.16;
  for (let i = 0; i <= segs; i++) {
    const a = startA + (i / segs) * (endA - startA);
    const x = Math.cos(a) * outerR;
    const y = Math.sin(a) * outerR;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  for (let i = segs; i >= 0; i--) {
    const a = startA + (i / segs) * (endA - startA);
    shape.lineTo(Math.cos(a) * innerR, Math.sin(a) * innerR);
  }
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: width,
    bevelEnabled: true,
    bevelThickness: 0.032,
    bevelSize: 0.026,
    bevelSegments: 4,
    curveSegments: 32,
  });
  geo.translate(0, 0, -width / 2);
  geo.rotateY(Math.PI / 2);
  return geo;
}

function createTaperedSplitterGeo(width: number, depth: number, thickness: number): THREE.ExtrudeGeometry {
  const s = new THREE.Shape();
  const hw = width / 2;
  s.moveTo(-hw * 0.92, 0);
  s.lineTo(hw * 0.92, 0);
  s.lineTo(hw, depth * 0.45);
  s.quadraticCurveTo(hw * 0.72, depth, 0, depth);
  s.quadraticCurveTo(-hw * 0.72, depth, -hw, depth * 0.45);
  s.closePath();

  const geo = new THREE.ExtrudeGeometry(s, {
    depth: thickness,
    bevelEnabled: true,
    bevelThickness: 0.018,
    bevelSize: 0.02,
    bevelSegments: 3,
    curveSegments: 24,
  });
  geo.rotateX(Math.PI / 2);
  safeComputeTangents(geo);
  return geo;
}

function createAirfoilBladeGeo(width: number, chord: number): THREE.ExtrudeGeometry {
  const foil = new THREE.Shape();
  const halfC = chord / 2;
  foil.moveTo(-halfC, 0.022);
  foil.quadraticCurveTo(0, -0.022, halfC, 0.0);
  foil.quadraticCurveTo(halfC + 0.03, 0.028, halfC * 0.4, 0.038);
  foil.quadraticCurveTo(-halfC * 0.2, 0.044, -halfC, 0.026);
  foil.closePath();

  const geo = new THREE.ExtrudeGeometry(foil, {
    depth: width,
    bevelEnabled: true,
    bevelThickness: 0.014,
    bevelSize: 0.014,
    bevelSegments: 4,
    curveSegments: 28,
  });
  geo.translate(0, 0, -width / 2);
  geo.rotateY(-Math.PI / 2);
  safeComputeTangents(geo);
  return geo;
}

function createSwanNeckPylonGeo(height: number): THREE.ExtrudeGeometry {
  const s = new THREE.Shape();
  s.moveTo(-0.08, 0);
  s.lineTo(0.11, 0);
  s.quadraticCurveTo(0.14, height * 0.55, 0.02, height + 0.04);
  s.quadraticCurveTo(-0.05, height + 0.08, -0.14, height + 0.02);
  s.lineTo(-0.1, height - 0.02);
  s.quadraticCurveTo(0.01, height * 0.5, -0.08, 0);
  s.closePath();

  const geo = new THREE.ExtrudeGeometry(s, {
    depth: 0.038,
    bevelEnabled: true,
    bevelThickness: 0.01,
    bevelSize: 0.01,
    bevelSegments: 3,
    curveSegments: 24,
  });
  geo.translate(0, 0, -0.019);
  geo.rotateY(-Math.PI / 2);
  safeComputeTangents(geo);
  return geo;
}

function createWheelBarrelLathe(tireRadius: number, tireWidth: number): THREE.LatheGeometry {
  const hw = tireWidth / 2;
  const rOuter = tireRadius * 0.67;
  const rBarrel = tireRadius * 0.57;
  const rHub = tireRadius * 0.24;
  const pts = [
    new THREE.Vector2(rHub * 0.5, -hw + 0.02),
    new THREE.Vector2(rBarrel, -hw + 0.01),
    new THREE.Vector2(rOuter, -hw + 0.02),
    new THREE.Vector2(rOuter, hw - 0.025),
    new THREE.Vector2(rOuter + 0.008, hw - 0.008),
    new THREE.Vector2(rOuter - 0.014, hw + 0.014),
    new THREE.Vector2(rOuter - 0.032, hw - 0.01),
    new THREE.Vector2(rBarrel + 0.015, hw - 0.065),
    new THREE.Vector2(rHub, hw - 0.085),
    new THREE.Vector2(rHub, hw - 0.02),
    new THREE.Vector2(0.02, hw - 0.015),
  ];
  return new THREE.LatheGeometry(pts, 64);
}

function createTireLathe(tireRadius: number, tireWidth: number): THREE.LatheGeometry {
  const hw = tireWidth / 2;
  const rInner = tireRadius * 0.65;
  const rBead = tireRadius * 0.72;
  const rSidewall = tireRadius * 0.86;
  const rShoulder = tireRadius * 0.965;
  const rTread = tireRadius;
  const pts = [
    new THREE.Vector2(rInner, -hw + 0.018),
    new THREE.Vector2(rBead, -hw + 0.004),
    new THREE.Vector2(rSidewall, -hw - 0.008),
    new THREE.Vector2(rShoulder, -hw * 0.94),
    new THREE.Vector2(rTread, -hw * 0.72),
    new THREE.Vector2(rTread + 0.004, 0),
    new THREE.Vector2(rTread, hw * 0.72),
    new THREE.Vector2(rShoulder, hw * 0.94),
    new THREE.Vector2(rSidewall, hw + 0.008),
    new THREE.Vector2(rBead, hw - 0.004),
    new THREE.Vector2(rInner, hw - 0.018),
  ];
  const geo = new THREE.LatheGeometry(pts, 64);
  geo.computeTangents();
  return geo;
}

/**
 * Merged 10-spoke Y-split forged racing wheel face + machined center flange & lip.
 */
function createForgedWheelFaceGeo(tireRadius: number, outwardOffset: number): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const pushNonIndexed = (geo: THREE.BufferGeometry) => {
    const clean = geo.index ? geo.toNonIndexed() : geo.clone();
    geo.dispose();
    parts.push(clean);
  };

  // Outer forged lip ring
  const lip = new THREE.TorusGeometry(tireRadius * 0.635, 0.014, 12, 56);
  lip.rotateY(Math.PI / 2);
  lip.translate(outwardOffset, 0, 0);
  pushNonIndexed(lip);

  // Inner hub mounting flange
  const flange = new THREE.CylinderGeometry(tireRadius * 0.25, tireRadius * 0.26, 0.036, 36);
  flange.rotateZ(Math.PI / 2);
  flange.translate(outwardOffset - 0.018, 0, 0);
  pushNonIndexed(flange);

  // 5 machined lug bolts + 5 Y-split twin-spoke pairs (10 spokes total)
  const armShape = new THREE.Shape();
  armShape.moveTo(-0.015, tireRadius * 0.19);
  armShape.lineTo(0.015, tireRadius * 0.19);
  armShape.lineTo(0.01, tireRadius * 0.625);
  armShape.lineTo(-0.01, tireRadius * 0.625);
  armShape.closePath();

  const armBase = new THREE.ExtrudeGeometry(armShape, {
    depth: 0.032,
    bevelEnabled: true,
    bevelThickness: 0.006,
    bevelSize: 0.005,
    bevelSegments: 2,
  });
  armBase.translate(0, 0, -0.016);
  armBase.rotateY(Math.PI / 2);

  const lugBase = new THREE.CylinderGeometry(0.013, 0.013, 0.028, 6);
  lugBase.rotateZ(Math.PI / 2);

  for (let s = 0; s < 5; s++) {
    const baseAngle = (s / 5) * Math.PI * 2;
    const lug = lugBase.clone();
    lug.translate(
      outwardOffset,
      Math.cos(baseAngle) * tireRadius * 0.18,
      Math.sin(baseAngle) * tireRadius * 0.18
    );
    pushNonIndexed(lug);

    for (const split of [-0.14, 0.14]) {
      const g = armBase.clone();
      g.rotateX(baseAngle + split);
      g.translate(outwardOffset - 0.008, 0, 0);
      parts.push(g);
    }
  }
  armBase.dispose();
  lugBase.dispose();

  const merged = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  return merged;
}

function createDrilledRotorLathe(tireRadius: number): THREE.LatheGeometry {
  const rHat = tireRadius * 0.26;
  const rInner = tireRadius * 0.34;
  const rOuter = tireRadius * 0.53;
  const pts = [
    new THREE.Vector2(rHat * 0.65, -0.016),
    new THREE.Vector2(rOuter - 0.006, -0.016),
    new THREE.Vector2(rOuter, -0.012),
    new THREE.Vector2(rOuter, 0.012),
    new THREE.Vector2(rOuter - 0.006, 0.016),
    new THREE.Vector2(rInner, 0.016),
    new THREE.Vector2(rInner, 0.026),
    new THREE.Vector2(rHat, 0.026),
    new THREE.Vector2(rHat * 0.65, 0.012),
  ];
  const geo = new THREE.LatheGeometry(pts, 48);
  geo.computeTangents();
  return geo;
}

function createExhaustTipLathe(): THREE.LatheGeometry {
  const pts = [
    new THREE.Vector2(0.064, -0.12),
    new THREE.Vector2(0.098, -0.12),
    new THREE.Vector2(0.092, 0.115),
    new THREE.Vector2(0.082, 0.125),
    new THREE.Vector2(0.072, 0.118),
    new THREE.Vector2(0.066, 0.03),
  ];
  return new THREE.LatheGeometry(pts, 40);
}

export function buildCarMesh(config: CarConfig): CarMeshRig {
  const preset = CHASSIS_PRESETS[config.chassis] || CHASSIS_PRESETS.coupe;
  const rimSpec =
    RIM_FINISHES.find((r) => r.id === config.rimFinish) || RIM_FINISHES[0];

  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const disposables: Array<{ dispose: () => void }> = [];

  // Procedural PBR Textures
  const liveryTex = createLiveryTexture(config);
  const carbonMaps = createCarbonPbrMaps();
  const tireMaps = createTirePbrMaps();
  const rotorMaps = createBrakeRotorPbrMaps();
  const grilleTex = createGrilleTexture();
  const headlightEmissive = createHeadlightEmissiveMap();
  const taillightEmissive = createTaillightEmissiveMap();
  disposables.push(
    liveryTex,
    carbonMaps.map,
    carbonMaps.normalMap,
    carbonMaps.roughnessMap,
    tireMaps.normalMap,
    tireMaps.roughnessMap,
    rotorMaps.map,
    rotorMaps.normalMap,
    rotorMaps.roughnessMap,
    grilleTex,
    headlightEmissive,
    taillightEmissive
  );

  // Custom Clearcoat Metallic/Pearl Flake PBR Shader Material
  const paintMat = createClearcoatFlakeMaterial({
    map: liveryTex,
    paintColor: config.paintColor,
    accentColor: config.accentColor,
    paintFinish: config.paintFinish,
    flakeIntensity: config.flakeIntensity,
  });

  const carbonMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    map: carbonMaps.map,
    normalMap: carbonMaps.normalMap,
    normalScale: new THREE.Vector2(0.7, 0.7),
    roughnessMap: carbonMaps.roughnessMap,
    roughness: 1.0,
    metalness: 0.24,
    clearcoat: 0.75,
    clearcoatRoughness: 0.15,
  });

  const trimDarkMat = new THREE.MeshStandardMaterial({
    color: 0x0d1017,
    roughness: 0.72,
    metalness: 0.12,
  });

  const grilleMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: grilleTex,
    roughness: 0.58,
    metalness: 0.45,
  });

  const accentMat = new THREE.MeshPhysicalMaterial({
    color: config.accentColor,
    roughness: 0.2,
    metalness: 0.72,
    clearcoat: 0.9,
    clearcoatRoughness: 0.08,
  });

  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x08101c,
    roughness: 0.04,
    metalness: 0.1,
    clearcoat: 1.0,
    clearcoatRoughness: 0.03,
    ior: 1.52,
    reflectivity: 0.96,
    envMapIntensity: 1.45,
    transparent: true,
    opacity: 0.84,
  });

  const tireMat = new THREE.MeshStandardMaterial({
    color: 0x161922,
    normalMap: tireMaps.normalMap,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughnessMap: tireMaps.roughnessMap,
    roughness: 1.0,
    metalness: 0.04,
  });

  const isCarbonRim = config.rimFinish === 'carbon';
  const rimMat = new THREE.MeshPhysicalMaterial({
    color: rimSpec.hex,
    roughness: isCarbonRim ? 0.34 : 0.17,
    metalness: isCarbonRim ? 0.45 : 0.94,
    anisotropy: isCarbonRim ? 0.25 : 0.78,
    clearcoat: isCarbonRim ? 0.5 : 0.2,
    clearcoatRoughness: 0.12,
  });

  const rotorMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    map: rotorMaps.map,
    normalMap: rotorMaps.normalMap,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughnessMap: rotorMaps.roughnessMap,
    roughness: 1.0,
    metalness: 0.9,
    anisotropy: 0.82,
  });

  const headlightMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    emissive: 0xe0f2fe,
    emissiveMap: headlightEmissive,
    emissiveIntensity: 2.0,
    roughness: 0.15,
  });

  const brakeLightsMat = new THREE.MeshStandardMaterial({
    color: 0xef4444,
    emissive: 0xff2e2e,
    emissiveMap: taillightEmissive,
    emissiveIntensity: 1.3,
    roughness: 0.22,
  });

  const exhaustMat = new THREE.MeshPhysicalMaterial({
    color: 0xb0bec5,
    roughness: 0.15,
    metalness: 0.96,
    anisotropy: 0.7,
    clearcoat: 0.35,
    clearcoatRoughness: 0.1,
  });

  const flameOuterMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.82,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  const flameCoreMat = new THREE.MeshBasicMaterial({
    color: 0xe0f2fe,
    transparent: true,
    opacity: 0.95,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  disposables.push(
    paintMat,
    carbonMat,
    trimDarkMat,
    grilleMat,
    accentMat,
    glassMat,
    tireMat,
    rimMat,
    rotorMat,
    headlightMat,
    brakeLightsMat,
    exhaustMat,
    flameOuterMat,
    flameCoreMat
  );

  // Dimensions scaled by chassis preset
  const len = preset.length;
  const wid = preset.width;
  const hgt = preset.height;
  const halfW = wid / 2;
  const halfL = len / 2;

  // 1. Grounded Contact Shadow
  const shadowTex = createContactShadowTexture();
  const shadowGeo = new THREE.PlaneGeometry(wid * 1.4, len * 1.24);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: shadowTex,
    transparent: true,
    depthWrite: false,
    opacity: 0.74,
  });
  const shadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
  shadowMesh.position.y = 0.024;
  root.add(shadowMesh);
  disposables.push(shadowTex, shadowGeo, shadowMat);

  // 1b. Optional Diamond Underglow Halo
  const ugSpec = UNDERGLOW_OPTIONS.find((u) => u.id === config.underglow);
  if (ugSpec && ugSpec.id !== 'none') {
    const ugCanvas = document.createElement('canvas');
    ugCanvas.width = 128;
    ugCanvas.height = 128;
    const ugCtx = ugCanvas.getContext('2d')!;
    const ugGrad = ugCtx.createRadialGradient(64, 64, 14, 64, 64, 60);
    ugGrad.addColorStop(0, ugSpec.hex);
    ugGrad.addColorStop(0.55, `${ugSpec.hex}88`);
    ugGrad.addColorStop(1, 'rgba(0,0,0,0)');
    ugCtx.fillStyle = ugGrad;
    ugCtx.fillRect(0, 0, 128, 128);
    const ugTex = new THREE.CanvasTexture(ugCanvas);
    ugTex.colorSpace = THREE.SRGBColorSpace;
    const ugGeo = new THREE.PlaneGeometry(wid * 1.5, len * 1.3);
    ugGeo.rotateX(-Math.PI / 2);
    const ugMat = new THREE.MeshBasicMaterial({
      map: ugTex,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      opacity: 0.78,
    });
    const ugMesh = new THREE.Mesh(ugGeo, ugMat);
    ugMesh.position.y = 0.032;
    root.add(ugMesh);
    disposables.push(ugTex, ugGeo, ugMat);
  }

  // 2. High-Poly Sculpted Lower Main Body Shell (Lofted Compound Curvature)
  const { geometry: bodyGeo, metrics } = createSculptedChassisGeometry(
    config.chassis,
    len,
    wid,
    hgt
  );
  const { noseDip, deckH, tailH } = metrics;
  const bodyMesh = new THREE.Mesh(bodyGeo, paintMat);
  bodyMesh.castShadow = true;
  bodyMesh.receiveShadow = true;
  bodyGroup.add(bodyMesh);
  disposables.push(bodyGeo);

  // 2b. High-Poly Sculpted Wheel-Arch Fender Flares (4 corners)
  const wheelZFront = halfL * 0.62;
  const wheelZRear = -halfL * 0.62;
  const tireRadius = 0.37;
  const fenderArchGeo = createFenderArchGeometry(
    tireRadius + 0.145,
    tireRadius + 0.04,
    0.16
  );
  disposables.push(fenderArchGeo);

  const fenderCorners: Array<[number, number]> = [
    [-halfW + 0.04, wheelZFront],
    [halfW - 0.04, wheelZFront],
    [-halfW + 0.03, wheelZRear],
    [halfW - 0.03, wheelZRear],
  ];
  for (const [fx, fz] of fenderCorners) {
    const flare = new THREE.Mesh(fenderArchGeo, paintMat);
    flare.position.set(fx, tireRadius, fz);
    flare.castShadow = true;
    bodyGroup.add(flare);
  }

  // 2c. Recessed Beveled Front Nose Intake Grille
  const grilleShape = new THREE.Shape();
  const gw = wid * 0.56;
  grilleShape.moveTo(-gw * 0.48, 0);
  grilleShape.lineTo(gw * 0.48, 0);
  grilleShape.quadraticCurveTo(gw * 0.44, 0.14, gw * 0.36, 0.17);
  grilleShape.lineTo(-gw * 0.36, 0.17);
  grilleShape.quadraticCurveTo(-gw * 0.44, 0.14, -gw * 0.48, 0);
  grilleShape.closePath();
  const grilleGeo = new THREE.ExtrudeGeometry(grilleShape, {
    depth: 0.08,
    bevelEnabled: true,
    bevelThickness: 0.018,
    bevelSize: 0.016,
    bevelSegments: 3,
    curveSegments: 16,
  });
  const grilleMesh = new THREE.Mesh(grilleGeo, grilleMat);
  grilleMesh.position.set(0, 0.24, halfL - 0.04);
  bodyGroup.add(grilleMesh);
  disposables.push(grilleGeo);

  // 3. High-Poly Teardrop Glass Canopy, Double-Bubble Roof & Aero Shark-Fin Antenna
  const cabinLen = config.chassis === 'gt' ? len * 0.49 : len * 0.44;
  const cabinWidth = wid * 0.67;
  const cabinGeo = createSculptedCanopyGeometry(
    config.chassis,
    cabinLen,
    cabinWidth,
    deckH,
    hgt
  );
  const cabinMesh = new THREE.Mesh(cabinGeo, glassMat);
  cabinMesh.position.z = -0.15;
  cabinMesh.castShadow = true;
  bodyGroup.add(cabinMesh);
  disposables.push(cabinGeo);

  const roofLen = cabinLen * 0.54;
  const roofGeo = createSculptedRoofShellGeometry(roofLen, cabinWidth * 0.8);
  const roofMesh = new THREE.Mesh(roofGeo, paintMat);
  roofMesh.position.set(0, hgt + 0.025, -0.25);
  roofMesh.castShadow = true;
  bodyGroup.add(roofMesh);
  disposables.push(roofGeo);

  // Roof aero shark-fin antenna
  const finAntShape = new THREE.Shape();
  finAntShape.moveTo(-0.08, 0);
  finAntShape.lineTo(0.08, 0);
  finAntShape.quadraticCurveTo(0.01, 0.06, -0.09, 0.075);
  finAntShape.lineTo(-0.08, 0);
  const finAntGeo = new THREE.ExtrudeGeometry(finAntShape, {
    depth: 0.016,
    bevelEnabled: true,
    bevelThickness: 0.005,
    bevelSize: 0.005,
    bevelSegments: 2,
  });
  finAntGeo.translate(0, 0, -0.008);
  finAntGeo.rotateY(-Math.PI / 2);
  const finAntMesh = new THREE.Mesh(finAntGeo, carbonMat);
  finAntMesh.position.set(0, hgt + 0.055, -0.45);
  bodyGroup.add(finAntMesh);
  disposables.push(finAntGeo);

  // Sculpted Aerodynamic Wing Mirrors (Left & Right)
  const mirrorShape = new THREE.Shape();
  mirrorShape.moveTo(0, 0);
  mirrorShape.lineTo(0.16, 0.01);
  mirrorShape.quadraticCurveTo(0.21, 0.06, 0.12, 0.078);
  mirrorShape.lineTo(-0.02, 0.05);
  mirrorShape.closePath();
  const mirrorGeo = new THREE.ExtrudeGeometry(mirrorShape, {
    depth: 0.09,
    bevelEnabled: true,
    bevelThickness: 0.018,
    bevelSize: 0.016,
    bevelSegments: 3,
    curveSegments: 16,
  });
  mirrorGeo.translate(0, 0, -0.045);
  const stalkGeo = new THREE.CylinderGeometry(0.016, 0.024, 0.14, 16);
  disposables.push(mirrorGeo, stalkGeo);

  for (const side of [-1, 1]) {
    const mirrorPod = new THREE.Group();
    mirrorPod.position.set(side * (cabinWidth * 0.56 + 0.06), deckH + 0.055, 0.28);

    const stalk = new THREE.Mesh(stalkGeo, carbonMat);
    stalk.rotation.z = side * -0.55;
    stalk.position.set(-side * 0.04, -0.03, 0);
    mirrorPod.add(stalk);

    const cap = new THREE.Mesh(mirrorGeo, paintMat);
    cap.rotation.y = Math.PI / 2;
    cap.position.set(side * 0.04, 0.01, -0.04);
    mirrorPod.add(cap);
    bodyGroup.add(mirrorPod);
  }

  // 4. Tapered Carbon Front Splitter, Side Skirts & Aero Canards
  const aeroLv = config.upgrades.aero;
  const splitterDepth = 0.28 + (aeroLv - 1) * 0.07;
  const splitterGeo = createTaperedSplitterGeo(
    wid + 0.08 + (aeroLv - 1) * 0.03,
    splitterDepth,
    0.055
  );
  const splitter = new THREE.Mesh(splitterGeo, carbonMat);
  splitter.position.set(0, 0.22, halfL - 0.06);
  splitter.castShadow = true;
  bodyGroup.add(splitter);
  disposables.push(splitterGeo);

  if (aeroLv >= 3) {
    const canardShape = new THREE.Shape();
    canardShape.moveTo(0, 0);
    canardShape.lineTo(0.26, -0.04);
    canardShape.quadraticCurveTo(0.23, 0.03, 0.18, 0.055);
    canardShape.closePath();
    const canardGeo = new THREE.ExtrudeGeometry(canardShape, {
      depth: 0.14,
      bevelEnabled: true,
      bevelThickness: 0.009,
      bevelSize: 0.009,
      bevelSegments: 2,
      curveSegments: 12,
    });
    safeComputeTangents(canardGeo);
    disposables.push(canardGeo);
    for (const side of [-1, 1]) {
      const canard = new THREE.Mesh(canardGeo, carbonMat);
      canard.position.set(side * (halfW - 0.01), 0.34, halfL - 0.28);
      canard.rotation.y = side * (Math.PI / 2 - 0.18);
      canard.rotation.x = 0.2;
      bodyGroup.add(canard);
    }
  }

  // Tapered Side Skirts with Rear Bargeboard Winglets
  const skirtShape = new THREE.Shape();
  const skirtLen = len * 0.54;
  skirtShape.moveTo(-skirtLen / 2, 0);
  skirtShape.lineTo(skirtLen / 2, 0);
  skirtShape.lineTo(skirtLen / 2, 0.06);
  skirtShape.quadraticCurveTo(0, 0.065, -skirtLen * 0.34, 0.06);
  skirtShape.lineTo(-skirtLen / 2, 0.14);
  skirtShape.closePath();
  const skirtGeo = new THREE.ExtrudeGeometry(skirtShape, {
    depth: 0.11,
    bevelEnabled: true,
    bevelThickness: 0.014,
    bevelSize: 0.014,
    bevelSegments: 3,
    curveSegments: 16,
  });
  skirtGeo.translate(0, 0, -0.055);
  skirtGeo.rotateY(-Math.PI / 2);
  safeComputeTangents(skirtGeo);
  disposables.push(skirtGeo);

  for (const side of [-1, 1]) {
    const skirt = new THREE.Mesh(skirtGeo, carbonMat);
    skirt.position.set(side * (halfW + 0.01), 0.18, 0);
    bodyGroup.add(skirt);
  }

  // Sculpted Side Intake Scoops on GT & Interceptor
  if (config.chassis === 'gt' || config.chassis === 'interceptor') {
    const ventShape = new THREE.Shape();
    ventShape.moveTo(-0.28, -0.09);
    ventShape.lineTo(0.28, -0.07);
    ventShape.quadraticCurveTo(0.24, 0.1, -0.26, 0.11);
    ventShape.closePath();
    const ventGeo = new THREE.ExtrudeGeometry(ventShape, {
      depth: 0.09,
      bevelEnabled: true,
      bevelThickness: 0.016,
      bevelSize: 0.016,
      bevelSegments: 3,
    });
    ventGeo.translate(0, 0, -0.045);
    ventGeo.rotateY(-Math.PI / 2);
    disposables.push(ventGeo);
    for (const side of [-1, 1]) {
      const vent = new THREE.Mesh(ventGeo, trimDarkMat);
      vent.position.set(side * (halfW - 0.06), deckH * 0.68, -0.18);
      vent.rotation.y = side * 0.08;
      bodyGroup.add(vent);
    }
  }

  // Beveled Louvered Rear Engine Deck Slats on GT & Interceptor
  if (config.chassis !== 'coupe') {
    const louverGeo = createAirfoilBladeGeo(wid * 0.44, 0.11);
    disposables.push(louverGeo);
    for (let i = 0; i < 4; i++) {
      const slat = new THREE.Mesh(louverGeo, carbonMat);
      slat.position.set(0, deckH + 0.045 + i * 0.01, -halfL * 0.46 - i * 0.16);
      slat.rotation.x = 0.28;
      bodyGroup.add(slat);
    }
  }

  // 5. High-Poly Carbon Rear Diffuser with Sculpted Strakes & Swan-Neck GT Wing
  const diffShape = new THREE.Shape();
  diffShape.moveTo(-wid * 0.42, 0);
  diffShape.lineTo(wid * 0.42, 0);
  diffShape.lineTo(wid * 0.39, 0.24);
  diffShape.lineTo(-wid * 0.39, 0.24);
  diffShape.closePath();
  const diffuserBaseGeo = new THREE.ExtrudeGeometry(diffShape, {
    depth: 0.1,
    bevelEnabled: true,
    bevelThickness: 0.018,
    bevelSize: 0.016,
    bevelSegments: 3,
  });
  diffuserBaseGeo.rotateX(Math.PI / 2);
  safeComputeTangents(diffuserBaseGeo);
  const diffuserBase = new THREE.Mesh(diffuserBaseGeo, carbonMat);
  diffuserBase.position.set(0, 0.28, -halfL + 0.09);
  bodyGroup.add(diffuserBase);
  disposables.push(diffuserBaseGeo);

  const finShape = new THREE.Shape();
  finShape.moveTo(-0.14, 0);
  finShape.lineTo(0.14, 0.04);
  finShape.lineTo(0.14, 0.19);
  finShape.quadraticCurveTo(0, 0.18, -0.14, 0.13);
  finShape.closePath();
  const finGeo = new THREE.ExtrudeGeometry(finShape, {
    depth: 0.022,
    bevelEnabled: true,
    bevelThickness: 0.008,
    bevelSize: 0.008,
    bevelSegments: 2,
  });
  finGeo.translate(0, 0, -0.011);
  finGeo.rotateY(-Math.PI / 2);
  safeComputeTangents(finGeo);
  disposables.push(finGeo);
  for (const fx of [-wid * 0.28, -wid * 0.1, wid * 0.1, wid * 0.28]) {
    const fin = new THREE.Mesh(finGeo, carbonMat);
    fin.position.set(fx, 0.16, -halfL - 0.02);
    bodyGroup.add(fin);
  }

  if (aeroLv === 1) {
    const lipGeo = createAirfoilBladeGeo(wid * 0.78, 0.2);
    const lip = new THREE.Mesh(lipGeo, paintMat);
    lip.position.set(0, tailH + 0.055, -halfL + 0.12);
    lip.rotation.x = 0.26;
    bodyGroup.add(lip);
    disposables.push(lipGeo);
  } else {
    const wingW = wid * (0.88 + Math.min(4, aeroLv - 2) * 0.065);
    const wingH = tailH + 0.24 + Math.min(4, aeroLv - 2) * 0.05;
    const pylonGeo = createSwanNeckPylonGeo(wingH - tailH + 0.05);
    const leftPylon = new THREE.Mesh(pylonGeo, carbonMat);
    leftPylon.position.set(-wingW * 0.27, tailH - 0.02, -halfL + 0.2);
    const rightPylon = new THREE.Mesh(pylonGeo, carbonMat);
    rightPylon.position.set(wingW * 0.27, tailH - 0.02, -halfL + 0.2);

    const chord = 0.34 + (aeroLv >= 4 ? 0.08 : 0);
    const bladeGeo = createAirfoilBladeGeo(wingW, chord);
    const blade = new THREE.Mesh(bladeGeo, aeroLv >= 3 ? carbonMat : paintMat);
    blade.position.set(0, wingH, -halfL + 0.08);
    blade.rotation.x = 0.11;
    blade.castShadow = true;

    const endShape = new THREE.Shape();
    const eLen = chord + 0.12;
    const eH = 0.22 + (aeroLv >= 4 ? 0.09 : 0);
    endShape.moveTo(-eLen / 2, -eH * 0.45);
    endShape.lineTo(eLen / 2, -eH * 0.28);
    endShape.quadraticCurveTo(eLen * 0.48, eH * 0.35, eLen * 0.4, eH * 0.52);
    endShape.lineTo(-eLen / 2, eH * 0.44);
    endShape.closePath();
    const endplateGeo = new THREE.ExtrudeGeometry(endShape, {
      depth: 0.03,
      bevelEnabled: true,
      bevelThickness: 0.01,
      bevelSize: 0.01,
      bevelSegments: 3,
      curveSegments: 16,
    });
    endplateGeo.translate(0, 0, -0.015);
    endplateGeo.rotateY(-Math.PI / 2);

    const endL = new THREE.Mesh(endplateGeo, accentMat);
    endL.position.set(-wingW / 2 - 0.01, wingH, -halfL + 0.08);
    const endR = new THREE.Mesh(endplateGeo, accentMat);
    endR.position.set(wingW / 2 + 0.01, wingH, -halfL + 0.08);

    bodyGroup.add(leftPylon, rightPylon, blade, endL, endR);
    disposables.push(pylonGeo, bladeGeo, endplateGeo);

    if (aeroLv >= 5) {
      const upperGeo = createAirfoilBladeGeo(wingW * 0.96, 0.16);
      const upperFlap = new THREE.Mesh(upperGeo, paintMat);
      upperFlap.position.set(0, wingH + 0.08, -halfL - 0.02);
      upperFlap.rotation.x = 0.22;
      bodyGroup.add(upperFlap);
      disposables.push(upperGeo);
    }
  }

  // 6. Sculpted Engine Power-Dome & Turbo Roof Airbox Scoop
  const engineLv = config.upgrades.engine;
  const turboLv = config.upgrades.turbo;
  if (engineLv >= 2 || config.chassis === 'interceptor') {
    const cowlShape = new THREE.Shape();
    const cLen = len * 0.24;
    cowlShape.moveTo(-cLen * 0.5, 0);
    cowlShape.lineTo(cLen * 0.5, -0.01);
    cowlShape.quadraticCurveTo(cLen * 0.22, 0.082, -cLen * 0.3, 0.088);
    cowlShape.lineTo(-cLen * 0.5, 0.055);
    cowlShape.closePath();
    const bulgeGeo = new THREE.ExtrudeGeometry(cowlShape, {
      depth: wid * 0.34,
      bevelEnabled: true,
      bevelThickness: 0.024,
      bevelSize: 0.022,
      bevelSegments: 3,
      curveSegments: 18,
    });
    bulgeGeo.translate(0, 0, -(wid * 0.34) / 2);
    bulgeGeo.rotateY(-Math.PI / 2);
    const bulge = new THREE.Mesh(bulgeGeo, engineLv >= 4 ? carbonMat : paintMat);
    bulge.position.set(0, deckH - 0.01, halfL * 0.42);
    bodyGroup.add(bulge);
    disposables.push(bulgeGeo);
  }
  if (turboLv >= 3) {
    const scoopShape = new THREE.Shape();
    scoopShape.moveTo(-0.34, 0);
    scoopShape.lineTo(0.28, 0);
    scoopShape.lineTo(0.28, 0.13);
    scoopShape.quadraticCurveTo(0.05, 0.155, -0.34, 0.03);
    scoopShape.closePath();
    const scoopGeo = new THREE.ExtrudeGeometry(scoopShape, {
      depth: 0.34,
      bevelEnabled: true,
      bevelThickness: 0.024,
      bevelSize: 0.022,
      bevelSegments: 3,
      curveSegments: 18,
    });
    scoopGeo.translate(0, 0, -0.17);
    scoopGeo.rotateY(-Math.PI / 2);
    const scoop = new THREE.Mesh(scoopGeo, carbonMat);
    scoop.position.set(0, hgt + 0.055, -0.34);
    bodyGroup.add(scoop);

    const intakeHoleGeo = new THREE.CylinderGeometry(0.055, 0.055, 0.05, 18);
    intakeHoleGeo.rotateX(Math.PI / 2);
    const intakeHoleL = new THREE.Mesh(intakeHoleGeo, trimDarkMat);
    intakeHoleL.position.set(-0.075, hgt + 0.115, -0.05);
    const intakeHoleR = new THREE.Mesh(intakeHoleGeo, trimDarkMat);
    intakeHoleR.position.set(0.075, hgt + 0.115, -0.05);
    bodyGroup.add(intakeHoleL, intakeHoleR);
    disposables.push(scoopGeo, intakeHoleGeo);
  }

  // 7. Projector LED Headlight Clusters & Sculpted OLED Brake Bar + F1 Rain Light
  const drlShape = new THREE.Shape();
  drlShape.moveTo(0, 0);
  drlShape.lineTo(0.36, 0.02);
  drlShape.quadraticCurveTo(0.35, 0.08, 0.3, 0.095);
  drlShape.lineTo(-0.04, 0.05);
  drlShape.closePath();
  const headGeo = new THREE.ExtrudeGeometry(drlShape, {
    depth: 0.09,
    bevelEnabled: true,
    bevelThickness: 0.014,
    bevelSize: 0.012,
    bevelSegments: 3,
    curveSegments: 16,
  });
  headGeo.translate(0, 0, -0.045);

  const projectorPodGeo = new THREE.SphereGeometry(0.042, 20, 16);
  disposables.push(headGeo, projectorPodGeo);

  const headL = new THREE.Mesh(headGeo, headlightMat);
  headL.position.set(-halfW + 0.38, noseDip * 0.84, halfL - 0.15);
  headL.rotation.y = Math.PI - 0.25;
  const headR = new THREE.Mesh(headGeo, headlightMat);
  headR.position.set(halfW - 0.38, noseDip * 0.84, halfL - 0.15);
  headR.rotation.y = 0.25;
  const projL = new THREE.Mesh(projectorPodGeo, headlightMat);
  projL.position.set(-halfW + 0.44, noseDip * 0.88, halfL - 0.11);
  const projR = new THREE.Mesh(projectorPodGeo, headlightMat);
  projR.position.set(halfW - 0.44, noseDip * 0.88, halfL - 0.11);
  bodyGroup.add(headL, headR, projL, projR);

  // Curved beveled OLED rear taillight blade
  const tailShape = new THREE.Shape();
  const tw = wid * 0.39;
  tailShape.moveTo(-tw, -0.036);
  tailShape.lineTo(tw, -0.036);
  tailShape.quadraticCurveTo(tw * 0.88, 0.045, 0, 0.038);
  tailShape.quadraticCurveTo(-tw * 0.88, 0.045, -tw, -0.036);
  tailShape.closePath();
  const tailBarGeo = new THREE.ExtrudeGeometry(tailShape, {
    depth: 0.06,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.01,
    bevelSegments: 3,
    curveSegments: 20,
  });
  tailBarGeo.translate(0, 0, -0.03);
  const tailBar = new THREE.Mesh(tailBarGeo, brakeLightsMat);
  tailBar.position.set(0, tailH * 0.83, -halfL);
  bodyGroup.add(tailBar);
  disposables.push(tailBarGeo);

  // F1-style trapezoidal rain/brake light module
  const rainShape = new THREE.Shape();
  rainShape.moveTo(-0.045, -0.04);
  rainShape.lineTo(0.045, -0.04);
  rainShape.lineTo(0.06, 0.045);
  rainShape.lineTo(-0.06, 0.045);
  rainShape.closePath();
  const rainLightGeo = new THREE.ExtrudeGeometry(rainShape, {
    depth: 0.04,
    bevelEnabled: true,
    bevelThickness: 0.008,
    bevelSize: 0.008,
    bevelSegments: 2,
  });
  const rainLight = new THREE.Mesh(rainLightGeo, brakeLightsMat);
  rainLight.position.set(0, 0.25, -halfL - 0.11);
  bodyGroup.add(rainLight);
  disposables.push(rainLightGeo);

  // 8. High-Poly Lathe Titanium Quad/Dual Exhaust Tips + Two-Stage Nitro Plumes
  const pipeGeo = createExhaustTipLathe();
  pipeGeo.rotateX(-Math.PI / 2);
  const flameOuterGeo = new THREE.ConeGeometry(0.125, 0.92, 24);
  flameOuterGeo.rotateX(-Math.PI / 2);
  flameOuterGeo.translate(0, 0, -0.46);
  const flameCoreGeo = new THREE.ConeGeometry(0.062, 0.56, 20);
  flameCoreGeo.rotateX(-Math.PI / 2);
  flameCoreGeo.translate(0, 0, -0.28);
  disposables.push(pipeGeo, flameOuterGeo, flameCoreGeo);

  const nitroFlames: THREE.Mesh[] = [];
  for (const side of [-0.42, 0.42]) {
    const pipe = new THREE.Mesh(pipeGeo, exhaustMat);
    pipe.position.set(side, 0.27, -halfL - 0.03);
    bodyGroup.add(pipe);

    const flameOuter = new THREE.Mesh(flameOuterGeo, flameOuterMat);
    flameOuter.position.set(side, 0.27, -halfL - 0.12);
    flameOuter.visible = false;
    bodyGroup.add(flameOuter);
    nitroFlames.push(flameOuter);

    const flameCore = new THREE.Mesh(flameCoreGeo, flameCoreMat);
    flameCore.position.set(side, 0.27, -halfL - 0.11);
    flameCore.visible = false;
    bodyGroup.add(flameCore);
    nitroFlames.push(flameCore);
  }

  // 9. High-Poly 64-Segment Lathe Wheels, Forged 10-Spoke Faces & Drilled Brake Assemblies
  const tireWidth = 0.27 + (config.upgrades.tires - 1) * 0.02;
  const tireGeo = createTireLathe(tireRadius, tireWidth);
  tireGeo.rotateZ(Math.PI / 2);

  const rimGeo = createWheelBarrelLathe(tireRadius, tireWidth);
  const rimGeoLeft = rimGeo.clone();
  rimGeoLeft.rotateZ(Math.PI / 2);
  const rimGeoRight = rimGeo.clone();
  rimGeoRight.rotateZ(-Math.PI / 2);
  rimGeo.dispose();

  const spokeFaceGeoLeft = createForgedWheelFaceGeo(tireRadius, -tireWidth * 0.42);
  const spokeFaceGeoRight = createForgedWheelFaceGeo(tireRadius, tireWidth * 0.42);

  const centerNutGeo = new THREE.CylinderGeometry(0.048, 0.058, 0.052, 12);
  centerNutGeo.rotateZ(Math.PI / 2);

  const rotorGeo = createDrilledRotorLathe(tireRadius);
  rotorGeo.rotateZ(Math.PI / 2);

  // Curved 6-Piston Monoblock Brembo Brake Caliper
  const calShape = new THREE.Shape();
  calShape.absarc(0, 0, tireRadius * 0.56, -0.54, 0.54, false);
  calShape.absarc(0, 0, tireRadius * 0.36, 0.54, -0.54, true);
  calShape.closePath();
  const caliperGeo = new THREE.ExtrudeGeometry(calShape, {
    depth: 0.09,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.01,
    bevelSegments: 3,
    curveSegments: 32,
  });
  caliperGeo.translate(0, 0, -0.045);
  caliperGeo.rotateY(Math.PI / 2);

  disposables.push(
    tireGeo,
    rimGeoLeft,
    rimGeoRight,
    spokeFaceGeoLeft,
    spokeFaceGeoRight,
    centerNutGeo,
    rotorGeo,
    caliperGeo
  );

  const wheels: THREE.Group[] = [];
  const frontSteerPivots: THREE.Group[] = [];
  const wheelX = halfW - 0.06;

  const positions: Array<[number, number, boolean]> = [
    [-wheelX, wheelZFront, true],
    [wheelX, wheelZFront, true],
    [-wheelX, wheelZRear, false],
    [wheelX, wheelZRear, false],
  ];

  for (const [wx, wz, isFront] of positions) {
    const isLeft = wx < 0;
    const outwardSign = isLeft ? -1 : 1;

    const pivot = new THREE.Group();
    pivot.position.set(wx, tireRadius, wz);
    root.add(pivot);

    if (isFront) {
      frontSteerPivots.push(pivot);
    }

    const caliper = new THREE.Mesh(caliperGeo, accentMat);
    caliper.position.set(-outwardSign * 0.03, 0, 0);
    if (isLeft) caliper.rotation.x = Math.PI;
    pivot.add(caliper);

    const wheelSpinGroup = new THREE.Group();
    pivot.add(wheelSpinGroup);

    const tire = new THREE.Mesh(tireGeo, tireMat);
    tire.castShadow = true;
    const rim = new THREE.Mesh(isLeft ? rimGeoLeft : rimGeoRight, rimMat);
    const spokeFace = new THREE.Mesh(
      isLeft ? spokeFaceGeoLeft : spokeFaceGeoRight,
      rimMat
    );
    const rotor = new THREE.Mesh(rotorGeo, rotorMat);
    rotor.position.x = -outwardSign * 0.025;

    const nut = new THREE.Mesh(centerNutGeo, accentMat);
    nut.position.x = outwardSign * (tireWidth * 0.48);

    wheelSpinGroup.add(tire, rim, spokeFace, rotor, nut);
    wheels.push(wheelSpinGroup);
  }

  return {
    root,
    bodyGroup,
    wheels,
    frontSteerPivots,
    brakeLightsMat,
    nitroFlames,
    reflectiveMaterials: [paintMat, glassMat, accentMat, exhaustMat, rimMat],
    disposables,
  };
}

export function updateCarRigVisuals(
  rig: CarMeshRig,
  params: {
    wheelSpinDelta: number;
    steerAngle: number;
    boosting: boolean;
    braking: boolean;
    bodyRoll: number;
    bodyPitch: number;
    time: number;
  }
) {
  for (const pivot of rig.frontSteerPivots) {
    pivot.rotation.y = params.steerAngle;
  }
  for (const wheel of rig.wheels) {
    wheel.rotation.x += params.wheelSpinDelta;
  }

  rig.bodyGroup.rotation.z = params.bodyRoll;
  rig.bodyGroup.rotation.x = params.bodyPitch;

  rig.brakeLightsMat.emissiveIntensity = params.braking ? 3.4 : 1.05;

  for (let i = 0; i < rig.nitroFlames.length; i++) {
    const flame = rig.nitroFlames[i];
    flame.visible = params.boosting;
    if (params.boosting) {
      const flicker = 0.85 + Math.sin(params.time * 48 + i * 1.7) * 0.28;
      flame.scale.set(1, 1, flicker);
    }
  }
}

export function disposeCarRig(rig: CarMeshRig) {
  for (const d of rig.disposables) {
    d.dispose();
  }
}
