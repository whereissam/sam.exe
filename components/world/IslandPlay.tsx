'use client';
/* oxlint-disable react/react-compiler -- Toys, sparks and sound are simulated in refs on animation frames. */
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from 'react';
import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import { useCursor } from '@react-three/drei';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  openIsland,
  type IslandSound,
  type Surface,
} from '../audio/island-sound';
import { atmosphere } from './atmosphere';
import { CITY_CENTER, CITY_STAIRS } from './city-layout';
import { crossingHeight } from './city-solids';
import { districts } from './districts';
import { LAWNS } from './greenery-layout';
import { onIslandEvent, islandState, type IslandEvent } from './island-events';
import { GARDEN_SPOTS, harborHeight } from './island-layout';
import { nearestDistrict, type Point } from './movement';
import { tint } from './SeaScenery';
import { POOL, createSpray, stepSpray, throwBit, type Bit } from './spray';
import { sprayPainter } from './spray-mesh';
import { LANE, TOY, createToys, shove, stepToys, type ToyKind } from './toys';

const part = (
  geometry: THREE.BufferGeometry,
  color: string,
  y: number,
  x = 0,
) => tint(geometry, color).translate(x, y, 0);

function ballGeometry(radius: number, colors: string[]) {
  const geometry = new THREE.IcosahedronGeometry(radius, 3);
  const at = geometry.attributes.position;
  const paint = new Float32Array(at.count * 3);
  const color = new THREE.Color();
  for (let i = 0; i < at.count; i += 3) {
    // Whole faces take one colour, so the panels keep a clean edge.
    const x = at.getX(i) + at.getX(i + 1) + at.getX(i + 2);
    const z = at.getZ(i) + at.getZ(i + 1) + at.getZ(i + 2);
    const slice = Math.floor(
      ((Math.atan2(x, z) / Math.PI + 1) / 2) * colors.length,
    );
    color.set(colors[Math.min(colors.length - 1, slice)]);
    for (let j = 0; j < 3; j++) color.toArray(paint, (i + j) * 3);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(paint, 3));
  return geometry;
}
const profile = (points: [number, number][], sides = 12) =>
  new THREE.LatheGeometry(
    points.map(([x, y]) => new THREE.Vector2(x, y)),
    sides,
  );

function toyGeometry(): Record<ToyKind, THREE.BufferGeometry> {
  return {
    ball: ballGeometry(TOY.ball.radius, [
      '#e4572e',
      '#fbeccb',
      '#ffc857',
      '#fbeccb',
      '#2a9d8f',
      '#fbeccb',
    ]),
    bowl: ballGeometry(TOY.bowl.radius, [
      '#2f3e6b',
      '#2f3e6b',
      '#2f3e6b',
      '#ffc857',
      '#2f3e6b',
    ]),
    pin: mergeGeometries([
      part(
        profile([
          [0, 0],
          [0.075, 0],
          [0.115, 0.14],
          [0.1, 0.27],
          [0.05, 0.39],
          [0.062, 0.47],
          [0.045, 0.55],
          [0, 0.57],
        ]),
        '#fff6e3',
        0,
      ),
      part(
        new THREE.CylinderGeometry(0.056, 0.066, 0.05, 12),
        '#e4572e',
        0.375,
      ),
    ]),
    pot: mergeGeometries([
      part(
        profile(
          [
            [0, 0],
            [0.13, 0],
            [0.19, 0.26],
            [0.215, 0.26],
            [0.215, 0.33],
            [0.17, 0.33],
            [0.16, 0.28],
            [0, 0.28],
          ],
          10,
        ),
        '#c96f45',
        0,
      ),
      ...[
        [0, 0.42, 0.17],
        [0.12, 0.38, 0.12],
        [-0.12, 0.39, 0.12],
      ].map(([x, y, r]) =>
        part(new THREE.IcosahedronGeometry(r, 0), '#7da04a', y, x),
      ),
      ...[
        [0.03, 0.6],
        [0.16, 0.5],
        [-0.15, 0.51],
      ].map(([x, y], i) =>
        part(
          new THREE.IcosahedronGeometry(0.055, 0),
          ['#ffc857', '#ee7f91', '#fff6e3'][i],
          y,
          x,
        ),
      ),
    ]),
  };
}
const KINDS = Object.keys(TOY) as ToyKind[];

