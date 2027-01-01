import * as THREE from 'three';

export interface ParallaxMaps {
  heightMap: THREE.DataTexture;
  normalMap: THREE.DataTexture;
}

function hash2D(x: number, y: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function valueNoise2D(x: number, y: number, period: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;

  const x0 = ((xi % period) + period) % period;
  const y0 = ((yi % period) + period) % period;
  const x1 = (x0 + 1) % period;
  const y1 = (y0 + 1) % period;

  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);

  const a = hash2D(x0, y0);
  const b = hash2D(x1, y0);
  const c = hash2D(x0, y1);
  const d = hash2D(x1, y1);

  return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
}

function buildNormalFromHeight(
  heights: Float32Array,
  size: number,
  strength: number
): THREE.DataTexture {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    const ym = (y - 1 + size) % size;
    const yp = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;

      const hL = heights[y * size + xm];
      const hR = heights[y * size + xp];
      const hD = heights[ym * size + x];
      const hU = heights[yp * size + x];

      const dx = (hL - hR) * strength;
      const dy = (hD - hU) * strength;
      const dz = 1.0;
      const invLen = 1.0 / Math.sqrt(dx * dx + dy * dy + dz * dz);

      const idx = (y * size + x) * 4;
      data[idx] = Math.round((dx * invLen * 0.5 + 0.5) * 255);
      data[idx + 1] = Math.round((dy * invLen * 0.5 + 0.5) * 255);
      data[idx + 2] = Math.round((dz * invLen * 0.5 + 0.5) * 255);
      data[idx + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

function buildHeightTexture(heights: Float32Array, size: number): THREE.DataTexture {
  const data = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    const v = Math.max(0, Math.min(255, Math.round(heights[i] * 255)));
    data[i * 4] = v;
    data[i * 4 + 1] = v;
    data[i * 4 + 2] = v;
    data[i * 4 + 3] = 255;
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates a tileable procedural asphalt heightmap & tangent-space normal map
 * featuring coarse aggregate stones, micro-pitting, and longitudinal tire grooves.
 */
export function createAsphaltParallaxMaps(maxAniso: number): ParallaxMaps {
  const size = 256;
  const heights = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      // Multi-octave tileable aggregate
      const n1 = valueNoise2D(u * 16, v * 16, 16);
      const n2 = valueNoise2D(u * 32, v * 32, 32);
      const n3 = valueNoise2D(u * 64, v * 64, 64);
      const pebble = n1 * 0.48 + n2 * 0.32 + n3 * 0.2;

      // Subtle longitudinal paving/groove ripples
      const groove = Math.sin(u * Math.PI * 10) * 0.06;
      const crackNoise = Math.abs(valueNoise2D(u * 8, v * 8, 8) - 0.5);
      const crackDip = crackNoise < 0.025 ? -0.26 : 0.0;

      heights[y * size + x] = Math.max(0, Math.min(1, pebble * 0.86 + 0.1 + groove + crackDip));
    }
  }

  const heightMap = buildHeightTexture(heights, size);
  const normalMap = buildNormalFromHeight(heights, size, 2.8);
  heightMap.anisotropy = maxAniso;
  normalMap.anisotropy = maxAniso;
  return { heightMap, normalMap };
}

/**
 * Generates a tileable serrated FIA rumble-strip heightmap & normal map
 * so trackside curbs exhibit genuine 3D stepped ridges under Parallax Occlusion Mapping.
 */
export function createCurbParallaxMaps(maxAniso: number): ParallaxMaps {
  const size = 256;
  const heights = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const v = (y / size) * 8; // matches 8 curb stripes per repeat
    const ribPhase = v - Math.floor(v);
    // Trapezoidal serrated rib profile with recessed trough
    let ribH = 0.25;
    if (ribPhase >= 0.12 && ribPhase <= 0.88) {
      if (ribPhase < 0.26) {
        ribH = 0.25 + ((ribPhase - 0.12) / 0.14) * 0.72;
      } else if (ribPhase > 0.74) {
        ribH = 0.25 + ((0.88 - ribPhase) / 0.14) * 0.72;
      } else {
        ribH = 0.97;
      }
    }

    for (let x = 0; x < size; x++) {
      const u = x / size;
      const grain = valueNoise2D(u * 32, (y / size) * 32, 32) * 0.08;
      // Beveled edge drop toward inner/outer curb margins
      const edgeTaper = Math.min(1, Math.min(u, 1 - u) * 7.5);
      heights[y * size + x] = Math.max(0, Math.min(1, ribH * (0.55 + 0.45 * edgeTaper) + grain));
    }
  }

  const heightMap = buildHeightTexture(heights, size);
  const normalMap = buildNormalFromHeight(heights, size, 3.6);
  heightMap.anisotropy = maxAniso;
  normalMap.anisotropy = maxAniso;
  return { heightMap, normalMap };
}

export interface ParallaxOptions {
  heightMap: THREE.Texture;
  normalMap: THREE.Texture;
  colorRepeat: THREE.Vector2;
  detailRepeat: THREE.Vector2;
  depthScale: number;
  aoStrength: number;
}

/**
 * Extends MeshStandardMaterial via onBeforeCompile with Steep Parallax Occlusion Mapping
 * + binary secant refinement + micro-cavity self-occlusion and tangent-space normal relief.
 */
