import * as THREE from 'three';
import type { Spray } from './spray';

/** Copies a particle pool into one instanced mesh. Returns whether any bit is
 *  alive; with none, and none last time, it leaves the buffers alone. */
export function sprayPainter() {
  const matrix = new THREE.Matrix4();
  const at = new THREE.Vector3();
  const turn = new THREE.Quaternion();
  const euler = new THREE.Euler();
  const size = new THREE.Vector3();
  const color = new THREE.Color();
  let dirty = true;
  return (mesh: THREE.InstancedMesh | null, spray: Spray) => {
    const busy = spray.bits.some((bit) => bit.life > 0);
    if (!mesh || (!busy && !dirty)) return busy;
    // Colours must exist before the first draw or the shader ignores them later.
    const first = !mesh.instanceColor;
    spray.bits.forEach((bit, i) => {
      const left = bit.life > 0 ? Math.min(1, (bit.life / bit.span) * 1.6) : 0;
      at.set(bit.x, bit.y, bit.z);
      if (bit.plank)
        size.set(bit.size * 3.4, bit.size * 0.5, bit.size).multiplyScalar(left);
      else size.setScalar(bit.size * left);
      turn.setFromEuler(
        euler.set(bit.life * bit.spin, i, bit.life * bit.spin * 0.6),
      );
      mesh.setMatrixAt(i, matrix.compose(at, turn, size));
      if (left || first) mesh.setColorAt(i, color.setHex(bit.color));
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    dirty = busy;
    return busy;
  };
}
