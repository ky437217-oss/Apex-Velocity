import * as THREE from 'three';

export interface WindShaderUniforms {
  uWindTime: { value: number };
  uWindStrength: { value: number };
  uWindDir: { value: THREE.Vector2 };
  uHeightMax: { value: number };
  uRootY: { value: number };
}

/**
 * Patches any MeshStandardMaterial / MeshPhysicalMaterial with a traveling Perlin-like
 * multi-frequency wind gust vertex shader supporting both regular and InstancedMesh objects.
 * Root anchoring via h^2 keeps bases planted firmly on terrain or poles.
 */
export function applyWindShader(
  material: THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial,
  options?: {
    strength?: number;
    windDir?: THREE.Vector2;
    heightMax?: number;
    rootY?: number;
    flutterFreq?: number;
    cacheTag?: string;
  }
): (time: number) => void {
  const uniforms: WindShaderUniforms = {
    uWindTime: { value: 0 },
    uWindStrength: { value: options?.strength ?? 0.28 },
    uWindDir: { value: (options?.windDir ?? new THREE.Vector2(0.86, 0.51)).clone().normalize() },
    uHeightMax: { value: options?.heightMax ?? 2.2 },
    uRootY: { value: options?.rootY ?? 0.0 },
  };
  const flutterFreq = options?.flutterFreq ?? 2.4;
  const tag = options?.cacheTag ?? 'wind_v1';

  const prevCompile = material.onBeforeCompile;
  const prevKey = material.customProgramCacheKey;

  material.customProgramCacheKey = () => {
    const base = prevKey ? prevKey.call(material) : '';
    return `${base}_${tag}`;
  };

  material.onBeforeCompile = (shader, renderer) => {
    if (prevCompile) prevCompile.call(material, shader, renderer);

    shader.uniforms.uWindTime = uniforms.uWindTime;
    shader.uniforms.uWindStrength = uniforms.uWindStrength;
    shader.uniforms.uWindDir = uniforms.uWindDir;
    shader.uniforms.uHeightMax = uniforms.uHeightMax;
    shader.uniforms.uRootY = uniforms.uRootY;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        /* glsl */ `
        #include <common>
        uniform float uWindTime;
        uniform float uWindStrength;
        uniform vec2 uWindDir;
        uniform float uHeightMax;
        uniform float uRootY;
        `
      )
      .replace(
        '#include <begin_vertex>',
        /* glsl */ `
        #include <begin_vertex>
        vec4 windWorldOrigin = modelMatrix * vec4( 0.0, 0.0, 0.0, 1.0 );
        #ifdef USE_INSTANCING
          windWorldOrigin = modelMatrix * instanceMatrix * vec4( 0.0, 0.0, 0.0, 1.0 );
        #endif
        float hFrac = clamp( ( position.y - uRootY ) / max( 0.05, uHeightMax ), 0.0, 1.0 );
        float bendWeight = hFrac * hFrac;
        float travelPhase = dot( windWorldOrigin.xz, uWindDir ) * 0.14 - uWindTime * ${flutterFreq.toFixed(2)};
        float gust = sin( travelPhase ) * 0.62 + sin( travelPhase * 2.13 + windWorldOrigin.x * 0.27 ) * 0.38;
        float crossFlutter = cos( uWindTime * ${(flutterFreq * 1.45).toFixed(2)} + windWorldOrigin.z * 0.4 + position.y * 1.7 ) * 0.22;
        vec2 windPerp = vec2( -uWindDir.y, uWindDir.x );
        vec2 dispXZ = ( uWindDir * ( gust * 0.8 + 0.35 ) + windPerp * crossFlutter ) * uWindStrength * bendWeight;
        transformed.x += dispXZ.x;
        transformed.z += dispXZ.y;
        transformed.y -= length( dispXZ ) * 0.16;
        `
      );
  };

  return (time: number) => {
    uniforms.uWindTime.value = time;
  };
}
