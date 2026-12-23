import * as THREE from 'three';

/** Only plain opaque standard materials merge; everything else keeps drawing itself. */
function batchable(object: THREE.Object3D): object is THREE.Mesh<
  THREE.BufferGeometry,
  THREE.MeshStandardMaterial
> {
  const mesh = object as THREE.Mesh;
  if (
    !mesh.isMesh ||
    !mesh.visible ||
    (mesh as THREE.InstancedMesh).isInstancedMesh ||
    (mesh as THREE.SkinnedMesh).isSkinnedMesh ||
    Array.isArray(mesh.material)
  )
    return false;
  const material = mesh.material as THREE.MeshStandardMaterial;
  return (
    material.type === 'MeshStandardMaterial' &&
    !material.transparent &&
    !material.map &&
    !material.wireframe &&
    !!mesh.geometry.attributes.position &&
    !!mesh.geometry.attributes.normal
  );
}

function keyOf(mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>) {
  const m = mesh.material;
  const glow = m.emissiveIntensity > 0 && m.emissive.getHex() > 0;
  return [
    m.roughness,
    m.metalness,
    m.side,
    m.flatShading,
    glow ? `${m.emissive.getHexString()}@${m.emissiveIntensity}` : '-',
    mesh.castShadow,
    mesh.receiveShadow,
  ].join('|');
}

/** Bakes transforms into vertices and colours into a vertex attribute. */
export function mergeMeshes(
  meshes: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>[],
  toRoot: THREE.Matrix4,
) {
  let vertices = 0;
  let indices = 0;
  for (const { geometry } of meshes) {
    vertices += geometry.attributes.position.count;
    indices += geometry.index?.count ?? geometry.attributes.position.count;
  }
  const position = new Float32Array(vertices * 3);
  const normal = new Float32Array(vertices * 3);
  const color = new Float32Array(vertices * 3);
  const index = new Uint32Array(indices);
  const matrix = new THREE.Matrix4();
  const normalMatrix = new THREE.Matrix3();
  const v = new THREE.Vector3();
  let vertexAt = 0;
  let indexAt = 0;
  for (const mesh of meshes) {
    const { geometry, material } = mesh;
    const p = geometry.attributes.position;
    const n = geometry.attributes.normal;
    matrix.multiplyMatrices(toRoot, mesh.matrixWorld);
    normalMatrix.getNormalMatrix(matrix);
    for (let i = 0; i < p.count; i++) {
      const at = (vertexAt + i) * 3;
      v.fromBufferAttribute(p, i).applyMatrix4(matrix).toArray(position, at);
      v.fromBufferAttribute(n, i).applyMatrix3(normalMatrix).normalize().toArray(normal, at);
      material.color.toArray(color, at);
    }
    // A mirrored transform reverses winding, which would cull the visible side.
    const flip = matrix.determinant() < 0;
    const count = geometry.index?.count ?? p.count;
    for (let i = 0; i < count; i++) {
      const from = flip ? i - (i % 3) + (2 - (i % 3)) : i;
      index[indexAt + i] = vertexAt + (geometry.index?.getX(from) ?? from);
    }
    vertexAt += p.count;
    indexAt += count;
  }
  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(position, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
  merged.setAttribute('color', new THREE.BufferAttribute(color, 3));
  merged.setIndex(new THREE.BufferAttribute(index, 1));
  return merged;
}

/** Returns a function that restores the authored meshes and frees the batch. */
export function batchStatic(root: THREE.Object3D) {
  root.updateWorldMatrix(true, true);
  const toRoot = root.matrixWorld.clone().invert();
  const groups = new Map<
    string,
    THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>[]
  >();
  root.traverse((object) => {
    if (!batchable(object)) return;
    const key = keyOf(object);
    const group = groups.get(key);
    if (group) group.push(object);
    else groups.set(key, [object]);
  });
  const hidden: THREE.Object3D[] = [];
  const batches: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>[] = [];
  for (const meshes of groups.values()) {
    if (meshes.length < 2) continue;
    const [first] = meshes;
    const material = first.material.clone();
    material.color.set('#ffffff');
    material.vertexColors = true;
    const batch = new THREE.Mesh(mergeMeshes(meshes, toRoot), material);
    batch.castShadow = first.castShadow;
    batch.receiveShadow = first.receiveShadow;
    // The hidden originals still answer clicks, with their own handlers.
    batch.raycast = () => {};
    batches.push(batch);
    for (const mesh of meshes) {
      mesh.visible = false;
      mesh.matrixAutoUpdate = false;
      hidden.push(mesh);
    }
  }
  if (batches.length) root.add(...batches);
  return () => {
    for (const mesh of hidden) {
      mesh.visible = true;
      mesh.matrixAutoUpdate = true;
    }
    for (const batch of batches) {
      batch.removeFromParent();
      batch.geometry.dispose();
      batch.material.dispose();
    }
  };
}
