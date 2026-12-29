import {
  CITY_CANALS,
  CITY_CENTER,
  CITY_STAIRS,
  CITY_TERRACES,
  cityPoint,
} from './city-layout';
import { districts, exhibitRadius } from './districts';
import { SEA_LEVEL, type Pose } from './harbor-fleet';
import {
  CAR_HALF_LENGTH,
  CAR_HALF_WIDTH,
  CAR_SOLIDS,
  carPoint,
  touching,
  type CarSolid,
} from './car-solids';
import type { Boat } from './sailing';

/** The visitor's car. It shares its controls with the boat it turns into, and
 *  like the boat it is pure state, so tests can drive it without a browser. */
export type Car = Pose & {
  y: number;
  /** World-space velocity; it lags the heading, which is what a slide is. */
  vx: number;
  vz: number;
  vy: number;
  steer: number;
  grounded: boolean;
};
export type Wheel = {
  throttle: number;
  turn: number;
  boost?: boolean;
  drift?: boolean;
};
type Point = { x: number; z: number };

export const DRIVE_SPEED = 9;
export const DRIVE_BOOST = 14;
const REVERSE = 4;
const GRAVITY = 24;
/** The parapet on the sea wall, which no bodywork hangs over. */
const KERB = 26.85;
/** Exhibits stand on a low disc that wheels simply roll onto. */
const PLINTH = 0.11;
/** What the wheels ride over; anything taller is a wall. */
const STEP = 0.5;
/** The height at which wheels give way to a hull. */
export const WATERLINE = SEA_LEVEL - 0.28;

/** Facing the skittles, so the first press of "forward" already does something. */
export const CAR_START: Pose = { x: -0.2, z: 2, yaw: -Math.PI / 2 };

/** Ramps winding up the ring canals: the gentle way up, next to the stairs.
 *  Together they zigzag from the harbour street to the summit. Each climbs
 *  between `from` and `to`, then runs level to `end` for turning off. */
export const CITY_RAMPS = [
  {
    inner: 14,
    outer: 16.4,
    from: 0.12,
    to: -0.52,
    // Stops short of the staircase, so its planters leave the top step clear.
    end: -0.78,
    low: 0,
    high: 3.5,
  },
  {
    inner: 7,
    outer: 9.3,
    // Clear of the staircase, so there is room to turn in past its rail.
    from: -0.98,
    to: -0.12,
    end: 0.17,
    low: 3.5,
    high: 7,
  },
] as const;
/** Where the island meets the sea: a slipway straight ahead of the skittles. */
export const SLIPWAY = {
  angle: -0.33,
  start: 27,
  end: 34.2,
  halfWidth: 1.7,
  bottom: WATERLINE - 0.25,
};
const local = (p: Point, angle: number) => {
  const z = p.z - CITY_CENTER.z;
  return {
    along: p.x * Math.sin(angle) + z * Math.cos(angle),
    across: p.x * Math.cos(angle) - z * Math.sin(angle),
  };
};
/** Planters across the far end of each landing. They run diagonally, so a car
 *  that keeps going is turned in toward the terrace instead of parked. */
export const RAMP_STOPS = CITY_RAMPS.flatMap((r) =>
  [0, 1, 2, 3].map((i) => {
    const radius = r.outer - 0.45 - i * 0.62;
    const beyond = -1.5 + i * 0.68;
    return {
      ...cityPoint(
        radius,
        r.end + (Math.sign(r.end - r.from) * beyond) / radius,
      ),
      radius: 0.45,
      y: r.high,
    };
  }),
);
/** The staircase whose flight a point is on, or whose foot or head it is near. */
function flightAt(p: Point, before = 0, above = 0) {
  for (const s of CITY_STAIRS) {
    const { along, across } = local(p, s.angle);
    if (
      along >= s.inner - above &&
      along <= s.outer + before &&
      Math.abs(across) <= s.width / 2 + (along > s.outer || along < s.inner ? 0.9 : 0.3)
    )
      return { stair: s, along, across };
  }
  return null;
}
/** Stairs look like a way up, so they are one: wheels climb this much steeper. */
const STAIR_SLOPE = 1.75;
/** Ground speed on a flight. The slope is twice as long as it is on the map. */
const STAIR_PACE = 0.45;
export const slipwayPoint = (along: number): Point =>
  cityPoint(along, SLIPWAY.angle);
