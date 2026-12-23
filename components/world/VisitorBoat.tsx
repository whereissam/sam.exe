'use client';
/* oxlint-disable react/react-compiler -- The boat, cargo and camera are simulated in refs on animation frames. */
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { Html, useCursor } from '@react-three/drei';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Anchor } from 'lucide-react';
import { playSound } from '../audio/sound';
import { openSea, type SeaSound } from '../audio/sea-sound';
import { atmosphere } from './atmosphere';
import { SeaScenery } from './SeaScenery';
import { POOL, createSpray, splash, stepSpray, throwBit } from './spray';
import { CITY_CENTER, cityPoint } from './city-layout';
import { SEA_LEVEL, type Pose } from './harbor-fleet';
import type { Point } from './movement';
import {
  BEST_LAP_KEY,
  GATES,
  GATE_INNER,
  GATE_OUTER,
  MOORING,
  TOP_SPEED,
  WALL_RADIUS,
  RAMP,
  RAMPS,
  createAir,
  createFloats,
  createTank,
  rampHeight,
  createRace,
  mooredBoat,
  readBestLap,
  stepAir,
  stepBoat,
  stepFloats,
  stepRace,
  stepTank,
  type SailRide,
} from './sailing';
import './sailing.css';

type Vec = [number, number, number];
/** World groups sit this far below the origin; the camera lives outside them. */
const GROUP_Y = -0.8;
const noRaycast = () => {};
/** Full-screen overlays otherwise chase their anchor point around the view. */
export const screenCentre = (
  _: unknown,
  __: unknown,
  size: { width: number; height: number },
) => [size.width / 2, size.height / 2];

function tinted(
  geometry: THREE.BufferGeometry,
  color: string,
  at: Vec = [0, 0, 0],
) {
  const plain = geometry.index ? geometry.toNonIndexed() : geometry;
  plain.translate(...at);
  plain.deleteAttribute('uv');
  const { count } = plain.attributes.position;
  const tint = new THREE.Color(color);
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) tint.toArray(colors, i * 3);
  plain.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return plain;
}
const box = (at: Vec, size: Vec, color: string) =>
  tinted(new THREE.BoxGeometry(...size), color, at);

