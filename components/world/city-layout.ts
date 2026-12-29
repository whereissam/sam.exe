import { districts } from './districts';
/** Shared circular city plan: meshes, collision, routes and elevations use this. */
export const CITY_CENTER = { x: 0, z: -18 };
export const CITY_TERRACES = [
  { id: 'harbor', inner: 16, outer: 27, y: 0 },
  { id: 'workshops', inner: 9, outer: 14, y: 3.5 },
  { id: 'summit', inner: 0, outer: 7, y: 7 },
] as const;
export function cityPoint(radius: number, angle: number) {
  return { x: Math.sin(angle) * radius, z: CITY_CENTER.z + Math.cos(angle) * radius };
}
export const CITY_STAIRS = [
  ...[-1, 1].map(side => ({ angle: side * Math.PI * 0.31, outer: 16, inner: 14, yStart: 0, yEnd: 3.5, width: 3 })),
  ...[-1, 1].map(side => ({ angle: side * Math.PI * 0.43, outer: 9, inner: 7, yStart: 3.5, yEnd: 7, width: 2.6 })),
];
export const CITY_FOUNTAIN = { x: 0, z: -18, y: 7, radius: 2.2 };
export const CITY_WATER_ANGLES = [0.22, 0.22 + Math.PI * 2 / 3, 4.55] as const;
/** Footprint of a palazzo, balconies and side trees included. */
export const HOME_RADIUS = 2.05;
/** Houses stand in rows between the water corridors, each a car's width and a
 *  bit from the next, so every alley can be driven through. */
const homeRow = (first: number, step: number, count: number) =>
  Array.from({ length: count }, (_, i) => first + i * step);
export const CITY_HOMES = [
  ...[...homeRow(1.432, .236, 4), ...homeRow(2.488, .236, 9), 4.76].map((angle, i) => (
    { ...cityPoint(23.5 + (i % 3) * 0.35, angle), y: 0, variant: i, angle: angle + Math.PI }
  )),
  ...[...homeRow(1.57, .459, 2), ...homeRow(2.71, .48, 4)].map((angle, i) => (
    { ...cityPoint(12.4, angle), y: 3.5, variant: i + 3, angle: angle + Math.PI }
  )),
].filter(home => {
  // Reserve three water corridors through the residential rings.
  const dx=home.x-CITY_CENTER.x, dz=home.z-CITY_CENTER.z;
  return CITY_WATER_ANGLES.every(angle => {
    const along=dx*Math.sin(angle)+dz*Math.cos(angle);
    const across=Math.abs(dx*Math.cos(angle)-dz*Math.sin(angle));
    return along<1.9 || along>27.1 || across>2.7;
  });
});
// Keep the front crowns clear of the spillway at angle 0.22.
export const CITY_TREES = [-1, 1].flatMap(side =>
  // The left palm stands aside so its crown does not hide the skittles.
  // Likewise the far left tree, which stood right in front of the koi pond.
  // Trees beside an exhibit or the windmill leave a car's width to spare.
  (side < 0 ? [0.21, 0.82, 0.95] : [0.36, 0.7, 0.9]).map(a => ({ ...cityPoint(25.2, side * a), y: 0 })),
);
export const CITY_CANALS = [
  { inner: 14, outer: 16, y: -0.15 },
  { inner: 7, outer: 9, y: 3.35 },
] as const;

/** Top-rail projection includes its overhang on the sloping flight. */
export const CITY_RAILS = CITY_STAIRS.flatMap(s => [-1, 1].map(side => {
  const center = cityPoint((s.inner + s.outer) / 2 + .25, s.angle);
  return {
    x: center.x + side * (s.width / 2 + .12) * Math.cos(s.angle),
    z: center.z - side * (s.width / 2 + .12) * Math.sin(s.angle),
    angle: s.angle, halfWidth: .16, halfDepth: (s.outer - s.inner) / 2 + .55,
  };
}));

// Each destination is marked on its own plinth. Position and interaction
// metadata come from the exhibit, with no detached gates or gate colliders.
export const CITY_PORTS = districts.map(district => ({
  district,
  id: district.id,
  number: district.number,
  x: district.position[0],
  y: district.position[1],
  z: district.position[2],
  approach: { x: district.position[0], z: district.position[2] + (district.id === 'robotics' ? 2.7 : 2.2) },
}));

/** Rendered water channels, crossings and collision use the same dimensions. */
export const CITY_WATERCOURSES = [
  { start:1.9,end:7.08,top:6.9,bottom:6.86,width:.65,floor:7,landing:3.35,bridges:[.87] },
  { start:8.8,end:14.08,top:3.35,bottom:3.32,width:.8,floor:3.5,landing:-.15,bridges:[.12,.88] },
  { start:15.8,end:27.08,top:-.15,bottom:-.18,width:1,floor:0,landing:-5.04,bridges:[.3,.7] },
] as const;
export const BRIDGE_HALF_DEPTH = .6;
export const BRIDGE_RAMP = .9;
export const SUMMIT_LANDING = { x:3.5,z:-18,radius:.83,arc:Math.PI*1.5 };
