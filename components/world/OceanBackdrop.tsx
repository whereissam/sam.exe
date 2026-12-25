'use client';

import { useMemo } from 'react';
import * as THREE from 'three';
import { atmosphere } from './atmosphere';
import { CITY_CENTER, CITY_TERRACES } from './city-layout';

export const oceanHorizon = { day: '#bfe6ea', night: '#132a4a' };

const vertexShader = `
  varying vec2 waterPosition;
  void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    waterPosition = world.xz;
    gl_Position = projectionMatrix * viewMatrix * world;
    // This is scenery behind the world, not an occluding ground surface.
    // Keep it inside the depth range at grazing orthographic camera angles.
    gl_Position.z = gl_Position.w * 0.9999;
  }
`;

const fragmentShader = `
  uniform float time;
  uniform float night;
  uniform vec3 boat;
  uniform vec3 bow;
  uniform vec2 cityCenter;
  uniform float cityRadius;
  uniform vec3 deep[2];
  uniform vec3 lagoon[2];
  uniform vec3 horizon[2];
  varying vec2 waterPosition;

  float hash(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x),
               mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }

  void main() {
    vec2 p = waterPosition;
    vec2 fromCity = p - cityCenter;
    float shore = length(fromCity) - cityRadius;
    float pixel = fwidth(p.x) + fwidth(p.y);

    // A turquoise shelf around the sea wall falls away into deep water.
    float swell = noise(p * 0.07 + time * 0.03);
    float shelf = exp(-max(shore, 0.0) * 0.11);
    vec3 color = mix(mix(deep[0], deep[1], night), mix(lagoon[0], lagoon[1], night),
                     clamp(shelf * 0.95 + swell * 0.3, 0.0, 1.0));

    // The city's shadow falls on the water away from the sun.
    float shade = 1.0 - smoothstep(-2.0, 1.5, length(fromCity - vec2(3.6, -2.8)) - cityRadius);
    color *= 1.0 - shade * mix(0.26, 0.14, night);

    // Two drifting noise fields cross to make short broken wave crests.
    vec2 wave = vec2(p.x * 0.55 + p.y * 0.2, p.y * 1.7 - p.x * 0.3);
    float crest = noise(wave + vec2(time * 0.22, time * 0.1))
                * noise(wave * 1.35 - vec2(time * 0.17, time * 0.06) + 9.0);
    float detail = 1.0 - smoothstep(0.15, 0.6, pixel);
    color += smoothstep(0.6, 0.7, crest) * mix(vec3(0.13, 0.19, 0.18), vec3(0.03, 0.05, 0.09), night)
           * detail * (1.0 - smoothstep(8.0, 45.0, shore) * 0.7);

    // Ripples leave the wall, break up and fade within a few metres.
    float ragged = noise(p * 0.9 + time * 0.12);
    float ripple = fract(shore * 0.42 - time * 0.11 + ragged * 0.5);
    float line = smoothstep(0.74, 0.8, ripple) * smoothstep(1.0, 0.93, ripple);
    float reach = 1.0 - smoothstep(0.6, 6.5, shore);
    float lapping = 1.0 - smoothstep(0.16, 0.34, shore + ragged * 0.35 - 0.12);
    float foam = max(line * reach * smoothstep(0.25, 0.6, noise(p * 0.6 - time * 0.05) + reach * 0.3), lapping);
    color = mix(color, mix(vec3(0.9, 0.98, 0.95), vec3(0.2, 0.34, 0.5), night), foam * mix(0.72, 0.5, night));

    // Lamplight from the sea wall (22 lamps) shivers on the night water.
    float lamps = pow(0.5 + 0.5 * cos(atan(fromCity.x, fromCity.y) * 22.0 + (ragged - 0.5) * 1.3), 5.0);
    float glow = exp(-max(shore, 0.0) * 0.5) * (0.12 + lamps * (0.5 + 0.5 * noise(vec2(p.x, p.y * 3.0) + time * 0.5)));
    color += vec3(1.0, 0.5, 0.17) * glow * night * 0.6;

    // Under sail the camera is low: long swells, sun glitter, and the hull's own
    // shadow and foam, which tie the boat to the water it sits in.
    if (boat.z > 0.5) {
      vec2 off = p - boat.xy;
      float away = length(off);
      float roll = noise(p * vec2(0.16, 0.3) + time * vec2(0.12, 0.2))
                 + 0.5 * noise(p * vec2(0.5, 0.8) - time * vec2(0.2, 0.13));
      color *= 0.84 + roll * 0.22 * (1.0 - smoothstep(30.0, 90.0, away) * 0.6);
      float near = 1.0 - smoothstep(14.0, 60.0, away);
      float glint = noise(p * 3.1 + time * 0.9) * noise(p * 4.7 - time * 0.7 + 5.0);
      color += smoothstep(0.54, 0.68, glint) * smoothstep(0.55, 0.95, roll) * near * mix(vec3(0.55, 0.5, 0.36), vec3(0.12, 0.17, 0.28), night);
      // From the road there is no hull in the water to shade.
      float wet = step(boat.z, 1.5);
      float lift = clamp(bow.z / 2.5, 0.0, 1.0);
      vec2 local = vec2(dot(off, vec2(bow.y, -bow.x)) / (0.95 + lift), dot(off, bow.xy) / (1.75 + lift));
      float hull = length(local);
      color *= 1.0 - (1.0 - smoothstep(0.5, 1.25 + lift, hull)) * mix(0.42, 0.3, lift) * wet;
      float lace = smoothstep(0.86, 0.98, hull) * smoothstep(1.3, 1.08, hull + noise(p * 3.0 + time) * 0.22);
      color = mix(color, mix(vec3(0.93, 0.99, 0.97), vec3(0.4, 0.55, 0.72), night), lace * 0.8 * (1.0 - lift) * wet);
    }

    // The sea dissolves into the same haze as the sky before its mesh ends.
    // World-space distance keeps the composition stable as the visitor orbits.
    float haze = mix(smoothstep(24.0, 95.0, length(p)), smoothstep(38.0, 190.0, distance(p, boat.xy)), step(0.5, boat.z));
    color = mix(color, mix(horizon[0], horizon[1], night), haze);
    gl_FragColor = vec4(color, 1.0);
    #include <colorspace_fragment>
  }
`;

const pair = (day: string, night: string) => ({
  value: [new THREE.Color(day), new THREE.Color(night)],
});

export function OceanBackdrop() {
  const uniforms = useMemo(
    () => ({
      time: atmosphere.time,
      night: atmosphere.night,
      boat: atmosphere.boat,
      bow: atmosphere.bow,
      cityCenter: { value: new THREE.Vector2(CITY_CENTER.x, CITY_CENTER.z) },
      cityRadius: { value: CITY_TERRACES[0].outer + 0.05 },
      deep: pair('#1480b4', '#0d2c50'),
      lagoon: pair('#3fd0cf', '#1d5a78'),
      horizon: pair(oceanHorizon.day, oceanHorizon.night),
    }),
    [],
  );
  return (
    <mesh
      position={[0, -5.04, 0]}
      rotation={[-Math.PI / 2, 0, 0]}
      renderOrder={-1}
      frustumCulled={false}
    >
      <planeGeometry args={[10000, 10000]} />
      <shaderMaterial
        depthWrite={false}
        toneMapped={false}
        uniforms={uniforms}
        vertexShader={vertexShader}
        fragmentShader={fragmentShader}
      />
    </mesh>
  );
}
