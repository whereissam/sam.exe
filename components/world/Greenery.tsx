'use client';
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { atmosphere } from './atmosphere';
import { CITY_CENTER } from './city-layout';
import { LAWNS, TREES, scatterOnLawns, seeded } from './greenery-layout';

type Shader = Parameters<THREE.Material['onBeforeCompile']>[0];
const noRaycast = () => {};

/** Leaves and blades are flat cards lit as if part of a round volume. The stock
 *  shader flips the normal on a card's back, which would speckle them. */
function litAsVolume(shader: Shader) {
  shader.fragmentShader = shader.fragmentShader.replace(
    '#include <normal_fragment_begin>',
    THREE.ShaderChunk.normal_fragment_begin.replace(
      'gl_FrontFacing ? 1.0 : - 1.0',
      '1.0',
    ),
  );
}

function leafTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const pen = canvas.getContext('2d')!;
  pen.fillStyle = '#000';
  pen.fillRect(0, 0, 128, 128);
  pen.fillStyle = '#fff';
  const random = seeded(21);
  for (let i = 0; i < 13; i++) {
    const angle = i * 2.4;
    const reach = 10 + (i / 13) * 34;
    pen.save();
    pen.translate(64 + Math.cos(angle) * reach, 64 + Math.sin(angle) * reach);
    pen.rotate(angle + random() * 0.9);
    pen.beginPath();
    pen.ellipse(0, 0, 17, 9, 0, 0, Math.PI * 2);
    pen.fill();
    pen.restore();
  }
  return new THREE.CanvasTexture(canvas);
}

/** A crown: cards facing every way, with normals pointing out from the centre. */
function crownGeometry(cards: number) {
  const random = seeded(5);
  const position: number[] = [];
  const normal: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  const point = new THREE.Vector3();
  const turn = new THREE.Quaternion();
  const corner = new THREE.Vector3();
  for (let i = 0; i < cards; i++) {
    const y = 1 - (2 * (i + 0.5)) / cards;
    const angle = i * 2.39996;
    const flat = Math.sqrt(1 - y * y);
    point
      .set(Math.cos(angle) * flat, y, Math.sin(angle) * flat)
      .multiplyScalar(0.58 + random() * 0.2);
    turn.setFromEuler(new THREE.Euler(random() * 6.3, random() * 6.3, random() * 6.3));
    for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
      corner.set(u - 0.5, v - 0.5, 0).multiplyScalar(0.72).applyQuaternion(turn).add(point);
      position.push(...corner.toArray());
      // Lean the light upward so the underside of a crown stays green.
      corner.y += 0.45;
      normal.push(...corner.normalize().toArray());
      uv.push(u, v);
    }
    index.push(...[0, 1, 2, 0, 2, 3].map((n) => i * 4 + n));
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(index);
  return geometry;
}

// Three overlapping puffs per tree, in tree-local units.
const PUFFS = [
  [0, 1.75, 0, 0.82],
  [0.42, 1.38, 0.2, 0.58],
  [-0.4, 1.32, -0.18, 0.6],
] as const;
const GREENS = ['#86b148', '#9cc052', '#74a552', '#b0c95c'];
const BLOOMS = ['#ee8aa6', '#f4a68c', '#e776a0'];