export function onSlipway(p: Point, margin = 0) {
  const { along, across } = local(p, SLIPWAY.angle);
  return (
    along >= SLIPWAY.start - 0.3 &&
    along <= SLIPWAY.end + margin &&
    Math.abs(across) <= SLIPWAY.halfWidth
  );
}

/** Height of whatever is under a point, or null over open water. */
export function driveHeight(p: Point): number | null {
  const radius = Math.hypot(p.x, p.z - CITY_CENTER.z);
  const angle = Math.atan2(p.x, p.z - CITY_CENTER.z);
  if (radius > 26.7 && onSlipway(p)) {
    const { along } = local(p, SLIPWAY.angle);
    const t = Math.max(
      0,
      (along - SLIPWAY.start) / (SLIPWAY.end - SLIPWAY.start),
    );
    return t * SLIPWAY.bottom;
  }
  if (radius > 27) return null;
  for (const ramp of CITY_RAMPS) {
    if (radius < ramp.inner || radius > ramp.outer) continue;
    const t = (angle - ramp.from) / (ramp.to - ramp.from);
    const top = (ramp.end - ramp.from) / (ramp.to - ramp.from);
    if (t >= 0 && t <= top)
      return ramp.low + (ramp.high - ramp.low) * Math.min(1, t);
  }
  const flight = flightAt(p);
  if (flight) {
    const { stair: s, along } = flight;
    return (
      s.yStart + ((s.outer - along) / (s.outer - s.inner)) * (s.yEnd - s.yStart)
    );
  }
  const terrace = CITY_TERRACES.find(
    (t) => radius >= t.inner && radius <= t.outer,
  );
  if (terrace)
    return districts.some(
      (d) =>
        d.position[1] === terrace.y &&
        Math.hypot(p.x - d.position[0], p.z - d.position[2]) <
          exhibitRadius(d.id),
    )
      ? terrace.y + PLINTH
      : terrace.y;
  return CITY_CANALS.find((c) => radius >= c.inner && radius <= c.outer)!.y;
}
export function inCanal(p: Point) {
  const radius = Math.hypot(p.x, p.z - CITY_CENTER.z);
  const height = driveHeight(p);
  return CITY_CANALS.some(
    (c) => radius > c.inner && radius < c.outer && height === c.y,
  );
}

/** Everything solid that is not simply higher ground. */
export const CAR_OBSTACLES: CarSolid[] = [
  ...CAR_SOLIDS,
  ...RAMP_STOPS.map((o) => ({
    ...o,
    top: o.y + 1.6,
    angle: 0,
    halfWidth: 0,
    halfDepth: 0,
  })),
];

export const parkedCar = (pose: Pose = CAR_START): Car => ({
  x: pose.x,
  z: pose.z,
  yaw: pose.yaw,
  y: driveHeight(pose) ?? 0,
  vx: 0,
  vz: 0,
  vy: 0,
  steer: 0,
  grounded: true,
});
export const forwardSpeed = (car: Car) =>
  car.vx * Math.sin(car.yaw) + car.vz * Math.cos(car.yaw);
export const slideSpeed = (car: Car) =>
  car.vx * Math.cos(car.yaw) - car.vz * Math.sin(car.yaw);

/** Points round the bodywork that feel for walls. */
const BODY = [
  ...[-1, -0.6, -0.2, 0.2, 0.6, 1].flatMap((z) =>
    [-1, 1].map((x) => [x * CAR_HALF_WIDTH, z * CAR_HALF_LENGTH]),
  ),
  ...[-0.34, 0.34].flatMap((x) =>
    [-1, 1].map((z) => [x * CAR_HALF_WIDTH, z * CAR_HALF_LENGTH]),
  ),
];
/** Sills and arches stand this far out from the terrace walls. */
const TRIM = 0.2;
const WAYS = Array.from({ length: 24 }, (_, i) => (i * Math.PI) / 12);
/** How unwilling the car is to be spun by a knock on a corner. */
const INERTIA = (CAR_HALF_LENGTH ** 2 + CAR_HALF_WIDTH ** 2) / 3;
/** Most a car is moved by contacts in one frame: enough to stop it dead on
 *  boost, too little to look like a jump. */
