import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { TrackData } from './trackGeometry';
import { terrainHeightAt } from './perlinNoise';
import { applyWindShader } from './windShader';

export interface TrackFoliageSystem {
  group: THREE.Group;
  update: (time: number, camera: THREE.Camera) => void;
  materials: THREE.Material[];
  disposables: Array<{ dispose: () => void }>;
}

function createLeafClusterTexture(theme: 'sunset' | 'night', maxAniso: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 256, 256);

  // Draw branching twig base
  ctx.strokeStyle = theme === 'night' ? '#1f2937' : '#4a3525';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(128, 240);
  ctx.quadraticCurveTo(125, 140, 128, 40);
  ctx.stroke();

  // Draw dense overlapping botanical leaf blades with central veins
  const leafCount = 42;
  for (let i = 0; i < leafCount; i++) {
    const t = i / leafCount;
    const angle = i * 2.39996; // golden angle phyllotaxis
    const rad = 18 + Math.sqrt(t) * 92;
    const cx = 128 + Math.cos(angle) * rad * 0.92;
    const cy = 126 + Math.sin(angle) * rad * 0.92;
    const rot = angle + (i % 2 === 0 ? 0.35 : -0.35);
    const len = 24 + (i % 5) * 5;
    const wid = 11 + (i % 3) * 3;

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rot);

    const grad = ctx.createLinearGradient(-len, 0, len, 0);
    if (theme === 'night') {
      grad.addColorStop(0, '#166534');
      grad.addColorStop(0.55, '#22c55e');
      grad.addColorStop(1, '#4ade80');
    } else {
      grad.addColorStop(0, '#3f6212');
      grad.addColorStop(0.55, '#65a30d');
      grad.addColorStop(1, '#a3e635');
    }
    ctx.fillStyle = grad;

    ctx.beginPath();
    ctx.moveTo(-len * 0.5, 0);
    ctx.quadraticCurveTo(0, -wid, len * 0.6, 0);
    ctx.quadraticCurveTo(0, wid, -len * 0.5, 0);
    ctx.closePath();
    ctx.fill();

    // Subtle midrib vein
    ctx.strokeStyle = 'rgba(255,255,255,0.28)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(-len * 0.42, 0);
    ctx.lineTo(len * 0.48, 0);
    ctx.stroke();

    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  return tex;
}

function buildTrunkGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  // Smooth organically curved main trunk (bottom-center pivot at y = 0)
  const mainCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0.08, 1.4, -0.05),
    new THREE.Vector3(-0.06, 2.9, 0.07),
    new THREE.Vector3(0.04, 4.45, 0),
  ]);
  const main = new THREE.TubeGeometry(mainCurve, 18, 0.25, 14, false);
  // Taper trunk radius smoothly from base to crown
  const mPos = main.attributes.position;
  for (let i = 0; i < mPos.count; i++) {
    const py = mPos.getY(i);
    const taper = THREE.MathUtils.lerp(1.42, 0.56, Math.min(1, py / 4.45));
    mPos.setX(i, mPos.getX(i) * taper);
    mPos.setZ(i, mPos.getZ(i) * taper);
  }
  main.computeVertexNormals();
  parts.push(main);

  // Flared root buttress collar
  const root = new THREE.CylinderGeometry(0.32, 0.62, 0.85, 16, 2);
  root.translate(0, 0.425, 0);
  parts.push(root);

  // Four organically curved upper boughs
  const branchAngles = [0.15, 1.72, 3.3, 4.85];
  for (let i = 0; i < branchAngles.length; i++) {
    const a = branchAngles[i];
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    const yBase = 2.95 + (i % 2) * 0.35;
    const limbCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(ca * 0.08, yBase, sa * 0.08),
      new THREE.Vector3(ca * 0.72, yBase + 0.85, sa * 0.72),
      new THREE.Vector3(ca * 1.38, yBase + 1.55, sa * 1.38),
    ]);
    const limb = new THREE.TubeGeometry(limbCurve, 12, 0.11, 10, false);
    parts.push(limb);
  }

  const merged = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  return merged;
}

function buildCanopyGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  // Six lush domed botanical frond lobes for rich high-poly 3D crown volume
  const cardCenters: Array<[number, number, number, number, number]> = [
    [0, 5.35, 0, 4.3, 0],
    [-1.25, 4.5, 0.85, 3.15, 0.6],
    [1.25, 4.6, -0.75, 3.2, 1.4],
    [0.25, 4.75, 1.2, 3.0, 2.1],
    [-0.45, 4.7, -1.15, 2.95, 2.9],
    [0.85, 5.05, 0.85, 2.7, 3.7],
  ];

  for (const [cx, cy, cz, scale, yaw] of cardCenters) {
    for (let k = 0; k < 3; k++) {
      const plane = new THREE.PlaneGeometry(scale, scale * 0.88, 3, 3);
      const pos = plane.attributes.position;
      for (let v = 0; v < pos.count; v++) {
        const px = pos.getX(v);
        const py = pos.getY(v);
        pos.setZ(v, -0.22 * (px * px + py * py) * 0.15);
      }
      plane.computeVertexNormals();
      plane.rotateX(k === 2 ? 0.56 : -0.24);
      plane.rotateY(yaw + (k * Math.PI) / 3);
      plane.translate(cx, cy, cz);
      parts.push(plane);
    }
  }

  const merged = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  return merged;
}

const _sunViewVec = new THREE.Vector3();

/**
 * Builds procedural multi-part trees lined along safe off-track groves with
 * backlit subsurface leaf translucency and gentle vertex wind sway.
 */
