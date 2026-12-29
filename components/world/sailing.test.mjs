import { test, expect } from 'bun:test';
import { CITY_CENTER, cityPoint } from './city-layout';
import {
  HARBOR_DOCKS,
  VESSELS,
  berthPose,
  givesWay,
  advanceVessel,
  initialFleet,
  vesselDock,
  vesselPose,
} from './harbor-fleet';
import { LAUNCH, SHIP, clearOf, placed } from './hulls';
import {
  GATES,
  MOORING,
  SEA_RADIUS,
  TOP_SPEED,
  WALL_RADIUS,
  RAMPS,
  createAir,
  stepAir,
  createFloats,
  createRace,
  mooredBoat,
  readBestLap,
  stepBoat,
  stepFloats,
  stepRace,
} from './sailing';

const DT = 1 / 60;
const fromCity = (p) => Math.hypot(p.x - CITY_CENTER.x, p.z - CITY_CENTER.z);
const sail = (boat, helm, seconds, ships = [], each = () => {}) => {
  for (let i = 0; i < seconds * 60; i++) {
    stepBoat(boat, helm, ships, DT);
    each(boat);
  }
  return boat;
};

test('the mooring is clear of the wall, piers and docked ships', () => {
  const ships = initialFleet().map((s, i) => vesselPose(VESSELS[i], s));
  const boat = mooredBoat();
  expect(stepBoat(boat, { throttle: 0, turn: 0 }, ships, DT)).toBe(0);
  expect(boat.x).toBeCloseTo(MOORING.x);
  expect(boat.z).toBeCloseTo(MOORING.z);
});

test('open water: reaches speed, coasts down, brakes and steers both ways', () => {
  const start = () => ({
    ...cityPoint(40, 0),
    yaw: Math.PI / 2,
    speed: 0,
    rudder: 0,
  });
  const fast = sail(start(), { throttle: 1, turn: 0 }, 1.5);
  expect(fast.speed).toBeGreaterThan(TOP_SPEED * 0.6);
  const top = fast.speed;
  expect(sail(fast, { throttle: 0, turn: 0 }, 1).speed).toBeLessThan(top);
  expect(sail(start(), { throttle: -1, turn: 0 }, 2).speed).toBeLessThan(0);
  expect(sail(start(), { throttle: 1, turn: 1 }, 1).yaw).toBeGreaterThan(
    Math.PI / 2,
  );
  expect(sail(start(), { throttle: 1, turn: -1 }, 1).yaw).toBeLessThan(
    Math.PI / 2,
  );
  expect(sail(start(), { throttle: 0, turn: 1 }, 1).yaw).toBe(Math.PI / 2);
});

test('full speed from every direction never enters the city, a pier or the void', () => {
  for (let i = 0; i < 48; i++) {
    const angle = (i * Math.PI) / 24;
    for (const lean of [-0.6, 0, 0.6]) {
      const boat = {
        ...cityPoint(44, angle),
        yaw: angle + Math.PI + lean,
        speed: TOP_SPEED,
        rudder: 0,
      };
      sail(boat, { throttle: 1, turn: lean }, 8, [], (b) => {
        for (const end of placed(LAUNCH, b)) {
          expect(fromCity(end)).toBeGreaterThan(WALL_RADIUS - 0.1);
          expect(fromCity(end)).toBeLessThan(SEA_RADIUS);
          for (const dock of HARBOR_DOCKS) {
            const c = cityPoint(dock.radius, dock.angle);
            const dx = end.x - c.x,
              dz = end.z - c.z;
            const lx = dx * Math.cos(dock.angle) - dz * Math.sin(dock.angle);
            const lz = dx * Math.sin(dock.angle) + dz * Math.cos(dock.angle);
            expect(Math.abs(lx) < 2.55 && Math.abs(lz - 1.6) < 0.45).toBe(false);
          }
        }
      });
    }
  }
});

test('a visitor can always get off a wall they hit head on', () => {
  for (const throttle of [-1, 1]) {
    const boat = {
      ...cityPoint(32, 2),
      yaw: 2 + Math.PI,
      speed: TOP_SPEED,
      rudder: 0,
    };
    sail(boat, { throttle: 1, turn: 0 }, 3);
    let farthest = 0;
    sail(boat, { throttle, turn: 1 }, 6, [], (b) => {
      farthest = Math.max(farthest, fromCity(b));
    });
    // Clear of the wall by more than the boat's own length...
    expect(farthest).toBeGreaterThan(30);
    if (throttle > 0) continue;
    // ...and one that has backed right round into it can simply drive off.
    sail(boat, { throttle: 1, turn: 0 }, 2);
    expect(fromCity(boat)).toBeGreaterThan(35);
  }
});

