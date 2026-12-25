import { test, expect } from 'bun:test';
import {
  VESSELS,
  initialFleet,
  commandVessel,
  advanceVessel,
  vesselPose,
  vesselDock,
  HARBOR_DOCKS,
  HULL_HALF_WIDTH,
  HULL_HALF_LENGTH,
  cargoTransfer,
  UNLOAD_SECONDS,
} from './harbor-fleet';
import { CITY_CENTER, cityPoint } from './city-layout';
const turn = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
function clearHull(pose) {
  // Sample the whole oriented envelope, including the bow and stern edges.
  for (
    let x = -HULL_HALF_WIDTH;
    x <= HULL_HALF_WIDTH + 0.001;
    x += HULL_HALF_WIDTH / 2
  ) {
    for (
      let z = -HULL_HALF_LENGTH;
      z <= HULL_HALF_LENGTH + 0.001;
      z += HULL_HALF_LENGTH / 4
    ) {
      const px = pose.x + x * Math.cos(pose.yaw) + z * Math.sin(pose.yaw);
      const pz = pose.z - x * Math.sin(pose.yaw) + z * Math.cos(pose.yaw);
      expect(Math.hypot(px, pz - CITY_CENTER.z)).toBeGreaterThan(27.1);
      for (const dock of HARBOR_DOCKS) {
        const center = cityPoint(dock.radius, dock.angle);
        const dx = px - center.x,
          dz = pz - center.z;
        const lx = dx * Math.cos(dock.angle) - dz * Math.sin(dock.angle);
        const lz = dx * Math.sin(dock.angle) + dz * Math.cos(dock.angle);
        expect(Math.abs(lx) > 2.7 || lz < 1.05 || lz > 2.2).toBe(true);
      }
    }
  }
}
test('all return headings follow water, clear the complete pier, and keep the bow tangent', () => {
  for (const spec of VESSELS.filter(vesselDock)) {
    for (let angle = -Math.PI; angle < Math.PI; angle += Math.PI / 3) {
      let state = {
        ...initialFleet().find((s) => s.id === spec.id),
        phase: 'cruising',
        angle,
        velocity: Math.abs(spec.speed) * spec.radius,
      };
      state = commandVessel(spec, state, 'call');
      for (let i = 0; i < 18000 && state.phase !== 'docked'; i++) {
        const before = vesselPose(spec, state);
        state = advanceVessel(spec, state, 0.025);
        const after = vesselPose(spec, state);
        clearHull(after);
        const distance = Math.hypot(after.x - before.x, after.z - before.z);
        expect(distance).toBeLessThan(0.065);
        if (distance > 0.002)
          expect(
            Math.abs(
              turn(
                Math.atan2(after.x - before.x, after.z - before.z),
                before.yaw,
              ),
            ),
          ).toBeLessThan(0.03);
      }
      expect(state.phase).toBe('docked');
    }
  }
});
test('cargo remains moored until hook finishes; deliveries count only after unloading', () => {
  const spec = VESSELS[0];
  let s = initialFleet()[0];
  expect(commandVessel(spec, s, 'sail').phase).toBe('docked');
  s = advanceVessel(spec, s, 11, false);
  expect(s.deliveries).toBe(0);
  s = advanceVessel(spec, s, 1, false);
  expect(s.deliveries).toBe(1);
  s = advanceVessel(spec, s, 1, false);
  expect(s.deliveries).toBe(1);
  s = commandVessel(spec, s, 'sail', true);
  expect(s.phase).toBe('departing');
  let before = vesselPose(spec, s);
  for (let i = 0; i < 2400 && s.phase !== 'cruising'; i++) {
    s = advanceVessel(spec, s, 0.025, false);
    const after = vesselPose(spec, s);
    clearHull(after);
    expect(Math.hypot(after.x - before.x, after.z - before.z)).toBeLessThan(
      0.06,
    );
    before = after;
  }
  expect(s.phase).toBe('cruising');
  expect(commandVessel(spec, s, 'call', true).phase).toBe('arriving');
});
test('hook lifts before swinging, lowers only above quay, and never jumps', () => {
  let previous = cargoTransfer(0);
  expect(previous.z).toBeCloseTo(3.3);
  expect(previous.x).toBeCloseTo(0);
  for (let t = 0.02; t <= UNLOAD_SECONDS; t += 0.02) {
    const p = cargoTransfer(t);
    expect(
      Math.hypot(p.x - previous.x, p.y - previous.y, p.z - previous.z),
    ).toBeLessThan(0.025);
    if (t > 4 && t < 8) expect(p.y).toBeCloseTo(-2.62);
    previous = p;
  }
  expect(previous.x).toBeCloseTo(1.7);
  expect(previous.z).toBeCloseTo(1.6);
});
