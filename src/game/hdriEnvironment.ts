import * as THREE from 'three';

export type HdriPreset = 'garage' | 'sunset' | 'night';

/**
 * Generates a true High-Dynamic-Range (Float32) equirectangular environment texture
 * and convolves it via PMREMGenerator for physically-based IBL across cars, metals,
 * water, and glass.
 */
export function createProceduralHdriEnvMap(
  renderer: THREE.WebGLRenderer,
  preset: HdriPreset,
  sunDir?: THREE.Vector3
): THREE.Texture {
  const width = 256;
  const height = 128;
  const data = new Float32Array(width * height * 4);

  const sunVec = sunDir
    ? sunDir.clone().negate().normalize()
    : new THREE.Vector3(0.55, 0.58, 0.6).normalize();

  for (let y = 0; y < height; y++) {
    // theta: 0 at zenith (+Y), PI at nadir (-Y)
    const v = 1 - y / (height - 1);
    const theta = (1 - v) * Math.PI;
    const sinTheta = Math.sin(theta);
    const cosTheta = Math.cos(theta);

    for (let x = 0; x < width; x++) {
      const u = x / width;
      const phi = (u - 0.5) * Math.PI * 2;
      const dx = sinTheta * Math.cos(phi);
      const dy = cosTheta;
      const dz = sinTheta * Math.sin(phi);

      let r = 0.05;
      let g = 0.06;
      let b = 0.08;

      if (preset === 'garage') {
        // Dark slate showroom surround + intense studio softbox strips
        const floorBounce = dy < 0 ? 0.08 * (1 + dy * 0.4) : 0.05;
        r = floorBounce;
        g = floorBounce * 1.1;
        b = floorBounce * 1.35;

        // Overhead studio softbox rectangle
        if (dy > 0.72 && Math.abs(dx) < 0.48 && Math.abs(dz) < 0.28) {
          r += 13.5;
          g += 14.2;
          b += 15.0;
        }
        // Warm key architectural light strip
        if (dy > 0.12 && dy < 0.45 && dx > 0.62 && Math.abs(dz) < 0.5) {
          r += 9.5;
          g += 7.8;
          b += 5.4;
        }
        // Cool cyan rim light strip
        if (dy > 0.08 && dy < 0.42 && dx < -0.55 && Math.abs(dz) < 0.45) {
          r += 1.6;
          g += 6.8;
          b += 10.5;
        }
        // Warm amber turntable accent glow near floor horizon
        if (dy > -0.18 && dy < 0.04) {
          const glow = Math.exp(-Math.pow((dy + 0.06) / 0.06, 2));
          r += glow * 2.2;
          g += glow * 1.25;
          b += glow * 0.25;
        }
      } else if (preset === 'sunset') {
        const sunDot = Math.max(0, dx * sunVec.x + dy * sunVec.y + dz * sunVec.z);
        if (dy >= 0) {
          const skyMix = Math.pow(dy, 0.55);
          // Zenith deep azure -> warm golden/amber horizon
          r = THREE.MathUtils.lerp(1.45, 0.18, skyMix);
          g = THREE.MathUtils.lerp(0.68, 0.34, skyMix);
          b = THREE.MathUtils.lerp(0.38, 0.85, skyMix);

          // Mie golden solar halo & blazing HDR sun disc
          const mie = Math.pow(sunDot, 12) * 3.8;
          const disc = Math.pow(sunDot, 180) * 26.0;
          r += mie * 1.15 + disc * 1.1;
          g += mie * 0.72 + disc * 0.92;
          b += mie * 0.32 + disc * 0.65;
        } else {
          // Warm desert sand bounce
          const bounce = Math.max(0.08, 0.35 + dy * 0.2);
          r = bounce * 0.95;
          g = bounce * 0.62;
          b = bounce * 0.42;
        }
      } else {
        // Night Harbor HDRI: deep twilight indigo + lunar glow + neon dock strips
        const moonDot = Math.max(0, dx * sunVec.x + dy * sunVec.y + dz * sunVec.z);
        if (dy >= 0) {
          const skyMix = Math.pow(dy, 0.6);
          r = THREE.MathUtils.lerp(0.18, 0.04, skyMix);
          g = THREE.MathUtils.lerp(0.28, 0.07, skyMix);
          b = THREE.MathUtils.lerp(0.55, 0.19, skyMix);

          const corona = Math.pow(moonDot, 18) * 1.8 + Math.pow(moonDot, 220) * 10.0;
          r += corona * 0.7;
          g += corona * 0.88;
          b += corona * 1.1;

          // Dockside sodium-amber & cyan floodlight spikes along horizon
          if (dy < 0.22) {
            const azimuthWaves = Math.pow(Math.max(0, Math.sin(phi * 6)), 10);
            const band = Math.exp(-Math.pow((dy - 0.07) / 0.05, 2));
            r += azimuthWaves * band * 4.5;
            g += azimuthWaves * band * 6.2;
            b += azimuthWaves * band * 9.5;
          }
        } else {
          r = 0.05;
          g = 0.09;
          b = 0.16;
        }
      }

      const idx = (y * width + x) * 4;
      data[idx] = r;
      data[idx + 1] = g;
      data[idx + 2] = b;
      data[idx + 3] = 1.0;
    }
  }

  const equirect = new THREE.DataTexture(
    data,
    width,
    height,
    THREE.RGBAFormat,
    THREE.FloatType
  );
  equirect.mapping = THREE.EquirectangularReflectionMapping;
  equirect.minFilter = THREE.LinearFilter;
  equirect.magFilter = THREE.LinearFilter;
  equirect.generateMipmaps = false;
  equirect.needsUpdate = true;

  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const envRT = pmrem.fromEquirectangular(equirect);
  equirect.dispose();
  pmrem.dispose();
  return envRT.texture;
}
