import { CITY_CENTER, cityPoint } from './city-layout';
import { SLIPWAY } from './driving';
import { HARBOR_DOCKS, SEA_LEVEL, type Pose } from './harbor-fleet';
import {
  LAUNCH,
  SHIP,
  clearOf,
  clearOfDisc,
  nearestEdge,
  placed,
  rectangle,
  type Contact,
  type Point,
} from './hulls';

/** The visitor's boat: arcade handling, floating things to knock about, and a
 *  lap of buoy gates. Pure state, so tests can sail it without a browser. */
export type Boat = Pose & { speed: number; rudder: number };
export type Helm = { throttle: number; turn: number; boost?: boolean };
export type Float = {
  kind: 'buoy' | 'barrel' | 'crate';
  x: number;
  z: number;
  vx: number;
  vz: number;
  /** Buoys are chained here and drift back; everything else floats free. */
  home: { x: number; z: number } | null;
  tilt: number;
  tiltSpeed: number;
  tiltHeading: number;
  hit: boolean;
  /** Crates rammed hard enough come apart. */
  broken: boolean;
};
export type Race = {
  next: number;
  started: boolean;
  time: number;
  best: number | null;
};
type Seat = { x: number; y: number; z: number; yaw: number; pitch?: number };
export type SailRide = {
  active: boolean;
  character: 'sam' | 'companion';
  /** Where the driver and the other traveller sit. */
  pose: Seat;
  passenger: Seat;
  /** The middle of the vehicle, which is what bumps into things. */
  at: { x: number; z: number };
};

export const TOP_SPEED = 10;
export const BOOST_SPEED = 16;
const REVERSE_SPEED = 3;
export const WALL_RADIUS = 27.4;
export const SEA_RADIUS = 58;
const MOORING_ANGLE = -0.21;
export const MOORING: Pose = {
  ...cityPoint(28.7, MOORING_ANGLE),
  yaw: MOORING_ANGLE + Math.PI / 2,
};
export const createSailRide = (): SailRide => ({
  active: false,
  character: 'sam',
  pose: { x: MOORING.x, y: SEA_LEVEL, z: MOORING.z, yaw: MOORING.yaw },
  passenger: { x: MOORING.x, y: SEA_LEVEL, z: MOORING.z, yaw: MOORING.yaw },
  at: { x: MOORING.x, z: MOORING.z },
});
export const mooredBoat = (): Boat => ({ ...MOORING, speed: 0, rudder: 0 });

/** Eight gates, sailed anticlockwise, outside every ship's lane. The first lies
 *  dead ahead of the mooring, so holding forward is enough to start a lap. */
export const GATE_INNER = 46;
export const GATE_OUTER = 52;
export const GATES = Array.from(
  { length: 8 },
  (_, i) => 0.69 + (i * Math.PI) / 4,
);

const floating = (
  kind: Float['kind'],
  x: number,
  z: number,
  tethered = false,
): Float => ({
  kind,
  x,
  z,
  vx: 0,
  vz: 0,
  home: tethered ? { x, z } : null,
  tilt: 0,
  tiltSpeed: 0,
  tiltHeading: 0,
  hit: false,
  broken: false,
});
/** Loose cargo sits in little triangles, like pins waiting for a bowling ball. */
export function createFloats(): Float[] {
  const gates = GATES.flatMap((angle) =>
    [GATE_INNER, GATE_OUTER].map((radius) => {
      const p = cityPoint(radius, angle);
      return floating('buoy', p.x, p.z, true);
    }),
  );
  const cargo = [-0.02, 1.45, 3.05, 4.7].flatMap((angle, cluster) =>
    [
      [0, 0],
      [1.05, -0.6],
      [1.05, 0.6],
      [2.1, -1.2],
      [2.1, 0],
      [2.1, 1.2],
    ].map(([out, along], i) => {
      const p = cityPoint(30.6 + (cluster === 0 ? 16.5 : 0) + out, angle);
      return floating(
        (i + cluster) % 3 === 0 ? 'crate' : 'barrel',
        p.x + Math.cos(angle) * along,
        p.z - Math.sin(angle) * along,
      );
    }),
  );
  return [...gates, ...cargo];
}

