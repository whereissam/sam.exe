import { test, expect } from 'bun:test';
import { CITY_HOMES, CITY_STAIRS, CITY_TERRACES, CITY_WATER_ANGLES, CITY_CENTER } from './city-layout';
import { CHANNEL_SOLIDS } from './city-solids';
import { districts } from './districts';
import { onHarborLand } from './island-layout';
import { boxContains } from './solid-box';
import { walkable } from './movement';
import { DOOR_LIGHTS, HOME_TREES, LAWNS, TREES, WALL_LAMPS, scatterOnLawns } from './greenery-layout';

test('no tree trunk stands where a traveller can walk', () => {
  expect(HOME_TREES.length).toBeGreaterThan(CITY_HOMES.length / 2);
  for (const tree of TREES)
    for (let i = 0; i < 8; i++) {
      const angle = (i * Math.PI) / 4;
      const edge = { x: tree.x + Math.cos(angle) * 0.1, z: tree.z + Math.sin(angle) * 0.1 };
      expect(walkable(edge)).toBe(false);
    }
});

test('house trees never stand in a water channel or on a staircase', () => {
  for (const tree of TREES) {
    expect(onHarborLand(tree)).toBe(true);
    expect(CHANNEL_SOLIDS.some((box) => boxContains(tree, box, 0.1))).toBe(false);
  }
});

test('grass stays on its terrace and clear of water, stairs, exhibits and buildings', () => {
  const blades = scatterOnLawns(38);
  expect(blades.length).toBeGreaterThan(10000);
  for (const blade of blades) {
    const radius = Math.hypot(blade.x, blade.z - CITY_CENTER.z);
    expect(CITY_TERRACES.some((t) => t.y === blade.y && radius > t.inner && radius < t.outer)).toBe(true);
    expect(CHANNEL_SOLIDS.some((box) => boxContains(blade, box, 0.1))).toBe(false);
    for (const s of CITY_STAIRS) {
      const z = blade.z - CITY_CENTER.z;
      const along = blade.x * Math.sin(s.angle) + z * Math.cos(s.angle);
      const across = blade.x * Math.cos(s.angle) - z * Math.sin(s.angle);
      expect(along > s.inner - 0.2 && along < s.outer + 0.2 && Math.abs(across) < s.width / 2).toBe(false);
    }
    for (const d of districts)
      expect(Math.hypot(blade.x - d.position[0], blade.z - d.position[2])).toBeGreaterThan(1.9);
  }
});

test('the planting is identical on every visit', () => {
  expect(scatterOnLawns(5)).toEqual(scatterOnLawns(5));
  for (const lawn of LAWNS) expect(lawn.to).toBeGreaterThan(lawn.from);
});

test('wall lamps hang beyond the pavement and miss the waterfalls', () => {
  expect(DOOR_LIGHTS.length).toBe(CITY_HOMES.length);
  for (const lamp of WALL_LAMPS) {
    expect(onHarborLand(lamp)).toBe(false);
    for (const water of CITY_WATER_ANGLES)
      expect(Math.abs(Math.sin(lamp.angle - water)) + (Math.cos(lamp.angle - water) < 0 ? 1 : 0)).toBeGreaterThan(0.03);
  }
});
