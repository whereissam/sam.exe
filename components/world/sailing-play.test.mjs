import { expect, test } from 'bun:test';
import { cityPoint, CITY_CENTER } from './city-layout';
import { seaMix } from '../audio/sea-sound';
import { POOL, createSpray, splash, stepSpray } from './spray';
import {
  BOOST_SPEED,
  GATES,
  RAMP,
  RAMPS,
  TOP_SPEED,
  createAir,
  createFloats,
  createTank,
  rampHeight,
  stepAir,
  stepBoat,
  stepFloats,
  stepTank,
} from './sailing';

const DT = 1 / 60;
const along = (ramp, d, side = 0) => ({
  x: ramp.x + Math.sin(ramp.yaw) * d + Math.cos(ramp.yaw) * side,
  z: ramp.z + Math.cos(ramp.yaw) * d - Math.sin(ramp.yaw) * side,
  yaw: ramp.yaw,
});
function run(boat, seconds, helm = { throttle: 1, turn: 0 }) {
  const air = createAir();
  let peak = 0;
  let landing = 0;
  let blocked = false;
  for (let i = 0; i < seconds * 60; i++) {
    const from = { ...boat };
    stepBoat(boat, helm, [], DT);
    const result = stepAir(air, boat, from, DT);
    if (result < 0) blocked = true;
    landing = Math.max(landing, result);
    peak = Math.max(peak, air.height);
  }
  return { air, peak, landing, blocked };
}

test('every ramp launches the boat, further on boost, and it comes down', () => {
  for (const ramp of RAMPS) {
    const cruise = run(
      { ...along(ramp, -5), speed: TOP_SPEED, rudder: 0 },
      2.5,
    );
    const boost = run(
      { ...along(ramp, -5), speed: BOOST_SPEED, rudder: 0 },
      2.5,
      { throttle: 1, turn: 0, boost: true },
    );
    for (const { air, landing, blocked } of [cruise, boost]) {
      expect(blocked).toBe(false);
      expect(landing).toBeGreaterThan(1.2);
      expect(air.height).toBe(0);
    }
    expect(cruise.peak).toBeGreaterThan(RAMP.height);
    expect(boost.peak).toBeGreaterThan(cruise.peak + 0.3);
  }
});

test('the tall end of a ramp is solid, and backing off always works', () => {
  const ramp = RAMPS[0];
  const boat = { ...along(ramp, 6), speed: TOP_SPEED, rudder: 0 };
  boat.yaw += Math.PI;
  const { blocked, peak } = run(boat, 1.5);
  expect(blocked).toBe(true);
  expect(peak).toBe(0);
  expect(rampHeight(boat)).toBe(0);
  run(boat, 3, { throttle: -1, turn: 0 });
  expect(Math.hypot(boat.x - ramp.x, boat.z - ramp.z)).toBeGreaterThan(5);
});

test('ramps leave the gates, buoys and cargo clear', () => {
  for (const f of createFloats()) expect(rampHeight(f)).toBe(0);
  for (const gate of GATES)
    for (const r of [47, 49, 51])
      expect(rampHeight(cityPoint(r, gate))).toBe(0);
});

test('crates break only when rammed hard, and stay out of the way after', () => {
  for (const [speed, breaks] of [
    [4, false],
    [TOP_SPEED, true],
  ]) {
    const floats = createFloats();
    const crate = floats.find((f) => f.kind === 'crate');
    const boat = {
      x: crate.x - 2.2,
      z: crate.z,
      yaw: Math.PI / 2,
      speed,
      rudder: 0,
    };
    const seen = [];
    for (let i = 0; i < 40; i++) {
      boat.speed = speed;
      stepBoat(boat, { throttle: 0, turn: 0 }, [], DT);
      stepFloats(floats, boat, DT, (f) => f === crate && seen.push(f.broken));
    }
    expect(crate.broken).toBe(breaks);
    if (breaks) expect(seen.filter(Boolean).length).toBe(1);
  }
  expect(CITY_CENTER.z).toBe(-18);
});

test('boost empties, locks out briefly, then refills', () => {
  const tank = createTank();
  let fired = 0;
  for (let i = 0; i < 60 * 3; i++) fired += Number(stepTank(tank, true, DT));
  expect(fired / 60).toBeGreaterThan(2);
  expect(fired / 60).toBeLessThan(2.4);
  expect(stepTank(tank, true, DT)).toBe(false);
  for (let i = 0; i < 60 * 6; i++) stepTank(tank, false, DT);
  expect(tank.fuel).toBe(1);
  expect(stepTank(tank, true, DT)).toBe(true);
});

test('spray stays inside its pool and dies at the water', () => {
  const spray = createSpray();
  splash(spray, { x: 0, y: 0, z: 0 }, POOL * 3, 4);
  expect(spray.bits.length).toBe(POOL);
  for (let i = 0; i < 60 * 3; i++) stepSpray(spray, -0.1, DT);
  expect(spray.bits.every((bit) => bit.life <= 0)).toBe(true);
});

test('each sound layer follows its own part of the sailing', () => {
  const at = (state) =>
    seaMix({ effort: 0, throttle: 0, boost: false, airborne: false, ...state });
  const idle = at({});
  const flat = at({ effort: 1, throttle: 1 });
  const boost = at({ effort: 1.6, throttle: 1, boost: true });
  const flying = at({ effort: 1, throttle: 1, airborne: true });
  expect(idle.rush).toBe(0);
  expect(flat.pitch).toBeGreaterThan(idle.pitch);
  expect(boost.pitch).toBeGreaterThan(flat.pitch);
  expect(boost.wind).toBeGreaterThan(flat.wind);
  // Out of the water the propeller races and the hull goes quiet.
  expect(flying.pitch).toBeGreaterThan(flat.pitch);
  expect(flying.rush).toBeLessThan(flat.rush / 5);
});