const clamp = (v: number, low: number, high: number) =>
  Math.max(low, Math.min(high, v));
/** Pier stem and T-head, in quay-local coordinates. The stem runs back to the
 *  sea wall, under the stairs. */
const PIER = [rectangle(1.14, 2.6, -0.5), rectangle(2.7, 0.6, 1.6)];
/** The last of the slipway lies under water, where a boat may float over it. */
const SHALLOWS = 0.6;
const TIMBER = [
  ...HARBOR_DOCKS.flatMap(({ radius, angle }) =>
    PIER.map((part) => placed(part, { ...cityPoint(radius, angle), yaw: angle })),
  ),
  placed(
    rectangle(
      SLIPWAY.halfWidth + 0.15,
      (SLIPWAY.end - SHALLOWS - SLIPWAY.start) / 2,
    ),
    {
      ...cityPoint((SLIPWAY.start + SLIPWAY.end - SHALLOWS) / 2, SLIPWAY.angle),
      yaw: SLIPWAY.angle,
    },
  ),
];
const shipShapes = (ships: readonly Pose[], near: Point) =>
  ships
    .filter((s) => s && Math.hypot(s.x - near.x, s.z - near.z) < 4)
    .map((s) => placed(SHIP, s));
/** Most a boat is moved by contacts in one frame, so it never seems to jump. */
const MOST = 0.35;
/** How unwilling the boat is to be swung by a knock on one end. */
const INERTIA = 0.85;
/** Moves the boat out of a contact, swinging it if the touch is off-centre. */
function fend(boat: Boat, hit: Contact) {
  const lever = (hit.z - boat.z) * hit.nx - (hit.x - boat.x) * hit.nz;
  const give = hit.depth / (1 + lever ** 2 / INERTIA);
  boat.x += hit.nx * give;
  boat.z += hit.nz * give;
  boat.yaw += clamp((lever * give) / INERTIA, -0.06, 0.06);
}
/** Slows the boat by how squarely it struck. Returns the force, 0 to 1. */
function strike(boat: Boat, hit: Contact, share: number) {
  const into =
    -(hit.nx * Math.sin(boat.yaw) + hit.nz * Math.cos(boat.yaw)) *
    Math.sign(boat.speed);
  if (into <= 0) return 0;
  const force = (into * Math.abs(boat.speed)) / TOP_SPEED;
  // Glancing blows slide along; head-on ones stop the boat.
  boat.speed *= Math.max(0, 1 - into * share);
  return force;
}
function limit(boat: Boat, from: Point) {
  const moved = Math.hypot(boat.x - from.x, boat.z - from.z);
  if (moved <= MOST) return;
  boat.x = from.x + ((boat.x - from.x) * MOST) / moved;
  boat.z = from.z + ((boat.z - from.z) * MOST) / moved;
}

