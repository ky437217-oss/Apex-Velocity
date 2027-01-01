import * as THREE from 'three';
import type { TrackData } from './trackGeometry';
import { fbm2, ridgedFbm2, terrainHeightAt } from './perlinNoise';

export interface SplatTerrainMaterialResult {
  material: THREE.MeshStandardMaterial;
  disposables: Array<{ dispose: () => void }>;
}

function createWorldSplatMap(
  track: TrackData,
  isNight: boolean,
  size = 256
): THREE.DataTexture {
  const data = new Uint8Array(size * size * 4);
  const worldSpan = 2400;
  const halfSpan = worldSpan / 2;

  for (let py = 0; py < size; py++) {
    const wz = -halfSpan + (py / (size - 1)) * worldSpan;
    for (let px = 0; px < size; px++) {
      const wx = -halfSpan + (px / (size - 1)) * worldSpan;

      // Nearest distance to track centerline sample (subsampled for fast startup)
      let minDistSq = Infinity;
      for (let s = 0; s < track.samples.length; s += 6) {
        const pt = track.samples[s].point;
        const dx = wx - pt.x;
        const dz = wz - pt.z;
        const dSq = dx * dx + dz * dz;
        if (dSq < minDistSq) minDistSq = dSq;
      }
      const dist = Math.sqrt(minDistSq);
      const elev = terrainHeightAt(wx, wz, isNight);
      const n1 = fbm2(wx * 0.008 + 2.3, wz * 0.008 - 4.1, 3) * 0.5 + 0.5;
      const ridge = ridgedFbm2(wx * 0.011 - 1.5, wz * 0.011 + 3.2, 3);

      // Compute 4 biome splat weights (R=Shoulder Gravel, G=Sand/Tarmac, B=Hardpan/Slab, A=Bedrock/Seawall)
      const wShoulder = Math.max(0, Math.exp(-Math.pow((dist - 14) / 22, 2)) * 1.45);
      const wBase = Math.max(0.08, (1 - ridge * 0.75) * (0.55 + n1 * 0.55) * Math.max(0.15, 1 - elev / 22));
      const wHardpan = Math.max(0.05, Math.sin(n1 * Math.PI) * 0.9 + (elev > 1 && elev < 8 ? 0.35 : 0));
      const wBedrock = Math.max(0, Math.min(1.6, Math.max(0, elev - 2.0) * 0.14 + Math.max(0, ridge - 0.5) * 1.3));

      const sum = Math.max(1e-4, wShoulder + wBase + wHardpan + wBedrock);
      const idx = (py * size + px) * 4;
      data[idx] = Math.round((wShoulder / sum) * 255);
      data[idx + 1] = Math.round((wBase / sum) * 255);
      data[idx + 2] = Math.round((wHardpan / sum) * 255);
      data[idx + 3] = Math.round((wBedrock / sum) * 255);
    }
  }

  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates a 2x2 biome texture atlas (Q00 Gravel, Q10 Sand/Tarmac, Q01 Hardpan/Pier, Q11 Canyon/Basalt)
 * so 4-way terrain splat mapping runs cleanly inside a single texture fetch budget.
 */
function createBiomeSplatAtlas(isNight: boolean, maxAniso: number): THREE.CanvasTexture {
  const qSize = 256;
  const full = qSize * 2;
  const canvas = document.createElement('canvas');
  canvas.width = full;
  canvas.height = full;
  const ctx = canvas.getContext('2d')!;

  const drawQuad = (qx: number, qy: number, fn: (u: number, v: number) => [number, number, number]) => {
    const img = ctx.createImageData(qSize, qSize);
    for (let y = 0; y < qSize; y++) {
      const v = y / qSize;
      for (let x = 0; x < qSize; x++) {
        const u = x / qSize;
        const [r, g, b] = fn(u, v);
        const i = (y * qSize + x) * 4;
        img.data[i] = r;
        img.data[i + 1] = g;
        img.data[i + 2] = b;
        img.data[i + 3] = 255;
      }
    }
    ctx.putImageData(img, qx * qSize, qy * qSize);
  };

  if (isNight) {
    // R: Crushed trackside ballast gravel
    drawQuad(0, 0, (u, v) => {
      const n = fbm2(u * 26, v * 26, 3) * 0.5 + 0.5;
      const g = Math.round(28 + n * 30);
      return [g, g + 4, g + 10];
    });
    // G: Harbor wet tarmac with oil sheen speckles
    drawQuad(1, 0, (u, v) => {
      const n = fbm2(u * 16, v * 16, 3) * 0.5 + 0.5;
      const c = Math.round(14 + n * 18);
      return [c, c + 6, c + 14];
    });
    // B: Dock concrete expansion grid slabs
    drawQuad(0, 1, (u, v) => {
      const seam = u % 0.25 < 0.02 || v % 0.25 < 0.02 ? 0.45 : 1.0;
      const n = fbm2(u * 14, v * 14, 3) * 0.5 + 0.5;
      const c = Math.round((22 + n * 22) * seam);
      return [c, c + 7, c + 16];
    });
    // A: Dark seawall basalt rock
    drawQuad(1, 1, (u, v) => {
      const r = ridgedFbm2(u * 12, v * 12, 3);
      const c = Math.round(18 + r * 36);
      return [c, c + 8, c + 18];
    });
  } else {
    // R: Trackside coarse gravel runoff
    drawQuad(0, 0, (u, v) => {
      const n = fbm2(u * 28, v * 28, 3) * 0.5 + 0.5;
      return [Math.round(88 + n * 48), Math.round(74 + n * 38), Math.round(60 + n * 32)];
    });
    // G: Wind-rippled Mojave golden desert sand
    drawQuad(1, 0, (u, v) => {
      const rip = Math.sin(u * Math.PI * 16 + fbm2(u * 6, v * 6, 2) * 5.0) * 0.5 + 0.5;
      return [Math.round(126 + rip * 34), Math.round(92 + rip * 26), Math.round(62 + rip * 18)];
    });
    // B: Cracked desert hardpan clay
    drawQuad(0, 1, (u, v) => {
      const crack = ridgedFbm2(u * 10, v * 10, 3);
      const shade = crack > 0.72 ? 0.62 : 1.0;
      return [
        Math.round(108 * shade),
        Math.round(74 * shade),
        Math.round(52 * shade),
      ];
    });
    // A: Terracotta canyon strata bedrock
    drawQuad(1, 1, (u, v) => {
      const strata = Math.sin(v * Math.PI * 12 + fbm2(u * 5, v * 5, 2) * 3.5) * 0.5 + 0.5;
      return [Math.round(118 + strata * 46), Math.round(62 + strata * 26), Math.round(42 + strata * 16)];
    });
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAniso;
  return tex;
}

export function createSplatTerrainMaterial(options: {
  track: TrackData;
  isNight: boolean;
  normalMap: THREE.Texture;
  roughnessMap: THREE.Texture;
  maxAniso: number;
}): SplatTerrainMaterialResult {
  const { track, isNight, normalMap, roughnessMap, maxAniso } = options;
  const splatMap = createWorldSplatMap(track, isNight, 256);
  const atlasTex = createBiomeSplatAtlas(isNight, maxAniso);

  const material = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    normalMap,
    normalScale: new THREE.Vector2(0.72, 0.72),
    roughnessMap,
    roughness: 1.0,
    metalness: isNight ? 0.14 : 0.02,
  });

  material.customProgramCacheKey = () => `apex_terrain_splat_v1_${isNight ? 'n' : 'd'}`;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uSplatMap = { value: splatMap };
    shader.uniforms.uBiomeAtlas = { value: atlasTex };
    shader.uniforms.uWorldSpan = { value: 2400.0 };

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        /* glsl */ `
        #include <common>
        varying vec3 vSplatWorldPos;
        `
      )
      .replace(
        '#include <worldpos_vertex>',
        /* glsl */ `
        #include <worldpos_vertex>
        vSplatWorldPos = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;
        `
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `
        #include <common>
        uniform sampler2D uSplatMap;
        uniform sampler2D uBiomeAtlas;
        uniform float uWorldSpan;
        varying vec3 vSplatWorldPos;

        vec3 sampleAtlasQuad(vec2 tileUv, vec2 quadOrigin) {
          vec2 f = fract( tileUv );
          vec2 pad = clamp( f, vec2( 0.015 ), vec2( 0.985 ) );
          return texture2D( uBiomeAtlas, quadOrigin + pad * 0.5 ).rgb;
        }
        `
      )
      .replace(
        '#include <map_fragment>',
        /* glsl */ `
        #include <map_fragment>
        vec2 worldSplatUv = clamp( ( vSplatWorldPos.xz + uWorldSpan * 0.5 ) / uWorldSpan, 0.0, 1.0 );
        vec4 splatW = texture2D( uSplatMap, worldSplatUv );
        float wSum = max( 0.001, splatW.r + splatW.g + splatW.b + splatW.a );
        splatW /= wSum;

        vec2 tileUv = vSplatWorldPos.xz * 0.042;
        vec3 colR = sampleAtlasQuad( tileUv * 1.4, vec2( 0.0, 0.5 ) );
        vec3 colG = sampleAtlasQuad( tileUv, vec2( 0.5, 0.5 ) );
        vec3 colB = sampleAtlasQuad( tileUv * 0.85, vec2( 0.0, 0.0 ) );
        vec3 colA = sampleAtlasQuad( tileUv * 0.72, vec2( 0.5, 0.0 ) );

        vec3 splatColor = colR * splatW.r + colG * splatW.g + colB * splatW.b + colA * splatW.a;
        diffuseColor.rgb *= splatColor;
        `
      );
  };

  return {
    material,
    disposables: [splatMap, atlasTex, material],
  };
}
