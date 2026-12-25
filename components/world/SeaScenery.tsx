'use client';
/* oxlint-disable react/react-compiler -- Birds and dolphins are posed in refs on animation frames. */
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  type RefObject,
} from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { atmosphere } from './atmosphere';
import { cityPoint } from './city-layout';
import { seeded } from './greenery-layout';
import { SEA_LEVEL } from './harbor-fleet';
import { oceanHorizon } from './OceanBackdrop';
import { splash, type Spray } from './spray';
import { SEA_RADIUS, type Boat } from './sailing';

const noRaycast = () => {};
const WATER = SEA_LEVEL - 0.3;

export function tint(geometry: THREE.BufferGeometry, color: string) {
  const plain = geometry.index ? geometry.toNonIndexed() : geometry;
  plain.deleteAttribute('uv');
  const { count } = plain.attributes.position;
  const c = new THREE.Color(color);
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) c.toArray(colors, i * 3);
  plain.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return plain;
}

/** Distance washes scenery into the horizon colour. Done per material: a scene
 *  fog would recompile every shader in the city the moment someone boards. */
function hazy(near: number, far: number) {
  return (shader: Parameters<THREE.Material['onBeforeCompile']>[0]) => {
    shader.uniforms.hazeNight = atmosphere.night;
    shader.uniforms.hazeDay = { value: new THREE.Color(oceanHorizon.day) };
    shader.uniforms.hazeDark = { value: new THREE.Color(oceanHorizon.night) };
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nvarying float hazeDepth;',
      )
      .replace(
        '#include <project_vertex>',
        '#include <project_vertex>\nhazeDepth = -mvPosition.z;',
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nvarying float hazeDepth;\nuniform float hazeNight;\nuniform vec3 hazeDay;\nuniform vec3 hazeDark;',
      )
      .replace(
        '#include <tonemapping_fragment>',
        `#include <tonemapping_fragment>
        gl_FragColor.rgb = mix(gl_FragColor.rgb, mix(hazeDay, hazeDark, hazeNight),
          smoothstep(${near.toFixed(1)}, ${far.toFixed(1)}, hazeDepth) * .88);`,
      );
  };
}

/** Rough rock: a squat faceted lump with a flat, green top. */
function rock(random: () => number, radius: number, height: number) {
  const parts: THREE.BufferGeometry[] = [];
  const body = new THREE.CylinderGeometry(
    radius * 0.72,
    radius * 1.12,
    height,
    9,
    3,
  );
  const at = body.attributes.position;
  for (let i = 0; i < at.count; i++) {
    // Hash by position, so the seam and caps move together.
    const [x, y, z] = [at.getX(i), at.getY(i), at.getZ(i)];
    const n = Math.sin(x * 12.9 + y * 7.7 + z * 4.1 + radius * 3) * 0.16;
    at.setXYZ(i, x * (1 + n), y, z * (1 + n));
  }
  const stone = tint(body, '#b89a7c');
  stone.computeVertexNormals();
  stone.translate(0, height / 2 - 0.6, 0);
  parts.push(stone);
  const turf = tint(
    new THREE.CylinderGeometry(radius * 0.76, radius * 0.84, 0.5, 9),
    '#8aa845',
  );
  turf.translate(0, height - 0.5, 0);
  parts.push(turf);
  const beach = tint(
    new THREE.CylinderGeometry(radius * 1.25, radius * 1.6, 0.5, 14),
    '#ead9ad',
  );
  beach.translate(0, -0.1, 0);
  parts.push(beach);
  for (let i = 0; i < Math.round(radius); i++) {
    const a = random() * 6.28;
    const r = random() * radius * 0.5;
    const tall = 1.4 + random() * 1.5;
    const trunk = tint(
      new THREE.CylinderGeometry(0.1, 0.16, tall, 5),
      '#8a5a3a',
    );
    trunk.translate(Math.sin(a) * r, height + tall / 2 - 0.4, Math.cos(a) * r);
    const crown = tint(
      new THREE.IcosahedronGeometry(0.75 + random() * 0.6, 0),
      ['#5f8f3b', '#79a744', '#c8568f'][Math.floor(random() * 3)],
    );
    crown.translate(Math.sin(a) * r, height + tall, Math.cos(a) * r);
    parts.push(trunk, crown);
  }
  return parts;
}

