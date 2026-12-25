/** Shader inputs every piece of island scenery shares, so wind, water and
 *  lanterns move together. Written once per frame by <WorldLight>. */
export const atmosphere = {
  time: { value: 0 },
  /** 0 in daylight, 1 at night; eased between the two. */
  night: { value: 0 },
  /** The visitor's feet, which the grass leans away from. */
  walker: { value: { x: 0, y: -99, z: 0 } },
  /** The visitor's boat for the sea: x, z, and 1 while someone is sailing. */
  boat: { value: { x: 0, y: 0, z: 0 } },
  /** Bow direction and height above the water. */
  bow: { value: { x: 0, y: 1, z: 0 } },
};

/** Low sun: long shadows model the terraces instead of hiding under them. */
export const SUN_OFFSET = [-27, 34, 21] as const;

export const LIGHT = {
  day: { sun: '#ffdfae', sunPower: 3.3, sky: '#a9cdfa', ground: '#d9a878', fill: 1.55 },
  night: { sun: '#a8bcf6', sunPower: 1.2, sky: '#6f88c6', ground: '#57486a', fill: 1.2 },
};

/** Frame-rate independent ease, landing exactly on the goal. */
export function easeNight(value: number, goal: number, dt: number) {
  const next = value + (goal - value) * (1 - Math.exp(-Math.min(dt, 0.1) * 2.4));
  return Math.abs(goal - next) < 0.004 ? goal : next;
}
