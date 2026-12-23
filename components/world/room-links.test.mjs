import { test, expect } from 'bun:test';
import { linkedRooms, otherRooms, connectedRooms } from './room-links';

test('every room has reciprocal direct links to all other rooms', () => {
  for (const room of linkedRooms) {
    const destinations = otherRooms(room.id);
    expect(destinations).toHaveLength(linkedRooms.length - 1);
    expect(destinations.some((destination) => destination.id === room.id)).toBe(
      false,
    );
    for (const destination of destinations)
      expect(
        otherRooms(destination.id).some((back) => back.id === room.id),
      ).toBe(true);
  }
});
test('contextual routes reach every room from every starting point', () => {
  for (const start of linkedRooms) {
    const visited = new Set();
    const queue = [start.id];
    while (queue.length) {
      const current = queue.shift();
      if (visited.has(current)) continue;
      visited.add(current);
      const paths = connectedRooms(current);
      expect(paths.length).toBeGreaterThan(0);
      for (const path of paths) {
        expect(path.destination.id).not.toBe(current);
        expect(path.action.length).toBeGreaterThan(0);
        expect(path.via.length).toBeGreaterThan(0);
        queue.push(path.destination.id);
      }
    }
    expect(visited.size).toBe(linkedRooms.length);
  }
});

test('the main story connections have a way back', () => {
  for (const start of linkedRooms) {
    for (const connection of connectedRooms(start.id)) {
      expect(
        connectedRooms(connection.to).some((path) => path.to === start.id),
      ).toBe(true);
    }
  }
});

test('direct links and nested pages have explicit exits without browser history', async () => {
  const { roomForPath, roomParent } = await import('./room-links');
  for (const room of linkedRooms) {
    expect(roomForPath(room.href)?.id).toBe(room.id);
    expect(roomParent(room.href).href).toBe('/');
  }
  expect(roomForPath('/')).toBeUndefined();
  expect(roomForPath('/roommate')).toBeUndefined();
  expect(roomForPath('/robot-lab/replay')?.id).toBe('robot-lab');
  expect(roomForPath('/robot-lab/urdf')?.id).toBe('robot-lab');
  expect(roomParent('/robot-lab/replay').href).toBe('/robot-lab');
  expect(roomParent('/robot-lab/urdf').href).toBe('/robot-lab');
  expect(roomForPath('/atlas/japan/photo-1')?.id).toBe('atlas');
  expect(roomParent('/atlas/japan/photo-1').href).toBe('/atlas/japan');
  expect(roomParent('/atlas/japan').href).toBe('/atlas');
  expect(roomParent('/atlas').href).toBe('/');
});

test('all advertised room destinations have page entry points', async () => {
  for (const room of linkedRooms) {
    expect(
      await Bun.file(
        new URL(`../../app${room.href}/page.tsx`, import.meta.url),
      ).exists(),
    ).toBe(true);
  }
});
