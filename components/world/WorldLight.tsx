'use client';
/* oxlint-disable react/react-compiler -- Shared shader uniforms advance on animation frames. */
import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { atmosphere, easeNight, LIGHT, SUN_OFFSET } from './atmosphere';
import { CITY_CENTER } from './city-layout';
import { oceanHorizon } from './OceanBackdrop';

const palette = (key: 'sun' | 'sky' | 'ground') =>
  [new THREE.Color(LIGHT.day[key]), new THREE.Color(LIGHT.night[key])] as const;

/** Sun or moon, sky fill and horizon, eased together when night falls. */
export function WorldLight({
  night,
  still,
  shadows,
}: {
  night: boolean;
  /** Skip motion for reduced-motion and on-demand rendering. */
  still: boolean;
  shadows: boolean;
}) {
  const sun = useRef<THREE.DirectionalLight>(null);
  const fill = useRef<THREE.HemisphereLight>(null);
  const scene = useThree((state) => state.scene);
  const invalidate = useThree((state) => state.invalidate);
  const settled = useRef(false);
  const tones = useMemo(
    () => ({
      sun: palette('sun'),
      sky: palette('sky'),
      ground: palette('ground'),
      horizon: [
        new THREE.Color(oceanHorizon.day),
        new THREE.Color(oceanHorizon.night),
      ] as const,
      background: new THREE.Color(),
    }),
    [],
  );
  const target = useMemo(() => {
    const object = new THREE.Object3D();
    object.position.set(CITY_CENTER.x, 0, CITY_CENTER.z);
    return object;
  }, []);
  useEffect(() => invalidate(), [night, invalidate]);
  useFrame((_, dt) => {
    if (!still) atmosphere.time.value += Math.min(dt, 0.05);
    const goal = night ? 1 : 0;
    // Open on the visitor's own hour; only later changes fade.
    const mix =
      still || !settled.current ? goal : easeNight(atmosphere.night.value, goal, dt);
    settled.current = true;
    atmosphere.night.value = mix;
    if (!sun.current || !fill.current) return;
    const blend = (from: number, to: number) => from + (to - from) * mix;
    sun.current.color.lerpColors(...tones.sun, mix);
    sun.current.intensity = blend(LIGHT.day.sunPower, LIGHT.night.sunPower);
    fill.current.color.lerpColors(...tones.sky, mix);
    fill.current.groundColor.lerpColors(...tones.ground, mix);
    fill.current.intensity = blend(LIGHT.day.fill, LIGHT.night.fill);
    scene.background = tones.background.lerpColors(...tones.horizon, mix);
  });
  return (
    <>
      <hemisphereLight ref={fill} />
      <primitive object={target} />
      <directionalLight
        ref={sun}
        target={target}
        position={[
          CITY_CENTER.x + SUN_OFFSET[0],
          SUN_OFFSET[1],
          CITY_CENTER.z + SUN_OFFSET[2],
        ]}
        castShadow={shadows}
        shadow-mapSize={[4096, 4096]}
        shadow-camera-left={-32}
        shadow-camera-right={32}
        shadow-camera-top={32}
        shadow-camera-bottom={-32}
        shadow-camera-near={5}
        shadow-camera-far={100}
        shadow-normalBias={0.05}
      />
    </>
  );
}
