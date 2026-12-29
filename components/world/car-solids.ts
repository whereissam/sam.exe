import { CITY_FOUNTAIN, CITY_HOMES, CITY_RAILS, CITY_TREES, SUMMIT_LANDING } from './city-layout';
import { districts, exhibitScale, type District } from './districts';
import { HOME_TREES } from './greenery-layout';
import {
  BEACON_SPOT,
  CLOCK_Z,
  GARDEN_SPOTS,
  HARBOR_PLANTERS,
  PASSPORT_POST,
  ROOM_PORTAL,
  TEA_CHAIRS,
  TEA_TABLE,
  entrancePoint,
} from './island-layout';
import { boxLocal } from './solid-box';

/** What the car bumps into, in the shape it is drawn. The travellers' circles
 *  in island-layout keep people at arm's length and are far too big for this. */
export type CarSolid = {
  x: number;
  z: number;
  /** Ground it stands on, and how high it reaches. */
  y: number;
  top: number;
  angle: number;
  /** Zero for round things. */
  halfWidth: number;
  halfDepth: number;
  radius: number;
};
type Point = { x: number; z: number };

const round = (p: Point & { y?: number }, radius: number): CarSolid => ({
  x: p.x,
  z: p.z,
  y: p.y ?? 0,
  top: (p.y ?? 0) + 1.6,
  angle: 0,
  halfWidth: 0,
  halfDepth: 0,
  radius,
});
const block = (
  p: Point & { y?: number; angle?: number },
  halfWidth: number,
  halfDepth: number,
): CarSolid => ({
  ...round(p, 0),
  angle: p.angle ?? 0,
  halfWidth,
  halfDepth,
});

/** The equipment on each plinth. The plinth itself is a low step, so wheels
 *  roll onto it (see driveHeight). Half extents, unscaled. */
const EQUIPMENT: Record<District['id'], { halfWidth: number; halfDepth: number; z?: number }> = {
  robotics: { halfWidth: 2.16, halfDepth: 0.86 },
  frontend: { halfWidth: 1.27, halfDepth: 0.66 },
  blockchain: { halfWidth: 1.17, halfDepth: 0.45 },
  ai: { halfWidth: 1.1, halfDepth: 1.1 },
  photography: { halfWidth: 0.87, halfDepth: 0.68, z: 0.1 },
  travel: { halfWidth: 1.15, halfDepth: 0.86 },
};

export const CAR_SOLIDS: CarSolid[] = [
  ...districts.map((d) => {
    const { halfWidth, halfDepth, z = 0 } = EQUIPMENT[d.id];
    const scale = exhibitScale(d.id);
    const at = { x: d.position[0], y: d.position[1], z: d.position[2] + z * scale };
    // The observatory's hoops turn, so what they sweep is round.
    return d.id === 'ai'
      ? round(at, halfWidth * scale)
      : block(at, halfWidth * scale, halfDepth * scale);
  }),
  ...CITY_HOMES.map((h) => block(h, (2 + (h.variant % 3) * 0.28) / 2 + 0.04, 1.04)),
  ...HOME_TREES.map((t) => round(t, 0.32)),
  ...CITY_TREES.map((t) => round(t, 0.17)),
  ...HARBOR_PLANTERS.map((p) => round(p, p.radius)),
  ...CITY_RAILS.map((r, i) => {
    // Two rails to a flight; the lower pair of flights comes first.
    const low = i < 4 ? 0 : 3.5;
    return { ...block({ ...r, y: low }, r.halfWidth, r.halfDepth), top: low + 5 };
  }),
  round(CITY_FOUNTAIN, CITY_FOUNTAIN.radius),
  round({ ...SUMMIT_LANDING, y: 7 }, 0.92),
  round(TEA_TABLE, 0.7),
  ...TEA_CHAIRS.map((c) => round(c, 0.24)),
  block(PASSPORT_POST, 0.35, 0.08),
  round(BEACON_SPOT, 0.3),
  block({ x: 0, z: CLOCK_Z, y: 3.5 }, 0.76, 0.76),
  block(
    { ...entrancePoint(ROOM_PORTAL, 0, -0.62), angle: ROOM_PORTAL.rotation },
    1.38,
    0.93,
  ),
  // The sails turn in front of the mill, close to the ground.
  block(GARDEN_SPOTS.windmill, 0.86, 0.45),
  round(GARDEN_SPOTS.pond, 0.7),
  round(GARDEN_SPOTS.flowers, GARDEN_SPOTS.flowers.radius),
  round(GARDEN_SPOTS.campfire, 0.45),
];

