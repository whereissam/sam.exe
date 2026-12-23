import {
  CITY_RAILS,
  CITY_CENTER,
  CITY_WATER_ANGLES,
  CITY_WATERCOURSES,
  BRIDGE_HALF_DEPTH,
  BRIDGE_RAMP,
  SUMMIT_LANDING,
  cityPoint,
} from './city-layout';
import type { SolidBox } from './solid-box';
export const CHANNEL_SOLIDS: SolidBox[] = CITY_WATER_ANGLES.flatMap((angle) =>
  CITY_WATERCOURSES.flatMap((c) => {
    const centers = c.bridges.map((t) => c.start + (c.end - c.start) * t);
    const cuts = [
      c.start - 0.05,
      ...centers.flatMap((center) => [
        center - BRIDGE_HALF_DEPTH,
        center + BRIDGE_HALF_DEPTH,
      ]),
      c.end + 0.05,
    ];
    return Array.from({ length: cuts.length / 2 }, (_, pair) => pair * 2).map(
      (i) => ({
        ...cityPoint((cuts[i] + cuts[i + 1]) / 2, angle),
        angle,
        halfWidth: c.width / 2,
        halfDepth: (cuts[i + 1] - cuts[i]) / 2,
      }),
    );
  }),
);
export const LIFT_RAIL_SOLIDS: SolidBox[] = Array.from(
  { length: 24 },
  (_, i) => {
    const step = SUMMIT_LANDING.arc / 24,
      a = (i + 0.5) * step;
    return {
      x: SUMMIT_LANDING.x + Math.cos(a) * SUMMIT_LANDING.radius,
      z: SUMMIT_LANDING.z + Math.sin(a) * SUMMIT_LANDING.radius,
      angle: Math.PI / 2 - a,
      halfWidth: SUMMIT_LANDING.radius * Math.sin(step / 2) + 0.015,
      halfDepth: 0.035,
    };
  },
);
export const CITY_SOLIDS = [
  ...CITY_RAILS,
  ...CHANNEL_SOLIDS,
  ...LIFT_RAIL_SOLIDS,
];
export const CROSSING_WAYPOINTS = CITY_WATER_ANGLES.flatMap((angle) =>
  CITY_WATERCOURSES.flatMap((c) =>
    c.bridges.flatMap((t) => {
      const center = cityPoint(c.start + (c.end - c.start) * t, angle);
      return [-1, 0, 1].map((side) => ({
        x:
          center.x +
          Math.cos(angle) * side * (c.width / 2 + 0.3 + BRIDGE_RAMP + 0.1),
        z:
          center.z -
          Math.sin(angle) * side * (c.width / 2 + 0.3 + BRIDGE_RAMP + 0.1),
      }));
    }),
  ),
);
// A 90-degree opening on the southeast side of the brass rail.
export const LIFT_ENTRY_WAYPOINTS = [0, 0.45, 1.25, 1.6].map((r) => ({
  x: SUMMIT_LANDING.x + Math.SQRT1_2 * r,
  z: SUMMIT_LANDING.z - Math.SQRT1_2 * r,
}));
export function crossingHeight(p: {
  x: number;
  z: number;
}): number | undefined {
  for (const angle of CITY_WATER_ANGLES) {
    const z = p.z - CITY_CENTER.z;
    const along = p.x * Math.sin(angle) + z * Math.cos(angle);
    const across = Math.abs(p.x * Math.cos(angle) - z * Math.sin(angle));
    for (const c of CITY_WATERCOURSES) {
      const halfSpan = c.width / 2 + 0.3;
      if (across > halfSpan + BRIDGE_RAMP) continue;
      for (const t of c.bridges) {
        if (
          Math.abs(along - (c.start + (c.end - c.start) * t)) >
          BRIDGE_HALF_DEPTH
        )
          continue;
        return c.floor;
      }
    }
  }
  return undefined;
}