function Trees({ lowPower }: { lowPower: boolean }) {
  const crowns = useRef<THREE.InstancedMesh>(null);
  const trunks = useRef<THREE.InstancedMesh>(null);
  const { geometry, material, texture } = useMemo(() => {
    const texture = leafTexture();
    const material = new THREE.MeshStandardMaterial({
      alphaMap: texture,
      alphaTest: 0.5,
      side: THREE.DoubleSide,
      roughness: 0.9,
    });
    material.onBeforeCompile = (shader) => {
      litAsVolume(shader);
      shader.uniforms.windTime = atmosphere.time;
      shader.vertexShader = `uniform float windTime;\n${shader.vertexShader}`.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vec3 rootAt = instanceMatrix[3].xyz;
        float gust = sin(windTime * .9 + rootAt.x * .22 + rootAt.z * .17);
        float flutter = sin(windTime * 3.1 + position.x * 5. + position.y * 4. + rootAt.x);
        transformed.x += (gust * .07 + flutter * .025) * (.6 + position.y);
        transformed.z += flutter * .022;`,
      );
    };
    return { geometry: crownGeometry(lowPower ? 34 : 64), material, texture };
  }, [lowPower]);
  useEffect(
    () => () => {
      geometry.dispose();
      material.dispose();
      texture.dispose();
    },
    [geometry, material, texture],
  );
  useLayoutEffect(() => {
    const matrix = new THREE.Matrix4();
    const turn = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    const color = new THREE.Color();
    const random = seeded(11);
    TREES.forEach((tree, i) => {
      const heading = random() * Math.PI * 2;
      turn.setFromAxisAngle(up, heading);
      matrix.compose(
        new THREE.Vector3(tree.x, tree.y + 0.6 * tree.size, tree.z),
        turn,
        new THREE.Vector3(tree.size, tree.size, tree.size),
      );
      trunks.current?.setMatrixAt(i, matrix);
      const tones = tree.bloom ? BLOOMS : GREENS;
      const tone = tones[Math.floor(random() * tones.length)];
      PUFFS.forEach(([x, y, z, radius], puff) => {
        const at = new THREE.Vector3(x, y, z).applyQuaternion(turn).multiplyScalar(tree.size);
        const scale = radius * tree.size;
        matrix.compose(
          at.add(new THREE.Vector3(tree.x, tree.y, tree.z)),
          new THREE.Quaternion().setFromAxisAngle(up, heading + puff * 2),
          new THREE.Vector3(scale, scale, scale),
        );
        crowns.current?.setMatrixAt(i * 3 + puff, matrix);
        color.set(tone).offsetHSL(0, 0, (random() - 0.5) * 0.05);
        crowns.current?.setColorAt(i * 3 + puff, color);
      });
    });
    for (const mesh of [crowns.current, trunks.current]) {
      if (!mesh) continue;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.computeBoundingSphere();
    }
  }, [geometry]);
  return (
    <>
      <instancedMesh
        ref={crowns}
        args={[geometry, material, TREES.length * PUFFS.length]}
        raycast={noRaycast}
        castShadow
        receiveShadow
        dispose={null}
      />
      <instancedMesh
        ref={trunks}
        args={[undefined, undefined, TREES.length]}
        raycast={noRaycast}
        castShadow
      >
        <cylinderGeometry args={[0.06, 0.1, 1.3, 7]} />
        <meshStandardMaterial color="#8a6243" roughness={0.95} />
      </instancedMesh>
    </>
  );
}

const TURF = '#93b04f';

function Grass({ lowPower }: { lowPower: boolean }) {
  const { geometry, material } = useMemo(() => {
    const blades = scatterOnLawns(lowPower ? 9 : 38);
    const position = new Float32Array(blades.length * 9);
    const normal = new Float32Array(blades.length * 9);
    const color = new Float32Array(blades.length * 9);
    const tip = new Float32Array(blades.length * 3);
    const root = new THREE.Color(TURF);
    const pale = new THREE.Color('#c3d467');
    const lush = new THREE.Color('#7ea544');
    const shade = new THREE.Color();
    blades.forEach((blade, i) => {
      const heading = blade.tone * 57;
      const half = 0.034;
      const height = 0.13 + ((blade.tone * 91) % 1) * 0.16;
      const dx = Math.cos(heading) * half;
      const dz = Math.sin(heading) * half;
      position.set(
        [
          blade.x - dx, blade.y, blade.z - dz,
          blade.x + dx, blade.y, blade.z + dz,
          blade.x + dz, blade.y + height, blade.z - dx,
        ],
        i * 9,
      );
      normal.set([0, 1, 0, 0, 1, 0, 0, 1, 0], i * 9);
      root.toArray(color, i * 9);
      root.toArray(color, i * 9 + 3);
      shade.lerpColors(lush, pale, (blade.tone * 37) % 1).toArray(color, i * 9 + 6);
      tip[i * 3 + 2] = 1;
    });
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
    geometry.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(color, 3));
    geometry.setAttribute('tip', new THREE.BufferAttribute(tip, 1));
    const material = new THREE.MeshStandardMaterial({
      vertexColors: true,
      side: THREE.DoubleSide,
      roughness: 1,
    });
    material.onBeforeCompile = (shader) => {
      litAsVolume(shader);
      shader.uniforms.windTime = atmosphere.time;
      shader.uniforms.walker = atmosphere.walker;
      shader.vertexShader =
        `uniform float windTime;\nuniform vec3 walker;\nattribute float tip;\n${shader.vertexShader}`.replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          float gust = sin(windTime * 1.3 + position.x * .5 + position.z * .35)
                     + .4 * sin(windTime * 2.9 + position.x * 1.7);
          transformed.xz += tip * gust * vec2(.065, .035);
          vec2 from = position.xz - walker.xz;
          float tread = tip * (1. - smoothstep(.12, .75, length(from))) * step(abs(position.y - walker.y), 1.);
          transformed.xz += normalize(from + vec2(.001)) * tread * .26;
          transformed.y -= tread * .13;`,
        );
    };
    return { geometry, material };
  }, [lowPower]);
  useEffect(
    () => () => {
      geometry.dispose();
      material.dispose();
    },
    [geometry, material],
  );
  return (
    <mesh
      geometry={geometry}
      material={material}
      raycast={noRaycast}
      receiveShadow
      dispose={null}
    />
  );
}