/** 1 on grass, fading to 0 a couple of units off it. */
function greenAt(p: Point) {
  const radius = Math.hypot(p.x - CITY_CENTER.x, p.z - CITY_CENTER.z);
  const angle = Math.atan2(p.x - CITY_CENTER.x, p.z - CITY_CENTER.z);
  let best = Infinity;
  for (const lawn of LAWNS) {
    const middle = (lawn.from + lawn.to) / 2;
    const off = Math.abs(
      Math.atan2(Math.sin(angle - middle), Math.cos(angle - middle)),
    );
    const side = Math.max(0, off - (lawn.to - lawn.from) / 2) * radius;
    // A lawn longer than half the ring wraps past the far side of its middle.
    const around = lawn.to - lawn.from >= Math.PI * 2 ? 0 : side;
    const out = Math.max(lawn.inner - radius, radius - lawn.outer, 0);
    best = Math.min(best, Math.hypot(around, out));
  }
  return Math.max(0, 1 - best / 2.5);
}
function surfaceAt(p: Point, green: number): Surface {
  if (green === 1) return 'grass';
  if (crossingHeight(p) !== undefined) return 'wood';
  const x = p.x - CITY_CENTER.x;
  const z = p.z - CITY_CENTER.z;
  return CITY_STAIRS.some((s) => {
    const along = x * Math.sin(s.angle) + z * Math.cos(s.angle);
    const across = x * Math.cos(s.angle) - z * Math.sin(s.angle);
    return along > s.inner && along < s.outer && Math.abs(across) < s.width / 2;
  })
    ? 'wood'
    : 'stone';
}

const PARTY = [0xffb020, 0xe8401c, 0xfff3d6, 0x16a5ad, 0xee7f91];

