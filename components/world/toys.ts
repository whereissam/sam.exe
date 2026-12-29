import { CITY_CENTER } from './city-layout';
import { CITY_SOLIDS } from './city-solids';
import { harborHeight, islandObstacles, onHarborLand } from './island-layout';
import { boxContains } from './solid-box';
import { nearestOnCar } from './car-solids';

/** Things left lying around to be walked into. Pure state: the rolling, bouncing
 *  and toppling can be tested without a browser. */
export type ToyKind = 'ball' | 'bowl' | 'pin' | 'pot';
export type Toy = {
  kind: ToyKind;
  x: number;
  /** Height of its underside. */
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  home: { x: number; y: number; z: number };
  /** Upright things lean, then lie down; balls only turn. */
  lean: number;
  heading: number;
  down: boolean;
  /** Rolled distance, for turning a ball. */
  roll: number;
  /** Seconds spent out of place and at rest, or in the water. */
  idle: number;
  wet: boolean;
  /** 0 to 1, growing back in after returning home. */
  grow: number;
};
export type Walker = {
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  /** Which way the car points. Without it, whoever is coming is on foot. */
  yaw?: number;
};
export type ToyEvent = 'knock' | 'bounce' | 'splash' | 'return' | 'strike';

export const TOY: Record<
  ToyKind,
  { radius: number; mass: number; bounce: number; drag: number; kick: number }
> = {
  ball: { radius: 0.32, mass: 0.5, bounce: 0.68, drag: 0.5, kick: 1.9 },
  bowl: { radius: 0.2, mass: 7, bounce: 0.1, drag: 0.22, kick: 2.4 },
  pin: { radius: 0.1, mass: 1, bounce: 0.2, drag: 2.4, kick: 1.1 },
  pot: { radius: 0.2, mass: 2.5, bounce: 0.1, drag: 3.2, kick: 0.9 },
};
const GRAVITY = 12;

/** The lane runs along -x from beside the spawn point, toward the desk. */
export const LANE = { x: -6.3, z: 1.9, pins: -9.1 };
const PINS = [0, 1, 2, 3].flatMap((row) =>
  Array.from({ length: row + 1 }, (_, i) => ({
    x: LANE.pins - row * 0.36,
    z: LANE.z + (i - row / 2) * 0.42,
  })),
);
const place = (kind: ToyKind, x: number, z: number): Toy => {
  const y = harborHeight({ x, z });
  return {
    kind,
    x,
    y,
    z,
    vx: 0,
    vy: 0,
    vz: 0,
    home: { x, y, z },
    lean: 0,
    heading: 0,
    down: false,
    roll: 0,
    idle: 0,
    wet: false,
    grow: 1,
  };
};
export const createToys = (): Toy[] => [
  place('bowl', LANE.x, LANE.z),
  ...PINS.map((p) => place('pin', p.x, p.z)),
  place('ball', 2.4, 1.4),
  place('ball', 10.5, 3),
  place('ball', -1.9, -5.6),
  place('ball', 2.2, -13.6),
  place('pot', 9, 3.6),
  place('pot', 9.6, 4.1),
  place('pot', 13.5, 1.4),
  place('pot', 14, 0.8),
  place('pot', -10.6, -1.2),
  place('pot', -2.6, -7.6),
];

/** The surface under a point: paving, or the water it would fall into. */
export function surfaceBelow(p: { x: number; z: number }) {
  if (onHarborLand(p)) return { y: harborHeight(p), water: false };
  const radius = Math.hypot(p.x - CITY_CENTER.x, p.z - CITY_CENTER.z);
  return { y: radius > 20 ? -5 : radius > 12 ? -0.15 : 3.35, water: true };
}
function blockedBy(p: { x: number; z: number }, radius: number) {
  for (const o of islandObstacles) {
    const dx = p.x - o.x;
    const dz = p.z - o.z;
    const distance = Math.hypot(dx, dz);
    if (distance < o.radius + radius)
      return { x: dx / (distance || 1), z: dz / (distance || 1) };
  }
  return CITY_SOLIDS.some((solid) => boxContains(p, solid, radius))
    ? 'box'
    : null;
}
export const settled = (t: Toy) =>
  t.vy === 0 &&
  t.vx === 0 &&
  t.vz === 0 &&
  t.grow === 1 &&
  t.idle === 0 &&
  (t.lean === 0 || t.lean === Math.PI / 2);