/** Advances the boat in place. Returns how hard it struck something, 0 to 1. */
export function stepBoat(
  boat: Boat,
  helm: Helm,
  ships: readonly Pose[],
  dt: number,
) {
  dt = Math.min(dt, 0.05);
  const throttle = clamp(helm.throttle, -1, 1);
  const goal =
    throttle >= 0
      ? throttle * (helm.boost ? BOOST_SPEED : TOP_SPEED)
      : throttle * REVERSE_SPEED;
  // Way comes on slowly, is lost slower, and reversing brakes hard.
  const rate = throttle === 0 ? 0.55 : goal * boat.speed < 0 ? 2.4 : 1.05;
  boat.speed += (goal - boat.speed) * (1 - Math.exp(-rate * dt));
  boat.rudder +=
    (clamp(helm.turn, -1, 1) - boat.rudder) * (1 - Math.exp(-6 * dt));
  // No water over the rudder, no turn; going astern the bow swings the other way.
  // Prop wash over the rudder still swings a boat held nose-first to a wall.
  const bite = Math.max(
    clamp(boat.speed / 3.5, -1, 1),
    throttle > 0 ? 0.45 : -1,
  );
  boat.yaw += boat.rudder * bite * 1.55 * dt;
  boat.x += Math.sin(boat.yaw) * boat.speed * dt;
  boat.z += Math.cos(boat.yaw) * boat.speed * dt;
  // The open sea has no wall: near the edge of the map the boat comes about.
  const out = Math.hypot(boat.x, boat.z - CITY_CENTER.z);
  if (out > SEA_RADIUS - 5) {
    const outward = Math.atan2(boat.x, boat.z - CITY_CENTER.z);
    const off = wrap(boat.yaw - outward);
    const heading = boat.speed < 0 ? wrap(off + Math.PI) : off;
    if (Math.abs(heading) < Math.PI / 2 + 0.3)
      boat.yaw +=
        (Math.sign(heading) || 1) * ((out - SEA_RADIUS + 5) / 5) * 2.6 * dt;
    const beyond = out - (SEA_RADIUS - 1.6);
    if (beyond > 0) {
      boat.x -= Math.sin(outward) * beyond;
      boat.z -= Math.cos(outward) * beyond;
    }
  }
  let impact = 0;
  const from = { x: boat.x, z: boat.z };
  const traffic = shipShapes(ships, boat);
  for (let pass = 0; pass < 6; pass++) {
    let touched = false;
    const meet = (hit: Contact | null) => {
      if (!hit || hit.depth < 1e-4) return;
      touched = true;
      fend(boat, hit);
      impact = Math.max(impact, strike(boat, hit, pass ? 0.2 : 0.75));
    };
    if (out < WALL_RADIUS + 2)
      meet(clearOfDisc(placed(LAUNCH, boat), CITY_CENTER, WALL_RADIUS));
    for (const solid of [...TIMBER, ...traffic])
      if (Math.hypot(solid[0].x - boat.x, solid[0].z - boat.z) < 10)
        meet(clearOf(placed(LAUNCH, boat), solid));
    if (!touched) break;
  }
  limit(boat, from);
  return impact;
}

export const SMASH_SPEED = 7;
const RADIUS = { buoy: 0.42, barrel: 0.4, crate: 0.46 };
/** Pushes the floating things around. Returns how many were struck this step. */
export function stepFloats(
  floats: Float[],
  boat: Boat,
  dt: number,
  onStrike?: (float: Float, closing: number) => void,
  ships: readonly Pose[] = [],
) {
  dt = Math.min(dt, 0.05);
  const hull = placed(LAUNCH, boat);
  const bvx = Math.sin(boat.yaw) * boat.speed;
  const bvz = Math.cos(boat.yaw) * boat.speed;
  let struck = 0;
  const knock = (f: Float, nx: number, nz: number, force: number) => {
    f.vx += nx * force;
    f.vz += nz * force;
    f.tiltHeading = Math.atan2(nx, nz);
    f.tiltSpeed += force * 0.9;
  };
  for (const f of floats) {
    if (f.broken) continue;
    if (Math.hypot(f.x - boat.x, f.z - boat.z) > 2.2) continue;
    // The contact says how the boat would leave; the float goes the other way.
    const hit = clearOfDisc(hull, f, RADIUS[f.kind]);
    if (!hit) continue;
    const { nx, nz } = { nx: -hit.nx, nz: -hit.nz };
    f.x += nx * hit.depth;
    f.z += nz * hit.depth;
    const closing = (bvx - f.vx) * nx + (bvz - f.vz) * nz;
    if (closing <= 0.05) continue;
    knock(f, nx, nz, closing * 1.35);
    if (closing > 1 && !f.hit) {
      f.hit = true;
      struck++;
    }
    f.broken = f.kind === 'crate' && closing > SMASH_SPEED;
    if (closing > 1) onStrike?.(f, closing);
  }
  for (let i = 0; i < floats.length; i++)
    for (let j = i + 1; j < floats.length; j++) {
      const a = floats[i];
      const b = floats[j];
      if (a.broken || b.broken) continue;
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const reach = RADIUS[a.kind] + RADIUS[b.kind];
      if (Math.abs(dx) > reach || Math.abs(dz) > reach) continue;
      const distance = Math.hypot(dx, dz) || 1e-6;
      if (distance >= reach) continue;
      const nx = dx / distance;
      const nz = dz / distance;
      const half = (reach - distance) / 2;
      a.x -= nx * half;
      a.z -= nz * half;
      b.x += nx * half;
      b.z += nz * half;
      const closing = (a.vx - b.vx) * nx + (a.vz - b.vz) * nz;
      if (closing <= 0) continue;
      knock(a, -nx, -nz, closing * 0.55);
      knock(b, nx, nz, closing * 0.55);
    }
  const drag = Math.exp(-0.9 * dt);
  for (const f of floats) {
    if (f.home) {
      f.vx += (f.home.x - f.x) * 3 * dt;
      f.vz += (f.home.z - f.z) * 3 * dt;
    }
    f.vx *= drag;
    f.vz *= drag;
    f.x += f.vx * dt;
    f.z += f.vz * dt;
    const radius = RADIUS[f.kind];
    const bump = (nx: number, nz: number, depth: number) => {
      f.x += nx * depth;
      f.z += nz * depth;
      const into = f.vx * nx + f.vz * nz;
      if (into >= 0) return;
      f.vx -= nx * into * 1.4;
      f.vz -= nz * into * 1.4;
    };
    const dx = f.x - CITY_CENTER.x;
    const dz = f.z - CITY_CENTER.z;
    const out = Math.hypot(dx, dz) || 1;
    if (out < WALL_RADIUS + radius)
      bump(dx / out, dz / out, WALL_RADIUS + radius - out);
    else if (out > SEA_RADIUS - radius)
      bump(-dx / out, -dz / out, out - SEA_RADIUS + radius);
    for (const solid of [...TIMBER, ...RAMP_SHAPES, ...shipShapes(ships, f)]) {
      if (Math.hypot(solid[0].x - f.x, solid[0].z - f.z) > 10) continue;
      const hit = clearOfDisc(solid, f, radius);
      if (hit) bump(-hit.nx, -hit.nz, hit.depth);
    }
    f.tiltSpeed += -f.tilt * 26 * dt;
    f.tiltSpeed *= Math.exp(-1.7 * dt);
    f.tilt = clamp(f.tilt + f.tiltSpeed * dt, -1.35, 1.35);
  }
  return struck;
}