const MOST = 0.3;

/** Moves the car out of walls and props. Returns how hard it hit, 0 to 1. */
function resolve(car: Car, dt: number, driven: boolean) {
  let impact = 0;
  /** A touch away from the middle also turns the car, so a clipped corner
   *  swings clear and a wall brings the car alongside. */
  const shove = (nx: number, nz: number, depth: number, at: Point = car) => {
    const lever = (at.z - car.z) * nx - (at.x - car.x) * nz;
    const give = depth / (1 + lever ** 2 / INERTIA);
    car.x += nx * give;
    car.z += nz * give;
    car.yaw += Math.max(-0.05, Math.min(0.05, (lever * give) / INERTIA));
    const into = -(car.vx * nx + car.vz * nz);
    if (into <= 0) return;
    impact = Math.max(impact, into / DRIVE_SPEED);
    // A little bounce off a square hit; a glancing one just slides along.
    const bounce = into > 3 ? 1.25 : 1;
    car.vx += nx * into * bounce;
    car.vz += nz * into * bounce;
  };
  const from = { x: car.x, z: car.z };
  const running = car.grounded;
  const launching =
    onSlipway(car) && driveHeight(car)! < -0.1 && car.y > WATERLINE - 1;
  // Rails keep the car on a flight, and a near miss at the foot is drawn in:
  // lining up exactly is no fun with a wall on either side.
  const flight = flightAt(car, 2.6, 2);
  let climbing = false;
  if (flight) {
    const { stair, along, across } = flight;
    const room = stair.width / 2 - 0.1 - CAR_HALF_WIDTH;
    const over = Math.abs(across) - room;
    const facing = -Math.cos(car.yaw - stair.angle);
    // The rails stick out past both ends, so a car there is still between them.
    const onFlight =
      along <= stair.outer + 0.9 &&
      along >= stair.inner - 0.4 &&
      over < CAR_HALF_WIDTH;
    // Only someone heading for the stairs gets help finding them.
    const toward = along > stair.outer ? facing > 0.5 : facing < -0.7;
    const between =
      Math.abs(car.y - (driveHeight(car) ?? -99)) < STEP &&
      (onFlight || toward);
    climbing = between && over < 0.45;
    // Someone steering away wants whatever is beside the stairs instead.
    const leaving = -car.steer * Math.sign(across) > 0.25;
    if (between && (onFlight || (!leaving && driven && forwardSpeed(car) > -0.2))) {
      // A car at an angle needs more width, so it is centred further.
      const lean =
        Math.abs(Math.sin(car.yaw - stair.angle)) * CAR_HALF_LENGTH;
      const excess = Math.abs(across) - Math.max(0, room - lean);
      if (excess > 0) {
        const side = -Math.sign(across) * Math.min(excess, 5 * dt);
        car.x += Math.cos(stair.angle) * side;
        car.z -= Math.sin(stair.angle) * side;
      }
      // Straighten up between the rails, whichever way it is going.
      const line = stair.angle + (facing > 0 ? Math.PI : 0) - car.yaw;
      const off = Math.atan2(Math.sin(line), Math.cos(line));
      if (Math.abs(off) < 1) car.yaw += off * Math.min(1, 5 * dt);
    }
  }
  // On a ramp the ground ahead is higher without being a wall.
  const under = (d: number) => driveHeight(carPoint(car, 0, d)) ?? -99;
  const pitch = Math.abs(under(0.3) - under(-0.3)) / 0.6;
  const slope = climbing ? STAIR_SLOPE : pitch < 0.9 ? pitch : 0;
  for (let pass = 0; pass < 6; pass++) {
    let clear = true;
    for (const o of CAR_OBSTACLES) {
      if (car.y > o.top || car.y < o.y - 1.5) continue;
      const hit = touching(car, o);
      if (!hit || hit.depth < 1e-4) continue;
      clear = false;
      shove(hit.nx, hit.nz, hit.depth, hit);
    }
    for (const [x, z] of BODY) {
      const at = carPoint(car, x, z);
      const reach = Math.hypot(x, z);
      const limit = car.y + STEP + reach * slope;
      const tall = (p: Point) => {
        const out = Math.hypot(p.x, p.z - CITY_CENTER.z) || 1;
        const behind = {
          x: p.x * (1 - TRIM / out),
          z: p.z - ((p.z - CITY_CENTER.z) * TRIM) / out,
        };
        return (
          (driveHeight(p) ?? -99) > limit || (driveHeight(behind) ?? -99) > limit
        );
      };
      if (!tall(at)) continue;
      // The shortest way back to low ground is square to the wall.
      let way = 0;
      let depth = reach;
      for (const a of WAYS) {
        const beyond = (d: number) =>
          !tall({ x: at.x + Math.sin(a) * d, z: at.z + Math.cos(a) * d });
        if (!beyond(depth)) continue;
        let low = 0;
        let high = depth;
        for (let i = 0; i < 6; i++) {
          const middle = (low + high) / 2;
          if (beyond(middle)) high = middle;
          else low = middle;
        }
        way = a;
        depth = high;
      }
      if (depth === reach) way = Math.atan2(car.x - at.x, car.z - at.z);
      clear = false;
      shove(Math.sin(way), Math.cos(way), Math.min(depth, 0.3) + 1e-3, at);
    }
    // The parapet along the sea wall holds an ordinary car. Only a real run-up,
    // which takes boost, clears it: nobody should roll into the sea by mistake.
    if (running && Math.hypot(car.x, car.z - CITY_CENTER.z) < 27)
      for (const [x, z] of BODY) {
        const at = carPoint(car, x, z);
        const out = Math.hypot(at.x, at.z - CITY_CENTER.z);
        if (out <= KERB + 1e-3) continue;
        const nx = at.x / out;
        const nz = (at.z - CITY_CENTER.z) / out;
        const { along, across } = local(at, SLIPWAY.angle);
        if (along > 0 && Math.abs(across) < SLIPWAY.halfWidth + 0.02) continue;
        if (car.vx * nx + car.vz * nz >= DRIVE_SPEED + 0.4) continue;
        clear = false;
        shove(-nx, -nz, out - KERB, at);
      }
    // Bollards line the slipway; the only way off it is the far end.
    if (launching)
      for (const [x, z] of BODY) {
        const at = carPoint(car, x, z);
        const { across } = local(at, SLIPWAY.angle);
        const over = Math.abs(across) - SLIPWAY.halfWidth;
        if (over <= 1e-3) continue;
        const side = -Math.sign(across);
        clear = false;
        shove(
          Math.cos(SLIPWAY.angle) * side,
          -Math.sin(SLIPWAY.angle) * side,
          over,
          at,
        );
      }
    if (clear) break;
  }
  const moved = Math.hypot(car.x - from.x, car.z - from.z);
  if (moved > MOST) {
    car.x = from.x + ((car.x - from.x) * MOST) / moved;
    car.z = from.z + ((car.z - from.z) * MOST) / moved;
  }
  return impact;
}
/** What holds the car up. Past an edge that is whichever wheels are still on
 *  it, so it never drops with its tail inside the wall it has just left. */
