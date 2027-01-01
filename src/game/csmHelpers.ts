import * as THREE from 'three';
import type { CSM } from 'three/examples/jsm/csm/CSM.js';

const csmPatchedMaterials = new WeakSet<THREE.Material>();

/**
 * Attaches Cascaded Shadow Maps (CSM) support to every MeshStandardMaterial /
 * MeshPhysicalMaterial in an object subtree while preserving existing
 * `onBeforeCompile` shader extensions (clearcoat flake, POM, leaf translucency).
 */
export function applyCsmToObject(csm: CSM | null, root: THREE.Object3D): void {
  if (!csm) return;

  root.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (!mesh.isMesh || !mesh.material) return;

    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const mat of mats) {
      if (csmPatchedMaterials.has(mat)) continue;
      if (
        !(mat instanceof THREE.MeshStandardMaterial) &&
        !(mat instanceof THREE.MeshPhysicalMaterial)
      ) {
        continue;
      }

      csmPatchedMaterials.add(mat);
      const prevCompile = mat.onBeforeCompile;
      const prevKey = mat.customProgramCacheKey;

      csm.setupMaterial(mat);
      const csmCompile = mat.onBeforeCompile;

      mat.onBeforeCompile = (shader, renderer) => {
        if (prevCompile) prevCompile.call(mat, shader, renderer);
        if (csmCompile) csmCompile.call(mat, shader, renderer);
      };

      mat.customProgramCacheKey = () => {
        const k = prevKey ? prevKey.call(mat) : '';
        return `${k}_csm_${csm.cascades}`;
      };
    }
  });
}
