import * as THREE from 'three';
import { fbm2, perlin2 } from './perlinNoise';

export interface VolumetricCloudSystem {
  mesh: THREE.Mesh;
  update: (camera: THREE.Camera, time: number) => void;
  dispose: () => void;
}

/**
 * Generates a tileable Perlin FBM cloud density lookup texture so volumetric
 * raymarching runs smoothly at high frame rates with organic cumulus billows.
 */
function createCloudNoiseTexture(size = 256): THREE.DataTexture {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      // Seamless periodic sampling via torus projection in 2D Perlin domain
      const nx = Math.cos(u * Math.PI * 2);
      const ny = Math.sin(u * Math.PI * 2);
      const nz = Math.cos(v * Math.PI * 2);
      const nw = Math.sin(v * Math.PI * 2);

      const macro = fbm2(nx * 2.1 + nz * 1.4, ny * 2.1 + nw * 1.4, 4) * 0.5 + 0.5;
      const wisp = perlin2(nx * 6.5 - nw * 3.1, ny * 6.5 + nz * 3.1) * 0.5 + 0.5;
      const billow = Math.max(0, Math.min(1, macro * 0.78 + wisp * 0.22));
      const detail = Math.max(0, Math.min(1, wisp));

      const idx = (y * size + x) * 4;
      data[idx] = Math.round(billow * 255);
      data[idx + 1] = Math.round(detail * 255);
      data[idx + 2] = Math.round(macro * 255);
      data[idx + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Raymarched volumetric cloud slab rendered on an atmospheric dome shell.
 * Computes Beer-Lambert optical transmittance, Henyey-Greenstein silver lining,
 * and vertical self-shadowing tinted by the active track time-of-day.
 */
export function createVolumetricCloudLayer(
  theme: 'sunset' | 'night',
  sunDirWorld: THREE.Vector3,
  isSoftwareGl: boolean
): VolumetricCloudSystem {
  const isNight = theme === 'night';
  const sunToSky = sunDirWorld.clone().negate().normalize();
  const noiseTex = createCloudNoiseTexture(256);

  const geo = new THREE.SphereGeometry(860, 40, 24);
  const uniforms = {
    uNoiseTex: { value: noiseTex },
    uSunDir: { value: sunToSky },
    uTime: { value: 0 },
    uSteps: { value: isSoftwareGl ? 6 : 14 },
    uSunColor: {
      value: new THREE.Color(isNight ? 0x93c5fd : 0xffcb8c),
    },
    uShadowColor: {
      value: new THREE.Color(isNight ? 0x0f1b33 : 0x3f242c),
    },
    uCoverage: { value: isNight ? 0.5 : 0.44 },
  };

  const mat = new THREE.ShaderMaterial({
    uniforms,
    side: THREE.BackSide,
    transparent: true,
    depthWrite: false,
    fog: false,
    vertexShader: /* glsl */ `
      varying vec3 vRayDir;
      void main() {
        vRayDir = normalize( position );
        vec4 worldPos = modelMatrix * vec4( position, 1.0 );
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uNoiseTex;
      uniform vec3 uSunDir;
      uniform float uTime;
      uniform float uSteps;
      uniform vec3 uSunColor;
      uniform vec3 uShadowColor;
      uniform float uCoverage;
      varying vec3 vRayDir;

      float sampleCloudDensity(vec3 p, float heightFrac) {
        vec2 uv = p.xz * 0.00058 + vec2( uTime * 0.006, uTime * 0.0028 );
        vec2 detailUv = p.xz * 0.0017 - vec2( uTime * 0.009, 0.0 );
        float base = texture2D( uNoiseTex, uv ).r;
        float fine = texture2D( uNoiseTex, detailUv ).g;
        float shape = mix( base, fine, 0.28 );
        // Soft rounded cumulus height envelope
        float heightEnvelope = smoothstep( 0.0, 0.24, heightFrac ) * smoothstep( 1.0, 0.35, heightFrac );
        float d = smoothstep( uCoverage, uCoverage + 0.36, shape * heightEnvelope );
        return d;
      }

      float hg(float cosTheta, float g) {
        float g2 = g * g;
        return (1.0 - g2) / (4.0 * 3.14159 * pow(max(0.001, 1.0 + g2 - 2.0 * g * cosTheta), 1.5));
      }

      void main() {
        vec3 dir = normalize( vRayDir );
        if ( dir.y < 0.025 ) discard;

        const float cloudMinY = 145.0;
        const float cloudMaxY = 265.0;
        float tMin = max( 0.0, ( cloudMinY - cameraPosition.y ) / dir.y );
        float tMax = min( 1650.0, ( cloudMaxY - cameraPosition.y ) / dir.y );
        if ( tMax <= tMin ) discard;

        float steps = uSteps;
        float dt = ( tMax - tMin ) / steps;
        vec3 sunDir = normalize( uSunDir );
        float cosTheta = dot( dir, sunDir );
        float phase = mix( hg( cosTheta, 0.65 ), hg( cosTheta, -0.2 ), 0.35 );

        float transmittance = 1.0;
        vec3 accumLight = vec3( 0.0 );

        for ( int i = 0; i < 16; i++ ) {
          if ( float( i ) >= steps || transmittance < 0.02 ) break;
          float t = tMin + ( float( i ) + 0.5 ) * dt;
          vec3 pos = cameraPosition + dir * t;
          float hFrac = clamp( ( pos.y - cloudMinY ) / ( cloudMaxY - cloudMinY ), 0.0, 1.0 );

          float density = sampleCloudDensity( pos, hFrac );
          if ( density > 0.005 ) {
            // Single sun-ward self-shadow sample
            vec3 shadowPos = pos + sunDir * 42.0;
            float shadowH = clamp( ( shadowPos.y - cloudMinY ) / ( cloudMaxY - cloudMinY ), 0.0, 1.0 );
            float occ = sampleCloudDensity( shadowPos, shadowH );
            float lightTrans = exp( -occ * 1.9 );

            vec3 litCol = mix( uShadowColor, uSunColor * ( 1.05 + phase * 1.6 ), lightTrans * 0.72 + hFrac * 0.28 );
            float stepAtten = exp( -density * dt * 0.022 );
            accumLight += transmittance * litCol * ( 1.0 - stepAtten );
            transmittance *= stepAtten;
          }
        }

        float horizonFade = smoothstep( 0.025, 0.16, dir.y );
        float alpha = ( 1.0 - transmittance ) * horizonFade * 0.92;
        if ( alpha < 0.004 ) discard;

        gl_FragColor = vec4( accumLight, alpha );
      }
    `,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = -15;

  return {
    mesh,
    update: (camera: THREE.Camera, time: number) => {
      mesh.position.copy(camera.position);
      uniforms.uTime.value = time;
    },
    dispose: () => {
      geo.dispose();
      mat.dispose();
      noiseTex.dispose();
    },
  };
}
