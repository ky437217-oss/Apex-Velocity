import * as THREE from 'three';
import type { TrackData } from './trackGeometry';
import { createCoinMintedNormalMap } from './pbrMaterials';

export interface PickupItemState {
  id: number;
  kind: 'coin' | 'diamond';
  x: number;
  z: number;
  active: boolean;
  respawnTimer: number;
  collectAnim: number; // 0..1 pop animation when collected
  mesh: THREE.Group;
  ringMesh: THREE.Mesh;
}

export interface TrackPickupsSystem {
  group: THREE.Group;
  items: PickupItemState[];
  update: (
    dt: number,
    elapsed: number,
    carX: number,
    carZ: number,
    onCollect: (kind: 'coin' | 'diamond') => void
  ) => void;
  respawnAll: () => void;
  dispose: () => void;
}

function createMilledCoinGeometry(radius: number, thickness: number): THREE.BufferGeometry {
  const ht = thickness * 0.5;
  const pts = [
    new THREE.Vector2(0.0, ht * 0.62),
    new THREE.Vector2(radius * 0.72, ht * 0.62),
    new THREE.Vector2(radius * 0.78, ht * 0.92),
    new THREE.Vector2(radius * 0.93, ht),
    new THREE.Vector2(radius, ht * 0.72),
    new THREE.Vector2(radius, -ht * 0.72),
    new THREE.Vector2(radius * 0.93, -ht),
    new THREE.Vector2(radius * 0.78, -ht * 0.92),
    new THREE.Vector2(radius * 0.72, -ht * 0.62),
    new THREE.Vector2(0.0, -ht * 0.62),
  ];
  const geo = new THREE.LatheGeometry(pts, 48);
  geo.rotateX(Math.PI / 2);
  geo.computeTangents();
  return geo;
}

/**
 * Creates a true multi-faceted Brilliant Cut Diamond (table, star/bezel crown,
 * 16-facet girdle, and sharp pavilion culet) with crisp flat facet normals.
 */