/** Bumper to spare wheel, and hub to hub. */
export const CAR_HALF_LENGTH = 1.03;
export const CAR_HALF_WIDTH = 0.64;
type Rect = Point & { yaw: number };
const carBox = (p: Rect) => ({
  x: p.x,
  z: p.z,
  angle: p.yaw,
  halfWidth: CAR_HALF_WIDTH,
  halfDepth: CAR_HALF_LENGTH,
});
/** A point in the car's own frame (x to its left, z ahead), out in the world. */
export const carPoint = (p: Rect, x: number, z: number): Point => ({
  x: p.x + x * Math.cos(p.yaw) + z * Math.sin(p.yaw),
  z: p.z - x * Math.sin(p.yaw) + z * Math.cos(p.yaw),
});
/** The nearest point of the bodywork to something; itself when inside. */
export function nearestOnCar(p: Rect, to: Point): Point {
  const at = boxLocal(to, carBox(p));
  return carPoint(
    p,
    Math.max(-CAR_HALF_WIDTH, Math.min(CAR_HALF_WIDTH, at.x)),
    Math.max(-CAR_HALF_LENGTH, Math.min(CAR_HALF_LENGTH, at.z)),
  );
}

export type Contact = {
  /** Away from the solid. */
  nx: number;
  nz: number;
  depth: number;
  /** Where they touch. */
  x: number;
  z: number;
};
const corners = (b: Omit<CarSolid, 'y' | 'top' | 'radius'>) =>
  [-1, 1].flatMap((sx) =>
    [-1, 1].map((sz) =>
      carPoint({ x: b.x, z: b.z, yaw: b.angle }, sx * b.halfWidth, sz * b.halfDepth),
    ),
  );
/** The corners furthest along a direction, averaged so a flush hit is central. */
function furthest(points: Point[], nx: number, nz: number): Point {
  const reach = points.map((p) => p.x * nx + p.z * nz);
  const most = Math.max(...reach);
  const near = points.filter((_, i) => reach[i] > most - 0.02);
  return {
    x: near.reduce((s, p) => s + p.x, 0) / near.length,
    z: near.reduce((s, p) => s + p.z, 0) / near.length,
  };
}

/** How the car overlaps a solid, or null when it does not. */
export function touching(car: Rect, o: CarSolid): Contact | null {
  const dx = car.x - o.x;
  const dz = car.z - o.z;
  const span = Math.hypot(o.halfWidth, o.halfDepth) + o.radius;
  if (Math.hypot(dx, dz) > span + 1.22) return null;
  const box = carBox(car);
  if (o.radius) {
    const at = nearestOnCar(car, o);
    const gx = at.x - o.x;
    const gz = at.z - o.z;
    const distance = Math.hypot(gx, gz);
    if (distance >= o.radius) return null;
    if (distance > 1e-6)
      return {
        nx: gx / distance,
        nz: gz / distance,
        depth: o.radius - distance,
        x: at.x,
        z: at.z,
      };
    // Its middle is under the car: leave by the nearest side.
    const l = boxLocal(o, box);
    const side = CAR_HALF_WIDTH - Math.abs(l.x);
    const end = CAR_HALF_LENGTH - Math.abs(l.z);
    const out =
      side < end
        ? carPoint({ x: 0, z: 0, yaw: car.yaw }, -Math.sign(l.x || 1), 0)
        : carPoint({ x: 0, z: 0, yaw: car.yaw }, 0, -Math.sign(l.z || 1));
    return {
      nx: out.x,
      nz: out.z,
      depth: Math.min(side, end) + o.radius,
      x: o.x,
      z: o.z,
    };
  }
  // Two rectangles: the axis they overlap least along is the way out.
  const [mine, theirs] = [corners(box), corners(o)];
  let best: { nx: number; nz: number; depth: number; own: boolean } | null = null;
  for (const [angle, own] of [
    [car.yaw, true],
    [car.yaw + Math.PI / 2, true],
    [o.angle, false],
    [o.angle + Math.PI / 2, false],
  ] as const) {
    let nx = Math.sin(angle);
    let nz = Math.cos(angle);
    if (dx * nx + dz * nz < 0) [nx, nz] = [-nx, -nz];
    const low = Math.min(...mine.map((p) => p.x * nx + p.z * nz));
    const high = Math.max(...theirs.map((p) => p.x * nx + p.z * nz));
    const depth = high - low;
    if (depth <= 0) return null;
    if (!best || depth < best.depth - 1e-6) best = { nx, nz, depth, own };
  }
  const { nx, nz, depth, own } = best!;
  const at = own ? furthest(theirs, nx, nz) : furthest(mine, -nx, -nz);
  return { nx, nz, depth, ...at };
}