export function buildTrackFoliage(
  track: TrackData,
  theme: 'sunset' | 'night',
  sunWorldDir: THREE.Vector3,
  maxAniso: number
): TrackFoliageSystem {
  const group = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];

  const leafTex = createLeafClusterTexture(theme, maxAniso);
  disposables.push(leafTex);

  const trunkGeo = buildTrunkGeometry();
  const canopyGeo = buildCanopyGeometry();
  disposables.push(trunkGeo, canopyGeo);

  const trunkMat = new THREE.MeshStandardMaterial({
    color: theme === 'night' ? 0x262936 : 0x5c4033,
    roughness: 0.94,
    metalness: 0.02,
  });

  const leafMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: leafTex,
    alphaTest: 0.42,
    side: THREE.DoubleSide,
    roughness: 0.58,
    metalness: 0.02,
  });

  const leafUniforms = {
    uLeafTime: { value: 0 },
    uLeafSunDirView: { value: new THREE.Vector3(0.4, 0.7, 0.5) },
    uLeafTransColor: {
      value: new THREE.Color(theme === 'night' ? 0x38bdf8 : 0xf59e0b).lerp(
        new THREE.Color(theme === 'night' ? 0x4ade80 : 0xbef264),
        0.55
      ),
    },
    uLeafTransStrength: { value: theme === 'night' ? 0.95 : 1.35 },
  };

  leafMat.customProgramCacheKey = () => 'apex_leaf_translucency_v1';
  leafMat.onBeforeCompile = (shader) => {
    shader.uniforms.uLeafTime = leafUniforms.uLeafTime;
    shader.uniforms.uLeafSunDirView = leafUniforms.uLeafSunDirView;
    shader.uniforms.uLeafTransColor = leafUniforms.uLeafTransColor;
    shader.uniforms.uLeafTransStrength = leafUniforms.uLeafTransStrength;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        /* glsl */ `
        #include <common>
        uniform float uLeafTime;
        varying float vLeafThickness;
        `
      )
      .replace(
        '#include <begin_vertex>',
        /* glsl */ `
        #include <begin_vertex>
        vLeafThickness = clamp( length( position.xz ) * 0.24 + ( position.y - 2.6 ) * 0.14, 0.3, 1.0 );
        float swayFactor = max( 0.0, position.y - 2.2 ) * 0.025;
        transformed.x += sin( uLeafTime * 1.8 + position.z * 0.9 + position.y * 0.5 ) * swayFactor;
        transformed.z += cos( uLeafTime * 1.45 + position.x * 0.9 ) * swayFactor * 0.7;
        `
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `
        #include <common>
        uniform vec3 uLeafSunDirView;
        uniform vec3 uLeafTransColor;
        uniform float uLeafTransStrength;
        varying float vLeafThickness;
        `
      )
      .replace(
        '#include <opaque_fragment>',
        /* glsl */ `
        // Backlit subsurface scattering leaf translucency (view vs inverse sun half-vector)
        vec3 leafViewDir = normalize( vViewPosition );
        vec3 leafSunDir = normalize( uLeafSunDirView );
        vec3 leafTransH = normalize( leafSunDir + normal * 0.45 );
        float leafBacklit = pow( clamp( dot( leafViewDir, -leafTransH ), 0.0, 1.0 ), 2.6 );
        float leafWrap = max( 0.0, ( dot( -normal, leafSunDir ) + 0.38 ) / 1.38 );
        outgoingLight += diffuseColor.rgb * uLeafTransColor * ( leafBacklit * 1.45 + leafWrap * 0.35 ) * vLeafThickness * uLeafTransStrength;
        #include <opaque_fragment>
        `
      );
  };

  disposables.push(trunkMat, leafMat);

  // Layer traveling Perlin-like Wind Shader onto canopy & trunk materials
  const updateLeafWind = applyWindShader(leafMat, {
    strength: 0.22,
    heightMax: 4.5,
    rootY: 2.4,
    flutterFreq: 2.1,
    cacheTag: 'foliage_wind_v1',
  });
  const updateTrunkWind = applyWindShader(trunkMat, {
    strength: 0.08,
    heightMax: 4.6,
    rootY: 0.0,
    flutterFreq: 1.5,
    cacheTag: 'trunk_wind_v1',
  });

  // Place 48 trees in natural groves outside track barriers
  const placements: Array<{ x: number; z: number; scale: number; yaw: number }> = [];
  const halfW = track.roadWidth / 2;
  const candidateTs = [
    0.025, 0.06, 0.10, 0.14, 0.18, 0.22, 0.26, 0.30, 0.34, 0.38, 0.42, 0.46,
    0.50, 0.54, 0.58, 0.62, 0.66, 0.70, 0.74, 0.78, 0.82, 0.86, 0.90, 0.94, 0.98,
  ];

  const minClearanceSq = (halfW + 10.5) * (halfW + 10.5);

  for (let i = 0; i < candidateTs.length; i++) {
    const t = candidateTs[i];
    const pt = track.curve.getPointAt(t).setY(0);
    const tan = track.curve.getTangentAt(t).setY(0).normalize();
    const norm = new THREE.Vector3(-tan.z, 0, tan.x).normalize();

    for (const side of [-1, 1]) {
      const lateral = halfW + 13.5 + ((i * 17 + (side > 0 ? 7 : 3)) % 14);
      const px = pt.x + norm.x * side * lateral;
      const pz = pt.z + norm.z * side * lateral;

      // Verify candidate doesn't encroach on another curve segment
      let safe = true;
      for (let s = 0; s < track.samples.length; s += 4) {
        const sp = track.samples[s].point;
        const dx = px - sp.x;
        const dz = pz - sp.z;
        if (dx * dx + dz * dz < minClearanceSq) {
          safe = false;
          break;
        }
      }
      if (!safe) continue;

      const scale = 0.85 + ((i * 13 + (side > 0 ? 5 : 1)) % 7) * 0.06; // +/-18% natural variation
      const yaw = ((i * 1.9 + side * 0.8) % (Math.PI * 2));
      placements.push({ x: px, z: pz, scale, yaw });
    }
  }

  const count = placements.length;
  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, count);
  const canopies = new THREE.InstancedMesh(canopyGeo, leafMat, count);
  trunks.castShadow = true;
  trunks.receiveShadow = true;
  canopies.castShadow = true;
  canopies.receiveShadow = true;

  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();
  const leafPalette =
    theme === 'night'
      ? [0x15803d, 0x0f766e, 0x166534, 0x22c55e]
      : [0x65a30d, 0x4d7c0f, 0x84cc16, 0x3f6212];

  const isNightTheme = theme === 'night';
  for (let i = 0; i < count; i++) {
    const p = placements[i];
    const groundY = terrainHeightAt(p.x, p.z, isNightTheme);
    dummy.position.set(p.x, groundY, p.z);
    dummy.rotation.set(0, p.yaw, 0);
    dummy.scale.setScalar(p.scale);
    dummy.updateMatrix();
    trunks.setMatrixAt(i, dummy.matrix);
    canopies.setMatrixAt(i, dummy.matrix);

    tint.setHex(leafPalette[i % leafPalette.length]);
    canopies.setColorAt(i, tint);
  }
  trunks.instanceMatrix.needsUpdate = true;
  canopies.instanceMatrix.needsUpdate = true;
  if (canopies.instanceColor) canopies.instanceColor.needsUpdate = true;
  trunks.computeBoundingSphere();
  canopies.computeBoundingSphere();

  group.add(trunks, canopies);

  return {
    group,
    materials: [trunkMat, leafMat],
    disposables,
    update: (time: number, camera: THREE.Camera) => {
      leafUniforms.uLeafTime.value = time;
      updateLeafWind(time);
      updateTrunkWind(time);
      // Convert world-space vector toward the sun into camera view space
      _sunViewVec
        .copy(sunWorldDir)
        .negate()
        .normalize()
        .transformDirection(camera.matrixWorldInverse);
      leafUniforms.uLeafSunDirView.value.copy(_sunViewVec);
    },
  };
}
