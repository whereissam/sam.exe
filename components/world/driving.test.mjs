import { expect, test } from 'bun:test';
import {
  CAR_OBSTACLES,
  CAR_START,
  CITY_RAMPS,
  SLIPWAY,
  WATERLINE,
  beaching,
  driveHeight,
  exhibitAt,
  forwardSpeed,
  landCar,
  launchBoat,
  parkedCar,
  slipwayPoint,
  stepCar,
} from './driving';
import { CITY_HOMES, CITY_STAIRS, CITY_TREES, HOME_RADIUS, cityPoint } from './city-layout';
import { CAR_HALF_LENGTH, CAR_HALF_WIDTH, touching } from './car-solids';
import { districts, exhibitRadius } from './districts';
import { stepBoat } from './sailing';
import { createToys, stepToys } from './toys';

const DT = 1 / 60;
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
/** Steers toward each point in turn, the way a person would. */
function follow(car, route, seconds = 40) {
  let next = 0;
  for (let i = 0; i < seconds * 60 && next < route.length; i++) {
    const goal = route[next];
    const [dx, dz] = [goal.x - car.x, goal.z - car.z];
    if (Math.hypot(dx, dz) < 0.9) {
      next++;
      continue;
    }
    const off = wrap(Math.atan2(dx, dz) - car.yaw);
    stepCar(
      car,
      {
        throttle: Math.abs(off) > 0.8 ? 0.35 : 0.8,
        turn: Math.max(-1, Math.min(1, off * 3)),
      },
      DT,
    );
  }
  return next === route.length;
}
const climb = (ramp) =>
  Array.from({ length: 9 }, (_, i) =>
    cityPoint(
      (ramp.inner + ramp.outer) / 2,
      ramp.from + ((i - 0.6) / 8) * (ramp.to - ramp.from),
    ),
  );

test('holding forward from the start bowls the skittles over', () => {
  const car = parkedCar();
  const toys = createToys();
  for (let i = 0; i < 60 * 4; i++) {
    stepCar(car, { throttle: 1, turn: 0 }, DT);
    stepToys(
      toys,
      {
        x: car.x,
        y: car.y,
        z: car.z,
        vx: car.vx,
        vz: car.vz,
        yaw: car.yaw,
      },
      DT,
    );
  }
  const down = toys.filter((t) => t.kind === 'pin' && t.down).length;
  expect(down).toBeGreaterThan(6);
});

test('both ramps carry the car from the street to the summit', () => {
  const car = parkedCar();
  expect(follow(car, [cityPoint(17.2, 0.2), ...climb(CITY_RAMPS[0])])).toBe(
    true,
  );
  expect(follow(car, [cityPoint(12.4, -0.85), cityPoint(10.9, -1.12)])).toBe(
    true,
  );
  expect(car.y).toBeCloseTo(3.5);
  // Line up with the mouth: the staircase right beside it can be driven too.
  expect(follow(car, climb(CITY_RAMPS[1]).slice(2))).toBe(true);
  expect(follow(car, [cityPoint(5, 0.1)])).toBe(true);
  expect(car.y).toBeCloseTo(7);
});

test('every staircase can be driven up and down, even from a poor line', () => {
  for (const s of CITY_STAIRS)
    for (const up of [true, false])
      for (const boost of [false, true])
        for (const off of [-1.9, -1, 0, 1, 1.9]) {
          const at = cityPoint(up ? s.outer + 2 : s.inner - 1.2, s.angle);
          const car = parkedCar({
            x: at.x + Math.cos(s.angle) * off,
            z: at.z - Math.sin(s.angle) * off,
            yaw: s.angle + (up ? Math.PI : 0),
          });
          const goal = up ? s.yEnd : s.yStart;
          let arrived = false;
          for (let i = 0; i < 60 * 3 && !arrived; i++) {
            stepCar(car, { throttle: 1, turn: 0, boost }, DT);
            arrived = Math.abs(car.y - goal) < 0.02;
          }
          expect(arrived).toBe(true);
        }
});

test('free-standing trees leave a car room to pass exhibits', () => {
  for (const tree of CITY_TREES)
    for (const d of districts) {
      const gap =
        Math.hypot(tree.x - d.position[0], tree.z - d.position[2]) -
        0.34 -
        exhibitRadius(d.id);
      expect(gap).toBeGreaterThan(CAR_HALF_WIDTH * 2);
    }
});