/** An open launch lofted from one outline: hull, rubbing strake, deck, helm. */
function boatGeometry() {
  const outline = [
    [0, 1.45],
    [0.3, 1.12],
    [0.52, 0.55],
    [0.58, -0.35],
    [0.5, -1.2],
    [-0.5, -1.2],
    [-0.58, -0.35],
    [-0.52, 0.55],
    [-0.3, 1.12],
  ];
  const loft = (
    rings: [number, number][],
    color: string,
    cap: 'top' | 'bottom' | null,
  ) => {
    const positions: number[] = [];
    const point = (ring: number, i: number) => {
      const [scale, y] = rings[ring];
      const [x, z] = outline[(i + outline.length) % outline.length];
      // The sheer rises toward the bow.
      return [
        x * scale,
        y + Math.max(0, z) * 0.1 * scale,
        z * (0.86 + 0.14 * scale),
      ];
    };
    for (let r = 0; r + 1 < rings.length; r++)
      for (let i = 0; i < outline.length; i++) {
        const [a, b, c, d] = [
          point(r, i),
          point(r, i + 1),
          point(r + 1, i + 1),
          point(r + 1, i),
        ];
        positions.push(...a, ...b, ...c, ...a, ...c, ...d);
      }
    if (cap) {
      const ring = cap === 'top' ? rings.length - 1 : 0;
      for (let i = 1; i + 1 < outline.length; i++) {
        const fan = [point(ring, 0), point(ring, i), point(ring, i + 1)];
        positions.push(...(cap === 'top' ? fan : fan.reverse()).flat());
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute(
      'position',
      new THREE.Float32BufferAttribute(positions, 3),
    );
    geometry.computeVertexNormals();
    return tinted(geometry, color);
  };
  return mergeGeometries([
    loft(
      [
        [0.55, -0.3],
        [0.88, -0.12],
        [1, 0.3],
      ],
      '#d0452f',
      'bottom',
    ),
    loft(
      [
        [1.06, 0.27],
        [1.06, 0.36],
        [0.88, 0.36],
        [0.86, 0.08],
      ],
      '#fbeccb',
      null,
    ),
    loft(
      [
        [0.86, 0.02],
        [0.86, 0.08],
      ],
      '#c4935a',
      'top',
    ),
    box([0, 0.24, 0.5], [0.86, 0.07, 0.24], '#a97544'),
    // Helm console and windscreen, forward of where the traveller stands.
    box([0, 0.34, 0.02], [0.46, 0.52, 0.2], '#fbeccb'),
    box([0, 0.66, 0.08], [0.5, 0.16, 0.03], '#9fd3dc'),
    // Outboard motor and flag.
    box([0, 0.44, -1.26], [0.24, 0.3, 0.26], '#38565b'),
    box([0, 0.05, -1.3], [0.1, 0.6, 0.12], '#2b4145'),
    box([0.4, 0.75, -1.08], [0.035, 0.85, 0.035], '#a97544'),
    box([0.4, 1.06, -1.3], [0.02, 0.24, 0.4], '#ffc857'),
  ]);
}

function buoyGeometry() {
  return mergeGeometries([
    tinted(
      new THREE.CylinderGeometry(0.42, 0.36, 0.3, 12),
      '#e4572e',
      [0, 0.05, 0],
    ),
    tinted(
      new THREE.CylinderGeometry(0.17, 0.3, 0.5, 10),
      '#fbeccb',
      [0, 0.45, 0],
    ),
    tinted(
      new THREE.CylinderGeometry(0.1, 0.17, 0.4, 10),
      '#e4572e',
      [0, 0.9, 0],
    ),
  ]);
}
function barrelGeometry() {
  return mergeGeometries([
    tinted(
      new THREE.CylinderGeometry(0.32, 0.32, 0.78, 12),
      '#b97b45',
      [0, 0.2, 0],
    ),
    ...[-0.02, 0.42].map((y) =>
      tinted(new THREE.CylinderGeometry(0.345, 0.345, 0.07, 12), '#4b5b5a', [
        0,
        y,
        0,
      ]),
    ),
  ]);
}
function crateGeometry() {
  return mergeGeometries([
    box([0, 0.18, 0], [0.66, 0.62, 0.66], '#d2a35f'),
    ...[-0.08, 0.44].map((y) => box([0, y, 0], [0.71, 0.09, 0.71], '#94683a')),
  ]);
}

/** A plank ramp on barrels, climbing toward +Z. */
function rampGeometry() {
  const { length, width, height } = RAMP;
  const slope = Math.atan2(height, length);
  const parts = Array.from({ length: 9 }, (_, i) => {
    const along = (i + 0.5) / 9;
    const plank = new THREE.BoxGeometry(width, 0.12, length / 9 - 0.05);
    plank.rotateX(-slope);
    return tinted(plank, i % 2 ? '#e4572e' : '#fbeccb', [
      0,
      along * height - 0.04,
      (along - 0.5) * length,
    ]);
  });
  for (const side of [-1, 1]) {
    const rail = new THREE.BoxGeometry(0.12, 0.3, length * 1.04);
    rail.rotateX(-slope);
    parts.push(tinted(rail, '#8a5a3a', [side * (width / 2), height / 2, 0]));
    for (const along of [0.45, 0.92])
      parts.push(
        box(
          [
            side * (width / 2 - 0.2),
            along * height * 0.5 - 0.25,
            (along - 0.5) * length,
          ],
          [0.26, along * height + 0.3, 0.26],
          '#8a5a3a',
        ),
      );
  }
  return mergeGeometries(parts);
}

/** Lies flat, pointing along +Z like every bow. */
function arrowGeometry() {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0.95);
  for (const [x, y] of [
    [0.42, 0.35],
    [0.15, 0.35],
    [0.15, -0.2],
    [-0.15, -0.2],
    [-0.15, 0.35],
    [-0.42, 0.35],
  ])
    shape.lineTo(x, y);
  return new THREE.ShapeGeometry(shape).rotateX(Math.PI / 2);
}

const KINDS = ['buoy', 'barrel', 'crate'] as const;

/** Ribbon of broken foam laid along where the boat has actually been. */
const TRAIL = 56;
function useWake() {
  const wake = useMemo(() => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute(
      'position',
      new THREE.BufferAttribute(new Float32Array(TRAIL * 6), 3),
    );
    const across = new Float32Array(TRAIL * 2);
    const age = new THREE.BufferAttribute(
      new Float32Array(TRAIL * 2).fill(1),
      1,
    );
    const index: number[] = [];
    for (let i = 0; i < TRAIL; i++) {
      across[i * 2] = -1;
      across[i * 2 + 1] = 1;
      if (i + 1 < TRAIL)
        index.push(
          i * 2,
          i * 2 + 1,
          i * 2 + 2,
          i * 2 + 1,
          i * 2 + 3,
          i * 2 + 2,
        );
    }
    geometry.setAttribute('across', new THREE.BufferAttribute(across, 1));
    geometry.setAttribute('age', age);
    geometry.setIndex(index);
    const material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: { night: { value: 0 } },
      vertexShader: `
        attribute float across;
        attribute float age;
        varying float vAcross;
        varying float vAge;
        varying vec2 at;
        void main() {
          vAcross = across; vAge = age; at = position.xz;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
        }`,
      fragmentShader: `
        uniform float night;
        varying float vAcross;
        varying float vAge;
        varying vec2 at;
        float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
        float noise(vec2 p) {
          vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
          return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
        }
        void main() {
          float edge = smoothstep(.55, .85, abs(vAcross)) * smoothstep(1., .92, abs(vAcross));
          float churn = (1. - smoothstep(0., .35, vAge)) * (1. - abs(vAcross));
          float broken = smoothstep(vAge * .75, vAge * .75 + .25, noise(at * 2.6));
          float foam = max(edge, churn * 1.3) * broken * (1. - vAge);
          gl_FragColor = vec4(mix(vec3(.93, .99, .97), vec3(.45, .6, .78), night), foam * .85);
        }`,
    });
    return {
      geometry,
      material,
      points: [] as {
        x: number;
        z: number;
        yaw: number;
        age: number;
        width: number;
      }[],
    };
  }, []);
  useEffect(
    () => () => {
      wake.geometry.dispose();
      wake.material.dispose();
    },
    [wake],
  );
  return wake;
}