const topple = (t: Toy) => {
  if (t.kind !== 'pin' && t.kind !== 'pot') return;
  if (!t.down) t.heading = Math.atan2(t.vx, t.vz);
  t.down = true;
};
/** A ball sent roughly down the lane is straightened, keeping a little of the visitor's own error. */
export function aimDownLane(t: Toy) {
  const [dx, dz] = [LANE.pins - t.x, LANE.z - t.z];
  if (dx > -0.6 || Math.abs(dz) > 1.6) return;
  const speed = Math.hypot(t.vx, t.vz);
  const off = Math.atan2(t.vz, -t.vx) - Math.atan2(dz, -dx);
  if (Math.abs(off) > 0.95) return;
  const heading = Math.atan2(dz, -dx) + off * 0.1;
  t.vx = -Math.cos(heading) * speed;
  t.vz = Math.sin(heading) * speed;
}
export function shove(t: Toy, vx: number, vy: number, vz: number) {
  t.vx += vx;
  t.vy = Math.max(t.vy, vy);
  t.vz += vz;
  topple(t);
}

/** Returns whether anything is still moving. */
export function stepToys(
  toys: Toy[],
  walker: Walker | null,
  dt: number,
  emit: (event: ToyEvent, toy: Toy, force: number) => void = () => {},
) {
  dt = Math.min(dt, 0.05);
  // Small steps keep a fast ball from passing through a skittle.
  const fastest = Math.max(...toys.map((t) => Math.hypot(t.vx, t.vz)));
  const parts = Math.min(8, Math.max(1, Math.ceil((fastest * dt) / 0.08)));
  // Counted as they visibly go over, however each one was knocked.
  const upright = () => toys.some((t) => t.kind === 'pin' && t.lean < 0.4);
  const standing = upright();
  for (let part = 0; part < parts; part++) step(toys, walker, dt / parts, emit);
  tidy(toys, walker, dt, emit);
  if (standing && !upright())
    emit(
      'strike',
      toys.find((t) => t.kind === 'pin')!,
      1,
    );
  return toys.some((t) => !settled(t));
}

function step(
  toys: Toy[],
  walker: Walker | null,
  dt: number,
  emit: (event: ToyEvent, toy: Toy, force: number) => void,
) {
  for (const t of toys) {
    const spec = TOY[t.kind];
    if (walker && !t.wet && Math.abs(walker.y - t.y) < 0.9) {
      const { yaw } = walker;
      const touch =
        yaw === undefined ? walker : nearestOnCar({ ...walker, yaw }, t);
      let dx = t.x - touch.x;
      let dz = t.z - touch.z;
      let distance = Math.hypot(dx, dz);
      const under = distance < 1e-3;
      if (under) {
        // Already under the bodywork: out the way the middle of the car says.
        [dx, dz] = [t.x - walker.x, t.z - walker.z];
        distance = Math.hypot(dx, dz) || 1e-6;
      }
      // A generous boot for the ball: walking straight on from the spawn point
      // passes just beside it, and nobody lines up a kick from this camera.
      const bowling = t.kind === 'bowl' && walker.vx < -1 && t.vx === 0;
      const wide = yaw === undefined ? 0.24 : 0;
      const reach = bowling ? (wide ? 0.85 : 0.3) : spec.radius + wide;
      if (under || distance < reach) {
        const nx = bowling ? -1 : dx / distance;
        const nz = bowling ? 0 : dz / distance;
        // A car arrives three times as fast as a person; the toys need not leave so.
        const closing = Math.min(
          5,
          (walker.vx - t.vx) * nx + (walker.vz - t.vz) * nz,
        );
        if (closing > 0.15) {
          // The way the visitor is walking counts for more than where they touch.
          const pace = Math.hypot(walker.vx, walker.vz) || 1;
          const aim = t.kind === 'bowl' ? 0.8 : 0.45;
          shove(
            t,
            closing * spec.kick * (nx * (1 - aim) + (walker.vx / pace) * aim),
            t.kind === 'ball' ? closing * 1.1 : 0,
            closing * spec.kick * (nz * (1 - aim) + (walker.vz / pace) * aim),
          );
          if (t.kind === 'bowl') aimDownLane(t);
          emit('knock', t, closing / 3);
        }
      }
    }
    const moving = t.vx || t.vz || t.vy;
    const ground = surfaceBelow(t);
    if (!moving && t.y <= ground.y && !ground.water) continue;
    if (t.wet) {
      t.vx = t.vz = t.vy = 0;
      continue;
    }

    const next = { x: t.x + t.vx * dt, z: t.z + t.vz * dt };
    const wall = blockedBy(next, spec.radius);
    const rise = surfaceBelow(next).y - t.y;
    if (wall || rise > 0.3) {
      const speed = Math.hypot(t.vx, t.vz);
      if (wall && wall !== 'box') {
        const into = t.vx * wall.x + t.vz * wall.z;
        if (into < 0) {
          t.vx -= (1 + spec.bounce) * into * wall.x;
          t.vz -= (1 + spec.bounce) * into * wall.z;
        }
        // Pushed into a corner by a walker: slide out instead of sticking.
        const out = { x: t.x + wall.x * dt * 1.5, z: t.z + wall.z * dt * 1.5 };
        if (!blockedBy(out, spec.radius)) Object.assign(t, out);
      } else {
        t.vx *= -spec.bounce;
        t.vz *= -spec.bounce;
      }
      if (speed > 0.8) emit('bounce', t, speed / 7);
    } else {
      t.roll += Math.hypot(next.x - t.x, next.z - t.z);
      t.x = next.x;
      t.z = next.z;
    }

    const floor = surfaceBelow(t);
    if (t.y > floor.y + 0.02 || t.vy > 0) {
      t.vy -= GRAVITY * dt;
      t.y += t.vy * dt;
    }
    if (t.y <= floor.y + 0.02 && t.vy <= 0) {
      const fall = -t.vy;
      t.y = floor.y;
      t.vy = 0;
      if (floor.water) {
        t.wet = true;
        t.vx = t.vz = 0;
        emit('splash', t, Math.min(1, 0.4 + fall / 8));
        continue;
      }
      if (fall * spec.bounce > 0.7) {
        t.vy = fall * spec.bounce;
        emit('bounce', t, fall / 7);
      }
      if (t.kind === 'ball' || t.kind === 'bowl') {
        // Stairs are ramps to a ball, so it runs off down them.
        const slope = (dx: number, dz: number) => {
          const a = surfaceBelow({ x: t.x + dx, z: t.z + dz });
          const b = surfaceBelow({ x: t.x - dx, z: t.z - dz });
          const change = a.y - b.y;
          return a.water || b.water || Math.abs(change) > 0.5
            ? 0
            : change / 0.3;
        };
        t.vx -= slope(0.15, 0) * GRAVITY * 0.5 * dt;
        t.vz -= slope(0, 0.15) * GRAVITY * 0.5 * dt;
      }
      const drag = Math.exp(-spec.drag * dt);
      t.vx *= drag;
      t.vz *= drag;
      if (Math.hypot(t.vx, t.vz) < 0.06) t.vx = t.vz = 0;
    }
  }

  for (let i = 0; i < toys.length; i++)
    for (let j = i + 1; j < toys.length; j++) {
      const a = toys[i];
      const b = toys[j];
      if (a.wet || b.wet) continue;
      const reach = TOY[a.kind].radius + TOY[b.kind].radius;
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      if (
        Math.abs(dx) > reach ||
        Math.abs(dz) > reach ||
        Math.abs(a.y - b.y) > 0.6
      )
        continue;
      const distance = Math.hypot(dx, dz) || 1e-6;
      if (distance >= reach) continue;
      const nx = dx / distance;
      const nz = dz / distance;
      const closing = (a.vx - b.vx) * nx + (a.vz - b.vz) * nz;
      if (closing <= 0) continue;
      const { mass: ma } = TOY[a.kind];
      const { mass: mb } = TOY[b.kind];
      const impulse = (1.5 * closing) / (1 / ma + 1 / mb);
      a.vx -= (impulse / ma) * nx;
      a.vz -= (impulse / ma) * nz;
      b.vx += (impulse / mb) * nx;
      b.vz += (impulse / mb) * nz;
      if (closing < 0.35) continue;
      topple(a);
      topple(b);
      emit('knock', ma < mb ? a : b, closing / 5);
    }
}

