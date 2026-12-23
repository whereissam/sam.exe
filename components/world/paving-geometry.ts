import * as THREE from 'three';
import { CITY_WATER_ANGLES } from './city-layout';
/** Exact parallel-sided openings cut through the paving slab. */
export function pavingGeometry(inner: number, outer: number, width: number) {
  const inside = Math.max(inner, 1.9),
    half = width / 2;
  const shapes = CITY_WATER_ANGLES.map((angle, i) => {
    const next = CITY_WATER_ANGLES[i + 1] ?? CITY_WATER_ANGLES[0] + Math.PI * 2;
    const shape = new THREE.Shape();
    const a = angle - Math.PI / 2 + Math.asin(half / outer),
      b = next - Math.PI / 2 - Math.asin(half / outer);
    shape.absarc(0, 0, outer, a, b, false);
    const ib = next - Math.PI / 2 - Math.asin(half / inside),
      ia = angle - Math.PI / 2 + Math.asin(half / inside);
    shape.lineTo(Math.cos(ib) * inside, Math.sin(ib) * inside);
    shape.absarc(0, 0, inside, ib, ia, true);
    shape.closePath();
    return shape;
  });
  return new THREE.ExtrudeGeometry(shapes, {
    depth: 0.28,
    bevelEnabled: false,
    curveSegments: 72,
  });
}