test('docked ships are solid', () => {
  const ship = berthPose(VESSELS.find(vesselDock));
  const angle = Math.atan2(ship.x, ship.z - CITY_CENTER.z);
  const boat = {
    ...cityPoint(42, angle),
    yaw: angle + Math.PI,
    speed: TOP_SPEED,
    rudder: 0,
  };
  sail(boat, { throttle: 1, turn: 0 }, 3, [ship], (b) =>
    expect(
      clearOf(placed(LAUNCH, b), placed(SHIP, ship))?.depth ?? 0,
    ).toBeLessThan(0.1),
  );
});

test('cargo scatters when rammed; buoys rock and drift home', () => {
  const floats = createFloats();
  const rest = structuredClone(floats);
  const idle = { ...mooredBoat() };
  for (let i = 0; i < 120; i++) expect(stepFloats(floats, idle, DT)).toBe(0);
  floats.forEach((f, i) =>
    expect(Math.hypot(f.x - rest[i].x, f.z - rest[i].z)).toBeLessThan(0.05),
  );
  const buoy = floats.findIndex((f) => f.home);
  const crate = floats.findIndex((f) => !f.home);
  for (const index of [buoy, crate]) {
    const target = floats[index];
    const boat = {
      x: target.x - 4,
      z: target.z,
      yaw: Math.PI / 2,
      speed: 9,
      rudder: 0,
    };
    let struck = 0,
      tilt = 0;
    for (let i = 0; i < 60; i++) {
      stepBoat(boat, { throttle: 1, turn: 0 }, [], DT);
      struck += stepFloats(floats, boat, DT);
      tilt = Math.max(tilt, Math.abs(target.tilt));
    }
    expect(struck).toBeGreaterThan(0);
    expect(tilt).toBeGreaterThan(0.5);
  }
  for (let i = 0; i < 60 * 14; i++) stepFloats(floats, idle, DT);
  expect(
    Math.hypot(floats[buoy].x - rest[buoy].x, floats[buoy].z - rest[buoy].z),
  ).toBeLessThan(0.3);
  expect(
    Math.hypot(
      floats[crate].x - rest[crate].x,
      floats[crate].z - rest[crate].z,
    ),
  ).toBeGreaterThan(1);
  for (const f of floats)
    expect([f.x, f.z, f.tilt].every(Number.isFinite)).toBe(true);
});

test('a lap counts only through every gate, in order and direction', () => {
  const lap = (direction, radius) => {
    const race = createRace();
    const events = [];
    const at = (a) => ({ ...cityPoint(radius, a), yaw: 0 });
    for (let a = 0; a < Math.PI * 2 + GATES[0] + 0.1; a += 0.02) {
      const event = stepRace(
        race,
        at(direction * a),
        at(direction * (a + 0.02)),
        0.1,
      );
      if (event) events.push(event);
    }
    return { race, events };
  };
  const good = lap(1, 49);
  expect(good.events.length).toBe(GATES.length + 1);
  expect(good.events.at(-1)).toBe('lap');
  expect(good.race.best).toBeGreaterThan(20);
  expect(lap(1, 40).events).toEqual([]);
  expect(lap(-1, 49).events).toEqual([]);
});

test('holding forward from the mooring sails through the first gate', () => {
  const boat = mooredBoat();
  const race = createRace();
  for (let i = 0; i < 60 * 6 && !race.started; i++) {
    const from = { ...boat };
    stepBoat(boat, { throttle: 1, turn: 0 }, [], DT);
    stepRace(race, from, boat, DT);
  }
  expect(race.started).toBe(true);
});

test('a steady hand can sail the whole course through live traffic', () => {
  let fleet = initialFleet();
  const boat = mooredBoat();
  const floats = createFloats();
  const race = createRace();
  let laps = 0;
  for (let i = 0; i < 60 * 120 && !laps; i++) {
    fleet = fleet.map((s, k) => advanceVessel(VESSELS[k], s, DT));
    const goal = cityPoint(49, GATES[race.next] + 0.04);
    const heading = Math.atan2(goal.x - boat.x, goal.z - boat.z);
    const off = Math.atan2(
      Math.sin(heading - boat.yaw),
      Math.cos(heading - boat.yaw),
    );
    const from = { ...boat };
    stepBoat(
      boat,
      { throttle: 1, turn: Math.max(-1, Math.min(1, off * 3)) },
      fleet.map((s, k) => vesselPose(VESSELS[k], s)),
      DT,
    );
    stepFloats(floats, boat, DT);
    if (stepRace(race, from, boat, DT) === 'lap') laps++;
  }
  expect(laps).toBe(1);
  expect(race.best).toBeGreaterThan(20);
  expect(race.best).toBeLessThan(60);
});

