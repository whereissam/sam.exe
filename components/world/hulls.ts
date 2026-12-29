import type { Pose } from './harbor-fleet';

/** Outlines of everything that floats, and how two of them touch. */
export type Point = { x: number; z: number };
export type Contact = Point & {
  /** The way out for the first shape. */
  nx: number;
  nz: number;
  depth: number;
};
type Outline = readonly (readonly [number, number])[];

/** The visitor's launch at its rubbing strake, from the bow round to the motor. */
export const LAUNCH: Outline = [
  [0, 1.52],
  [0.33, 1.18],
  [0.56, 0.58],
  [0.62, -0.35],
  [0.54, -1.27],
  [0.14, -1.42],
  [-0.14, -1.42],
  [-0.54, -1.27],
  [-0.62, -0.35],
  [-0.56, 0.58],
  [-0.33, 1.18],
];
/** Every working boat in the harbour is built on this one, fenders included. */
export const SHIP: Outline = [
  [0, 2.08],
  [0.43, 1.8],
  [0.64, 1.2],
  [0.82, 0.6],
  [0.82, -1.25],
  [0.64, -1.78],
  [-0.64, -1.78],
  [-0.82, -1.25],
  [-0.82, 0.6],
  [-0.64, 1.2],
  [-0.43, 1.8],
];
export const rectangle = (halfWidth: number, halfDepth: number, z = 0): Outline => [
  [halfWidth, z + halfDepth],
  [halfWidth, z - halfDepth],
  [-halfWidth, z - halfDepth],
  [-halfWidth, z + halfDepth],
];
export const placed = (outline: Outline, p: Pose): Point[] =>
  outline.map(([x, z]) => ({
    x: p.x + x * Math.cos(p.yaw) + z * Math.sin(p.yaw),
    z: p.z - x * Math.sin(p.yaw) + z * Math.cos(p.yaw),
  }));

/** The nearest point of an outline's edge, and whether `to` is inside it. */
export function nearestEdge(shape: Point[], to: Point) {
  let best = { x: 0, z: 0, distance: Infinity };
  let sides = 0;
  for (let i = 0; i < shape.length; i++) {
    const a = shape[i];
    const b = shape[(i + 1) % shape.length];
    const [ex, ez] = [b.x - a.x, b.z - a.z];
    const t = Math.max(
      0,
      Math.min(
        1,
        ((to.x - a.x) * ex + (to.z - a.z) * ez) / (ex * ex + ez * ez),
      ),
    );
    const x = a.x + ex * t;
    const z = a.z + ez * t;
    const distance = Math.hypot(to.x - x, to.z - z);
    if (distance < best.distance) best = { x, z, distance };
    sides += Math.sign(ex * (to.z - a.z) - ez * (to.x - a.x));
  }
  return { ...best, inside: Math.abs(sides) === shape.length };
}
/** How an outline must move to leave a disc. */
export function clearOfDisc(shape: Point[], o: Point, radius: number): Contact | null {
  const near = nearestEdge(shape, o);
  const gap = near.inside ? -near.distance : near.distance;
  if (gap >= radius) return null;
  const flip = near.inside ? -1 : 1;
  const length = near.distance || 1;
  return {
    x: near.x,
    z: near.z,
    nx: (flip * (near.x - o.x)) / length,
    nz: (flip * (near.z - o.z)) / length,
    depth: radius - gap,
  };
}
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
/** How convex outline `a` must move to leave convex outline `b`. */
export function clearOf(a: Point[], b: Point[]): Contact | null {
  let best = { nx: 0, nz: 0, depth: Infinity, own: true };
  for (const shape of [a, b])
    for (let i = 0; i < shape.length; i++) {
      const p = shape[i];
      const q = shape[(i + 1) % shape.length];
      const length = Math.hypot(q.x - p.x, q.z - p.z);
      const nx = (q.z - p.z) / length;
      const nz = (p.x - q.x) / length;
      const mine = a.map((c) => c.x * nx + c.z * nz);
      const theirs = b.map((c) => c.x * nx + c.z * nz);
      const up = Math.max(...theirs) - Math.min(...mine);
      const down = Math.max(...mine) - Math.min(...theirs);
      if (up <= 0 || down <= 0) return null;
      const depth = Math.min(up, down);
      if (depth >= best.depth - 1e-6) continue;
      const way = up < down ? 1 : -1;
      best = { nx: nx * way, nz: nz * way, depth, own: shape === a };
    }
  const { nx, nz, depth, own } = best;
  return {
    nx,
    nz,
    depth,
    ...(own ? furthest(b, nx, nz) : furthest(a, -nx, -nz)),
  };
}
