import { test, expect } from 'bun:test';
import * as THREE from 'three';
import { batchStatic } from './static-batch';
import { easeNight } from './atmosphere';

const box = (color, x, extra = {}) => {
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(1, 1, 1),
    new THREE.MeshStandardMaterial({ color, ...extra }),
  );
  mesh.position.x = x;
  return mesh;
};

test('merges matching meshes in place, keeps colours, and restores on release', () => {
  const world = new THREE.Group();
  world.position.y = -0.8;
  const root = new THREE.Group();
  world.add(root);
  const red = box('#ff0000', 2);
  const blue = box('#0000ff', -4);
  root.add(red, blue);
  const release = batchStatic(root);
  expect(red.visible || blue.visible).toBe(false);
  const batch = root.children.at(-1);
  expect(root.children.length).toBe(3);
  batch.geometry.computeBoundingBox();
  expect(batch.geometry.boundingBox.min.toArray()).toEqual([-4.5, -0.5, -0.5]);
  expect(batch.geometry.boundingBox.max.toArray()).toEqual([2.5, 0.5, 0.5]);
  expect(Array.from(batch.geometry.attributes.color.array.subarray(0, 3))).toEqual([1, 0, 0]);
  expect(Array.from(batch.geometry.attributes.color.array.subarray(-3))).toEqual([0, 0, 1]);
  release();
  expect(red.visible && blue.visible).toBe(true);
  expect(root.children).toEqual([red, blue]);
});

test('hidden originals still receive clicks, exactly once', () => {
  const root = new THREE.Group();
  root.add(box('#fff', 0), box('#eee', 3));
  batchStatic(root);
  const ray = new THREE.Raycaster(new THREE.Vector3(0.1, 5, 0.3), new THREE.Vector3(0, -1, 0));
  const hits = ray.intersectObject(root, true).filter((hit) => hit.face.normal.y > 0.5);
  expect(hits.length).toBe(1);
  expect(hits[0].object).toBe(root.children[0]);
});

test('leaves shaders, transparent and glowing-differently meshes alone', () => {
  const root = new THREE.Group();
  const glass = box('#fff', 0, { transparent: true });
  const lamp = box('#fff', 1, { emissive: '#ffaa00', emissiveIntensity: 2 });
  const water = new THREE.Mesh(new THREE.PlaneGeometry(), new THREE.ShaderMaterial());
  root.add(glass, lamp, water, box('#fff', 2), box('#ddd', 3));
  batchStatic(root);
  expect([glass, lamp, water].every((mesh) => mesh.visible)).toBe(true);
});

test('mirrored meshes keep their outside facing out', () => {
  const root = new THREE.Group();
  const mirrored = box('#fff', 0);
  mirrored.scale.x = -1;
  root.add(mirrored, box('#fff', 5));
  batchStatic(root);
  const { position, normal } = root.children.at(-1).geometry.attributes;
  const index = root.children.at(-1).geometry.index;
  const [a, b, c, n] = Array.from({ length: 4 }, () => new THREE.Vector3());
  for (let i = 0; i < index.count; i += 3) {
    a.fromBufferAttribute(position, index.getX(i));
    b.fromBufferAttribute(position, index.getX(i + 1)).sub(a);
    c.fromBufferAttribute(position, index.getX(i + 2)).sub(a);
    n.fromBufferAttribute(normal, index.getX(i));
    expect(b.cross(c).dot(n)).toBeGreaterThan(0);
  }
});

test('nightfall eases in and settles exactly', () => {
  let value = 0;
  let steps = 0;
  while (value !== 1 && steps++ < 600) {
    const next = easeNight(value, 1, 1 / 60);
    expect(next).toBeGreaterThan(value);
    value = next;
  }
  expect(value).toBe(1);
});