export function applyParallaxOcclusion(
  material: THREE.MeshStandardMaterial,
  opts: ParallaxOptions
): void {
  const prevCompile = material.onBeforeCompile;
  const prevKey = material.customProgramCacheKey;

  material.customProgramCacheKey = () => {
    const k = prevKey ? prevKey.call(material) : '';
    return `${k}_pom_v1`;
  };

  material.onBeforeCompile = (shader, renderer) => {
    if (prevCompile) prevCompile.call(material, shader, renderer);

    shader.uniforms.uPomHeightMap = { value: opts.heightMap };
    shader.uniforms.uPomNormalMap = { value: opts.normalMap };
    shader.uniforms.uPomColorRepeat = { value: opts.colorRepeat };
    shader.uniforms.uPomDetailRepeat = { value: opts.detailRepeat };
    shader.uniforms.uPomScale = { value: opts.depthScale };
    shader.uniforms.uPomAo = { value: opts.aoStrength };

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        /* glsl */ `
        #include <common>
        varying vec2 vPomBaseUv;
        `
      )
      .replace(
        '#include <uv_vertex>',
        /* glsl */ `
        #include <uv_vertex>
        vPomBaseUv = uv;
        `
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `
        #include <common>
        uniform sampler2D uPomHeightMap;
        uniform sampler2D uPomNormalMap;
        uniform vec2 uPomColorRepeat;
        uniform vec2 uPomDetailRepeat;
        uniform float uPomScale;
        uniform float uPomAo;

        varying vec2 vPomBaseUv;

        mat3 apexCotangentFrame( vec3 N, vec3 p, vec2 uv ) {
          vec3 dp1 = dFdx( p );
          vec3 dp2 = dFdy( p );
          vec2 duv1 = dFdx( uv );
          vec2 duv2 = dFdy( uv );

          vec3 dp2perp = cross( dp2, N );
          vec3 dp1perp = cross( N, dp1 );
          vec3 T = dp2perp * duv1.x + dp1perp * duv2.x;
          vec3 B = dp2perp * duv1.y + dp1perp * duv2.y;

          float invmax = inversesqrt( max( dot( T, T ), dot( B, B ) ) + 1e-6 );
          return mat3( T * invmax, B * invmax, N );
        }

        vec2 apexParallaxOcclusion(
          vec2 uvCoord,
          vec3 viewDirTS,
          float depthScale,
          out float outHeight,
          out float outFade
        ) {
          float fw = length( fwidth( uvCoord ) );
          outFade = 1.0 - smoothstep( 0.08, 0.34, fw );
          if ( outFade <= 0.01 ) {
            outHeight = 0.5;
            return uvCoord;
          }

          float numLayers = mix( 12.0, 6.0, abs( viewDirTS.z ) );
          float layerDepth = 1.0 / numLayers;
          float currentLayerDepth = 0.0;

          vec2 p = viewDirTS.xy / max( abs( viewDirTS.z ), 0.25 ) * ( depthScale * outFade );
          vec2 deltaUv = p / numLayers;

          vec2 currentUv = uvCoord;
          float currentHeight = texture2D( uPomHeightMap, currentUv ).r;
          float currentDepthVal = 1.0 - currentHeight;

          for ( int i = 0; i < 12; i++ ) {
            if ( float( i ) >= numLayers || currentLayerDepth >= currentDepthVal ) break;
            currentUv -= deltaUv;
            currentHeight = texture2D( uPomHeightMap, currentUv ).r;
            currentDepthVal = 1.0 - currentHeight;
            currentLayerDepth += layerDepth;
          }

          vec2 prevUv = currentUv + deltaUv;
          float prevHeight = texture2D( uPomHeightMap, prevUv ).r;
          float afterDepth = currentDepthVal - currentLayerDepth;
          float beforeDepth = ( 1.0 - prevHeight ) - ( currentLayerDepth - layerDepth );
          float weight = clamp( afterDepth / ( afterDepth - beforeDepth + 1e-5 ), 0.0, 1.0 );

          vec2 finalUv = mix( currentUv, prevUv, weight );
          outHeight = mix( currentHeight, prevHeight, weight );
          return finalUv;
        }
        `
      )
      .replace(
        '#include <map_fragment>',
        /* glsl */ `
        vec2 apexDetailUv0 = vPomBaseUv * uPomDetailRepeat;
        vec3 apexGeomN = normalize( vNormal );
        mat3 apexPomTbn = apexCotangentFrame( apexGeomN, -vViewPosition, apexDetailUv0 );
        vec3 apexV = normalize( vViewPosition );
        vec3 apexViewTS = normalize( vec3(
          dot( apexPomTbn[0], apexV ),
          dot( apexPomTbn[1], apexV ),
          dot( apexPomTbn[2], apexV )
        ) );

        float apexPomH = 0.5;
        float apexPomFade = 0.0;
        vec2 apexPomDetailUv = apexParallaxOcclusion(
          apexDetailUv0,
          apexViewTS,
          uPomScale,
          apexPomH,
          apexPomFade
        );
        vec2 apexPomColorUv = vPomBaseUv * uPomColorRepeat
          + ( ( apexPomDetailUv - apexDetailUv0 ) / uPomDetailRepeat ) * uPomColorRepeat;

        #ifdef USE_MAP
          vec4 sampledDiffuseColor = texture2D( map, apexPomColorUv );
          diffuseColor *= sampledDiffuseColor;
        #endif
        diffuseColor.rgb *= mix( 1.0, 0.62 + 0.38 * apexPomH, uPomAo * apexPomFade );
        `
      )
      .replace(
        '#include <normal_fragment_maps>',
        /* glsl */ `
        #include <normal_fragment_maps>
        vec3 apexPomMapN = texture2D( uPomNormalMap, apexPomDetailUv ).xyz * 2.0 - 1.0;
        vec3 apexPomNorm = normalize( apexPomTbn * apexPomMapN );
        normal = normalize( mix( normal, apexPomNorm, apexPomFade * 0.9 ) );
        `
      );
  };
}