function createBrilliantDiamondGeometry(radius: number, height: number): THREE.BufferGeometry {
  const segs = 16;
  const positions: number[] = [];
  const uvs: number[] = [];

  const yTop = height * 0.52;
  const yCrownMid = height * 0.34;
  const yGirdleTop = height * 0.14;
  const yGirdleBot = height * 0.05;
  const yPavMid = -height * 0.38;
  const yCulet = -height * 0.78;

  const rTable = radius * 0.52;
  const rCrownMid = radius * 0.78;
  const rGirdle = radius;
  const rPavMid = radius * 0.54;

  const pushTri = (
    ax: number, ay: number, az: number,
    bx: number, by: number, bz: number,
    cx: number, cy: number, cz: number
  ) => {
    positions.push(ax, ay, az, bx, by, bz, cx, cy, cz);
    uvs.push(0.5 + ax * 0.4, 0.5 + ay * 0.4);
    uvs.push(0.5 + bx * 0.4, 0.5 + by * 0.4);
    uvs.push(0.5 + cx * 0.4, 0.5 + cy * 0.4);
  };

  for (let i = 0; i < segs; i++) {
    const a0 = (i / segs) * Math.PI * 2;
    const a1 = ((i + 1) / segs) * Math.PI * 2;
    const am = (a0 + a1) * 0.5;

    const c0 = Math.cos(a0), s0 = Math.sin(a0);
    const c1 = Math.cos(a1), s1 = Math.sin(a1);
    const cm = Math.cos(am), sm = Math.sin(am);

    // Top table facet (+Y normal: CCW from +Y -> (0, c1, c0))
    pushTri(0, yTop, 0, c1 * rTable, yTop, s1 * rTable, c0 * rTable, yTop, s0 * rTable);

    // Crown star/bezel dual-tier facets
    pushTri(
      c0 * rTable, yTop, s0 * rTable,
      c1 * rTable, yTop, s1 * rTable,
      cm * rCrownMid, yCrownMid, sm * rCrownMid
    );
    pushTri(
      c0 * rTable, yTop, s0 * rTable,
      cm * rCrownMid, yCrownMid, sm * rCrownMid,
      c0 * rGirdle, yGirdleTop, s0 * rGirdle
    );
    pushTri(
      c1 * rTable, yTop, s1 * rTable,
      c1 * rGirdle, yGirdleTop, s1 * rGirdle,
      cm * rCrownMid, yCrownMid, sm * rCrownMid
    );
    pushTri(
      c0 * rGirdle, yGirdleTop, s0 * rGirdle,
      cm * rCrownMid, yCrownMid, sm * rCrownMid,
      c1 * rGirdle, yGirdleTop, s1 * rGirdle
    );

    // Girdle band
    pushTri(
      c0 * rGirdle, yGirdleTop, s0 * rGirdle,
      c1 * rGirdle, yGirdleTop, s1 * rGirdle,
      c0 * rGirdle, yGirdleBot, s0 * rGirdle
    );
    pushTri(
      c1 * rGirdle, yGirdleTop, s1 * rGirdle,
      c1 * rGirdle, yGirdleBot, s1 * rGirdle,
      c0 * rGirdle, yGirdleBot, s0 * rGirdle
    );

    // Pavilion upper & lower kite facets to culet point
    pushTri(
      c0 * rGirdle, yGirdleBot, s0 * rGirdle,
      c1 * rGirdle, yGirdleBot, s1 * rGirdle,
      cm * rPavMid, yPavMid, sm * rPavMid
    );
    pushTri(
      c0 * rGirdle, yGirdleBot, s0 * rGirdle,
      cm * rPavMid, yPavMid, sm * rPavMid,
      0, yCulet, 0
    );
    pushTri(
      c1 * rGirdle, yGirdleBot, s1 * rGirdle,
      0, yCulet, 0,
      cm * rPavMid, yPavMid, sm * rPavMid
    );
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.computeVertexNormals();
  return geo;
}

export function createTrackPickups(
  track: TrackData,
  isSoftwareGl = false
): TrackPickupsSystem {
  const group = new THREE.Group();

  // Shared high-poly geometries & physically-calibrated PBR materials for coins and diamonds
  const coinGeo = createMilledCoinGeometry(0.7, 0.17);
  const coinRimGeo = new THREE.TorusGeometry(0.54, 0.065, 14, 48);
  const coinNormalMap = createCoinMintedNormalMap();

  const coinMat = new THREE.MeshPhysicalMaterial({
    color: 0xfbbf24,
    emissive: 0xd97706,
    emissiveIntensity: 0.35,
    normalMap: coinNormalMap,
    normalScale: new THREE.Vector2(0.8, 0.8),
    metalness: 0.96,
    roughness: 0.16,
    anisotropy: 0.7,
    clearcoat: 0.45,
    clearcoatRoughness: 0.12,
  });

  const coinInnerMat = new THREE.MeshPhysicalMaterial({
    color: 0xfef3c7,
    emissive: 0xf59e0b,
    emissiveIntensity: 0.45,
    metalness: 0.92,
    roughness: 0.14,
    clearcoat: 0.5,
  });

  const diamondGeo = createBrilliantDiamondGeometry(0.84, 1.32);
  const diamondCoreGeo = createBrilliantDiamondGeometry(0.42, 0.68);

  const diamondMat = new THREE.MeshPhysicalMaterial({
    color: 0x7dd3fc,
    emissive: 0x06b6d4,
    emissiveIntensity: 0.55,
    metalness: 0.05,
    roughness: 0.04,
    ior: 2.417,
    transmission: isSoftwareGl ? 0 : 0.85,
    thickness: 1.2,
    attenuationColor: new THREE.Color(0x06b6d4),
    attenuationDistance: 1.6,
    iridescence: 0.75,
    iridescenceIOR: 1.36,
    clearcoat: 1.0,
    clearcoatRoughness: 0.03,
    transparent: true,
    opacity: isSoftwareGl ? 0.62 : 0.98,
  });

  const diamondCoreMat = new THREE.MeshBasicMaterial({
    color: 0xe0f2fe,
  });

  const ringGeo = new THREE.RingGeometry(0.65, 0.95, 48);
  ringGeo.rotateX(-Math.PI / 2);

  const coinRingMat = new THREE.MeshBasicMaterial({
    color: 0xfbbf24,
    transparent: true,
    opacity: 0.35,
    side: THREE.DoubleSide,
  });

  const diamondRingMat = new THREE.MeshBasicMaterial({
    color: 0x22d3ee,
    transparent: true,
    opacity: 0.45,
    side: THREE.DoubleSide,
  });

  const items: PickupItemState[] = [];

  for (const spawn of track.pickups) {
    const itemGroup = new THREE.Group();
    itemGroup.position.set(spawn.position.x, 0, spawn.position.z);

    const spinner = new THREE.Group();
    spinner.position.y = spawn.kind === 'diamond' ? 1.25 : 1.05;

    if (spawn.kind === 'coin') {
      const disc = new THREE.Mesh(coinGeo, coinMat);
      const rim = new THREE.Mesh(coinRimGeo, coinInnerMat);
      rim.position.z = 0.07;
      const rimBack = new THREE.Mesh(coinRimGeo, coinInnerMat);
      rimBack.position.z = -0.07;
      spinner.add(disc, rim, rimBack);
    } else {
      const crystal = new THREE.Mesh(diamondGeo, diamondMat);
      const core = new THREE.Mesh(diamondCoreGeo, diamondCoreMat);
      spinner.add(crystal, core);
    }

    const groundRing = new THREE.Mesh(
      ringGeo,
      spawn.kind === 'diamond' ? diamondRingMat : coinRingMat
    );
    groundRing.position.y = 0.06;

    itemGroup.add(spinner, groundRing);
    group.add(itemGroup);

    items.push({
      id: spawn.id,
      kind: spawn.kind,
      x: spawn.position.x,
      z: spawn.position.z,
      active: true,
      respawnTimer: 0,
      collectAnim: 0,
      mesh: spinner,
      ringMesh: groundRing,
    });
  }

  const update = (
    dt: number,
    elapsed: number,
    carX: number,
    carZ: number,
    onCollect: (kind: 'coin' | 'diamond') => void
  ) => {
    const safeDt = Math.min(dt, 0.05);
    const pickupRadiusSq = 3.1 * 3.1;

    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      if (item.active) {
        // Bob & rotate cleanly without allocating
        const baseH = item.kind === 'diamond' ? 1.28 : 1.05;
        item.mesh.position.y = baseH + Math.sin(elapsed * 3.2 + item.id * 0.6) * 0.18;
        item.mesh.rotation.y = elapsed * (item.kind === 'diamond' ? 2.4 : 2.9) + item.id * 0.4;
        item.mesh.scale.setScalar(1);
        item.mesh.visible = true;
        item.ringMesh.visible = true;

        const dx = carX - item.x;
        const dz = carZ - item.z;
        if (dx * dx + dz * dz < pickupRadiusSq) {
          item.active = false;
          item.respawnTimer = 15.0; // also respawns on lap completion
          item.collectAnim = 0.01;
          onCollect(item.kind);
        }
      } else {
        // Pop-out collection burst animation
        if (item.collectAnim > 0 && item.collectAnim < 1) {
          item.collectAnim = Math.min(1, item.collectAnim + safeDt * 5.2);
          const s = 1 + item.collectAnim * 1.1;
          item.mesh.scale.setScalar(s);
          item.mesh.position.y += safeDt * 3.8;
          item.mesh.visible = item.collectAnim < 0.85;
          item.ringMesh.visible = false;
        } else {
          item.mesh.visible = false;
          item.ringMesh.visible = false;
        }

        item.respawnTimer -= safeDt;
        if (item.respawnTimer <= 0) {
          item.active = true;
          item.collectAnim = 0;
          item.mesh.scale.setScalar(1);
          item.mesh.visible = true;
          item.ringMesh.visible = true;
        }
      }
    }
  };

  const respawnAll = () => {
    for (const item of items) {
      item.active = true;
      item.respawnTimer = 0;
      item.collectAnim = 0;
      item.mesh.scale.setScalar(1);
      item.mesh.visible = true;
      item.ringMesh.visible = true;
    }
  };

  const dispose = () => {
    coinGeo.dispose();
    coinRimGeo.dispose();
    coinNormalMap.dispose();
    coinMat.dispose();
    coinInnerMat.dispose();
    diamondGeo.dispose();
    diamondCoreGeo.dispose();
    diamondMat.dispose();
    diamondCoreMat.dispose();
    ringGeo.dispose();
    coinRingMat.dispose();
    diamondRingMat.dispose();
  };

  return { group, items, update, respawnAll, dispose };
}