/** Floating ramps on the racing line, each climbed in the direction of the lap. */
export const RAMP = { length: 5.4, width: 3.4, height: 1.55 };
export const RAMPS: Pose[] = [0, 2, 4, 6].map((gate) => {
  const angle = GATES[gate] + Math.PI / 8;
  return { ...cityPoint(49, angle), yaw: angle + Math.PI / 2 };
});
const RAMP_SHAPES = RAMPS.map((ramp) =>
  placed(rectangle(RAMP.width / 2 + 0.06, RAMP.length / 2 + 0.04), ramp),
);
export type Air = { height: number; rise: number; time: number };
export const createAir = (): Air => ({ height: 0, rise: 0, time: 0 });
const GRAVITY = 11;
/** How high the ramp stands under a point, or 0 on open water. */
export function rampHeight(p: { x: number; z: number }) {
  for (const ramp of RAMPS) {
    const dx = p.x - ramp.x;
    const dz = p.z - ramp.z;
    const along = dx * Math.sin(ramp.yaw) + dz * Math.cos(ramp.yaw);
    const across = dx * Math.cos(ramp.yaw) - dz * Math.sin(ramp.yaw);
    if (Math.abs(across) < RAMP.width / 2 && Math.abs(along) < RAMP.length / 2)
      return (along / RAMP.length + 0.5) * RAMP.height;
  }
  return 0;
}
/** Carries the boat up ramps and through the air. `from` is where it was before
 *  this step. Returns the landing speed, or -1 when a ramp's side stopped it. */