export function IslandPlay({
  player,
  autonomous,
  target,
  away,
  paused,
  reduced,
  lowPower,
}: {
  player: RefObject<Point>;
  autonomous: RefObject<boolean>;
  target: Point | null;
  /** Sailing or riding the lift: the island goes quiet and nobody is walking. */
  away: boolean;
  paused: boolean;
  reduced: boolean;
  lowPower: boolean;
}) {
  const invalidate = useThree((state) => state.invalidate);
  const toys = useMemo(createToys, []);
  const spray = useMemo(createSpray, []);
  const paint = useMemo(sprayPainter, []);
  const sparks = useRef<THREE.InstancedMesh>(null);
  const meshes = useRef<(THREE.InstancedMesh | null)[]>([]);
  const sound = useRef<IslandSound | null>(null);
  const last = useRef({
    x: player.current.x,
    z: player.current.z,
    stride: 0,
    near: '',
  });
  const later = useRef<{ wait: number; run: () => void }[]>([]);
  const ember = useRef(0);
  const [hovered, setHovered] = useState(false);
  useCursor(hovered && !paused && !away);
  const geometry = useMemo(
    () => ({ ...toyGeometry(), spark: new THREE.IcosahedronGeometry(1, 0) }),
    [],
  );
  useEffect(
    () => () => Object.values(geometry).forEach((shape) => shape.dispose()),
    [geometry],
  );

  useEffect(() => {
    if (paused || away) return;
    return () => {
      sound.current?.stop();
      sound.current = null;
    };
  }, [paused, away]);

  /** Throws a handful of bits. Counts drop on phones and vanish on request. */
  const scatter = useCallback(
    (
      count: number,
      at: { x: number; y: number; z: number },
      make: (i: number) => Partial<Bit> & { color: number },
    ) => {
      if (reduced) return;
      const floor = at.y;
      for (let i = 0; i < (lowPower ? count / 2 : count); i++)
        throwBit(spray, {
          x: at.x,
          y: at.y,
          z: at.z,
          vx: 0,
          vy: 0,
          vz: 0,
          size: 0.05,
          life: 1,
          plank: false,
          spin: 3,
          floor,
          ...make(i),
        });
      invalidate();
    },
    [reduced, lowPower, spray, invalidate],
  );
  const burst = useCallback(
    (
      at: { x: number; y: number; z: number },
      count: number,
      colors: number[],
      out: number,
      up: number,
      more: Partial<Bit> = {},
    ) =>
      scatter(count, at, (i) => {
        const a = Math.random() * Math.PI * 2;
        const speed = (0.3 + Math.random() * 0.7) * out;
        return {
          vx: Math.sin(a) * speed,
          vz: Math.cos(a) * speed,
          vy: (0.5 + Math.random() * 0.6) * up,
          y: at.y + 0.06,
          size: 0.03 + Math.random() * 0.04,
          life: 0.5 + Math.random() * 0.7,
          color: colors[i % colors.length],
          ...more,
        };
      }),
    [scatter],
  );
  /** Dust is lit by nothing, so at night it has to be mixed darker by hand. */
  const dusty = () =>
    atmosphere.night.value > 0.5 ? [0xa4abcc, 0x858cae] : [0xe9d8b4, 0xd9c49a];

  const party = useCallback(
    (at: { x: number; y: number; z: number }) => {
      if (atmosphere.night.value < 0.5) {
        burst(at, 90, PARTY, 3.4, 7.5, {
          plank: true,
          spin: 7,
          life: 1.9,
          size: 0.05,
          fall: 0.8,
        });
        return;
      }
      // After dark the sky takes over.
      for (let shell = 0; shell < (reduced ? 0 : 4); shell++) {
        const x = at.x + (shell - 1.5) * 4;
        const z = at.z - 2 - (shell % 2) * 2.5;
        const top = at.y + 6.5 + (shell % 3) * 1.6;
        later.current.push({
          wait: shell * 0.42,
          run: () => {
            sound.current?.launch();
            scatter(10, { x, y: at.y, z }, (i) => ({
              y: at.y + 0.3 + i * 0.05,
              vy: (top - at.y) / 0.75,
              fall: 0.1,
              life: 0.7 + i * 0.02,
              size: 0.07 - i * 0.005,
              color: 0xffd9a0,
            }));
          },
        });
        later.current.push({
          wait: shell * 0.42 + 0.78,
          run: () => {
            sound.current?.boom();
            scatter(110, { x, y: top, z }, (i) => {
              const y = 1 - (2 * (i + 0.5)) / 110;
              const flat = Math.sqrt(1 - y * y);
              const a = i * 2.4;
              const speed = 4.6 + (i % 5) * 0.4;
              return {
                vx: Math.cos(a) * flat * speed,
                vy: y * speed,
                vz: Math.sin(a) * flat * speed,
                fall: 0.22,
                floor: at.y,
                life: 1.1 + (i % 7) * 0.09,
                size: 0.13,
                color: [
                  PARTY[shell % PARTY.length],
                  0xffffff,
                  PARTY[(shell + 2) % PARTY.length],
                ][i % 3],
              };
            });
          },
        });
      }
    },
    [burst, scatter, reduced],
  );

  useEffect(() => {
    if (paused || away) return;
    return onIslandEvent((event: IslandEvent) => {
      const at = { x: event.x, y: harborHeight(event), z: event.z };
      const play = sound.current;
      switch (event.kind) {
        case 'windmill':
          play?.whoosh(0.8);
          scatter(46, at, (i) => ({
            x: at.x + (Math.random() - 0.5) * 1.4,
            y: at.y + 0.5 + Math.random() * 1.6,
            z: at.z + 0.4,
            vx: (Math.random() - 0.5) * 2,
            vy: 0.6 + Math.random(),
            vz: 1.5 + Math.random() * 2.4,
            fall: 0.07,
            plank: true,
            life: 1.6 + Math.random(),
            size: 0.045,
            color: [0xee7f91, 0xffd0c8, 0xb9cc7a][i % 3],
          }));
          break;
        case 'pond':
          play?.splash(0.7);
          for (let i = 0; i < 4; i++)
            later.current.push({
              wait: i * 0.35,
              run: () => {
                if (i) sound.current?.splash(0.3);
                const spot = {
                  x: at.x + (Math.random() - 0.5) * 0.7,
                  y: at.y + 0.08,
                  z: at.z + (Math.random() - 0.5) * 0.5,
                };
                burst(spot, 22, [0xffffff, 0xb5eef0], 0.8, 2.7);
                // A koi leaves the water with it.
                scatter(1, spot, () => ({
                  vy: 2.6,
                  vx: 0.4,
                  size: 0.085,
                  plank: true,
                  spin: 6,
                  life: 0.7,
                  color: i % 2 ? 0xe8703a : 0xfff1ca,
                }));
              },
            });
          break;
        case 'ignite':
          play?.ignite();
          burst(at, 44, [0xffb347, 0xff7a2f, 0xffe3a1], 1, 3.6, { fall: 0.25 });
          break;
        case 'douse':
          play?.sizzle();
          scatter(26, at, () => ({
            x: at.x + (Math.random() - 0.5) * 0.4,
            z: at.z + (Math.random() - 0.5) * 0.4,
            y: at.y + 0.2,
            vx: (Math.random() - 0.5) * 0.4,
            vy: 0.5 + Math.random() * 0.8,
            fall: -0.04,
            size: 0.07 + Math.random() * 0.09,
            life: 1.3 + Math.random(),
            color: atmosphere.night.value > 0.5 ? 0x777a90 : 0xb9b4b8,
          }));
          break;
        case 'beacon':
          play?.arrive(5);
          scatter(48, at, (i) => {
            const a = (i / 48) * Math.PI * 2;
            return {
              y: at.y + 0.2,
              vx: Math.sin(a) * 3,
              vz: Math.cos(a) * 3,
              vy: 1.1,
              fall: 0.35,
              life: 0.9,
              size: 0.045,
              color: i % 2 ? 0xd7a0ff : 0xfff3d6,
            };
          });
          break;
        case 'collect':
          play?.fanfare();
          burst(at, 70, [0xffd599, 0xffb020, 0xffffff], 2.4, 5.5, {
            fall: 0.5,
            size: 0.06,
          });
          break;
        case 'jump':
          later.current.push({
            wait: 0.8,
            run: () => {
              sound.current?.step('stone');
              sound.current?.hit('bowl', 0.35);
              burst(
                at,
                34,
                [
                  ...dusty(),
                  atmosphere.night.value > 0.5 ? 0x6d7393 : 0xb79a68,
                ],
                2.6,
                1.5,
                {
                  fall: 0.3,
                  size: 0.1,
                  life: 0.9,
                },
              );
            },
          });
          break;
        case 'celebrate':
          play?.fanfare();
          party(at);
          break;
        case 'wave':
          scatter(16, at, (i) => ({
            y: at.y + 1.5,
            x: at.x + (Math.random() - 0.5) * 0.9,
            vx: (Math.random() - 0.5) * 1.1,
            vy: 1 + Math.random() * 0.9,
            fall: 0,
            floor: -9,
            life: 1.2 + Math.random() * 0.5,
            size: 0.07 + Math.random() * 0.04,
            color: i % 2 ? 0xee7f91 : 0xffc857,
          }));
      }
      invalidate();
    });
  }, [paused, away, burst, scatter, party, invalidate]);

  // Clicking the ground answers where it was clicked, before anyone walks there.
  useEffect(() => {
    if (!target) return;
    sound.current?.pop();
    const y = harborHeight(target);
    scatter(14, { x: target.x, y, z: target.z }, (i) => {
      const a = (i / 14) * Math.PI * 2;
      return {
        y: y + 0.12,
        vx: Math.sin(a) * 1.3,
        vz: Math.cos(a) * 1.3,
        vy: 0.5,
        fall: 0.2,
        life: 0.45,
        size: 0.03,
        color: 0xf5bc79,
      };
    });
  }, [target, scatter]);

  const pose = useMemo(
    () => ({
      m: new THREE.Matrix4(),
      p: new THREE.Vector3(),
      q: new THREE.Quaternion(),
      turn: new THREE.Quaternion(),
      axis: new THREE.Vector3(),
      s: new THREE.Vector3(),
      up: new THREE.Vector3(),
      spins: toys.map(() => new THREE.Quaternion()),
      before: toys.map((t) => ({ x: t.x, z: t.z })),
    }),
    [toys],
  );
  const draw = useCallback(() => {
    KINDS.forEach((kind, k) => {
      const mesh = meshes.current[k];
      if (!mesh) return;
      let slot = 0;
      toys.forEach((t, i) => {
        if (t.kind !== kind) return;
        const { radius } = TOY[kind];
        const was = pose.before[i];
        const [dx, dz] = [t.x - was.x, t.z - was.z];
        was.x = t.x;
        was.z = t.z;
        if (kind === 'ball' || kind === 'bowl') {
          const travelled = Math.hypot(dx, dz);
          if (travelled > 1e-5 && travelled < 1) {
            pose.axis.set(dz / travelled, 0, -dx / travelled);
            pose.spins[i].premultiply(
              pose.turn.setFromAxisAngle(pose.axis, travelled / radius),
            );
          }
          pose.q.copy(pose.spins[i]);
          pose.p.set(t.x, t.y + radius, t.z);
        } else {
          pose.axis.set(Math.cos(t.heading), 0, -Math.sin(t.heading));
          pose.q.setFromAxisAngle(pose.axis, t.lean);
          // Tipping about the rim, so a fallen pot lies on the ground, not in it.
          pose.p.set(t.x, t.y + Math.sin(t.lean) * radius * 0.85, t.z);
        }
        // Set down again with a small overshoot, like a stamp.
        const grow = t.wet ? 0 : t.grow < 1 ? Math.sin(t.grow * 2.2) * 1.23 : 1;
        mesh.setMatrixAt(
          slot++,
          pose.m.compose(pose.p, pose.q, pose.s.setScalar(grow)),
        );
      });
      mesh.instanceMatrix.needsUpdate = true;
    });
  }, [toys, pose]);
  useEffect(() => {
    // Toys wander, so clicks test against one sphere that always holds them all.
    for (const mesh of meshes.current)
      if (mesh)
        mesh.boundingSphere = new THREE.Sphere(
          new THREE.Vector3(CITY_CENTER.x, 0, CITY_CENTER.z),
          60,
        );
    draw();
    paint(sparks.current, spray);
  }, [draw, paint, spray]);

  useFrame((_, delta) => {
    if (paused) return;
    const dt = Math.min(delta, 0.05);
    const p = player.current;
    const l = last.current;
    const y = harborHeight(p);
    let [dx, dz] = [p.x - l.x, p.z - l.z];
    // The lift, the boat and a reset move the visitor without walking.
    if (away || Math.hypot(dx, dz) > 0.6) dx = dz = 0;
    l.x = p.x;
    l.z = p.z;
    const pace = Math.hypot(dx, dz);
    const green = greenAt(p);
    if (away) {
      atmosphere.walker.value.y = -99;
    } else {
      sound.current ??= openIsland();
      Object.assign(atmosphere.walker.value, { x: p.x, y, z: p.z });
      sound.current?.update(
        {
          shore: 27 - Math.hypot(p.x - CITY_CENTER.x, p.z - CITY_CENTER.z),
          fountain: Math.hypot(p.x - CITY_CENTER.x, p.z - CITY_CENTER.z),
          fire: Math.hypot(
            p.x - GARDEN_SPOTS.campfire.x,
            p.z - GARDEN_SPOTS.campfire.z,
          ),
          green,
          night: atmosphere.night.value,
          lit: islandState.fire,
        },
        dt,
      );
      l.stride += pace;
      if (l.stride > 0.62) {
        l.stride = 0;
        const surface = surfaceAt(p, green);
        if (!autonomous.current) sound.current?.step(surface);
        const back = {
          x: p.x - (dx / (pace || 1)) * 0.12,
          y,
          z: p.z - (dz / (pace || 1)) * 0.12,
        };
        const night = atmosphere.night.value > 0.5;
        if (surface === 'grass')
          burst(back, 6, night ? [0x3f6b45] : [0x9dbb4e, 0x7da04a], 0.7, 1.5, {
            plank: true,
            size: 0.02,
            life: 0.5,
          });
        else
          burst(back, 5, dusty(), 0.45, 0.5, {
            fall: 0.12,
            size: 0.05,
            life: 0.55,
          });
      }
      const near = autonomous.current ? null : nearestDistrict(p);
      if ((near?.id ?? '') !== l.near) {
        l.near = near?.id ?? '';
        if (near) {
          const color = Number.parseInt(near.color.slice(1), 16);
          sound.current?.arrive(districts.indexOf(near));
          const [cx, cy, cz] = near.position;
          scatter(60, { x: cx, y: cy, z: cz }, (i) => {
            const a = (i / 60) * Math.PI * 2;
            return {
              x: cx + Math.sin(a) * 1.75,
              y: cy + 0.12,
              z: cz + Math.cos(a) * 1.75,
              vy: 2 + (i % 4) * 0.6,
              vx: Math.sin(a) * 0.4,
              vz: Math.cos(a) * 0.4,
              fall: 0.3,
              life: 1.1 + (i % 5) * 0.1,
              size: 0.1,
              color: i % 3 ? color : 0xffffff,
            };
          });
        }
      }
    }

    const awake = stepToys(
      toys,
      away
        ? null
        : { x: p.x, y, z: p.z, vx: dt ? dx / dt : 0, vz: dt ? dz / dt : 0 },
      dt,
      (event, toy, force) => {
        const at = { x: toy.x, y: toy.y, z: toy.z };
        if (event === 'splash') {
          sound.current?.splash(force);
          burst(at, 40, [0xffffff, 0xb5eef0], 1.6, 4.2, { size: 0.06 });
        } else if (event === 'strike') {
          sound.current?.fanfare();
          party(at);
        } else if (event === 'return') sound.current?.pop();
        else {
          sound.current?.hit(toy.kind, force);
          if (toy.kind === 'pot' && force > 0.2)
            burst(
              { ...at, y: at.y + 0.2 },
              10,
              [0x7da04a, 0x6b4a33, 0xee7f91],
              1,
              1.8,
              { plank: true, size: 0.025 },
            );
          else if (force > 0.25) burst(at, 6, dusty(), 0.8, 0.8, { fall: 0.3 });
        }
      },
    );
    draw();

    for (const task of later.current) task.wait -= dt;
    const due = later.current.filter((task) => task.wait <= 0);
    if (due.length) {
      later.current = later.current.filter((task) => task.wait > 0);
      for (const task of due) task.run();
    }
    // Embers would keep a phone drawing for as long as the fire burns.
    if (islandState.fire && !lowPower && !away) {
      ember.current += dt * 9;
      const { x, z } = GARDEN_SPOTS.campfire;
      for (; ember.current > 1; ember.current--)
        scatter(1, { x, y: harborHeight(GARDEN_SPOTS.campfire), z }, () => ({
          x: x + (Math.random() - 0.5) * 0.3,
          y: 0.4,
          z: z + (Math.random() - 0.5) * 0.3,
          vx: 0.15 + (Math.random() - 0.5) * 0.4,
          vy: 0.9 + Math.random() * 0.9,
          vz: (Math.random() - 0.5) * 0.4,
          fall: -0.02,
          life: 0.9 + Math.random() * 0.9,
          size: 0.018 + Math.random() * 0.02,
          color: Math.random() < 0.6 ? 0xffa23f : 0xffe3a1,
        }));
    }
    stepSpray(spray, -5, dt);
    const busy = paint(sparks.current, spray);
    if (awake || busy || later.current.length) invalidate();
  });

  const click = (kind: ToyKind) => (event: ThreeEvent<MouseEvent>) => {
    if (paused || away || event.delta > 5 || event.instanceId === undefined)
      return;
    event.stopPropagation();
    const toy = toys.filter((t) => t.kind === kind)[event.instanceId];
    if (!toy || toy.wet) return;
    if (
      kind === 'bowl' &&
      Math.abs(toy.z - LANE.z) < 1.4 &&
      toy.x > LANE.pins + 1.5
    ) {
      // From anywhere on the lane a click bowls, near enough true to be fair.
      const dz = LANE.z - toy.z + (Math.random() - 0.5) * 0.3;
      const length = Math.hypot(LANE.pins - toy.x, dz);
      shove(toy, ((LANE.pins - toy.x) / length) * 8.5, 0, (dz / length) * 8.5);
    } else {
      // Anything else flies away from whoever is looking.
      const { ray } = event;
      const flat = Math.hypot(ray.direction.x, ray.direction.z) || 1;
      const power = { ball: 5, bowl: 4, pin: 1.6, pot: 1.4 }[kind];
      shove(
        toy,
        (ray.direction.x / flat) * power,
        kind === 'ball' ? 4.6 : 0,
        (ray.direction.z / flat) * power,
      );
    }
    sound.current?.hit(kind, 0.8);
    burst({ x: toy.x, y: toy.y, z: toy.z }, 12, dusty(), 1.3, 1.2, {
      fall: 0.4,
    });
    invalidate();
  };
  return (
    <>
      {KINDS.map((kind, k) => (
        <instancedMesh
          key={kind}
          ref={(mesh) => {
            meshes.current[k] = mesh;
          }}
          args={[
            geometry[kind],
            undefined,
            toys.filter((t) => t.kind === kind).length,
          ]}
          frustumCulled={false}
          castShadow
          receiveShadow
          dispose={null}
          onClick={click(kind)}
          onPointerOver={(event) => {
            event.stopPropagation();
            setHovered(true);
          }}
          onPointerOut={() => setHovered(false)}
        >
          <meshStandardMaterial
            vertexColors
            roughness={kind === 'pot' ? 0.9 : 0.45}
          />
        </instancedMesh>
      ))}
      {/* A painted lane explains the skittles without a sign. */}
      <group
        position={[
          (LANE.x + LANE.pins) / 2 - 0.55,
          harborHeight(LANE) + 0.012,
          LANE.z,
        ]}
        rotation={[-Math.PI / 2, 0, 0]}
      >
        <mesh receiveShadow raycast={() => {}}>
          <planeGeometry args={[LANE.x - LANE.pins + 2, 1.75]} />
          <meshStandardMaterial color="#c99560" roughness={0.7} />
        </mesh>
        {[-0.79, 0.79].map((side) => (
          <mesh key={side} position={[0, side, 0.004]} raycast={() => {}}>
            <planeGeometry args={[LANE.x - LANE.pins + 2, 0.08]} />
            <meshStandardMaterial color="#fbeccb" />
          </mesh>
        ))}
      </group>
      <instancedMesh
        ref={sparks}
        args={[geometry.spark, undefined, POOL]}
        frustumCulled={false}
        raycast={() => {}}
        dispose={null}
      >
        <meshBasicMaterial toneMapped={false} />
      </instancedMesh>
    </>
  );
}