function tidy(
  toys: Toy[],
  walker: Walker | null,
  dt: number,
  emit: (event: ToyEvent, toy: Toy, force: number) => void,
) {
  for (const t of toys) {
    if (t.grow < 1) t.grow = Math.min(1, t.grow + dt * 3);
    if (t.down && t.lean < Math.PI / 2)
      t.lean = Math.min(Math.PI / 2, t.lean + dt * (2 + t.lean * 7));
  }
  const inPlace = (t: Toy) =>
    !t.down && !t.wet && Math.hypot(t.x - t.home.x, t.z - t.home.z) < 0.02;
  const lane = toys.filter((t) => t.kind === 'pin' || t.kind === 'bowl');
  const still = (t: Toy) => t.wet || (!t.vx && !t.vz && !t.vy);
  const sets = [lane, ...toys.filter((t) => !lane.includes(t)).map((t) => [t])];
  for (const set of sets) {
    if (set.every(inPlace) || !set.every(still)) {
      for (const t of set) t.idle = 0;
      continue;
    }
    const waited = set[0].idle + dt;
    for (const t of set) t.idle = waited;
    // Skittles are set up again together; strays wait until nobody is looking.
    const limit = set === lane ? 5 : set[0].wet ? 2 : 14;
    const inTheWay =
      walker &&
      set.some(
        (t) => Math.hypot(walker.x - t.home.x, walker.z - t.home.z) <
          (walker.yaw === undefined ? 0.8 : 1.5),
      );
    if (waited < limit || inTheWay) continue;
    for (const t of set) {
      if (inPlace(t)) {
        t.idle = 0;
        continue;
      }
      Object.assign(t, t.home, {
        vx: 0,
        vy: 0,
        vz: 0,
        lean: 0,
        down: false,
        idle: 0,
        wet: false,
        grow: 0,
      });
    }
    emit('return', set[0], 0.3);
  }
}