export function stepAir(air: Air, boat: Boat, from: Pose, dt: number) {
  dt = Math.min(dt, 0.05);
  let blow = 0;
  // The sides and the tall end are solid to every part of the hull. Running up
  // from the low end, the bow is over higher planks without having hit them.
  RAMPS.forEach((ramp, i) => {
    if (Math.hypot(boat.x - ramp.x, boat.z - ramp.z) > 5) return;
    const hull = placed(LAUNCH, boat);
    const slope = RAMP.height / RAMP.length;
    const climbing = Math.max(0, Math.cos(boat.yaw - ramp.yaw));
    const inside = hull.some((p) => {
      const reach = Math.max(
        0,
        (p.x - boat.x) * Math.sin(ramp.yaw) +
          (p.z - boat.z) * Math.cos(ramp.yaw),
      );
      return (
        rampHeight(p) > air.height + 0.25 + (climbing > 0.7 ? reach * slope : 0)
      );
    });
    // A corner of the ramp can also be inside the hull.
    const cornered = RAMP_SHAPES[i].some(
      (p, corner) =>
        // The first and last corners are the tall ones.
        (corner === 0 || corner === 3) &&
        RAMP.height > air.height + 0.25 + (climbing > 0.7 ? slope * 1.5 : 0) &&
        nearestEdge(hull, p).inside,
    );
    if (!inside && !cornered) return;
    const hit = clearOf(hull, RAMP_SHAPES[i]);
    if (!hit) return;
    const at = { x: boat.x, z: boat.z };
    fend(boat, hit);
    limit(boat, at);
    blow = Math.max(blow, strike(boat, hit, 0.75) * TOP_SPEED);
  });
  if (blow > 1) return -1;
  const surface = rampHeight(boat);
  if (surface > 0 && air.height <= surface + 0.02) {
    air.rise = dt > 0 ? Math.max(0, (surface - rampHeight(from)) / dt) : 0;
    // The first step on or a sideways slip is not a launch.
    air.rise = Math.min(
      air.rise,
      (Math.abs(boat.speed) * RAMP.height) / RAMP.length,
    );
    air.height = surface;
    air.time = 0;
    return 0;
  }
  if (air.height <= 0 && air.rise <= 0) return 0;
  air.rise -= GRAVITY * dt;
  air.height += air.rise * dt;
  air.time += dt;
  const floor = surface;
  if (air.height > floor) return 0;
  const landing = -air.rise;
  air.height = floor;
  air.rise = 0;
  return Math.max(0, landing);
}

/** Boost drains in about two seconds and refills in five; an emptied tank must
 *  recover a little before it answers again, so it cannot stutter. */
export type Tank = { fuel: number; spent: boolean };
export const createTank = (): Tank => ({ fuel: 1, spent: false });
export function stepTank(tank: Tank, wanted: boolean, dt: number) {
  if (tank.spent && tank.fuel > 0.25) tank.spent = false;
  const firing = wanted && !tank.spent && tank.fuel > 0;
  tank.fuel = clamp(tank.fuel + (firing ? -dt / 2.2 : dt / 5), 0, 1);
  if (firing && tank.fuel === 0) tank.spent = true;
  return firing;
}

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
/** True when a move carries the boat between a gate's buoys, going the right way. */
export function crossesGate(from: Pose, to: Pose, gate: number) {
  const angleOf = (p: Pose) =>
    wrap(Math.atan2(p.x, p.z - CITY_CENTER.z) - gate);
  const before = angleOf(from);
  const after = angleOf(to);
  if (!(before < 0 && after >= 0) || after - before > 1) return false;
  const radius = Math.hypot(to.x, to.z - CITY_CENTER.z);
  return radius > GATE_INNER && radius < GATE_OUTER;
}
export const createRace = (best: number | null = null): Race => ({
  next: 0,
  started: false,
  time: 0,
  best,
});
/** The first gate starts the clock; meeting it again after the rest ends the lap. */
export function stepRace(
  race: Race,
  from: Pose,
  to: Pose,
  dt: number,
): 'gate' | 'lap' | null {
  if (race.started) race.time += dt;
  if (!crossesGate(from, to, GATES[race.next])) return null;
  const finished = race.started && race.next === 0;
  if (finished)
    race.best = race.best === null ? race.time : Math.min(race.best, race.time);
  if (race.next === 0) race.time = 0;
  race.started = true;
  race.next = (race.next + 1) % GATES.length;
  return finished ? 'lap' : 'gate';
}
export const BEST_LAP_KEY = 'sam-exe-best-lap';
export function readBestLap(value: string | null) {
  const best = value === null ? NaN : Number(value);
  return Number.isFinite(best) && best > 0 ? best : null;
}
