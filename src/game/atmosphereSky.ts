import * as THREE from 'three';

export interface AtmosphereSkySystem {
  mesh: THREE.Mesh;
  update: (camera: THREE.Camera, time: number) => void;
  dispose: () => void;
}

/**
 * Physically-inspired Rayleigh + Mie atmospheric scattering sky dome centered on
 * the camera, matching the directional sun vector and horizon fog.
 */
export function createAtmosphereSkyDome(
  theme: 'sunset' | 'night',
  sunDirWorld: THREE.Vector3
): AtmosphereSkySystem {
  const isNight = theme === 'night';
  const sunToSky = sunDirWorld.clone().negate().normalize();

  const geo = new THREE.SphereGeometry(960, 48, 32);
  const uniforms = {
    uSunDir: { value: sunToSky },
    uIsNight: { value: isNight ? 1.0 : 0.0 },
    uTime: { value: 0 },
    uHorizonColor: { value: new THREE.Color(isNight ? 0x070b14 : 0x261d1c) },
  };

  const mat = new THREE.ShaderMaterial({
    uniforms,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    vertexShader: /* glsl */ `
      varying vec3 vWorldDir;
      void main() {
        vWorldDir = normalize( position );
        vec4 worldPos = modelMatrix * vec4( position, 1.0 );
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uSunDir;
      uniform float uIsNight;
      uniform float uTime;
      uniform vec3 uHorizonColor;
      varying vec3 vWorldDir;

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      float hgPhase(float cosTheta, float g) {
        float g2 = g * g;
        return (1.0 - g2) / (4.0 * 3.1415926 * pow(max(0.001, 1.0 + g2 - 2.0 * g * cosTheta), 1.5));
      }

      void main() {
        vec3 dir = normalize( vWorldDir );
        float elev = clamp( dir.y, 0.0, 1.0 );
        float cosSun = dot( dir, normalize( uSunDir ) );

        // Optical air mass approximation near horizon
        float opticalDepth = 1.0 / ( elev + 0.12 );
        vec3 betaRayleigh = vec3( 0.055, 0.135, 0.34 ) * opticalDepth;
        vec3 transmittance = exp( -betaRayleigh * 0.48 );

        vec3 rayleighSky;
        vec3 mieGlow;
        if ( uIsNight > 0.5 ) {
          vec3 zenithCol = vec3( 0.015, 0.032, 0.088 );
          vec3 horizonGlow = vec3( 0.06, 0.14, 0.27 );
          rayleighSky = mix( horizonGlow, zenithCol, pow( elev, 0.52 ) );
          float moonMie = hgPhase( cosSun, 0.78 ) * 0.22;
          float moonDisc = smoothstep( 0.9985, 0.9996, cosSun ) * 2.2;
          mieGlow = vec3( 0.62, 0.84, 1.0 ) * ( moonMie + moonDisc );

          // Crisp twinkling starfield above horizon haze
          vec2 starUv = dir.xz / ( elev + 0.35 ) * 72.0;
          vec2 cell = floor( starUv );
          vec2 f = fract( starUv ) - 0.5;
          float rnd = hash21( cell );
          if ( rnd > 0.968 ) {
            float d = length( f );
            float twinkle = 0.65 + 0.35 * sin( uTime * 2.8 + rnd * 90.0 );
            float star = smoothstep( 0.18, 0.0, d ) * smoothstep( 0.08, 0.35, elev ) * twinkle;
            rayleighSky += vec3( 0.82, 0.92, 1.0 ) * star * 1.15;
          }
        } else {
          // Warm Sunset Canyon Rayleigh + Mie golden scattering
          vec3 zenithCol = vec3( 0.075, 0.185, 0.42 );
          vec3 midSky = vec3( 0.42, 0.26, 0.29 );
          vec3 horizonBand = vec3( 0.94, 0.44, 0.18 );
          rayleighSky = mix( horizonBand, midSky, smoothstep( 0.0, 0.22, elev ) );
          rayleighSky = mix( rayleighSky, zenithCol, smoothstep( 0.18, 0.78, elev ) );
          rayleighSky *= mix( vec3( 1.0 ), transmittance + vec3( 0.35 ), 0.32 );

          float mie = hgPhase( cosSun, 0.76 ) * 0.58;
          float sunDisc = smoothstep( 0.998, 0.9994, cosSun ) * 3.8;
          mieGlow = vec3( 1.0, 0.76, 0.42 ) * mie + vec3( 1.0, 0.93, 0.78 ) * sunDisc;
        }

        vec3 skyColor = rayleighSky + mieGlow * smoothstep( -0.05, 0.12, dir.y );

        // Blend lower hemisphere smoothly into scene fog color
        float fogBlend = smoothstep( 0.06, -0.04, dir.y );
        skyColor = mix( skyColor, uHorizonColor, fogBlend );

        gl_FragColor = vec4( skyColor, 1.0 );
      }
    `,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = -20;

  return {
    mesh,
    update: (camera: THREE.Camera, time: number) => {
      mesh.position.copy(camera.position);
      uniforms.uTime.value = time;
    },
    dispose: () => {
      geo.dispose();
      mat.dispose();
    },
  };
}