export default function VisitorBoat({
  ride,
  traffic,
  player,
  character,
  keys,
  request,
  paused,
  blocked,
  reduced,
  night,
  onActive,
}: {
  ride: RefObject<SailRide>;
  traffic: RefObject<Pose[]>;
  player: RefObject<Point>;
  character: 'sam' | 'companion';
  keys: RefObject<Set<string>>;
  request: number;
  paused: boolean;
  blocked: boolean;
  reduced: boolean;
  night: boolean;
  onActive: (active: boolean) => void;
}) {
  const { get, set, size, invalidate } = useThree();
  const [active, setActive] = useState(false);
  const [hovered, setHovered] = useState(false);
  useCursor(hovered && !active && !paused);
  const boat = useRef(mooredBoat());
  const floats = useRef(createFloats());
  const race = useRef(createRace());
  const shore = useRef<Point>({ x: 0, z: 2 });
  const hull = useRef<THREE.Group>(null);
  const pointer = useRef<THREE.Group>(null);
  const beacon = useRef<THREE.Group>(null);
  const instances = useRef<(THREE.InstancedMesh | null)[]>([]);
  const time = useRef(0);
  const camera = useMemo(
    () => new THREE.PerspectiveCamera(42, 1, 0.1, 500),
    [],
  );
  const chase = useRef({ yaw: MOORING.yaw, settled: false });
  const gateText = useRef<HTMLSpanElement>(null);
  const cargoText = useRef<HTMLSpanElement>(null);
  const [toast, setToast] = useState<string | null>(null);
  const wake = useWake();
  const air = useRef(createAir());
  const tank = useRef(createTank());
  const firing = useRef(false);
  const shake = useRef(0);
  const freeze = useRef(0);
  const sea = useRef<SeaSound | null>(null);
  const gull = useRef(3);
  const mist = useRef(0);
  const spray = useMemo(createSpray, []);
  const drops = useRef<THREE.InstancedMesh>(null);
  const fuel = useRef<HTMLSpanElement>(null);
  const geometry = useMemo(
    () => ({
      boat: boatGeometry(),
      buoy: buoyGeometry(),
      barrel: barrelGeometry(),
      crate: crateGeometry(),
      arrow: arrowGeometry(),
      ramp: rampGeometry(),
      drop: new THREE.IcosahedronGeometry(1, 0),
    }),
    [],
  );
  useEffect(
    () => () => {
      for (const shape of Object.values(geometry)) shape.dispose();
    },
    [geometry],
  );
  const cargo = useMemo(() => floats.current.filter((f) => !f.home).length, []);

  const board = useCallback(() => {
    if (paused || blocked || ride.current.active) return;
    boat.current = mooredBoat();
    floats.current = createFloats();
    let best: number | null = null;
    try {
      best = readBestLap(localStorage.getItem(BEST_LAP_KEY));
    } catch {
      // Without storage the best lap lasts for this visit only.
    }
    race.current = createRace(race.current.best ?? best);
    shore.current = { ...player.current };
    chase.current = { yaw: MOORING.yaw, settled: false };
    wake.points.length = 0;
    air.current = createAir();
    tank.current = createTank();
    shake.current = freeze.current = 0;
    ride.current.character = character;
    ride.current.leaving = false;
    ride.current.active = true;
    setHovered(false);
    setActive(true);
    onActive(true);
    playSound('boat');
    invalidate();
  }, [paused, blocked, ride, player, character, wake, onActive, invalidate]);
  const leave = useCallback(() => {
    ride.current.leaving = true;
    invalidate();
  }, [ride, invalidate]);

  // The menu entry and keyboard shortcut arrive as a counter from the page.
  const seen = useRef(request);
  useEffect(() => {
    if (request === seen.current) return;
    seen.current = request;
    board();
  }, [request, board]);
  useEffect(
    () => () => {
      // A reset while afloat must not leave the page thinking someone is aboard.
      if (ride.current.active) {
        ride.current.active = false;
        onActive(false);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- unmount only
    [],
  );
  useEffect(() => {
    if (!active) return;
    const key = (event: KeyboardEvent) => {
      if (paused) return;
      const name = event.key.toLowerCase();
      // The page clears released keys, so boost only has to be added here.
      if (name === 'shift') keys.current.add('shift');
      if (name === 'h' && !event.repeat && !event.metaKey && !event.ctrlKey)
        sea.current?.horn();
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopImmediatePropagation();
      leave();
    };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, [active, paused, leave, keys]);
  // The layers run only while someone is at the helm of a moving world.
  useEffect(() => {
    if (!active || paused) return;
    return () => {
      sea.current?.stop();
      sea.current = null;
    };
  }, [active, paused]);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 3200);
    return () => clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    if (!active) return;
    const previous = get().camera;
    set({ camera });
    invalidate();
    return () => {
      set({ camera: previous });
      invalidate();
    };
  }, [active, camera, get, set, invalidate]);
  useEffect(() => {
    camera.aspect = size.width / size.height;
    camera.updateProjectionMatrix();
    invalidate();
  }, [camera, size.width, size.height, invalidate]);

  const pose = useMemo(
    () => ({
      matrix: new THREE.Matrix4(),
      at: new THREE.Vector3(),
      turn: new THREE.Quaternion(),
      axis: new THREE.Vector3(),
      one: new THREE.Vector3(1, 1, 1),
      none: new THREE.Vector3(0, 0, 0),
      size: new THREE.Vector3(),
      euler: new THREE.Euler(),
      color: new THREE.Color(),
      look: new THREE.Vector3(),
    }),
    [],
  );
  const drawFloats = useCallback(() => {
    KINDS.forEach((kind, k) => {
      const mesh = instances.current[k];
      if (!mesh) return;
      let slot = 0;
      for (const f of floats.current) {
        if (f.kind !== kind) continue;
        const bob = Math.sin(time.current * 1.7 + f.x * 1.3 + f.z) * 0.05;
        pose.at.set(f.x, SEA_LEVEL - 0.28 + bob, f.z);
        // Tip away from the blow: rotate about the horizontal axis across it.
        pose.axis.set(Math.cos(f.tiltHeading), 0, -Math.sin(f.tiltHeading));
        pose.turn.setFromAxisAngle(pose.axis, f.tilt + bob * 0.8);
        mesh.setMatrixAt(
          slot++,
          pose.matrix.compose(
            pose.at,
            pose.turn,
            f.broken ? pose.none : pose.one,
          ),
        );
      }
      mesh.instanceMatrix.needsUpdate = true;
    });
  }, [pose]);
  useEffect(drawFloats, [drawFloats]);

  const drawSpray = useCallback(() => {
    const mesh = drops.current;
    if (!mesh) return;
    spray.bits.forEach((bit, i) => {
      const alive = bit.life > 0;
      const left = alive ? Math.min(1, (bit.life / bit.span) * 1.6) : 0;
      pose.at.set(bit.x, bit.y, bit.z);
      if (bit.plank)
        pose.size
          .set(bit.size * 3.4, bit.size * 0.5, bit.size)
          .multiplyScalar(left);
      else pose.size.setScalar(bit.size * left);
      pose.turn.setFromEuler(
        pose.euler.set(bit.life * bit.spin, i, bit.life * bit.spin * 0.6),
      );
      mesh.setMatrixAt(i, pose.matrix.compose(pose.at, pose.turn, pose.size));
      if (alive) mesh.setColorAt(i, pose.color.setHex(bit.color));
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, [pose, spray]);
  // Colours must exist before the first draw or the shader ignores them later.
  useEffect(() => {
    for (let i = 0; i < POOL; i++)
      drops.current?.setColorAt(i, pose.color.set('#ffffff'));
    drawSpray();
  }, [drawSpray, pose]);

  // Before the travellers move, so whoever is aboard shares this frame's pose.
  useFrame((_, delta) => {
    if (paused) return;
    let dt = Math.min(delta, 0.05);
    // A heavy hit holds the world still for a couple of frames.
    if (freeze.current > 0) {
      freeze.current -= dt;
      dt *= 0.12;
    }
    if (!reduced || active) time.current += dt;
    const b = boat.current;
    const r = ride.current;
    wake.material.uniforms.night.value = night ? 1 : 0;
    if (r.active && r.leaving) {
      // One frame at the old spot ashore hands the traveller back to walking.
      if (r.pose.x === shore.current.x && r.pose.z === shore.current.z) {
        r.active = false;
        r.leaving = false;
        boat.current = mooredBoat();
        wake.points.length = 0;
        setActive(false);
        onActive(false);
      } else {
        r.pose.x = shore.current.x;
        r.pose.z = shore.current.z;
      }
      invalidate();
      return;
    }
    if (r.active) {
      const k = keys.current;
      const on = (...names: string[]) =>
        Number(names.some((name) => k.has(name)));
      const from = { x: b.x, z: b.z, yaw: b.yaw };
      // Boost alone also drives, since one thumb cannot hold two buttons.
      const throttle = on('w', 'arrowup') - on('s', 'arrowdown') || on('shift');
      const boost = stepTank(tank.current, k.has('shift') && throttle > 0, dt);
      if (boost && !firing.current) sea.current?.boost();
      firing.current = boost;
      const water = SEA_LEVEL - 0.25;
      const jolt = (amount: number) => {
        shake.current = Math.min(1, Math.max(shake.current, amount));
      };
      const flying = air.current.height > 0.7;
      const impact = stepBoat(
        b,
        { throttle, turn: on('a', 'arrowleft') - on('d', 'arrowright'), boost },
        traffic.current,
        dt,
      );
      const bowX = b.x + Math.sin(b.yaw) * 1.2;
      const bowZ = b.z + Math.cos(b.yaw) * 1.2;
      if (impact > 0.12) {
        sea.current?.hit('wall', impact);
        jolt(impact);
        splash(
          spray,
          { x: bowX, y: water, z: bowZ },
          Math.round(impact * 46),
          1.5 + impact * 2,
        );
      }
      const wasUp = air.current.time;
      const landing = stepAir(air.current, b, from, dt);
      if (landing < 0) {
        sea.current?.hit('ramp', 0.8);
        jolt(0.6);
      } else if (landing > 1.2) {
        const force = Math.min(1, landing / 7);
        sea.current?.hit('landing', force);
        jolt(force * 0.8);
        splash(
          spray,
          { x: b.x, y: water, z: b.z },
          40 + Math.round(force * 70),
          2 + force * 3,
          {
            x: Math.sin(b.yaw) * b.speed * 0.3,
            z: Math.cos(b.yaw) * b.speed * 0.3,
          },
        );
        if (wasUp > 0.75) setToast(`Big air · ${wasUp.toFixed(1)}s`);
      }
      stepFloats(
        floats.current,
        flying ? { ...b, x: 0, z: 1e4 } : b,
        dt,
        (f, closing) => {
          const force = Math.min(1, closing / 11);
          sea.current?.hit(f.kind, force);
          jolt(force * (f.broken ? 0.6 : 0.3));
          splash(
            spray,
            { x: f.x, y: water, z: f.z },
            8 + Math.round(force * 18),
            1.2 + force * 1.6,
          );
          if (!f.broken) return;
          if (!reduced) freeze.current = 0.05;
          for (let i = 0; i < 16; i++) {
            const a = Math.random() * 6.28;
            throwBit(spray, {
              x: f.x,
              y: water + 0.4,
              z: f.z,
              vx:
                Math.sin(a) * (1 + Math.random() * 3) +
                Math.sin(b.yaw) * b.speed * 0.5,
              vy: 3 + Math.random() * 4,
              vz:
                Math.cos(a) * (1 + Math.random() * 3) +
                Math.cos(b.yaw) * b.speed * 0.5,
              size: 0.06 + Math.random() * 0.06,
              life: 2.4 + Math.random() * 1.6,
              color: i % 3 ? 0xd2a35f : 0x94683a,
              plank: true,
              spin: 4 + Math.random() * 6,
            });
          }
        },
      );
      // Two sheets of water peel off the bow, thicker the harder it is driven.
      const drive = Math.abs(b.speed) / TOP_SPEED;
      mist.current =
        drive > 0.3 && air.current.height < 0.1 && !reduced
          ? mist.current + dt * drive * 130
          : 0;
      for (; mist.current >= 1; mist.current--) {
        const side = Math.random() < 0.5 ? -1 : 1;
        const out = (1 + Math.random() * 1.6) * drive;
        throwBit(spray, {
          x: bowX + Math.cos(b.yaw) * side * 0.35,
          y: water + 0.1,
          z: bowZ - Math.sin(b.yaw) * side * 0.35,
          vx: Math.cos(b.yaw) * side * out + Math.sin(b.yaw) * b.speed * 0.35,
          vy: (1 + Math.random() * 1.7) * drive,
          vz: -Math.sin(b.yaw) * side * out + Math.cos(b.yaw) * b.speed * 0.35,
          size: 0.02 + Math.random() * 0.05,
          life: 0.45 + Math.random() * 0.4,
          color: 0xffffff,
          plank: false,
          spin: 0,
        });
      }
      sea.current ??= openSea();
      sea.current?.update({
        effort: b.speed / TOP_SPEED,
        throttle,
        boost,
        airborne: air.current.height > 0.15 && rampHeight(b) === 0,
      });
      gull.current -= dt;
      if (gull.current < 0) {
        gull.current = 5 + Math.random() * 9;
        sea.current?.gull(0.5 + Math.random() * 0.5);
      }
      if (fuel.current) {
        fuel.current.style.transform = `scaleX(${tank.current.fuel.toFixed(3)})`;
        fuel.current.style.opacity = tank.current.spent ? '0.4' : '1';
      }
      const event = stepRace(race.current, from, b, dt);
      if (event) {
        sea.current?.gate(race.current.next);
        for (const radius of [GATE_INNER, GATE_OUTER]) {
          const p = cityPoint(
            radius,
            GATES[(race.current.next + GATES.length - 1) % GATES.length],
          );
          for (let i = 0; i < (event === 'lap' ? 60 : 22); i++)
            throwBit(spray, {
              x: p.x,
              y: water + 1.2,
              z: p.z,
              vx: (Math.random() - 0.5) * 5,
              vy: 4 + Math.random() * 5,
              vz: (Math.random() - 0.5) * 5,
              size: 0.07 + Math.random() * 0.05,
              life: 1.4 + Math.random(),
              color: [0xffb020, 0xe8401c, 0xffffff, 0x16a5ad][i % 4],
              plank: true,
              spin: 5,
            });
        }
      }
      if (event === 'lap') {
        playSound('celebrate');
        const best = race.current.best!;
        setToast(`Lap complete · best ${best.toFixed(1)}s`);
        try {
          localStorage.setItem(BEST_LAP_KEY, String(best));
        } catch {
          // Kept for this visit only.
        }
      }
      const { next, started, time: lap, best } = race.current;
      if (gateText.current)
        gateText.current.textContent = started
          ? `Gate ${next === 0 ? 'finish' : `${next + 1}/${GATES.length}`} · ${lap.toFixed(1)}s`
          : `Reach the first gate${best === null ? '' : ` · best ${best.toFixed(1)}s`}`;
      if (cargoText.current)
        cargoText.current.textContent = `Cargo knocked ${floats.current.reduce((n, f) => n + Number(!f.home && f.hit), 0)}/${cargo}`;
      invalidate();
    }
    stepSpray(spray, SEA_LEVEL - 0.3, dt);
    drawSpray();
    const up = r.active ? air.current.height : 0;
    atmosphere.boat.value.x = b.x;
    atmosphere.boat.value.y = b.z;
    atmosphere.boat.value.z = r.active ? 1 : 0;
    atmosphere.bow.value.x = Math.sin(b.yaw);
    atmosphere.bow.value.y = Math.cos(b.yaw);
    atmosphere.bow.value.z = up;
    const effort = b.speed / TOP_SPEED;
    const bob = reduced ? 0 : Math.sin(time.current * 1.8) * 0.035;
    const roll = reduced
      ? 0
      : b.rudder * effort * 0.24 + Math.sin(time.current * 1.3) * 0.02;
    const trim = reduced
      ? 0
      : -Math.max(0, effort) * 0.1 -
        (up > 0 ? Math.max(-0.5, Math.min(0.5, air.current.rise * 0.085)) : 0);
    if (hull.current) {
      hull.current.position.set(b.x, SEA_LEVEL - 0.28 + bob + up, b.z);
      hull.current.rotation.set(trim, b.yaw, roll, 'YXZ');
    }
    if (r.active) {
      // Standing on the deck behind the console.
      r.pose.x = b.x - Math.sin(b.yaw) * 0.42;
      r.pose.z = b.z - Math.cos(b.yaw) * 0.42;
      r.pose.y = SEA_LEVEL - 0.28 + bob + up + 0.1;
      r.pose.yaw = b.yaw;
    }

    const trail = wake.points;
    if (r.active) {
      for (const p of trail) p.age += dt / 3.4;
      while (trail.length && trail[trail.length - 1].age >= 1) trail.pop();
      const stern = {
        x: b.x - Math.sin(b.yaw) * 1.5,
        z: b.z - Math.cos(b.yaw) * 1.5,
      };
      const last = trail[1];
      const fresh = {
        ...stern,
        yaw: b.yaw,
        age: 0,
        width: 0.35 + Math.abs(effort) * 0.25,
      };
      if (
        Math.abs(b.speed) > 0.8 &&
        up < 0.1 &&
        (!last || Math.hypot(last.x - stern.x, last.z - stern.z) > 0.55)
      ) {
        trail.unshift(fresh);
        if (trail.length > TRAIL) trail.pop();
      } else if (trail.length && Math.abs(b.speed) > 0.8 && up < 0.1)
        trail[0] = fresh;
    }
    const position = wake.geometry.attributes.position as THREE.BufferAttribute;
    const age = wake.geometry.attributes.age as THREE.BufferAttribute;
    for (let i = 0; i < TRAIL; i++) {
      const p = trail[Math.min(i, trail.length - 1)];
      for (const side of [0, 1]) {
        if (!p) {
          position.setXYZ(i * 2 + side, 0, -20, 0);
          continue;
        }
        const reach = (side ? 1 : -1) * (p.width + p.age * 2.1);
        position.setXYZ(
          i * 2 + side,
          p.x + Math.cos(p.yaw) * reach,
          SEA_LEVEL - 0.3,
          p.z - Math.sin(p.yaw) * reach,
        );
        age.setX(i * 2 + side, i < trail.length ? p.age : 1);
      }
    }
    position.needsUpdate = true;
    age.needsUpdate = true;
    drawFloats();

    const gate = GATES[race.current.next];
    const goal = cityPoint((GATE_INNER + GATE_OUTER) / 2, gate);
    if (beacon.current) {
      beacon.current.visible = r.active;
      beacon.current.position.set(
        goal.x,
        SEA_LEVEL + 2.6 + Math.sin(time.current * 2.4) * 0.2,
        goal.z,
      );
      beacon.current.rotation.y = time.current * 1.4;
    }
    if (pointer.current) {
      pointer.current.visible = r.active;
      pointer.current.position.set(b.x, SEA_LEVEL + 2.15 + up, b.z);
      pointer.current.rotation.y = Math.atan2(goal.x - b.x, goal.z - b.z);
    }

    if (!r.active) return;
    const view = chase.current;
    const swing = Math.atan2(
      Math.sin(b.yaw - view.yaw),
      Math.cos(b.yaw - view.yaw),
    );
    view.yaw +=
      swing * (view.settled && !reduced ? 1 - Math.exp(-3.2 * dt) : 1);
    view.settled = true;
    const portrait = camera.aspect < 1 ? 1.35 : 1;
    const back = (9 + Math.max(0, effort) * 0.9) * portrait;
    let x = b.x - Math.sin(view.yaw) * back;
    let z = b.z - Math.cos(view.yaw) * back;
    // Beside the sea wall, slide the camera out along it rather than through it.
    const radius = Math.hypot(x - CITY_CENTER.x, z - CITY_CENTER.z);
    if (radius < WALL_RADIUS + 1.3) {
      const out = (WALL_RADIUS + 1.3) / (radius || 1);
      x = CITY_CENTER.x + (x - CITY_CENTER.x) * out;
      z = CITY_CENTER.z + (z - CITY_CENTER.z) * out;
    }
    camera.position.set(x, SEA_LEVEL + GROUP_Y + 4.5 * portrait + up * 0.55, z);
    // Squared, so a nudge barely registers and a crash really does.
    shake.current = Math.max(0, shake.current - dt * 2.1);
    if (!reduced && shake.current > 0) {
      const s = shake.current ** 2 * 0.55;
      const t = time.current;
      camera.position.x += Math.sin(t * 61) * s;
      camera.position.y += Math.sin(t * 73 + 1) * s;
      camera.position.z += Math.sin(t * 67 + 2) * s;
    }
    pose.look.set(
      b.x + Math.sin(view.yaw) * 3.2,
      SEA_LEVEL + GROUP_Y + 1.7 + up * 0.5,
      b.z + Math.cos(view.yaw) * 3.2,
    );
    camera.lookAt(pose.look);
    // Lean into the turn with the boat.
    if (!reduced) camera.rotateZ(b.rudder * effort * -0.035);
    const wide = reduced ? 42 : 42 + Math.max(0, effort) * 11;
    const fov = camera.fov + (wide - camera.fov) * (1 - Math.exp(-6 * dt));
    if (Math.abs(fov - camera.fov) > 0.01) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
  }, -1);

  return (
    <group>
      <group
        ref={hull}
        position={[MOORING.x, SEA_LEVEL - 0.28, MOORING.z]}
        rotation={[0, MOORING.yaw, 0]}
        onClick={(event) => {
          event.stopPropagation();
          if (event.delta <= 5) board();
        }}
        onPointerOver={(event) => {
          event.stopPropagation();
          setHovered(true);
        }}
        onPointerOut={() => setHovered(false)}
      >
        <mesh geometry={geometry.boat} castShadow receiveShadow dispose={null}>
          <meshStandardMaterial
            vertexColors
            roughness={0.6}
            side={THREE.DoubleSide}
          />
        </mesh>
        {/* A small boat is a small target; this is the part fingers can hit. */}
        <mesh visible={false}>
          <boxGeometry args={[2, 2, 3.4]} />
        </mesh>
      </group>
      {/* Fixed at the mooring: a label that bobs is a moving target. */}
      {!active && (
        <Html
          center
          position={[MOORING.x, SEA_LEVEL + 1.7, MOORING.z]}
          zIndexRange={[22, 0]}
        >
          <button
            type="button"
            className="sail-invite"
            disabled={paused || blocked}
            onClick={board}
          >
            <Anchor size={13} aria-hidden="true" /> Take the helm
          </button>
        </Html>
      )}
      {KINDS.map((kind, k) => (
        <instancedMesh
          key={kind}
          ref={(mesh) => {
            instances.current[k] = mesh;
          }}
          args={[
            geometry[kind],
            undefined,
            floats.current.filter((f) => f.kind === kind).length,
          ]}
          frustumCulled={false}
          raycast={noRaycast}
          castShadow
          dispose={null}
        >
          <meshStandardMaterial
            vertexColors
            roughness={0.7}
            emissive="#e4572e"
            emissiveIntensity={kind === 'buoy' && night ? 0.35 : 0}
          />
        </instancedMesh>
      ))}
      <mesh
        geometry={wake.geometry}
        material={wake.material}
        frustumCulled={false}
        raycast={noRaycast}
        dispose={null}
      />
      <instancedMesh
        ref={drops}
        args={[geometry.drop, undefined, POOL]}
        frustumCulled={false}
        raycast={noRaycast}
        dispose={null}
      >
        <meshStandardMaterial
          roughness={0.6}
          emissive="#ffffff"
          emissiveIntensity={night ? 0.03 : 0.1}
        />
      </instancedMesh>
      {RAMPS.map((ramp) => (
        <mesh
          key={ramp.yaw}
          geometry={geometry.ramp}
          position={[ramp.x, SEA_LEVEL - 0.3, ramp.z]}
          rotation={[0, ramp.yaw, 0]}
          raycast={noRaycast}
          dispose={null}
        >
          <meshStandardMaterial vertexColors roughness={0.75} />
        </mesh>
      ))}
      <SeaScenery
        active={active}
        boat={boat}
        spray={spray}
        reduced={reduced}
        onSplash={(level) => sea.current?.hit('landing', level)}
      />
      <group ref={beacon} visible={false}>
        <mesh rotation={[Math.PI, 0, 0]} raycast={noRaycast}>
          <coneGeometry args={[0.55, 1.1, 4]} />
          <meshBasicMaterial color="#ffc857" toneMapped={false} />
        </mesh>
      </group>
      <group ref={pointer} visible={false}>
        <mesh
          geometry={geometry.arrow}
          position={[0, 0, 0.6]}
          raycast={noRaycast}
          dispose={null}
        >
          <meshBasicMaterial
            color="#ffc857"
            side={THREE.DoubleSide}
            toneMapped={false}
          />
        </mesh>
      </group>
      {active && (
        <Html
          fullscreen
          calculatePosition={screenCentre}
          zIndexRange={[30, 0]}
          style={{ pointerEvents: 'none' }}
        >
          <div className="sail-hud">
            <span ref={gateText}>Reach the first gate</span>
            <span ref={cargoText}>Cargo knocked 0/{cargo}</span>
            <span className="sail-fuel" aria-hidden="true">
              <span ref={fuel} />
            </span>
          </div>
          <p className="sail-hint">
            WASD to steer · Shift to boost · H for the horn · Esc to dock
          </p>
          <button
            type="button"
            className="sail-boost"
            onPointerDown={(event) => {
              event.currentTarget.setPointerCapture(event.pointerId);
              keys.current.add('shift');
            }}
            onPointerUp={() => keys.current.delete('shift')}
            onPointerCancel={() => keys.current.delete('shift')}
          >
            Boost
          </button>
          <button
            type="button"
            className="sail-dock"
            onClick={leave}
            disabled={paused}
          >
            <Anchor size={15} aria-hidden="true" /> Return to harbor
          </button>
          <output className={`sail-toast ${toast ? 'is-visible' : ''}`}>
            {toast}
          </output>
        </Html>
      )}
    </group>
  );
}