function support(car: Car) {
  const middle = driveHeight(car);
  if (car.y - (middle ?? -99) < STEP) return middle;
  const held = [
    [0, 0.9],
    [0, -0.9],
    [0.5, 0],
    [-0.5, 0],
  ].flatMap(([x, z]) => driveHeight(carPoint(car, x, z)) ?? []);
  const edge = held.filter((y) => Math.abs(y - car.y) < 0.12);
  return edge.length ? Math.max(...edge) : middle;
}

export type DriveEvent = {
  /** 0 to 1 for a wall or a prop. */
  impact: number;
  /** Downward speed at touchdown, 0 when nothing landed. */
  landing: number;
  /** The car has reached the water and should become a boat. */
  afloat: boolean;
};
export function stepCar(car: Car, wheel: Wheel, delta: number): DriveEvent {
  const dt = Math.min(delta, 0.05);
  if (dt <= 0) return { impact: 0, landing: 0, afloat: false };
  const throttle = Math.max(-1, Math.min(1, wheel.throttle));
  const turn = Math.max(-1, Math.min(1, wheel.turn));
  car.steer += (turn - car.steer) * (1 - Math.exp(-10 * dt));
  if (car.grounded) {
    const ahead = forwardSpeed(car);
    const goal =
      throttle >= 0
        ? throttle * (wheel.boost ? DRIVE_BOOST : DRIVE_SPEED)
        : throttle * REVERSE;
    const rate = throttle === 0 ? 2.4 : goal * ahead < 0 ? 4.5 : 1.9;
    const gain = (goal - ahead) * (1 - Math.exp(-rate * dt));
    car.vx += Math.sin(car.yaw) * gain;
    car.vz += Math.cos(car.yaw) * gain;
    // Wheels that spin against a wall still pull the nose round.
    const bite = Math.max(
      throttle > 0 && ahead > -0.5 ? 0.3 : -1,
      Math.min(1, ahead / 2.6),
    );
    car.yaw += car.steer * bite * (wheel.drift ? 3.1 : 2.3) * dt;
    // The nose has turned but the car has not: tyres pull it round, quickly
    // unless asked to let go. The gap in between is the slide.
    const slide = slideSpeed(car);
    const held = slide * (1 - Math.exp(-(wheel.drift ? 1.6 : 9) * dt));
    car.vx -= Math.cos(car.yaw) * held;
    car.vz += Math.sin(car.yaw) * held;
  }
  const pace = car.grounded && flightAt(car) ? STAIR_PACE : 1;
  car.x += car.vx * dt * pace;
  car.z += car.vz * dt * pace;
  const impact = resolve(car, dt, throttle !== 0);

  const ground = support(car);
  let landing = 0;
  if (car.grounded) {
    const drop = car.y - (ground ?? -99);
    // Wheels follow a slope down, but not over an edge.
    const slope = flightAt(car) || pace < 1 ? STAIR_SLOPE + 0.1 : 0.9;
    if (drop > 0.12 + Math.hypot(car.vx, car.vz) * dt * slope) {
      car.grounded = false;
    } else {
      const rise = (ground! - car.y) / dt;
      car.vy = Math.max(-6, Math.min(6, rise));
      car.y = ground!;
    }
  }
  if (!car.grounded) {
    car.vy -= GRAVITY * dt;
    car.y += car.vy * dt;
    if (ground !== null && car.y <= ground) {
      landing = Math.max(0, -car.vy);
      car.y = ground;
      car.vy = 0;
      car.grounded = true;
    }
  }
  return { impact, landing, afloat: car.y <= WATERLINE };
}

