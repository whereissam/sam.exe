'use client';
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { atmosphere } from './atmosphere';
import { DOOR_LIGHTS, WALL_LAMPS } from './greenery-layout';

const noRaycast = () => {};

/** Additive light cards: facing the viewer as halos, or lying flat as pools.
 *  They stand in for some fifty point lights and cost one draw call each. */
function LightCards({
  at,
  size,
  strength,
  flat = false,
}: {
  at: readonly { x: number; y: number; z: number }[];
  size: number;
  strength: number;
  flat?: boolean;
}) {
  const { geometry, material } = useMemo(() => {
    const card = new THREE.PlaneGeometry(size, size);
    const geometry = new THREE.InstancedBufferGeometry();
    geometry.index = card.index;
    geometry.setAttribute('position', card.attributes.position);
    geometry.setAttribute('uv', card.attributes.uv);
    geometry.setAttribute(
      'center',
      new THREE.InstancedBufferAttribute(
        Float32Array.from(at.flatMap(({ x, y, z }) => [x, y, z])),
        3,
      ),
    );
    geometry.instanceCount = at.length;
    const material = new THREE.ShaderMaterial({
      uniforms: {
        time: atmosphere.time,
        night: atmosphere.night,
        strength: { value: strength },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: `
        uniform float time;
        attribute vec3 center;
        varying vec2 vUv;
        varying float flicker;
        void main() {
          vUv = uv;
          flicker = .93 + .07 * sin(time * 2.3 + center.x * 3.1 + center.z);
          ${
            flat
              ? 'gl_Position = projectionMatrix * modelViewMatrix * vec4(center + vec3(position.x, .32, position.y), 1.);'
              : `vec4 view = modelViewMatrix * vec4(center, 1.);
                 view.xy += position.xy;
                 view.z += .35;
                 gl_Position = projectionMatrix * view;`
          }
        }`,
      fragmentShader: `
        uniform float night;
        uniform float strength;
        varying vec2 vUv;
        varying float flicker;
        void main() {
          float fade = max(0., 1. - length(vUv - .5) * 2.);
          gl_FragColor = vec4(vec3(1., .6, .24) * fade * fade * strength * night * flicker, 1.);
        }`,
    });
    material.side = THREE.DoubleSide;
    return { geometry, material };
  }, [at, size, strength, flat]);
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

export function Lanterns({ night }: { night: boolean }) {
  const glass = useRef<THREE.InstancedMesh>(null);
  const caps = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const matrix = new THREE.Matrix4();
    WALL_LAMPS.forEach((lamp, i) => {
      matrix.makeRotationY(lamp.angle).setPosition(lamp.x, lamp.y, lamp.z);
      glass.current?.setMatrixAt(i, matrix);
      matrix.setPosition(lamp.x, lamp.y + 0.24, lamp.z);
      caps.current?.setMatrixAt(i, matrix);
    });
    for (const mesh of [glass.current, caps.current]) {
      if (!mesh) continue;
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
    }
  }, []);
  return (
    <group>
      <instancedMesh
        ref={glass}
        args={[undefined, undefined, WALL_LAMPS.length]}
        raycast={noRaycast}
      >
        <boxGeometry args={[0.2, 0.34, 0.2]} />
        <meshStandardMaterial
          color="#ffe9bd"
          emissive="#ffb255"
          emissiveIntensity={night ? 2.6 : 0}
        />
      </instancedMesh>
      <instancedMesh
        ref={caps}
        args={[undefined, undefined, WALL_LAMPS.length]}
        raycast={noRaycast}
        castShadow
      >
        <coneGeometry args={[0.24, 0.2, 4, 1, false, Math.PI / 4]} />
        <meshStandardMaterial color="#3f5a5c" />
      </instancedMesh>
      <LightCards at={WALL_LAMPS} size={3.4} strength={0.62} />
      <LightCards at={DOOR_LIGHTS} size={5.6} strength={0.7} flat />
    </group>
  );
}
