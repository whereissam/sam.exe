'use client';
import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { CITY_CENTER } from './city-layout';
import { CITY_RAMPS, RAMP_STOPS, SLIPWAY } from './driving';
import { tint } from './SeaScenery';

type Strip = {
  inner: number;
  outer: number;
  from: number;
  to: number;
  top: (t: number) => number;
  /** Sides reach down to here; without it the strip is only a painted surface. */
  base?: number;
  color: string;
  stripe?: string;
};
/** A band of paving bent round the city, optionally with solid sides. */
function strip({ inner, outer, from, to, top, base, color, stripe }: Strip) {
  const steps = Math.max(2, Math.ceil(Math.abs(to - from) * 40));
  const positions: number[] = [];
  const colors: number[] = [];
  const at = (radius: number, t: number, y: number) => {
    const angle = from + (to - from) * t;
    return [
      Math.sin(angle) * radius,
      y,
      CITY_CENTER.z + Math.cos(angle) * radius,
    ];
  };
  const flip = to < from;
  const quad = (
    a: number[],
    b: number[],
    c: number[],
    d: number[],
    hex: string,
  ) => {
    const order = flip ? [a, c, b, a, d, c] : [a, b, c, a, c, d];
    const paint = new THREE.Color(hex).toArray();
    for (const p of order) {
      positions.push(...p);
      colors.push(...paint);
    }
  };
  for (let i = 0; i < steps; i++) {
    const [s, e] = [i / steps, (i + 1) / steps];
    const [ys, ye] = [top(s), top(e)];
    quad(
      at(inner, s, ys),
      at(outer, s, ys),
      at(outer, e, ye),
      at(inner, e, ye),
      stripe && i % 4 === 0 ? stripe : color,
    );
    if (base === undefined) continue;
    quad(
      at(outer, s, ys),
      at(outer, s, base),
      at(outer, e, base),
      at(outer, e, ye),
      '#d8c096',
    );
    quad(
      at(inner, s, base),
      at(inner, s, ys),
      at(inner, e, ye),
      at(inner, e, base),
      '#d8c096',
    );
  }
  if (base !== undefined)
    for (const [t, back] of [
      [0, true],
      [1, false],
    ] as const) {
      const [a, b] = back ? [outer, inner] : [inner, outer];
      quad(
        at(a, t, top(t)),
        at(b, t, top(t)),
        at(b, t, base),
        at(a, t, base),
        '#d8c096',
      );
    }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(positions, 3),
  );
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return geometry;
}
const flat = (y: number) => () => y;
const ROAD = '#b7a78d';
const LINE = '#f4e6c4';

function wayGeometry() {
  const parts: THREE.BufferGeometry[] = [
    // One street round the harbour, crossing the watercourses on its own slab.
    strip({
      inner: 16.35,
      outer: 18.35,
      from: -Math.PI,
      to: Math.PI,
      top: flat(0.022),
      color: ROAD,
    }),
    ...Array.from({ length: 44 }, (_, i) =>
      strip({
        inner: 17.3,
        outer: 17.42,
        from: (i * Math.PI) / 22,
        to: (i * Math.PI) / 22 + 0.06,
        top: flat(0.032),
        color: LINE,
      }),
    ),
  ];
  for (const r of CITY_RAMPS) {
    const slope = (r.to - r.from) / (r.end - r.from);
    parts.push(
      strip({
        inner: r.inner,
        outer: r.outer,
        from: r.from,
        to: r.end,
        top: (t) => r.low + (r.high - r.low) * Math.min(1, t / slope) + 0.025,
        base: r.low - 0.2,
        color: ROAD,
        stripe: LINE,
      }),
    );
  }
  // The slipway is straight, so it is a sheared box rather than a bent strip.
  const length = SLIPWAY.end - SLIPWAY.start + 0.3;
  const slope = new THREE.BoxGeometry(
    SLIPWAY.halfWidth * 2,
    0.5,
    length,
    1,
    1,
    12,
  ).toNonIndexed();
  const p = slope.attributes.position;
  const paint = new Float32Array(p.count * 3);
  const colour = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    const along = p.getZ(i) / length + 0.5;
    // Solid all the way down, like the sea wall it leans on.
    p.setY(
      i,
      p.getY(i) > 0 ? 0.02 + along * SLIPWAY.bottom : SLIPWAY.bottom - 0.8,
    );
  }
  slope.computeVertexNormals();
  for (let i = 0; i < p.count; i += 3) {
    const band = Math.floor(
      ((p.getZ(i) + p.getZ(i + 1) + p.getZ(i + 2)) / 3 / length + 0.5) * 12,
    );
    colour.set(band % 3 === 0 ? LINE : ROAD);
    for (let j = 0; j < 3; j++) colour.toArray(paint, (i + j) * 3);
  }
  slope.setAttribute('color', new THREE.BufferAttribute(paint, 3));
  slope.deleteAttribute('uv');
  const inland = tint(
    new THREE.PlaneGeometry(SLIPWAY.halfWidth * 2, 8.8).rotateX(-Math.PI / 2),
    ROAD,
  );
  const place = (geometry: THREE.BufferGeometry, radius: number, y: number) =>
    geometry
      .translate(0, y, radius)
      .rotateY(SLIPWAY.angle)
      .translate(CITY_CENTER.x, 0, CITY_CENTER.z);
  parts.push(place(slope, (SLIPWAY.start + SLIPWAY.end) / 2 - 0.15, 0));
  parts.push(place(inland, 22.6, 0.008));
  for (const side of [-1, 1])
    for (let i = 0; i < 5; i++) {
      const along = SLIPWAY.start + 0.2 + i * 1.65;
      const y =
        ((along - SLIPWAY.start) / (SLIPWAY.end - SLIPWAY.start)) *
        SLIPWAY.bottom;
      parts.push(
        place(
          tint(
            new THREE.CylinderGeometry(0.11, 0.13, 0.8, 8),
            i % 2 ? '#e4572e' : '#fbeccb',
          ).translate(side * (SLIPWAY.halfWidth + 0.05), 0.2, 0),
          along,
          y,
        ),
      );
    }
  for (const stop of RAMP_STOPS)
    parts.push(
      tint(
        new THREE.CylinderGeometry(0.42, 0.36, 0.45, 10),
        '#c96f45',
      ).translate(stop.x, stop.y + 0.22, stop.z),
      tint(new THREE.IcosahedronGeometry(0.4, 1), '#7da04a').translate(
        stop.x,
        stop.y + 0.68,
        stop.z,
      ),
    );
  return mergeGeometries(
    parts.map((g) => {
      const plain = g.index ? g.toNonIndexed() : g;
      plain.deleteAttribute('uv');
      return plain;
    }),
  );
}

/** Everything the car drives on that the walking city did not already have. */
export function DriveWays() {
  const geometry = useMemo(() => wayGeometry(), []);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return (
    <mesh
      geometry={geometry}
      castShadow
      receiveShadow
      raycast={() => {}}
      dispose={null}
    >
      <meshStandardMaterial vertexColors roughness={0.95} />
    </mesh>
  );
}