test('a stored best lap is only trusted when it is a real time', () => {
  expect(readBestLap('41.5')).toBe(41.5);
  for (const bad of [null, '', 'x', '-3', '0', 'Infinity'])
    expect(readBestLap(bad)).toBeNull();
});

test('the hull never sinks into piers, ships, ramps or cargo, sticks or jumps', () => {
  let seed = 11;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let run = 0; run < 24; run++) {
    let fleet = initialFleet();
    const pace = fleet.map(() => 1);
    const boat = {
      ...cityPoint(38 + (run % 3) * 5, run * 0.26 + 1),
      yaw: run,
      speed: 0,
      rudder: 0,
    };
    const floats = createFloats();
    const air = createAir();
    let helm = { throttle: 1, turn: 0 };
    let hold = 0;
    let goal = null;
    let deep = 0;
    for (let i = 0; i < 60 * 30; i++) {
      if (hold-- <= 0) {
        // Mostly aim for something solid.
        const aims = [
          ...RAMPS,
          ...HARBOR_DOCKS.map((d) => cityPoint(d.radius, d.angle)),
          ...fleet.map((s, k) => vesselPose(VESSELS[k], s)),
        ];
        goal =
          random() < 0.7 ? aims[Math.floor(random() * aims.length)] : null;
        helm = {
          throttle: random() < 0.8 ? 1 : -1,
          turn: Math.round(random() * 2 - 1),
          boost: random() < 0.2,
        };
        hold = 30 + random() * 120;
      }
      if (goal) {
        const off = Math.atan2(goal.x - boat.x, goal.z - boat.z) - boat.yaw;
        const aim = Math.atan2(Math.sin(off), Math.cos(off));
        helm.turn = Math.max(-1, Math.min(1, aim * 3));
      }
      fleet = fleet.map((s, k) => {
        const waits = givesWay(vesselPose(VESSELS[k], s), boat);
        pace[k] += (Number(!waits) - pace[k]) * (1 - Math.exp(-3 * DT));
        return advanceVessel(VESSELS[k], s, DT * pace[k]);
      });
      const ships = fleet.map((s, k) => vesselPose(VESSELS[k], s));
      const from = { ...boat };
      stepBoat(boat, helm, ships, DT);
      stepAir(air, boat, from, DT);
      stepFloats(floats, boat, DT, undefined, ships);
      expect(Math.hypot(boat.x - from.x, boat.z - from.z)).toBeLessThan(1);
      const hull = placed(LAUNCH, boat);
      const sunk = ships.some(
        (s) => (clearOf(hull, placed(SHIP, s))?.depth ?? 0) > 0.12,
      );
      deep = sunk ? deep + 1 : 0;
      expect(deep).toBeLessThan(12);
      for (const p of hull)
        expect(fromCity(p)).toBeGreaterThan(WALL_RADIUS - 0.3);
    }
  }
});

test('ships give way to a boat ahead of them, not to one alongside', () => {
  const ship = { x: 0, z: 0, yaw: 0 };
  expect(givesWay(ship, { x: 0, z: 4 })).toBe(true);
  expect(givesWay(ship, { x: 0, z: -4 })).toBe(false);
  expect(givesWay(ship, { x: 3, z: 1 })).toBe(false);
});

test('the edge of the open sea turns the boat round without a crash', () => {
  for (const lean of [-0.4, 0, 0.4]) {
    const boat = {
      ...cityPoint(50, 1),
      yaw: 1 + lean,
      speed: TOP_SPEED,
      rudder: 0,
    };
    for (let i = 0; i < 60 * 6; i++)
      expect(stepBoat(boat, { throttle: 1, turn: 0 }, [], DT)).toBe(0);
    expect(fromCity(boat)).toBeLessThan(SEA_RADIUS);
    expect(boat.speed).toBeGreaterThan(TOP_SPEED * 0.9);
  }
});