export function launchBoat(car: Car): Boat {
  const speed = Math.max(-3, Math.min(12, forwardSpeed(car)));
  return { x: car.x, z: car.z, yaw: car.yaw, speed, rudder: car.steer };
}
/** True when a boat is nosing up the slipway, rather than passing its foot. */
export function beaching(boat: Boat) {
  const { along, across } = local(boat, SLIPWAY.angle);
  return (
    boat.speed > 0.3 &&
    Math.abs(across) < SLIPWAY.halfWidth + 0.3 &&
    along < SLIPWAY.end + 1.6 &&
    along > SLIPWAY.start &&
    Math.cos(boat.yaw - SLIPWAY.angle) < -0.35
  );
}
/** Wheels touch down on the concrete, squared up to it and with enough way on
 *  to climb: nobody should have to line up a landing twice. */
export function landCar(boat: Boat): Car {
  const across = Math.max(-1, Math.min(1, local(boat, SLIPWAY.angle).across));
  const foot = slipwayPoint(SLIPWAY.end - 0.7);
  const car = parkedCar({
    x: foot.x + Math.cos(SLIPWAY.angle) * across,
    z: foot.z - Math.sin(SLIPWAY.angle) * across,
    yaw: SLIPWAY.angle + Math.PI,
  });
  const speed = Math.max(5, boat.speed);
  car.vx = Math.sin(car.yaw) * speed;
  car.vz = Math.cos(car.yaw) * speed;
  return car;
}

/** The exhibit whose door the car is standing at. */
export function exhibitAt(car: { x: number; y: number; z: number }) {
  let closest: (typeof districts)[number] | null = null;
  let gap = 1.7;
  for (const d of districts) {
    if (Math.abs(car.y - d.position[1]) > 1) continue;
    const next =
      Math.hypot(car.x - d.position[0], car.z - d.position[2]) -
      exhibitRadius(d.id);
    if (next < gap) {
      gap = next;
      closest = d;
    }
  }
  return closest;
}
