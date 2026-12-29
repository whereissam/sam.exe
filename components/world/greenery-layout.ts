import {
  CITY_CENTER,
  CITY_HOMES,
  CITY_TREES,
  CITY_WATER_ANGLES,
  cityPoint,
} from './city-layout';
import { onHarborLand } from './island-layout';

export type Lawn = { inner: number; outer: number; from: number; to: number; y: number };
export type Tree = { x: number; y: number; z: number; size: number; bloom: boolean };

/** Repeatable scatter: the garden looks the same on every visit and in tests. */
export function seeded(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Splits a ring of grass wherever one of the three watercourses crosses it. */
function ring(inner: number, outer: number, from: number, to: number, y: number): Lawn[] {
  const gap = 1.15 / inner;
  const cuts = CITY_WATER_ANGLES.filter((a) => a > from && a < to).sort((a, b) => a - b);
  const edges = [from, ...cuts.flatMap((a) => [a - gap, a + gap]), to];
  return Array.from({ length: edges.length / 2 }, (_, i) => ({
    inner,
    outer,
    from: edges[i * 2],
    to: edges[i * 2 + 1],
    y,
  }));
}

/** Grass is ankle-high and walkable; it only keeps clear of water and paving. */
export const LAWNS: Lawn[] = [
  ...ring(21.4, 26.4, 1.33, Math.PI * 2 - 1.43, 0),
  ...ring(10.2, 13.4, 1.56, Math.PI * 2 - 1.56, 3.5),
  { inner: 18.8, outer: 21.4, from: 0.52, to: 0.82, y: 0 },
  { inner: 23.4, outer: 26.4, from: 0.4, to: 0.76, y: 0 },
  { inner: 18.7, outer: 20.2, from: -0.82, to: -0.46, y: 0 },
  // Split by the drive down to the slipway.
  { inner: 23.4, outer: 26.4, from: -0.51, to: -0.42, y: 0 },
  { inner: 23.4, outer: 26.4, from: -0.24, to: -0.14, y: 0 },
  { inner: 23.4, outer: 26.4, from: -0.95, to: -0.8, y: 0 },
];

/** House trees stand inside each home's existing collision circle, so planting
 *  them cannot close a walking route. */
export const HOME_TREES: Tree[] = CITY_HOMES.flatMap((home, i) =>
  [-1, 1]
    .filter((side) => (i + side) % 3 !== 0)
    .map((side) => {
      // Close to the wall, which leaves the alley beside it clear for the car.
      const x = side * (1.36 + (home.variant % 3) * 0.14);
      const z = 0.45;
      return {
        x: home.x + x * Math.cos(home.angle) + z * Math.sin(home.angle),
        y: home.y,
        z: home.z - x * Math.sin(home.angle) + z * Math.cos(home.angle),
        size: 0.8 + ((i * 7 + side) % 5) * 0.07,
        bloom: (i + side) % 4 === 0,
      };
    }),
);

/** Free-standing trees; the first two CITY_TREES are the palms. */
export const TREES: Tree[] = [
  ...CITY_TREES.slice(2).map((tree, i) => ({
    ...tree,
    size: 1.15 + (i % 3) * 0.12,
    bloom: i % 3 === 1,
  })),
  ...HOME_TREES,
];

const insideHome = (x: number, z: number) =>
  CITY_HOMES.some((home) => {
    const dx = x - home.x;
    const dz = z - home.z;
    const across = Math.abs(dx * Math.cos(home.angle) - dz * Math.sin(home.angle));
    const along = Math.abs(dx * Math.sin(home.angle) + dz * Math.cos(home.angle));
    return across < 1.45 && along < 1.2;
  });

/** Even scatter over every lawn, by area, skipping the buildings. */
export function scatterOnLawns(perUnit: number, seed = 7) {
  const random = seeded(seed);
  const points: { x: number; y: number; z: number; tone: number }[] = [];
  for (const lawn of LAWNS) {
    const area = ((lawn.outer ** 2 - lawn.inner ** 2) * (lawn.to - lawn.from)) / 2;
    for (let i = 0; i < area * perUnit; i++) {
      const radius = Math.sqrt(
        lawn.inner ** 2 + random() * (lawn.outer ** 2 - lawn.inner ** 2),
      );
      const angle = lawn.from + random() * (lawn.to - lawn.from);
      const { x, z } = cityPoint(radius, angle);
      const tone = random();
      if (!insideHome(x, z)) points.push({ x, y: lawn.y, z, tone });
    }
  }
  return points;
}

/** Lamps hang on the terrace walls, outside every walking surface. */
export const WALL_LAMPS = [
  ...Array.from({ length: 22 }, (_, i) => ({
    ...cityPoint(27.42, (i * Math.PI * 2) / 22),
    y: -0.75,
    angle: (i * Math.PI * 2) / 22,
  })),
  ...Array.from({ length: 14 }, (_, i) => ({
    ...cityPoint(14.42, (i * Math.PI * 2) / 14),
    y: 2.75,
    angle: (i * Math.PI * 2) / 14,
  })),
].filter((lamp) =>
  // A staircase buries the wall behind it, and any lamp there.
  !onHarborLand(lamp) &&
  CITY_WATER_ANGLES.every((water) => {
    const gap = Math.atan2(Math.sin(lamp.angle - water), Math.cos(lamp.angle - water));
    return Math.abs(gap) * Math.hypot(lamp.x, lamp.z - CITY_CENTER.z) > 1.1;
  }),
);

/** Warm light spilling from each front door. */
export const DOOR_LIGHTS = CITY_HOMES.map((home) => ({
  x: home.x + 1.75 * Math.sin(home.angle),
  y: home.y,
  z: home.z + 1.75 * Math.cos(home.angle),
}));