test('the car can circle the fountain between it and the camera exhibit', () => {
  // The lift stands on the other side, so come and go through the far half.
  for (const way of [1, -1]) {
    const lap = Array.from({ length: 9 }, (_, i) =>
      cityPoint(2.95, -2.37 + way * (i - 4) * 0.3),
    );
    const car = parkedCar({
      ...lap[0],
      yaw: Math.atan2(lap[1].x - lap[0].x, lap[1].z - lap[0].z),
    });
    expect(follow(car, lap, 12)).toBe(true);
    expect(car.y).toBeCloseTo(7);
  }
});

test('the car fits through every alley between the houses', () => {
  const polar = (h) => ({
    ...h,
    at: (Math.atan2(h.x, h.z + 18) + Math.PI * 2) % (Math.PI * 2),
  });
  let alleys = 0;
  for (const y of [0, 3.5]) {
    const homes = CITY_HOMES.filter((h) => h.y === y)
      .map(polar)
      .sort((a, b) => a.at - b.at);
    for (let i = 1; i < homes.length; i++) {
      const [a, b] = [homes[i - 1], homes[i]];
      const gap = Math.hypot(a.x - b.x, a.z - b.z) - HOME_RADIUS * 2;
      if (gap > 3) continue; // a water corridor
      alleys++;
      const angle = (a.at + b.at) / 2;
      // The upper alleys end in a drop to the canal, so those are one way.
      for (const out of y ? [true] : [true, false])
        for (const off of [-0.4, 0, 0.4]) {
          const from = cityPoint(y ? 9 : out ? 20 : 25.6, angle);
          const car = parkedCar({
            x: from.x + Math.cos(angle) * off,
            z: from.z - Math.sin(angle) * off,
            yaw: angle + (out ? 0 : Math.PI),
          });
          const through = () => {
            const r = Math.hypot(car.x, car.z + 18);
            return out ? r > (y ? 14.2 : 25.4) : r < 21;
          };
          for (let j = 0; j < 60 * 5 && !through(); j++)
            stepCar(car, { throttle: 1, turn: 0 }, DT);
          expect(through()).toBe(true);
          const now = Math.atan2(car.x, car.z + 18);
          expect(Math.abs(wrap(now - angle))).toBeLessThan(0.15);
        }
    }
  }
  expect(alleys).toBe(15);
});

test('the bodywork never enters a prop, sticks or jumps, however it is driven', () => {
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let run = 0; run < 60; run++) {
    const car = parkedCar({ ...cityPoint(17.4, run * 0.105), yaw: run });
    let wheel = { throttle: 1, turn: 0 };
    let hold = 0;
    let deep = 0;
    for (let i = 0; i < 60 * 25; i++) {
      if (hold-- <= 0) {
        wheel = {
          throttle: random() < 0.75 ? 1 : -1,
          turn: Math.round(random() * 2 - 1),
          boost: random() < 0.12,
        };
        hold = 20 + random() * 70;
      }
      const before = { ...car };
      if (stepCar(car, wheel, DT).afloat) break;
      expect(Math.hypot(car.x - before.x, car.z - before.z)).toBeLessThan(0.6);
      const sunk = CAR_OBSTACLES.some(
        (o) =>
          car.y < o.top &&
          car.y > o.y - 1.5 &&
          (touching(car, o)?.depth ?? 0) > 0.1,
      );
      deep = sunk ? deep + 1 : 0;
      expect(deep).toBeLessThan(12);
    }
  }
});

test('props with a car-sized look leave a car-sized gap on the main street', () => {
  // A full lap of the ring street, holding the middle of the lane.
  const lap = Array.from({ length: 40 }, (_, i) =>
    cityPoint(17.6, 0.3 + (i * Math.PI) / 20),
  );
  const car = parkedCar({ ...lap[0], yaw: 0.3 + Math.PI / 2 });
  expect(follow(car, lap.slice(1), 60)).toBe(true);
});

test('walls and exhibits stop the car', () => {
  for (const heading of Array.from(
    { length: 24 },
    (_, i) => (i * Math.PI) / 12,
  )) {
    const car = parkedCar({ ...CAR_START, yaw: heading });
    for (let i = 0; i < 60 * 5; i++) {
      const before = car.y;
      stepCar(car, { throttle: 1, turn: 0, boost: true }, DT);
      if (car.y <= WATERLINE) break;
      // Wheels may mount a kerb, but no frame lifts the car up a wall.
      expect(car.y - before).toBeLessThan(0.51);
      for (const o of CAR_OBSTACLES)
        if (Math.abs(o.y - car.y) < 1)
          expect(touching(car, o)?.depth ?? 0).toBeLessThan(0.12);
    }
  }
});

