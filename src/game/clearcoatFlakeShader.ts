import * as THREE from 'three';
import type { PaintFinish } from '../shared/types';

export interface ClearcoatPaintOptions {
  map: THREE.Texture;
  paintColor: string;
  accentColor: string;
  paintFinish: PaintFinish;
  flakeIntensity: number;
}

const _baseCol = new THREE.Color();
const _accentCol = new THREE.Color();
const _flakeTint = new THREE.Color();
const _pearlTint = new THREE.Color();
const _hsl = { h: 0, s: 0, l: 0 };

/**
 * Creates a MeshPhysicalMaterial extended via onBeforeCompile with a procedural
 * 3D object-space metallic & pearlescent clearcoat flake shader.
 *
 * The outer clearcoat layer uses Three.js's unperturbed `nonPerturbedNormal`
 * for razor-sharp studio & sky reflections, while the underlying metallic
 * basecoat normal, roughness, and albedo are modulated by a two-scale 3D
 * anti-aliased micro-flake lattice with view-dependent Fresnel color-flop.
 */
export function createClearcoatFlakeMaterial(
  opts: ClearcoatPaintOptions
): THREE.MeshPhysicalMaterial {
  const isMatte = opts.paintFinish === 'matte';
  const isGloss = opts.paintFinish === 'gloss';
  const isPearl = opts.paintFinish === 'pearl';
  const isMetallic = opts.paintFinish === 'metallic';

  const userFlake = Math.max(0, Math.min(1.5, opts.flakeIntensity));
  const finishMultiplier = isMatte ? 0.22 : isGloss ? 0.3 : isPearl ? 1.2 : 1.0;
  const effectiveFlake = userFlake * finishMultiplier;

  _baseCol.set(opts.paintColor);
  _accentCol.set(opts.accentColor);

  // Flake highlight tint: bright metallic silver warmed/cooled toward base paint
  _flakeTint.setHex(0xffffff).lerp(_baseCol, isPearl ? 0.28 : 0.38);
  _flakeTint.multiplyScalar(1.25);

  // Pearlescent grazing flop color shifts hue toward iridescent cyan/gold or accent
  _baseCol.getHSL(_hsl);
  if (isPearl) {
    _pearlTint.setHSL((_hsl.h + 0.14) % 1, Math.min(1, _hsl.s * 1.15 + 0.15), 0.62);
    _pearlTint.lerp(_accentCol, 0.35);
  } else {
    _pearlTint.copy(_baseCol).lerp(_flakeTint, 0.45);
  }

  const mat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    map: opts.map,
    roughness: isMatte ? 0.56 : isGloss ? 0.13 : isPearl ? 0.21 : 0.23,
    metalness: isMatte ? 0.28 : isGloss ? 0.32 : isPearl ? 0.72 : 0.84,
    clearcoat: isMatte ? 0.1 : 1.0,
    clearcoatRoughness: isMatte ? 0.48 : isGloss ? 0.045 : 0.06,
    ior: 1.54,
    specularIntensity: isMatte ? 0.55 : 1.0,
    envMapIntensity: isMatte ? 0.85 : 1.28,
  });

  const uniforms = {
    uFlakeDensity: { value: isPearl ? 72.0 : 86.0 },
    uFlakeIntensity: { value: effectiveFlake },
    uFlakePerturb: { value: isMatte ? 0.12 : isPearl ? 0.34 : 0.28 },
    uPearlFlop: { value: isPearl ? 0.72 : isMetallic ? 0.28 : 0.12 },
    uFlakeTint: { value: _flakeTint.clone() },
    uPearlTint: { value: _pearlTint.clone() },
  };

  mat.userData.flakeUniforms = uniforms;
  mat.customProgramCacheKey = () => 'apex_clearcoat_flake_v1';

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uFlakeDensity = uniforms.uFlakeDensity;
    shader.uniforms.uFlakeIntensity = uniforms.uFlakeIntensity;
    shader.uniforms.uFlakePerturb = uniforms.uFlakePerturb;
    shader.uniforms.uPearlFlop = uniforms.uPearlFlop;
    shader.uniforms.uFlakeTint = uniforms.uFlakeTint;
    shader.uniforms.uPearlTint = uniforms.uPearlTint;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        /* glsl */ `
        #include <common>
        varying vec3 vFlakeObjPos;
        varying vec3 vFlakeViewNorm;
        `
      )
      .replace(
        '#include <begin_vertex>',
        /* glsl */ `
        #include <begin_vertex>
        vFlakeObjPos = position;
        vFlakeViewNorm = normalize( transformedNormal );
        `
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `
        #include <common>
        uniform float uFlakeDensity;
        uniform float uFlakeIntensity;
        uniform float uFlakePerturb;
        uniform float uPearlFlop;
        uniform vec3 uFlakeTint;
        uniform vec3 uPearlTint;

        varying vec3 vFlakeObjPos;
        varying vec3 vFlakeViewNorm;

        // Sin-free 3D hash for crisp, precision-safe micro-flakes
        vec3 apexHash33( vec3 p3 ) {
          p3 = fract( p3 * vec3( 0.1031, 0.1030, 0.0973 ) );
          p3 += dot( p3, p3.yxz + 33.33 );
          return fract( ( p3.xxy + p3.yxx ) * p3.zyx );
        }

        struct ApexFlakeSample {
          vec2 tilt;
          float sparkle;
          float aaFade;
        };

        ApexFlakeSample apexSampleLayer( vec3 p, float scale ) {
          vec3 sp = p * scale;
          vec3 cell = floor( sp );
          vec3 f = fract( sp );
          vec3 h1 = apexHash33( cell );
          vec3 h2 = apexHash33( cell + vec3( 19.7, 37.3, 11.9 ) );

          vec3 center = 0.22 + 0.56 * h1;
          float dist = length( f - center );
          float disk = 1.0 - smoothstep( 0.16, 0.44, dist );
          float activeMask = step( 0.36, h2.z );

          vec2 tilt = ( h2.xy * 2.0 - 1.0 ) * disk * activeMask;
          float sparkle = disk * activeMask * ( 0.45 + 0.55 * h1.z );

          float fw = length( fwidth( sp ) );
          float aaFade = 1.0 - smoothstep( 0.55, 1.85, fw );

          return ApexFlakeSample( tilt * aaFade, sparkle * aaFade, aaFade );
        }

        ApexFlakeSample apexEvalFlake( vec3 objPos, float density ) {
          ApexFlakeSample coarse = apexSampleLayer( objPos, density );
          ApexFlakeSample fine = apexSampleLayer( objPos + vec3( 13.7, 7.1, 29.3 ), density * 1.8 );
          return ApexFlakeSample(
            coarse.tilt * 0.72 + fine.tilt * 0.48,
            clamp( coarse.sparkle * 0.78 + fine.sparkle * 0.58, 0.0, 1.25 ),
            max( coarse.aaFade, fine.aaFade * 0.7 )
          );
        }
        `
      )
      .replace(
        '#include <color_fragment>',
        /* glsl */ `
        #include <color_fragment>
        ApexFlakeSample apexFlake = apexEvalFlake( vFlakeObjPos, uFlakeDensity );
        vec3 apexViewDir = normalize( vViewPosition );
        vec3 apexGeomNorm = normalize( vFlakeViewNorm );
        float apexNdotV = clamp( dot( apexGeomNorm, apexViewDir ), 0.0, 1.0 );
        float apexFresnel = pow( 1.0 - apexNdotV, 2.5 );

        // Two-tone clearcoat pigment color-flop + subtle basecoat depth
        diffuseColor.rgb *= mix( 0.88, 1.04, apexNdotV );
        diffuseColor.rgb = mix( diffuseColor.rgb, uPearlTint, apexFresnel * uPearlFlop * 0.58 );
        diffuseColor.rgb = mix( diffuseColor.rgb, uFlakeTint, apexFlake.sparkle * 0.24 * uFlakeIntensity );
        `
      )
      .replace(
        '#include <roughnessmap_fragment>',
        /* glsl */ `
        #include <roughnessmap_fragment>
        roughnessFactor = clamp( roughnessFactor - apexFlake.sparkle * 0.16 * uFlakeIntensity, 0.06, 1.0 );
        `
      )
      .replace(
        '#include <normal_fragment_maps>',
        /* glsl */ `
        #include <normal_fragment_maps>
        vec3 apexUp = abs( normal.y ) < 0.92 ? vec3( 0.0, 1.0, 0.0 ) : vec3( 1.0, 0.0, 0.0 );
        vec3 apexTan = normalize( cross( apexUp, normal ) );
        vec3 apexBitan = cross( normal, apexTan );
        // Perturb ONLY the basecoat normal; clearcoatNormal keeps nonPerturbedNormal
        normal = normalize( normal + ( apexTan * apexFlake.tilt.x + apexBitan * apexFlake.tilt.y ) * uFlakePerturb * uFlakeIntensity );
        `
      )
      .replace(
        '#include <opaque_fragment>',
        /* glsl */ `
        // Sub-clearcoat micro-flake glint sparkles
        vec3 apexKeyHalf = normalize( normalize( vec3( 0.44, 0.78, 0.44 ) ) + apexViewDir );
        vec3 apexRimHalf = normalize( normalize( vec3( -0.58, 0.44, 0.36 ) ) + apexViewDir );
        float apexGlint = pow( max( dot( normal, apexKeyHalf ), 0.0 ), 105.0 ) * 1.15
                        + pow( max( dot( normal, apexRimHalf ), 0.0 ), 78.0 ) * 0.65;
        float apexGlintMask = apexFlake.sparkle * uFlakeIntensity * ( 1.0 - 0.35 * apexFresnel );
        outgoingLight += mix( uFlakeTint, uPearlTint, apexFresnel * 0.65 ) * apexGlint * apexGlintMask;
        #include <opaque_fragment>
        `
      );
  };

  return mat;
}