function lighthouse() {
  const band = (y: number, low: number, high: number, color: string) => {
    const g = tint(new THREE.CylinderGeometry(high, low, 1.7, 12), color);
    g.translate(0, y, 0);
    return g;
  };
  const roof = tint(new THREE.ConeGeometry(0.95, 1, 12), '#3f6f73');
  roof.translate(0, 9.3, 0);
  const lamp = tint(new THREE.CylinderGeometry(0.55, 0.55, 0.9, 10), '#ffe6a0');
  lamp.translate(0, 8.4, 0);
  return [
    band(0.85, 1.25, 1.12, '#fbeccb'),
    band(2.55, 1.12, 1, '#d0452f'),
    band(4.25, 1, 0.88, '#fbeccb'),
    band(5.95, 0.88, 0.78, '#d0452f'),
    band(7.2, 1.05, 1.05, '#fbeccb').scale(1, 1, 1),
    lamp,
    roof,
  ];
}

function sceneryGeometry() {
  const random = seeded(77);
  const parts: THREE.BufferGeometry[] = [];
  const place = (
    items: THREE.BufferGeometry[],
    radius: number,
    angle: number,
    y = 0,
  ) => {
    const p = cityPoint(radius, angle);
    for (const g of items) parts.push(g.translate(p.x, WATER + y, p.z));
  };
  for (let i = 0; i < 15; i++) {
    const angle = (i / 15) * Math.PI * 2 + (random() - 0.5) * 0.25;
    const radius = 2.4 + random() * 4.6;
    // Far enough past the limit of sailing that nobody can reach the beach.
    const out = SEA_RADIUS + radius * 1.6 + 3 + random() * 26;
    const height = 2 + random() * radius * 1.3;
    place(rock(random, radius, height), out, angle);
    if (i % 5 === 1) place(lighthouse(), out, angle, height - 0.4);
    if (i % 3 === 0) {
      // Bare stacks beside the larger islands break up the outline.
      const stack = tint(
        new THREE.CylinderGeometry(0.6, 1.3, height * 1.5, 6),
        '#a98a6e',
      );
      place([stack], out - radius - 1.5, angle + 0.1, height * 0.5);
    }
  }
  const merged = mergeGeometries(parts);
  for (const g of parts) g.dispose();
  merged.computeVertexNormals();
  return merged;
}

function cloudGeometry() {
  const random = seeded(31);
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 16; i++) {
    const p = cityPoint(
      125 + random() * 40,
      (i / 16) * Math.PI * 2 + random() * 0.3,
    );
    const y = 9 + random() * 24;
    const large = 0.7 + random() * 1.1;
    for (let j = 0; j < 6; j++) {
      const s = (3.4 - Math.abs(j - 2.5)) * large * (0.8 + random() * 0.4);
      const puff = new THREE.IcosahedronGeometry(s, 1);
      puff.scale(1.35, 0.75, 1);
      const side = (j - 2.5) * 3 * large;
      const facing = Math.atan2(p.x, p.z + 18);
      puff.translate(
        p.x + Math.cos(facing) * side,
        y + s * 0.4,
        p.z - Math.sin(facing) * side,
      );
      parts.push(tint(puff, '#ffffff'));
    }
  }
  const merged = mergeGeometries(parts);
  for (const g of parts) g.dispose();
  return merged;
}

function gullGeometry() {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(
      [
        0, 0, 0.28, 0, 0, -0.22, 1, 0, -0.18, 0, 0, 0.28, -1, 0, -0.18, 0, 0,
        -0.22, 0, 0.06, 0.5, 0.09, 0, -0.1, -0.09, 0, -0.1, 0, 0, -0.1, 0.13, 0,
        -0.5, -0.13, 0, -0.5,
      ],
      3,
    ),
  );
  geometry.computeVertexNormals();
  return geometry;
}

