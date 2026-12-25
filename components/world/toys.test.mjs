import { expect, test } from 'bun:test';
import { islandMix } from '../audio/island-sound';
import { TOY, createToys, shove, stepToys, surfaceBelow } from './toys';
import { islandObstacles, onHarborLand } from './island-layout';
import { walkable } from './movement';

const DT = 1 / 60;
const run = (toys, seconds, walker = null, emit) => {
  let moving = true;
  for (let i = 0; i < seconds * 60; i++)
    moving = stepToys(
      toys,
      typeof walker === 'function' ? walker(i * DT) : walker,
      DT,
      emit,
    );
  return moving;
};
const clearOf = (t) =>
  islandObstacles.every(
    (o) =>
      Math.hypot(t.x - o.x, t.z - o.z) > o.radius + TOY[t.kind].radius - 0.05,
  );

test('toys start on clear ground where a visitor can reach them, and stay put', () => {
  const toys = createToys();
  for (const t of toys) {
    expect(onHarborLand(t)).toBe(true);
    expect(clearOf(t)).toBe(true);
    expect(walkable(t)).toBe(true);
  }
  const before = structuredClone(toys);
  expect(run(toys, 3)).toBe(false);
  expect(toys).toEqual(before);
});

test('holding left from the spawn point bowls, from anywhere near the lane', () => {
  // On screen "left" drifts a little toward the sea: about 0.1 for each unit.
  for (const start of [2, 1.9, 1.5, 1.2]) {
    const toys = createToys();
    const at = { x: 0, y: 0, z: start };
    for (let i = 0; i < 60 * 5; i++) {
      const go = i < 60 * 3;
      if (go) {
        at.x -= 2.39 / 60;
        at.z += 0.23 / 60;
      }
      stepToys(toys, { ...at, vx: go ? -2.39 : 0, vz: go ? 0.23 : 0 }, DT);
    }
    expect(
      toys.filter((t) => t.kind === 'pin' && t.down).length,
    ).toBeGreaterThan(4);
  }
});

test('a full strike is announced once, and the skittles are set up again', () => {
  const toys = createToys();
  const events = [];
  for (const pin of toys.filter((t) => t.kind === 'pin'))
    shove(pin, 0.4, 0, 0.1);
  run(toys, 12, null, (event) => events.push(event));
  expect(events.filter((e) => e === 'strike').length).toBe(1);
  for (const t of toys) {
    expect(t.down).toBe(false);
    expect(Math.hypot(t.x - t.home.x, t.z - t.home.z)).toBeLessThan(0.02);
  }
});

test('hard kicks in every direction never lose a toy or leave it in a wall', () => {
  for (let i = 0; i < 24; i++) {
    const toys = createToys();
    const a = (i / 24) * Math.PI * 2;
    for (const t of toys) shove(t, Math.sin(a) * 9, 4, Math.cos(a) * 9);
    for (let s = 0; s < 60 * 9; s++) {
      stepToys(toys, null, DT);
      for (const t of toys) {
        expect([t.x, t.y, t.z, t.lean].every(Number.isFinite)).toBe(true);
        expect(t.y).toBeGreaterThanOrEqual(surfaceBelow(t).y - 0.32);
      }
    }
    for (const t of toys) expect(clearOf(t)).toBe(true);
    expect(run(toys, 25)).toBe(false);
    for (const t of toys)
      expect(Math.hypot(t.x - t.home.x, t.z - t.home.z)).toBeLessThan(0.02);
  }
});

test('a ball kicked off the sea wall splashes and comes back', () => {
  const toys = createToys();
  const ball = toys.find((t) => t.kind === 'ball' && t.z === 3);
  const events = [];
  shove(ball, 5, 2, 8);
  run(toys, 5, null, (event, toy) => toy === ball && events.push(event));
  expect(events).toContain('splash');
  expect(events).toContain('return');
});

test('the island sounds different by the sea, the fountain, the trees and the fire', () => {
  const at = (change) =>
    islandMix({
      shore: 15,
      fountain: 15,
      fire: 20,
      green: 0,
      night: 0,
      lit: false,
      ...change,
    });
  const plaza = at({});
  expect(at({ shore: 0.5 }).surf).toBeGreaterThan(plaza.surf * 1.8);
  expect(at({ fountain: 2 }).fountain).toBeGreaterThan(plaza.fountain * 5);
  expect(at({ green: 1 }).leaves).toBeGreaterThan(plaza.leaves * 2);
  expect(plaza.crickets).toBe(0);
  expect(at({ night: 1 }).birds).toBe(0);
  expect(at({ night: 1 }).crickets).toBeGreaterThan(0);
  expect(at({ fire: 1 }).fire).toBe(0);
  expect(at({ fire: 1, lit: true }).fire).toBeGreaterThan(0.15);
});
