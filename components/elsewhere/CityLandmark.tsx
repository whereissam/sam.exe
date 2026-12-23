'use client';
import { useEffect, useMemo } from 'react';
import * as T from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
type V = [number, number, number];
/** Authored architectural silhouettes, batched by material for the whole railway. */
export function buildLandmark(city: string) {
  const buckets = new Map<string, T.BufferGeometry[]>();
  const add = (g: T.BufferGeometry, p: V, c: string) => {
    g.translate(...p);
    const list = buckets.get(c) ?? [];
    list.push(g);
    buckets.set(c, list);
  };
  const box = (p: V, s: V, c: string) => add(new T.BoxGeometry(...s), p, c);
  const cyl = (
    p: V,
    top: number,
    bottom: number,
    h: number,
    c: string,
    n = 20,
  ) => add(new T.CylinderGeometry(top, bottom, h, n), p, c);
  const beam = (a: V, b: V, r: number, c: string) => {
    const start = new T.Vector3(...a),
      end = new T.Vector3(...b),
      v = end.clone().sub(start);
    const g = new T.CylinderGeometry(r, r, v.length(), 6);
    g.applyQuaternion(
      new T.Quaternion().setFromUnitVectors(
        new T.Vector3(0, 1, 0),
        v.normalize(),
      ),
    );
    add(g, start.add(end).multiplyScalar(0.5).toArray() as V, c);
  };
  const oval = (p: V, s: V, c: string) => {
    const g = new T.SphereGeometry(1, 10, 8);
    g.scale(...s);
    add(g, p, c);
  };
  const stone = '#d8c9a9',
    edge = '#eee1c4',
    glass = '#4e777a',
    bronze = '#668b78';
  const windows = (
    w: number,
    d: number,
    y: number,
    h: number,
    rows: number,
    cols: number,
  ) => {
    for (let row = 0; row < rows; row++)
      for (let col = 0; col < cols; col++) {
        const yy = y - h / 2 + ((row + 0.5) * h) / rows,
          xx = -w / 2 + ((col + 0.5) * w) / cols;
        for (const side of [-1, 1])
          box(
            [xx, yy, side * (d / 2 + 0.006)],
            [(w / cols) * 0.48, (h / rows) * 0.63, 0.015],
            glass,
          );
      }
    for (const side of [-1, 1])
      for (let row = 0; row < rows; row++)
        for (let col = 0; col < 3; col++)
          box(
            [
              side * (w / 2 + 0.006),
              y - h / 2 + ((row + 0.5) * h) / rows,
              -d / 2 + ((col + 0.5) * d) / 3,
            ],
            [0.015, (h / rows) * 0.63, (d / 3) * 0.48],
            glass,
          );
  };
  if (city === 'Berlin') {
    box([0, 0.12, 0], [5.65, 0.24, 2], stone);
    for (const z of [-0.55, 0.55])
      for (const x of [-2.2, -1.32, -0.44, 0.44, 1.32, 2.2]) {
        box([x, 0.3, z], [0.47, 0.14, 0.48], edge);
        cyl([x, 1.72, z], 0.16, 0.22, 2.7, stone, 24);
        for (let j = 0; j < 12; j++) {
          const a = (j * Math.PI) / 6;
          beam(
            [x + Math.sin(a) * 0.195, 0.46, z + Math.cos(a) * 0.195],
            [x + Math.sin(a) * 0.15, 3.03, z + Math.cos(a) * 0.15],
            0.012,
            '#b9aa8c',
          );
        }
        cyl([x, 3.12, z], 0.27, 0.18, 0.16, edge);
        box([x, 3.24, z], [0.54, 0.14, 0.59], edge);
      }
    box([0, 3.45, 0], [5.65, 0.3, 1.65], stone);
    box([0, 3.65, 0], [5.85, 0.12, 1.85], edge);
    box([0, 3.94, 0], [5.35, 0.48, 1.5], stone);
    for (let i = 0; i < 21; i++)
      for (const z of [-0.765, 0.765])
        box([-2.5 + i * 0.25, 3.93, z], [0.06, 0.29, 0.05], '#bba98a');
    box([0, 4.23, 0], [5.72, 0.13, 1.78], edge);
    box([0, 4.39, 0], [1.95, 0.22, 1.12], stone);
    // Four horses and chariot form the copper Quadriga silhouette.
    for (const x of [-0.63, -0.21, 0.21, 0.63]) {
      oval([x, 4.8, 0.12], [0.14, 0.2, 0.33], bronze);
      beam([x, 4.83, 0.28], [x, 5.14, 0.39], 0.09, bronze);
      oval([x, 5.18, 0.43], [0.1, 0.11, 0.15], bronze);
      for (const dx of [-0.08, 0.08])
        for (const z of [-0.1, 0.3])
          beam([x + dx, 4.72, z], [x + dx, 4.5, z + 0.07], 0.035, bronze);
    }
    box([0, 4.7, -0.47], [0.65, 0.42, 0.32], bronze);
    oval([0, 5.12, -0.5], [0.13, 0.3, 0.13], bronze);
    oval([0, 5.47, -0.5], [0.1, 0.12, 0.1], bronze);
    beam([0.16, 4.94, -0.5], [0.35, 5.75, -0.5], 0.022, bronze);
    for (const x of [-0.4, 0.4]) {
      const g = new T.TorusGeometry(0.19, 0.035, 6, 16);
      g.rotateY(Math.PI / 2);
      add(g, [x, 4.65, -0.43], bronze);
    }
  } else if (city === 'Taipei') {
    box([0, 0.3, 0], [2.65, 0.6, 2.35], stone);
    box([0, 1, 0], [1.65, 1.4, 1.5], glass);
    for (let i = 0; i < 8; i++) {
      const y = 1.8 + i * 0.64;
      const g = new T.CylinderGeometry(0.91, 0.72, 0.61, 4);
      g.rotateY(Math.PI / 4);
      add(g, [0, y, 0], '#648c87');
      box([0, y + 0.3, 0], [1.36, 0.055, 1.36], bronze);
      for (let j = 0; j < 4; j++)
        box(
          [0, y - 0.21 + j * 0.13, 0.57 + j * 0.025],
          [1.12 + j * 0.035, 0.025, 0.035],
          '#bad0bc',
        );
      for (const side of [-1, 1])
        beam(
          [side * 0.51, y - 0.3, 0.51],
          [side * 0.64, y + 0.3, 0.64],
          0.025,
          edge,
        );
    }
    box([0, 7.1, 0], [0.86, 0.9, 0.86], glass);
    cyl([0, 7.84, 0], 0.12, 0.29, 0.65, bronze);
    beam([0, 8.15, 0], [0, 8.95, 0], 0.035, edge);
    box([0, 0.5, 1.19], [0.65, 0.8, 0.03], glass);
    for (const x of [-0.4, 0, 0.4])
      box([x, 0.5, 1.22], [0.035, 0.8, 0.035], edge);
    for (const x of [-0.86, 0.86]) {
      const g = new T.TorusGeometry(0.15, 0.035, 6, 20);
      add(g, [x, 1.45, 0.78], bronze);
    }
  } else if (city === 'Tokyo') {
    const levels = [
      [0.1, 1.48],
      [2.6, 0.78],
      [3.3, 0.62],
      [5.25, 0.3],
      [6.3, 0.16],
    ];
    for (let i = 0; i < levels.length - 1; i++) {
      const [y, w] = levels[i],
        [top, tw] = levels[i + 1],
        color = i % 2 ? '#eee5cd' : '#b56349';
      for (const sx of [-1, 1])
        for (const sz of [-1, 1])
          beam(
            [sx * w, y, sz * w],
            [sx * tw, top, sz * tw],
            i < 2 ? 0.07 : 0.045,
            color,
          );
      for (let row = 0; row < 4; row++) {
        const a = row / 4,
          b = (row + 1) / 4,
          ya = y + (top - y) * a,
          yb = y + (top - y) * b,
          wa = w + (tw - w) * a,
          wb = w + (tw - w) * b;
        for (const side of [-1, 1]) {
          beam([-wa, ya, side * wa], [wb, yb, side * wb], 0.025, color);
          beam([wa, ya, side * wa], [-wb, yb, side * wb], 0.025, color);
          beam([side * wa, ya, -wa], [side * wb, yb, wb], 0.025, color);
          beam([side * wa, ya, wa], [side * wb, yb, -wb], 0.025, color);
        }
      }
    }
    for (const [y, w] of [
      [3, 1],
      [5.55, 0.44],
    ]) {
      box([0, y, 0], [w * 2, 0.36, w * 2], edge);
      box([0, y, 0], [w * 2 + 0.02, 0.19, w * 2 + 0.02], glass);
      box([0, y + 0.22, 0], [w * 2 + 0.15, 0.08, w * 2 + 0.15], '#b56349');
    }
    for (let i = 0; i < 7; i++)
      cyl(
        [0, 6.45 + i * 0.25, 0],
        0.065,
        0.085,
        0.25,
        i % 2 ? edge : '#b56349',
        12,
      );
    for (const x of [-1.48, 1.48])
      for (const z of [-1.48, 1.48])
        box([x, 0.15, z], [0.42, 0.3, 0.42], stone);
  } else {
    const tiers = [
      [0.6, 1.2, 3, 2.25],
      [1.65, 0.9, 2.55, 1.95],
      [3.35, 2.5, 1.9, 1.5],
      [5.12, 1.05, 1.48, 1.18],
      [6, 0.72, 1.08, 0.9],
      [6.65, 0.58, 0.7, 0.66],
    ];
    for (const [y, h, w, d] of tiers) {
      box([0, y, 0], [w, h, d], stone);
      windows(
        w,
        d,
        y,
        h,
        Math.max(2, Math.round(h / 0.25)),
        Math.max(3, Math.round(w / 0.23)),
      );
      box([0, y + h / 2, 0], [w + 0.08, 0.06, d + 0.08], edge);
    }
    for (const x of [-0.66, -0.22, 0.22, 0.66])
      box([x, 3.4, 0.78], [0.045, 2.6, 0.06], edge);
    cyl([0, 7.1, 0], 0.19, 0.3, 0.5, '#b9beb4', 8);
    cyl([0, 7.6, 0], 0.055, 0.15, 0.5, edge, 12);
    beam([0, 7.85, 0], [0, 8.65, 0], 0.025, edge);
    box([0, 0.46, 1.14], [0.7, 0.9, 0.04], glass);
    for (const x of [-0.4, 0.4]) box([x, 0.5, 1.18], [0.09, 1, 0.09], edge);
  }
  const group = new T.Group();
  for (const [color, geometries] of buckets) {
    const merged = mergeGeometries(geometries);
    const mesh = new T.Mesh(
      merged,
      new T.MeshStandardMaterial({ color, roughness: 0.72 }),
    );
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
    geometries.forEach((g) => g.dispose());
  }
  return group;
}
export default function CityLandmark({ city }: { city: string }) {
  const model = useMemo(() => buildLandmark(city), [city]);
  useEffect(
    () => () =>
      model.traverse((o) => {
        if (o instanceof T.Mesh) {
          o.geometry.dispose();
          (o.material as T.Material).dispose();
        }
      }),
    [model],
  );
  return <primitive object={model} position={[0, 0, -5.8]} />;
}