function dolphinGeometry() {
  const body = new THREE.SphereGeometry(0.42, 10, 7);
  body.scale(1, 1.05, 3.4);
  const at = body.attributes.position;
  for (let i = 0; i < at.count; i++) {
    const z = at.getZ(i);
    const taper = z < 0 ? 1 + z * 0.42 : 1;
    at.setXYZ(i, at.getX(i) * taper, at.getY(i) * taper - z * z * 0.13, z);
  }
  const beak = new THREE.ConeGeometry(0.14, 0.5, 6)
    .rotateX(Math.PI / 2)
    .translate(0, -0.3, 1.55);
  const fin = new THREE.ConeGeometry(0.22, 0.6, 4)
    .scale(0.35, 1, 1)
    .rotateX(-0.5)
    .translate(0, 0.5, -0.1);
  const tail = new THREE.ConeGeometry(0.5, 0.55, 3)
    .scale(1, 1, 0.2)
    .rotateX(Math.PI / 2)
    .translate(0, -0.35, -1.5);
  const merged = mergeGeometries(
    [body, beak, fin, tail].map((g) => tint(g, '#6d9db5')),
  );
  merged.computeVertexNormals();
  return merged;
}

const GULLS = 11;
const POD = 3;

/** Everything past the harbor that makes the horizon a place. Mounted from the
 *  start so boarding never stalls, but drawn only while someone is sailing. */
