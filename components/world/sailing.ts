import { CITY_CENTER, cityPoint } from './city-layout';
import { SLIPWAY } from './driving';
import { HARBOR_DOCKS, SEA_LEVEL, type Pose } from './harbor-fleet';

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
export const WALL_RADIUS = 27.2;
export const SEA_RADIUS = 58;
const HULL = { reach: 0.75, radius: 0.62 };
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
/** Bow and stern circles approximate the hull closely enough to scrape a wall. */
export const hullCircles = ({ x, z, yaw }: Pose, reach = HULL.reach) =>
  [reach, -reach].map((d) => ({
    x: x + Math.sin(yaw) * d,
    z: z + Math.cos(yaw) * d,
  }));

type Push = { x: number; z: number } | null;
/** How far a circle must move to leave each solid it overlaps. */
function outOfCity(p: { x: number; z: number }, radius: number): Push {
  const dx = p.x - CITY_CENTER.x;
  const dz = p.z - CITY_CENTER.z;
  const distance = Math.hypot(dx, dz) || 1;
  const inside = WALL_RADIUS + radius - distance;
  if (inside > 0)
    return { x: (dx / distance) * inside, z: (dz / distance) * inside };
  const beyond = distance + radius - SEA_RADIUS;
  if (beyond > 0)
    return { x: (-dx / distance) * beyond, z: (-dz / distance) * beyond };
  return null;
}
// Pier stem and T-head, in quay-local coordinates.
const PIER = [
  { z: 0, halfWidth: 1.05, halfDepth: 2.1 },
  { z: 1.6, halfWidth: 2.65, halfDepth: 0.55 },
];
const TIMBER = [
  ...HARBOR_DOCKS.map(({ radius, angle }) => ({ radius, angle, boxes: PIER })),
  {
    radius: (SLIPWAY.start + SLIPWAY.end) / 2,
    angle: SLIPWAY.angle,
    boxes: [
      {
        z: 0,
        halfWidth: SLIPWAY.halfWidth + 0.15,
        halfDepth: (SLIPWAY.end - SLIPWAY.start) / 2,
      },
    ],
  },
];
function outOfPiers(p: { x: number; z: number }, radius: number): Push {
  for (const dock of TIMBER) {
    const center = cityPoint(dock.radius, dock.angle);
    const cos = Math.cos(dock.angle);
    const sin = Math.sin(dock.angle);
    const dx = p.x - center.x;
    const dz = p.z - center.z;
    const lx = dx * cos - dz * sin;
    const lz = dx * sin + dz * cos;
    for (const box of dock.boxes) {
      const nx = clamp(lx, -box.halfWidth, box.halfWidth);
      const nz = clamp(lz, box.z - box.halfDepth, box.z + box.halfDepth);
      let px = lx - nx;
      let pz = lz - nz;
      const distance = Math.hypot(px, pz);
      if (distance >= radius) continue;
      if (distance > 1e-6) {
        px *= (radius - distance) / distance;
        pz *= (radius - distance) / distance;
      } else {
        // Already inside the timber: leave by the nearest face.
        const side = box.halfWidth - Math.abs(lx);
        const end = box.halfDepth - Math.abs(lz - box.z);
        px = side < end ? Math.sign(lx || 1) * (side + radius) : 0;
        pz = side < end ? 0 : Math.sign(lz - box.z || 1) * (end + radius);
      }
      return { x: px * cos + pz * sin, z: -px * sin + pz * cos };
    }
  }
  return null;
}
function outOfShips(
  p: { x: number; z: number },
  radius: number,
  ships: readonly Pose[],
): Push {
  for (const ship of ships)
    for (const part of hullCircles(ship, 1.1)) {
      const dx = p.x - part.x;
      const dz = p.z - part.z;
      const distance = Math.hypot(dx, dz) || 1e-6;
      const overlap = radius + 0.9 - distance;
      if (overlap > 0)
        return { x: (dx / distance) * overlap, z: (dz / distance) * overlap };
    }
  return null;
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
  let impact = 0;
  for (let pass = 0; pass < 4; pass++) {
    let touched = false;
    for (const end of [0, 1]) {
      const at = hullCircles(boat)[end];
      const push =
        outOfCity(at, HULL.radius) ??
        outOfPiers(at, HULL.radius) ??
        outOfShips(at, HULL.radius, ships);
      if (!push) continue;
      touched = true;
      boat.x += push.x;
      boat.z += push.z;
      const length = Math.hypot(push.x, push.z) || 1;
      const ahead = { x: Math.sin(boat.yaw), z: Math.cos(boat.yaw) };
      const into =
        -((push.x / length) * ahead.x + (push.z / length) * ahead.z) *
        Math.sign(boat.speed);
      if (into > 0) {
        impact = Math.max(impact, (into * Math.abs(boat.speed)) / TOP_SPEED);
        // Glancing blows slide along; head-on ones stop the boat.
        boat.speed *= Math.max(0, 1 - into * (pass ? 0.2 : 0.75));
        // The end that struck is shouldered away, so a wall turns the bow.
        const side = push.x * ahead.z - push.z * ahead.x;
        boat.yaw += clamp(side * (end ? -1 : 1), -0.06, 0.06);
      }
    }
    if (!touched) break;
  }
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
) {
  dt = Math.min(dt, 0.05);
  const hull = [...hullCircles(boat), boat];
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
    for (const part of hull) {
      const dx = f.x - part.x;
      const dz = f.z - part.z;
      const distance = Math.hypot(dx, dz) || 1e-6;
      const overlap = HULL.radius + RADIUS[f.kind] - distance;
      if (overlap <= 0) continue;
      const nx = dx / distance;
      const nz = dz / distance;
      f.x += nx * overlap;
      f.z += nz * overlap;
      const closing = (bvx - f.vx) * nx + (bvz - f.vz) * nz;
      if (closing <= 0.05) continue;
      knock(f, nx, nz, closing * 1.35);
      if (closing > 1 && !f.hit) {
        f.hit = true;
        struck++;
      }
      f.broken = f.kind === 'crate' && closing > SMASH_SPEED;
      if (closing > 1) onStrike?.(f, closing);
      if (f.broken) break;
    }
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
    const push = outOfCity(f, RADIUS[f.kind]) ?? outOfPiers(f, RADIUS[f.kind]);
    if (push) {
      f.x += push.x;
      f.z += push.z;
      f.vx *= -0.4;
      f.vz *= -0.4;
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
  const surface = rampHeight(boat);
  if (surface > air.height + 0.4) {
    // The sides and the tall end are solid.
    boat.x = from.x;
    boat.z = from.z;
    const blow = Math.abs(boat.speed);
    boat.speed *= -0.25;
    return blow > 1 ? -1 : 0;
  }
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