function Lawns() {
  return (
    <group position={[0, 0, CITY_CENTER.z]}>
      {LAWNS.map((lawn) =>
        [
          { grow: 0.09, lift: 0.009, color: '#d8c39a' },
          { grow: 0, lift: 0.014, color: TURF },
        ].map(({ grow, lift, color }) => {
          const turn = grow / lawn.inner;
          return (
            <mesh
              key={`${lawn.y}-${lawn.from}-${lawn.inner}-${grow}`}
              position={[0, lawn.y + lift, 0]}
              rotation={[-Math.PI / 2, 0, 0]}
              raycast={noRaycast}
              receiveShadow
            >
              <ringGeometry
                args={[
                  lawn.inner - grow,
                  lawn.outer + grow,
                  64,
                  1,
                  lawn.from - Math.PI / 2 - turn,
                  lawn.to - lawn.from + turn * 2,
                ]}
              />
              <meshStandardMaterial color={color} roughness={1} />
            </mesh>
          );
        }),
      )}
    </group>
  );
}

/** Blossom carried across the terraces on the same wind that moves the trees. */
function Petals() {
  const { geometry, material } = useMemo(() => {
    const random = seeded(3);
    const count = 150;
    const card = new THREE.PlaneGeometry(0.15, 0.1);
    const geometry = new THREE.InstancedBufferGeometry();
    geometry.index = card.index;
    geometry.setAttribute('position', card.attributes.position);
    const seed = Float32Array.from({ length: count * 4 }, random);
    geometry.setAttribute('seed', new THREE.InstancedBufferAttribute(seed, 4));
    geometry.instanceCount = count;
    const material = new THREE.ShaderMaterial({
      uniforms: { time: atmosphere.time, night: atmosphere.night },
      side: THREE.DoubleSide,
      vertexShader: `
        uniform float time;
        attribute vec4 seed;
        varying float tone;
        void main() {
          tone = seed.w;
          float life = fract(seed.y + time * (.018 + seed.w * .014));
          vec3 at = vec3((seed.x - .5) * 54. + life * 14. - 7.,
                         mix(9., .15, life),
                         -18. + (seed.z - .5) * 54.);
          at.x += sin(time * .8 + seed.x * 40.) * .7;
          at.z += cos(time * .6 + seed.z * 40.) * .7;
          float a = time * (1. + seed.w * 2.) + seed.x * 6.3;
          float grow = smoothstep(0., .08, life) * smoothstep(1., .94, life);
          vec3 card = position * grow;
          card.yz = mat2(cos(a), -sin(a), sin(a), cos(a)) * card.yz;
          card.xy = mat2(cos(a * .7), -sin(a * .7), sin(a * .7), cos(a * .7)) * card.xy;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(at + card, 1.);
        }`,
      fragmentShader: `
        uniform float night;
        varying float tone;
        void main() {
          vec3 color = mix(vec3(.93, .38, .5), vec3(1., .72, .66), tone);
          gl_FragColor = vec4(color * mix(1., .42, night), 1.);
          #include <colorspace_fragment>
        }`,
    });
    return { geometry, material };
  }, []);
  useEffect(
    () => () => {
      geometry.dispose();
      material.dispose();
    },
    [geometry, material],
  );
  return (
    <mesh
      geometry={geometry}
      material={material}
      frustumCulled={false}
      raycast={noRaycast}
      dispose={null}
    />
  );
}

export function Greenery({ lowPower, still }: { lowPower: boolean; still: boolean }) {
  return (
    <group>
      <Lawns />
      <Grass lowPower={lowPower} />
      <Trees lowPower={lowPower} />
      {/* Petals frozen in mid-air look like a fault, so they need motion. */}
      {!still && <Petals />}
    </group>
  );
}
