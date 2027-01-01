import * as THREE from 'three';

const MAX_SMOKE = 720;
const MAX_SPARKS = 720;

interface ParticlePool {
  capacity: number;
  cursor: number;
  activeCount: number;
  pos: Float32Array;
  vel: Float32Array;
  col: Float32Array;
  size: Float32Array;
  alpha: Float32Array;
  age: Float32Array;
  life: Float32Array;
  startSize: Float32Array;
  endSize: Float32Array;
  gravity: Float32Array;
  drag: Float32Array;
  geometry: THREE.BufferGeometry;
  material: THREE.ShaderMaterial;
  points: THREE.Points;
}

function createSoftSpriteTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const half = size * 0.5;
  const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
  grad.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
  grad.addColorStop(0.32, 'rgba(255, 255, 255, 0.82)');
  grad.addColorStop(0.7, 'rgba(255, 255, 255, 0.24)');
  grad.addColorStop(1.0, 'rgba(255, 255, 255, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createPool(capacity: number, spriteTex: THREE.Texture, additive: boolean): ParticlePool {
  const pos = new Float32Array(capacity * 3);
  const vel = new Float32Array(capacity * 3);
  const col = new Float32Array(capacity * 3);
  const size = new Float32Array(capacity);
  const alpha = new Float32Array(capacity);
  const age = new Float32Array(capacity);
  const life = new Float32Array(capacity);
  const startSize = new Float32Array(capacity);
  const endSize = new Float32Array(capacity);
  const gravity = new Float32Array(capacity);
  const drag = new Float32Array(capacity);

  // Initialize dead slots off-screen with zero alpha
  for (let i = 0; i < capacity; i++) {
    age[i] = 1;
    life[i] = 1;
    alpha[i] = 0;
    size[i] = 0;
  }

  const geometry = new THREE.BufferGeometry();
  const posAttr = new THREE.BufferAttribute(pos, 3);
  posAttr.setUsage(THREE.DynamicDrawUsage);
  const colAttr = new THREE.BufferAttribute(col, 3);
  colAttr.setUsage(THREE.DynamicDrawUsage);
  const sizeAttr = new THREE.BufferAttribute(size, 1);
  sizeAttr.setUsage(THREE.DynamicDrawUsage);
  const alphaAttr = new THREE.BufferAttribute(alpha, 1);
  alphaAttr.setUsage(THREE.DynamicDrawUsage);

  geometry.setAttribute('position', posAttr);
  geometry.setAttribute('aColor', colAttr);
  geometry.setAttribute('aSize', sizeAttr);
  geometry.setAttribute('aAlpha', alphaAttr);
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 2500);

  const material = new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: spriteTex },
      uPixelRatio: { value: 1.0 },
    },
    vertexShader: /* glsl */ `
      attribute vec3 aColor;
      attribute float aSize;
      attribute float aAlpha;
      uniform float uPixelRatio;
      varying vec3 vColor;
      varying float vAlpha;

      void main() {
        vColor = aColor;
        vAlpha = aAlpha;
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        float dist = max(-mvPosition.z, 0.5);
        gl_PointSize = aSize * uPixelRatio * (210.0 / dist);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      varying vec3 vColor;
      varying float vAlpha;

      void main() {
        if (vAlpha <= 0.004) discard;
        vec4 tex = texture2D(uMap, gl_PointCoord);
        float outAlpha = tex.a * vAlpha;
        if (outAlpha <= 0.004) discard;
        gl_FragColor = vec4(vColor * tex.rgb, outAlpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
  });

  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  points.renderOrder = additive ? 12 : 11;

  return {
    capacity,
    cursor: 0,
    activeCount: 0,
    pos,
    vel,
    col,
    size,
    alpha,
    age,
    life,
    startSize,
    endSize,
    gravity,
    drag,
    geometry,
    material,
    points,
  };
}

function spawnIntoPool(
  pool: ParticlePool,
  x: number,
  y: number,
  z: number,
  vx: number,
  vy: number,
  vz: number,
  r: number,
  g: number,
  b: number,
  s0: number,
  s1: number,
  lifetime: number,
  grav: number,
  dragCoeff: number,
  peakAlpha: number
) {
  const idx = pool.cursor;
  pool.cursor = (idx + 1) % pool.capacity;

  const i3 = idx * 3;
  pool.pos[i3] = x;
  pool.pos[i3 + 1] = y;
  pool.pos[i3 + 2] = z;

  pool.vel[i3] = vx;
  pool.vel[i3 + 1] = vy;
  pool.vel[i3 + 2] = vz;

  pool.col[i3] = r;
  pool.col[i3 + 1] = g;
  pool.col[i3 + 2] = b;

  pool.startSize[idx] = s0;
  pool.endSize[idx] = s1;
  pool.size[idx] = s0;
  pool.alpha[idx] = peakAlpha;
  pool.age[idx] = 0;
  pool.life[idx] = lifetime;
  pool.gravity[idx] = grav;
  pool.drag[idx] = dragCoeff;
  pool.activeCount = Math.min(pool.capacity, pool.activeCount + 1);
}

function updatePool(pool: ParticlePool, dt: number, pixelRatio: number) {
  pool.material.uniforms.uPixelRatio.value = pixelRatio;
  if (pool.activeCount === 0) return;

  let alive = 0;
  for (let i = 0; i < pool.capacity; i++) {
    const life = pool.life[i];
    const age = pool.age[i];
    if (age >= life) {
      if (pool.alpha[i] !== 0) {
        pool.alpha[i] = 0;
        pool.size[i] = 0;
      }
      continue;
    }

    const nextAge = age + dt;
    pool.age[i] = nextAge;
    if (nextAge >= life) {
      pool.alpha[i] = 0;
      pool.size[i] = 0;
      continue;
    }

    alive++;
    const t = nextAge / life;
    const i3 = i * 3;
    const damp = Math.exp(-pool.drag[i] * dt);
    pool.vel[i3] *= damp;
    pool.vel[i3 + 1] = pool.vel[i3 + 1] * damp + pool.gravity[i] * dt;
    pool.vel[i3 + 2] *= damp;

    pool.pos[i3] += pool.vel[i3] * dt;
    pool.pos[i3 + 1] = Math.max(0.04, pool.pos[i3 + 1] + pool.vel[i3 + 1] * dt);
    pool.pos[i3 + 2] += pool.vel[i3 + 2] * dt;

    pool.size[i] = pool.startSize[i] + (pool.endSize[i] - pool.startSize[i]) * t;
    // Quick ramp-in (first 12% of life), smooth quadratic fade-out
    const fadeIn = Math.min(1, t / 0.12);
    const fadeOut = (1 - t) * (1 - t);
    pool.alpha[i] = fadeIn * fadeOut * 0.85;
  }

  pool.activeCount = alive;
  (pool.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
  (pool.geometry.attributes.aColor as THREE.BufferAttribute).needsUpdate = true;
  (pool.geometry.attributes.aSize as THREE.BufferAttribute).needsUpdate = true;
  (pool.geometry.attributes.aAlpha as THREE.BufferAttribute).needsUpdate = true;
}

export interface RaceParticleSystem {
  group: THREE.Group;
  emitDriftSmoke: (x: number, z: number, rotY: number, speed: number, intensity?: number) => void;
  emitNitroSparks: (x: number, z: number, rotY: number, speed: number) => void;
  emitPickupBurst: (x: number, z: number, kind: 'coin' | 'diamond') => void;
  emitAmbientMote: (x: number, z: number, isNight: boolean) => void;
  update: (dt: number, pixelRatio: number) => void;
  dispose: () => void;
}

export function createRaceParticleSystem(): RaceParticleSystem {
  const spriteTex = createSoftSpriteTexture();
  const smokePool = createPool(MAX_SMOKE, spriteTex, false);
  const sparkPool = createPool(MAX_SPARKS, spriteTex, true);

  const group = new THREE.Group();
  group.name = 'RaceParticles';
  group.add(smokePool.points);
  group.add(sparkPool.points);

  const emitDriftSmoke = (x: number, z: number, rotY: number, speed: number, intensity = 1) => {
    const sinY = Math.sin(rotY);
    const cosY = Math.cos(rotY);
    // Forward direction in car local (+Z is front, -Z is rear)
    const rearOffset = -1.62;
    const trackHalf = 0.82;
    const count = intensity > 0.7 ? 2 : 1;

    for (let side = -1; side <= 1; side += 2) {
      for (let c = 0; c < count; c++) {
        const lx = side * trackHalf + (Math.random() - 0.5) * 0.16;
        const lz = rearOffset + (Math.random() - 0.5) * 0.18;
        const wx = x + lx * cosY + lz * sinY;
        const wz = z - lx * sinY + lz * cosY;

        const vx = -sinY * (speed * 0.14 + 1.2) + (Math.random() - 0.5) * 2.1;
        const vz = -cosY * (speed * 0.14 + 1.2) + (Math.random() - 0.5) * 2.1;
        const shade = 0.76 + Math.random() * 0.18;

        spawnIntoPool(
          smokePool,
          wx,
          0.16 + Math.random() * 0.12,
          wz,
          vx,
          1.15 + Math.random() * 0.9,
          vz,
          shade,
          shade,
          shade + 0.04,
          0.42 + intensity * 0.25,
          1.95 + Math.random() * 0.95,
          0.55 + Math.random() * 0.35,
          0.45,
          2.2,
          0.48
        );
      }
    }
  };

  const emitNitroSparks = (x: number, z: number, rotY: number, speed: number) => {
    const sinY = Math.sin(rotY);
    const cosY = Math.cos(rotY);
    const rearZ = -2.28;
    const pipeOffsets = [-0.56, 0.56];

    for (let p = 0; p < pipeOffsets.length; p++) {
      for (let k = 0; k < 2; k++) {
        const lx = pipeOffsets[p] + (Math.random() - 0.5) * 0.1;
        const lz = rearZ - Math.random() * 0.2;
        const wx = x + lx * cosY + lz * sinY;
        const wz = z - lx * sinY + lz * cosY;

        const eject = 6.5 + speed * 0.22 + Math.random() * 4.5;
        const vx = -sinY * eject + (Math.random() - 0.5) * 2.6;
        const vz = -cosY * eject + (Math.random() - 0.5) * 2.6;
        const vy = 0.55 + Math.random() * 1.4;

        const isCyanCore = Math.random() < 0.42;
        const r = isCyanCore ? 0.35 : 1.0;
        const g = isCyanCore ? 0.92 : 0.48 + Math.random() * 0.28;
        const b = isCyanCore ? 1.0 : 0.12;

        spawnIntoPool(
          sparkPool,
          wx,
          0.38 + Math.random() * 0.1,
          wz,
          vx,
          vy,
          vz,
          r,
          g,
          b,
          0.32 + Math.random() * 0.2,
          0.05,
          0.24 + Math.random() * 0.18,
          -3.2,
          1.4,
          0.95
        );
      }
    }
  };

  const emitPickupBurst = (x: number, z: number, kind: 'coin' | 'diamond') => {
    const count = kind === 'diamond' ? 28 : 18;
    for (let i = 0; i < count; i++) {
      const ang = (i / count) * Math.PI * 2 + Math.random() * 0.35;
      const spd = 3.5 + Math.random() * 6.5;
      const vy = 3.0 + Math.random() * 5.2;

      const r = kind === 'diamond' ? 0.22 + Math.random() * 0.25 : 1.0;
      const g = kind === 'diamond' ? 0.92 : 0.78 + Math.random() * 0.2;
      const b = kind === 'diamond' ? 1.0 : 0.18;

      spawnIntoPool(
        sparkPool,
        x + (Math.random() - 0.5) * 0.4,
        1.15 + (Math.random() - 0.5) * 0.4,
        z + (Math.random() - 0.5) * 0.4,
        Math.cos(ang) * spd,
        vy,
        Math.sin(ang) * spd,
        r,
        g,
        b,
        kind === 'diamond' ? 0.58 : 0.46,
        0.04,
        0.48 + Math.random() * 0.3,
        -9.5,
        1.8,
        1.0
      );
    }
  };

  const emitAmbientMote = (x: number, z: number, isNight: boolean) => {
    const ang = Math.random() * Math.PI * 2;
    const dist = 10 + Math.random() * 44;
    const wx = x + Math.cos(ang) * dist;
    const wz = z + Math.sin(ang) * dist;

    if (isNight) {
      // Harbor bioluminescent / streetlamp mist motes
      spawnIntoPool(
        sparkPool,
        wx,
        0.5 + Math.random() * 4.2,
        wz,
        (Math.random() - 0.5) * 1.4,
        0.25 + Math.random() * 0.4,
        (Math.random() - 0.5) * 1.4,
        0.4,
        0.82,
        1.0,
        0.22,
        0.38,
        1.8 + Math.random() * 1.2,
        0.05,
        0.4,
        0.35
      );
    } else {
      // Warm sunlit desert dust haze
      spawnIntoPool(
        smokePool,
        wx,
        0.3 + Math.random() * 3.0,
        wz,
        1.8 + Math.random() * 1.6,
        0.15 + Math.random() * 0.25,
        (Math.random() - 0.5) * 1.1,
        0.92,
        0.74,
        0.54,
        0.55,
        1.3,
        2.1 + Math.random() * 1.3,
        0.02,
        0.35,
        0.18
      );
    }
  };

  const update = (dt: number, pixelRatio: number) => {
    const safeDt = Math.min(dt, 0.05);
    updatePool(smokePool, safeDt, pixelRatio);
    updatePool(sparkPool, safeDt, pixelRatio);
  };

  const dispose = () => {
    smokePool.geometry.dispose();
    smokePool.material.dispose();
    sparkPool.geometry.dispose();
    sparkPool.material.dispose();
    spriteTex.dispose();
  };

  return {
    group,
    emitDriftSmoke,
    emitNitroSparks,
    emitPickupBurst,
    emitAmbientMote,
    update,
    dispose,
  };
}