test('the slipway leads into the sea and back', () => {
  const top = slipwayPoint(25);
  const car = parkedCar({ ...top, yaw: SLIPWAY.angle });
  let afloat = false;
  for (let i = 0; i < 60 * 6 && !afloat; i++)
    afloat = stepCar(car, { throttle: 1, turn: 0 }, DT).afloat;
  expect(afloat).toBe(true);
  const boat = launchBoat(car);
  expect(beaching(boat)).toBe(false);
  for (let i = 0; i < 60; i++) stepBoat(boat, { throttle: 1, turn: 0 }, [], DT);
  // Turn round and drive straight at the concrete.
  boat.yaw += Math.PI;
  boat.speed = 4;
  let ashore = false;
  for (let i = 0; i < 60 * 8 && !ashore; i++) {
    stepBoat(boat, { throttle: 1, turn: 0 }, [], DT);
    ashore = beaching(boat);
  }
  expect(ashore).toBe(true);
  const back = landCar(boat);
  for (let i = 0; i < 60 * 3; i++) {
    expect(stepCar(back, { throttle: 0.7, turn: 0 }, DT).afloat).toBe(false);
    if (back.y > -0.01) break;
  }
  expect(back.y).toBeCloseTo(0, 1);
});

test('the kerb holds a car at full throttle, but not one on boost', () => {
  for (let i = 0; i < 40; i++) {
    const angle = (i * Math.PI) / 20 + 0.02;
    // The slipway is the one gap in the kerb.
    if (Math.abs(wrap(angle - SLIPWAY.angle)) < 0.1) continue;
    // Nor is there room to stand behind a house.
    const at = cityPoint(26.1, angle);
    if (
      CAR_OBSTACLES.some(
        (o) =>
          touching({ ...at, yaw: angle }, o) ||
          touching({ ...cityPoint(25.4, angle), yaw: angle }, o),
      )
    )
      continue;
    const cruise = parkedCar({ ...cityPoint(26.1, angle), yaw: angle });
    for (let j = 0; j < 60 * 3; j++)
      expect(stepCar(cruise, { throttle: 1, turn: 0 }, DT).afloat).toBe(false);

    const car = parkedCar({ ...cityPoint(26.1, angle), yaw: angle });
    car.vx = Math.sin(angle) * 13;
    car.vz = Math.cos(angle) * 13;
    let afloat = false;
    for (let j = 0; j < 60 * 4 && !afloat; j++)
      afloat = stepCar(car, { throttle: 1, turn: 0, boost: true }, DT).afloat;
    expect(afloat).toBe(true);
    const boat = launchBoat(car);
    for (let j = 0; j < 30; j++)
      stepBoat(boat, { throttle: 1, turn: 0 }, [], DT);
    expect(Math.hypot(boat.x, boat.z + 18)).toBeGreaterThan(27.8);
  }
});

test('the car settles, and a slide bleeds off', () => {
  const car = parkedCar({ ...cityPoint(17.4, 0.5), yaw: 0.5 + Math.PI / 2 });
  for (let i = 0; i < 60; i++) stepCar(car, { throttle: 1, turn: 0 }, DT);
  expect(forwardSpeed(car)).toBeGreaterThan(5);
  for (let i = 0; i < 60 * 8; i++) stepCar(car, { throttle: 0, turn: 0 }, DT);
  expect(Math.hypot(car.vx, car.vz)).toBeLessThan(0.05);
  expect(car.y).toBeCloseTo(driveHeight(car));
});

test('every exhibit can be recognised from its kerb', () => {
  for (const d of districts) {
    const reach = exhibitRadius(d.id) + CAR_HALF_LENGTH;
    const car = parkedCar({
      x: d.position[0] + reach,
      z: d.position[2],
      yaw: 0,
    });
    expect(exhibitAt(car)?.id).toBe(d.id);
  }
});

test('driving the narrow edge behind the houses never squeezes into the sea', () => {
  const car = parkedCar({ ...cityPoint(26, 1.2), yaw: 1.2 + Math.PI / 2 });
  for (let i = 0; i < 60 * 25; i++) {
    const angle = Math.atan2(car.x, car.z + 18);
    const off = wrap(angle + Math.PI / 2 - 0.25 - car.yaw);
    const { afloat } = stepCar(
      car,
      { throttle: 1, turn: Math.max(-1, Math.min(1, off * 3)) },
      DT,
    );
    expect(afloat).toBe(false);
  }
});
