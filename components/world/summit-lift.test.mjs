import { test, expect } from 'bun:test';
import { summitPose, SUMMIT_TIP_Y, SUMMIT_DOCK_Y } from './summit-lift';
import { walkable } from './movement';
import { harborHeight } from './island-layout';
test('hidden lift boards and returns to a reachable summit terrace', () => {
  const base = summitPose(0);
  expect(walkable(base)).toBe(true);
  expect(harborHeight(base)).toBe(7);
  expect(base.y).toBeCloseTo(7.12);
  expect(summitPose(1).y).toBeCloseTo(SUMMIT_DOCK_Y);
  expect(summitPose(1).x).toBeCloseTo(0);
  expect(summitPose(1).z).toBe(-18);
  expect(summitPose(1).y - 0.21).toBeCloseTo(SUMMIT_TIP_Y);
});
test('lift clears fountain basins before moving inward; ascent and return share a continuous path', () => {
  let previous = summitPose(0);
  for (let i = 1; i <= 1200; i++) {
    const p = summitPose(i / 1200);
    expect(p.y).toBeGreaterThanOrEqual(previous.y);
    expect(Math.hypot(p.x - previous.x, p.y - previous.y)).toBeLessThan(0.035);
    if (p.y < 20.9) expect(p.x - 0.9).toBeGreaterThan(2.2);
    if (p.x < 3.5)
      expect(p.y - 0.21).toBeGreaterThanOrEqual(SUMMIT_TIP_Y - 1e-8);
    previous = p;
  }
});