export function SeaScenery({
  active,
  afloat,
  boat,
  spray,
  reduced,
  onSplash,
}: {
  active: boolean;
  /** Dolphins keep company with a boat, not with a car. */
  afloat: boolean;
  boat: RefObject<Boat>;
  spray: Spray;
  reduced: boolean;
  onSplash: (level: number) => void;
}) {
  const gulls = useRef<THREE.InstancedMesh>(null);
  const pod = useRef<THREE.InstancedMesh>(null);
  const clock = useRef(0);
  const leap = useRef({ start: 4, x: 0, z: 0, yaw: 0, wet: 0 });
  const made = useMemo(() => {
    const land = new THREE.MeshStandardMaterial({
      vertexColors: true,
      flatShading: true,
      roughness: 0.95,
    });
    land.onBeforeCompile = hazy(45, 190);
    const cloud = new THREE.MeshStandardMaterial({
      vertexColors: true,
      flatShading: true,
      roughness: 1,
      emissive: '#dfeaf0',
      emissiveIntensity: 0.5,
    });
    cloud.onBeforeCompile = hazy(60, 230);
    cloud.customProgramCacheKey = () => 'sea-cloud';
    land.customProgramCacheKey = () => 'sea-land';
    const gull = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      side: THREE.DoubleSide,
      emissive: '#e8f1f5',
      emissiveIntensity: 0.55,
    });
    gull.onBeforeCompile = (shader) => {
      shader.uniforms.time = atmosphere.time;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float time;')
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          float beat = time * 7. + float(gl_InstanceID) * 1.9;
          // Flap for a while, then glide.
          float effortful = smoothstep(-.2, .4, sin(time * .7 + float(gl_InstanceID) * 2.3));
          transformed.y += abs(position.x) * (.18 + sin(beat) * .5 * effortful);`,
        );
    };
    gull.customProgramCacheKey = () => 'sea-gull';
    return {
      land,
      cloud,
      gull,
      skin: new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.35,
      }),
      scenery: sceneryGeometry(),
      clouds: cloudGeometry(),
      bird: gullGeometry(),
      dolphin: dolphinGeometry(),
    };
  }, []);
  useEffect(
    () => () => Object.values(made).forEach((thing) => thing.dispose()),
    [made],
  );
  const work = useMemo(
    () => ({
      m: new THREE.Matrix4(),
      p: new THREE.Vector3(),
      q: new THREE.Quaternion(),
      e: new THREE.Euler(0, 0, 0, 'YXZ'),
      s: new THREE.Vector3(),
    }),
    [],
  );
  useLayoutEffect(() => {
    if (!active) return;
    clock.current = 0;
    leap.current.start = 4;
  }, [active]);
  useFrame((_, delta) => {
    if (!active) return;
    const { m, p, q, e, s } = work;
    clock.current += Math.min(delta, 0.05);
    const day = 1 - atmosphere.night.value;
    made.cloud.emissiveIntensity = 0.02 + 0.48 * day;
    made.gull.emissiveIntensity = 0.08 + 0.47 * day;
    made.cloud.color.setScalar(0.35 + 0.65 * day);
    const t = clock.current;
    const b = boat.current;
    for (let i = 0; i < GULLS; i++) {
      // Loose rings around a point that lazily follows the boat.
      const turn = (reduced ? 0 : t) * (0.32 + (i % 4) * 0.05) + i * 1.7;
      const wide = 6 + (i % 5) * 2.6;
      p.set(
        b.x + Math.sin(b.yaw) * 13 + Math.sin(turn) * wide,
        WATER + 4 + (i % 4) * 1.1 + Math.sin(t * 0.8 + i) * 0.4,
        b.z + Math.cos(b.yaw) * 13 + Math.cos(turn) * wide,
      );
      q.setFromEuler(e.set(0, turn + Math.PI / 2, -0.35));
      gulls.current?.setMatrixAt(i, m.compose(p, q, s.setScalar(0.62)));
    }
    if (gulls.current) gulls.current.instanceMatrix.needsUpdate = true;

    const l = leap.current;
    const SPAN = 1.7;
    if (t > l.start + SPAN + POD * 0.4) {
      l.start = t + 5 + Math.random() * 6;
      l.wet = 0;
    }
    if (t >= l.start && l.wet === 0) {
      // They surface ahead and to one side, heading roughly the boat's way.
      const side = Math.random() < 0.5 ? -1 : 1;
      l.yaw = b.yaw - side * 0.35;
      const ahead = 11 + Math.max(0, b.speed) * 1.1;
      l.x = b.x + Math.sin(b.yaw) * ahead + Math.cos(b.yaw) * side * 5;
      l.z = b.z + Math.cos(b.yaw) * ahead - Math.sin(b.yaw) * side * 5;
      l.wet = 1;
    }
    const open = Math.hypot(l.x, l.z + 18);
    const room = afloat && open > 32 && open < SEA_RADIUS + 6 && !reduced;
    for (let i = 0; i < POD; i++) {
      const k = (t - l.start - i * 0.4) / SPAN;
      const flying = room && l.wet > 0 && k > 0 && k < 1;
      const travel = (k - 0.5) * 8;
      p.set(
        l.x + Math.sin(l.yaw) * travel + Math.cos(l.yaw) * (i - 1) * 1.6,
        WATER - 0.9 + Math.sin(Math.max(0, Math.min(1, k)) * Math.PI) * 3,
        l.z + Math.cos(l.yaw) * travel - Math.sin(l.yaw) * (i - 1) * 1.6,
      );
      q.setFromEuler(e.set((k - 0.5) * 2, l.yaw, 0));
      pod.current?.setMatrixAt(
        i,
        m.compose(p, q, s.setScalar(flying ? 0.85 : 0)),
      );
      // One bit per dolphin leaving and one per dolphin landing.
      for (const [bit, moment] of [
        [2 << (i * 2), 0.1],
        [4 << (i * 2), 0.9],
      ]) {
        if (!flying || k < moment || l.wet & bit) continue;
        l.wet |= bit;
        splash(spray, { x: p.x, y: WATER + 0.1, z: p.z }, 16, 1.9);
        onSplash(0.3);
      }
    }
    if (pod.current) pod.current.instanceMatrix.needsUpdate = true;
  });
  return (
    <group visible={active}>
      <mesh
        geometry={made.scenery}
        material={made.land}
        raycast={noRaycast}
        frustumCulled={false}
        dispose={null}
      />
      <mesh
        geometry={made.clouds}
        material={made.cloud}
        raycast={noRaycast}
        frustumCulled={false}
        dispose={null}
      />
      <instancedMesh
        ref={gulls}
        args={[made.bird, made.gull, GULLS]}
        raycast={noRaycast}
        frustumCulled={false}
        dispose={null}
      />
      <instancedMesh
        ref={pod}
        args={[made.dolphin, made.skin, POD]}
        raycast={noRaycast}
        frustumCulled={false}
        dispose={null}
      />
    </group>
  );
}
