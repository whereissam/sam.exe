import { test, expect } from 'bun:test';
import {
  CITY_WATER_ANGLES,
  CITY_WATERCOURSES,
  cityPoint,
  SUMMIT_LANDING,
} from './city-layout';
import { walkable, clearSegment, advance } from './movement';
import { harborHeight } from './island-layout';
import { planRoute } from './navigation';
const across = (r, angle, x) => {
  const p = cityPoint(r, angle);
  return { x: p.x + Math.cos(angle) * x, z: p.z - Math.sin(angle) * x };
};
test('all three watercourses block walking and long steps outside bridges', () => {
  for (const angle of CITY_WATER_ANGLES)
    for (const c of CITY_WATERCOURSES) {
      const r = c.start + (c.end - c.start) * 0.5;
      const a = across(r, angle, -2),
        b = across(r, angle, 2);
      expect(walkable(across(r, angle, 0))).toBe(false);
      expect(clearSegment(a, b)).toBe(false);
      const next = advance(a, { x: b.x - a.x, z: b.z - a.z });
      expect(next).not.toEqual(b);
    }
});
test('every bridge has continuous approach heights and a traversable deck', () => {
  for (const angle of CITY_WATER_ANGLES)
    for (const c of CITY_WATERCOURSES)
      for (const t of c.bridges) {
        const r = c.start + (c.end - c.start) * t,
          edge = c.width / 2 + 0.3 + 0.9;
        expect(
          clearSegment(across(r, angle, -edge), across(r, angle, edge)),
        ).toBe(true);
        expect(harborHeight(across(r, angle, 0))).toBeCloseTo(
          c.floor,
        );
        let previous = harborHeight(across(r, angle, -edge));
        for (let x = -edge; x <= edge; x += 0.02) {
          const h = harborHeight(across(r, angle, x));
          expect(Math.abs(h - previous)).toBeLessThan(0.03);
          previous = h;
        }
      }
});
test('brass rail blocks every closed arc, while its opening leads to the platform', () => {
  const center = { x: SUMMIT_LANDING.x, z: SUMMIT_LANDING.z };
  expect(walkable(center)).toBe(true);
  for (let a = 0; a <= SUMMIT_LANDING.arc; a += 0.08) {
    const outside = {
      x: center.x + Math.cos(a) * 1.4,
      z: center.z + Math.sin(a) * 1.4,
    };
    expect(clearSegment(center, outside)).toBe(false);
  }
  const entry = {
    x: center.x + Math.SQRT1_2 * 1.4,
    z: center.z - Math.SQRT1_2 * 1.4,
  };
  expect(clearSegment(entry, center)).toBe(true);
  expect(planRoute(entry, center)).not.toBeNull();
  const behind = { x: center.x + 1.5, z: center.z + 0.5 };
  const route = planRoute(behind, center);
  expect(route).not.toBeNull();
  let from = behind;
  for (const to of route) {
    expect(clearSegment(from, to)).toBe(true);
    from = to;
  }
});
