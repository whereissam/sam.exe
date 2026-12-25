'use client';

import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { pavingGeometry } from './paving-geometry';
import { districts } from './districts';
import {
  CITY_WATER_ANGLES,
  CITY_WATERCOURSES,
  BRIDGE_HALF_DEPTH,
  CITY_TERRACES,
  CITY_STAIRS,
  CITY_CANALS,
  CITY_HOMES,
  CITY_FOUNTAIN,
  CITY_CENTER,
  cityPoint,
} from './city-layout';

type Vec = [number, number, number];
const stone = '#ecd9b4';
const trim = '#fbeccb';

function Drum({
  radius,
  height,
  y,
  color = stone,
}: {
  radius: number;
  height: number;
  y: number;
  color?: string;
}) {
  return (
    <mesh position={[0, y, 0]} receiveShadow castShadow>
      <cylinderGeometry args={[radius, radius, height, 64]} />
      <meshStandardMaterial color={color} roughness={0.8} />
    </mesh>
  );
}

function Block({
  at,
  size,
  color = stone,
}: {
  at: Vec;
  size: Vec;
  color?: string;
}) {
  return (
    <mesh position={at} castShadow receiveShadow>
      <boxGeometry args={size} />
      <meshStandardMaterial color={color} roughness={0.8} />
    </mesh>
  );
}

/** A real open arch: the opening is never filled by a dark painted rectangle. */
function Arch({
  width = 1.2,
  height = 2.4,
  depth = 0.35,
}: {
  width?: number;
  height?: number;
  depth?: number;
}) {
  const geometry = useMemo(() => {
    const r = width / 2,
      spring = height - r,
      edge = 0.2;
    const shape = new THREE.Shape();
    shape.moveTo(-r - edge, 0);
    shape.lineTo(-r - edge, spring);
    shape.absarc(0, spring, r + edge, Math.PI, 0, true);
    shape.lineTo(r + edge, 0);
    shape.lineTo(r, 0);
    shape.lineTo(r, spring);
    shape.absarc(0, spring, r, 0, Math.PI, false);
    shape.lineTo(-r, 0);
    shape.closePath();
    return new THREE.ExtrudeGeometry(shape, {
      depth,
      bevelEnabled: false,
      curveSegments: 12,
    });
  }, [width, height, depth]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return (
    <mesh castShadow receiveShadow>
      <primitive object={geometry} attach="geometry" />
      <meshStandardMaterial color={trim} roughness={0.8} />
    </mesh>
  );
}

function Palazzo({ variant, night }: { variant: number; night: boolean }) {
  const height = 2.4 + (variant % 4) * 0.65;
  const width = 2 + (variant % 3) * 0.28;
  const depth = 2;
  const wall = ['#f3dba6', '#a9cfca', '#eda583', '#f2e4c8'][variant % 4];
  const roof = variant % 3 === 0 ? '#d98a60' : '#cc7452';
  return (
    <group>
      <Block
        at={[0, height / 2, 0]}
        size={[width, height, depth]}
        color={wall}
      />
      <Block
        at={[0, 0.15, 0]}
        size={[width + 0.15, 0.3, depth + 0.13]}
        color={trim}
      />
      <Block
        at={[0, height - 0.07, 0]}
        size={[width + 0.18, 0.16, depth + 0.18]}
        color={trim}
      />
      {variant % 3 === 0 ? (
        <mesh
          position={[0, height, 0]}
          scale={[1, 0.8, depth / width]}
          castShadow
        >
          <sphereGeometry
            args={[width * 0.58, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2]}
          />
          <meshStandardMaterial color={roof} roughness={0.85} />
        </mesh>
      ) : (
        <mesh
          position={[0, height, 0]}
          rotation={[Math.PI / 2, 0, 0]}
          castShadow
        >
          <cylinderGeometry
            args={[
              width * 0.57,
              width * 0.57,
              depth + 0.2,
              16,
              1,
              false,
              Math.PI / 2,
              Math.PI,
            ]}
          />
          <meshStandardMaterial
            color={roof}
            roughness={0.85}
            side={THREE.DoubleSide}
          />
        </mesh>
      )}
      {[0, 1, 2, 3].map((face) => (
        <group key={face} rotation={[0, (face * Math.PI) / 2, 0]}>
          {Array.from({ length: Math.floor(height / 0.8) }, (_, row) =>
            [-1, 1].map((side) => (
              <group
                key={`${row}-${side}`}
                position={[
                  side * (face % 2 ? depth : width) * 0.25,
                  0.55 + row * 0.8,
                  (face % 2 ? width : depth) / 2 + 0.015,
                ]}
              >
                <mesh>
                  <planeGeometry args={[0.23, 0.43]} />
                  <meshStandardMaterial
                    color={night ? '#ffd895' : '#617c80'}
                    emissive="#ffc77d"
                    emissiveIntensity={night ? 1.5 : 0}
                  />
                </mesh>
                <Block
                  at={[0, -0.24, 0.03]}
                  size={[0.33, 0.06, 0.1]}
                  color={trim}
                />
              </group>
            )),
          )}
        </group>
      ))}
      {variant % 2 === 0 && (
        <>
          <Block
            at={[0, 1.45, depth / 2 + 0.18]}
            size={[width + 0.1, 0.13, 0.4]}
            color={trim}
          />
          <Block
            at={[0, 1.7, depth / 2 + 0.35]}
            size={[width, 0.3, 0.045]}
            color="#739393"
          />
        </>
      )}
      <Block
        at={[width * 0.3, height + 0.5, -0.4]}
        size={[0.2, 0.85, 0.22]}
        color={wall}
      />
    </group>
  );
}

function FlowSurface({
  geometry,
  paused,
  reduced,
}: {
  geometry: THREE.BufferGeometry;
  paused: boolean;
  reduced: boolean;
}) {
  const material = useRef<THREE.ShaderMaterial>(null);
  const uniforms = useMemo(() => ({ time: { value: 0 } }), []);
  useFrame((_, dt) => {
    if (!paused && !reduced && material.current)
      material.current.uniforms.time.value += Math.min(dt, 0.05);
  });
  return (
    <mesh geometry={geometry}>
      <shaderMaterial
        ref={material}
        uniforms={uniforms}
        transparent
        depthWrite={false}
        side={THREE.DoubleSide}
        vertexShader={`varying vec2 vUv; void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`}
        fragmentShader={`
          uniform float time;
          varying vec2 vUv;
          float hash(vec2 p) {
            return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);
          }
          float noise(vec2 p) {
            vec2 i=floor(p), f=fract(p);
            f=f*f*(3.-2.*f);
            return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),
                       mix(hash(i+vec2(0.,1.)),hash(i+vec2(1.,1.)),f.x),f.y);
          }
          void main(){
            float edge=smoothstep(0.,.06,vUv.x)*smoothstep(0.,.06,1.-vUv.x);
            // Broad, low-contrast patches drift downstream. No repeated lines
            // or crossing sine waves: these read as a wire grid at close range.
            vec2 flow=vec2(vUv.x*3.1,vUv.y*5.3+time*.28);
            float broad=noise(flow);
            float detail=noise(flow*2.13+vec2(7.4,time*.09));
            float light=broad*.7+detail*.3;
            vec3 color=mix(vec3(.32,.60,.63),vec3(.40,.66,.68),light);
            gl_FragColor=vec4(color,edge*.86);
          }
        `}
      />
    </mesh>
  );
}
function Cascade({
  at,
  height,
  width,
  paused,
  reduced,
}: {
  at: Vec;
  height: number;
  width: number;
  paused: boolean;
  reduced: boolean;
}) {
  const geometry = useMemo(() => {
    const g = new THREE.PlaneGeometry(width, height, 8, 24);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const t = (height / 2 - p.getY(i)) / height;
      p.setXYZ(i, p.getX(i) * (1 + t * 0.12), -t * height, 0.04 + 0.22 * t * t);
    }
    g.computeVertexNormals();
    return g;
  }, [width, height]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return (
    <group position={at}>
      <FlowSurface geometry={geometry} paused={paused} reduced={reduced} />
      {[0, 1, 2].map((i) => (
        <mesh
          key={i}
          position={[0, -height + 0.025 + i * 0.002, 0.28]}
          rotation={[-Math.PI / 2, 0, 0]}
          scale={[1, 0.48, 1]}
        >
          <ringGeometry
            args={[width * (0.3 + i * 0.18), width * (0.32 + i * 0.18), 32]}
          />
          <meshBasicMaterial
            color="#d3e9dc"
            transparent
            opacity={0.4 - i * 0.1}
            depthWrite={false}
          />
        </mesh>
      ))}
    </group>
  );
}

function Watercourse({
  start,
  end,
  top,
  bottom,
  width,
  floor,
  bridges,
  paused,
  reduced,
}: {
  bridges: readonly number[];
  floor: number;
  start: number;
  end: number;
  top: number;
  bottom: number;
  width: number;
  paused: boolean;
  reduced: boolean;
}) {
  const length = end - start;
  const geometry = useMemo(() => {
    const g = new THREE.PlaneGeometry(width, length, 8, 24);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const t = (length / 2 - p.getY(i)) / length;
      p.setXYZ(i, p.getX(i), top + (bottom - top) * t, start + length * t);
    }
    g.computeVertexNormals();
    return g;
  }, [width, length, start, top, bottom]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return (
    <group>
      {/* The channel sits inside the paving slab, with no raised trough. */}
      <Block
        at={[0, floor - 0.34, (start + end) / 2]}
        size={[width, 0.08, length]}
        color="#839e9c"
      />
      <FlowSurface geometry={geometry} paused={paused} reduced={reduced} />
      {/* Flush lintels continue the promenade paving across the narrow rill. */}
      {bridges.map((t) => (
        <group key={t} position={[0, floor, start + length * t]}>
          <Block
            at={[0, -0.07, 0]}
            size={[width + 0.18, 0.14, BRIDGE_HALF_DEPTH * 2]}
            color={floor === 0 ? '#e9d3a6' : '#efdcb4'}
          />
          {[-1, 1].map((side) => (
            <Block
              key={side}
              at={[0, 0.001, side * (BRIDGE_HALF_DEPTH - 0.025)]}
              size={[width + 0.18, 0.003, 0.012]}
              color="#bfc1af"
            />
          ))}
        </group>
      ))}
    </group>
  );
}

function Ring({
  inner,
  outer,
  y,
  color,
  gap = 0,
  water = 0,
}: {
  inner: number;
  outer: number;
  y: number;
  color: string;
  gap?: number;
  /** Light still water keeps of its own, so shade never turns it to ink. */
  water?: number;
}) {
  const arcs = gap
    ? CITY_WATER_ANGLES.map((angle, i) => ({
        start: angle - Math.PI / 2 + gap,
        length:
          (CITY_WATER_ANGLES[i + 1] ?? CITY_WATER_ANGLES[0] + Math.PI * 2) -
          angle -
          2 * gap,
      }))
    : [{ start: 0, length: Math.PI * 2 }];
  return (
    <group position={[0, y, 0]}>
      {arcs.map((arc) => (
        <mesh key={arc.start} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
          <ringGeometry args={[inner, outer, 128, 1, arc.start, arc.length]} />
          <meshStandardMaterial
            color={color}
            roughness={0.72}
            emissive="#1c98a4"
            emissiveIntensity={water}
            side={THREE.DoubleSide}
          />
        </mesh>
      ))}
    </group>
  );
}

function Paving({
  inner,
  outer,
  y,
  width,
  color,
}: {
  inner: number;
  outer: number;
  y: number;
  width: number;
  color: string;
}) {
  const geometry = useMemo(() => {
    return pavingGeometry(inner, outer, width);
  }, [inner, outer, width]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return (
    <group>
      <mesh
        geometry={geometry}
        position={[0, y - 0.28, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
        receiveShadow
        castShadow
      >
        <meshStandardMaterial color={color} roughness={0.85} />
      </mesh>
      {inner === 0 && (
        <Drum radius={1.9} height={0.28} y={y - 0.14} color={color} />
      )}
    </group>
  );
}

/** One concentric city: the functional districts occupy the circular streets. */
export function CanalCity({
  night,
  paused,
  reduced,
}: {
  night: boolean;
  paused: boolean;
  reduced: boolean;
}) {
  return (
    <group>
      <group position={[0, 0, CITY_CENTER.z]}>
        {CITY_TERRACES.map((t, tier) => (
          <group key={t.id}>
            <Drum
              radius={t.outer}
              height={t.y + 4.6}
              y={(t.y - 5.4) / 2}
              color={tier === 0 ? '#dfc79c' : '#e6d0a6'}
            />
            <Paving
              inner={t.inner}
              outer={t.outer}
              width={CITY_WATERCOURSES[2 - tier].width}
              y={t.y}
              color={tier === 0 ? '#e9d3a6' : '#efdcb4'}
            />
            <Ring
              inner={Math.max(0, t.inner)}
              outer={t.inner + 0.16}
              y={t.y + 0.015}
              gap={
                (CITY_WATERCOURSES[2 - tier].width / 2 + 0.04) /
                Math.max(t.inner, 1.9)
              }
              color={trim}
            />
            <Ring
              inner={t.outer - 0.18}
              outer={t.outer + 0.16}
              gap={(CITY_WATERCOURSES[2 - tier].width / 2 + 0.04) / t.outer}
              y={t.y + 0.015}
              color={trim}
            />
            {[0.65, 1.2].map((offset) => (
              <Ring
                key={offset}
                inner={t.outer - offset - 0.025}
                outer={t.outer - offset}
                y={t.y + 0.005}
                gap={
                  (CITY_WATERCOURSES[2 - tier].width / 2 + 0.04) /
                  (t.outer - offset)
                }
                color="#cfb78a"
              />
            ))}
            <mesh position={[0, t.y - 0.4, 0]}>
              <cylinderGeometry
                args={[t.outer + 0.12, t.outer + 0.12, 0.2, 128, 1, true]}
              />
              <meshStandardMaterial color={trim} side={THREE.DoubleSide} />
            </mesh>
            {/* Arcaded retaining wall follows the city circumference. */}
            {Array.from(
              { length: tier === 0 ? 44 : tier === 1 ? 28 : 16 },
              (_, i) => {
                const count = tier === 0 ? 44 : tier === 1 ? 28 : 16;
                const angle = (i * Math.PI * 2) / count;
                if (
                  CITY_WATER_ANGLES.some(
                    (waterAngle) =>
                      Math.abs(
                        Math.atan2(
                          Math.sin(angle - waterAngle),
                          Math.cos(angle - waterAngle),
                        ),
                      ) <
                      1.1 / t.outer,
                  )
                )
                  return null;
                return (
                  <group key={i} rotation={[0, angle, 0]}>
                    <group
                      position={[
                        0,
                        t.y - (tier === 0 ? 4.6 : 3.05),
                        t.outer + 0.02,
                      ]}
                    >
                      <mesh position={[0, 1.12, -0.01]}>
                        <planeGeometry args={[1.1, 2.24]} />
                        <meshStandardMaterial color="#2f6f7c" />
                      </mesh>
                      <Arch width={1.1} height={2.2} depth={0.22} />
                    </group>
                    {i % 2 === 0 && (
                      <Block
                        at={[0, t.y - 1.7, t.outer + 0.05]}
                        size={[0.22, 2.8, 0.28]}
                        color="#f0dcb4"
                      />
                    )}
                  </group>
                );
              },
            )}
          </group>
        ))}
        {CITY_CANALS.map((c, i) => (
          <group key={i}>
            <Ring inner={c.inner} outer={c.outer} y={c.y} color="#55b9c2" water={night ? 0.1 : 0.42} />
            <Ring
              inner={c.outer - 0.12}
              outer={c.outer + 0.12}
              y={c.y + 0.12}
              color={trim}
              gap={0.75 / c.outer}
            />
            {CITY_WATER_ANGLES.map((angle, index) => (
              <mesh key={angle} position={[0, c.y - 0.03, 0]}>
                <cylinderGeometry
                  args={[
                    c.outer + 0.1,
                    c.outer + 0.1,
                    0.3,
                    64,
                    1,
                    true,
                    angle + 0.75 / c.outer,
                    (CITY_WATER_ANGLES[index + 1] ??
                      CITY_WATER_ANGLES[0] + Math.PI * 2) -
                      angle -
                      1.5 / c.outer,
                  ]}
                />
                <meshStandardMaterial color="#dcc79c" side={THREE.DoubleSide} />
              </mesh>
            ))}
          </group>
        ))}
        {CITY_WATER_ANGLES.map((angle) => (
          <group key={angle} rotation={[0, angle, 0]}>
            <mesh position={[0,7.886,2.12]} rotation={[-Math.PI/2,0,0]}>
              <planeGeometry args={[.42,.28]}/><meshStandardMaterial color="#67b8c4" roughness={.38}/>
            </mesh>
            <Cascade
              at={[0, 7.88, 2.22]}
              height={0.98}
              width={0.42}
              paused={paused}
              reduced={reduced}
            />
            {CITY_WATERCOURSES.map((c) => (
              <group key={c.start}>
                <Watercourse {...c} paused={paused} reduced={reduced} />
                <Block
                  at={[0, c.floor + 0.025, c.end - 0.17]}
                  size={[c.width + 0.24, 0.05, 0.36]}
                  color={c.floor === 0 ? '#e9d3a6' : '#efdcb4'}
                />
                <Cascade
                  at={[0, c.bottom, c.end]}
                  height={c.bottom - c.landing}
                  width={c.width}
                  paused={paused}
                  reduced={reduced}
                />
              </group>
            ))}
          </group>
        ))}
      </group>
      {/* Recessed stopping courts mark destinations without occupying circulation. */}
      {districts.map((d) => {
        const t = CITY_TERRACES.find((t) => t.y === d.position[1])!;
        const radius = Math.hypot(d.position[0], d.position[2] - CITY_CENTER.z);
        const angle = Math.atan2(d.position[0], d.position[2] - CITY_CENTER.z);
        const inner = Math.max(t.inner + 0.25, radius - 2.8);
        const outer = Math.min(t.outer - 0.25, radius + 2.8);
        const halfAngle = (d.id === 'robotics' ? 3.6 : 2.8) / radius;
        return (
          <group key={d.id} position={[0, t.y + 0.006, CITY_CENTER.z]}>
            <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
              <ringGeometry
                args={[
                  inner,
                  outer,
                  48,
                  1,
                  angle - Math.PI / 2 - halfAngle,
                  halfAngle * 2,
                ]}
              />
              <meshStandardMaterial color="#f2e2bd" roughness={1} />
            </mesh>
            <mesh position={[0, 0.004, 0]} rotation={[-Math.PI / 2, 0, 0]}>
              <ringGeometry
                args={[
                  outer - 0.035,
                  outer,
                  48,
                  1,
                  angle - Math.PI / 2 - halfAngle,
                  halfAngle * 2,
                ]}
              />
              <meshStandardMaterial color="#b6a782" />
            </mesh>
          </group>
        );
      })}
      {CITY_STAIRS.map((s, i) => {
        const run = s.outer - s.inner,
          rise = s.yEnd - s.yStart;
        const length = Math.hypot(run, rise);
        const center = cityPoint((s.inner + s.outer) / 2, s.angle);
        return (
          <group
            key={i}
            position={[center.x, (s.yStart + s.yEnd) / 2, center.z]}
            rotation={[0, s.angle, 0]}
          >
            <group rotation={[Math.atan2(rise, run), 0, 0]}>
              <Block
                at={[0, -0.12, 0]}
                size={[s.width, 0.24, length]}
                color="#eedbb3"
              />
              {Array.from({ length: 20 }, (_, step) => (
                <Block
                  key={step}
                  at={[0, 0.008, -length / 2 + (step * length) / 20]}
                  size={[s.width, 0.016, 0.035]}
                  color="#bd9d6d"
                />
              ))}
              {[-1, 1].map((side) => (
                <group key={side}>
                  <Block
                    at={[side * (s.width / 2 + 0.12), 0.25, 0]}
                    size={[0.2, 0.5, length]}
                    color={stone}
                  />
                  <Block
                    at={[side * (s.width / 2 + 0.12), 0.54, 0]}
                    size={[0.3, 0.08, length + 0.12]}
                    color={trim}
                  />
                </group>
              ))}
            </group>
            {[-1, 1].map((side) => (
              <Block
                key={side}
                at={[0, (side * rise) / 2, -side * (run / 2 + 0.1)]}
                size={[s.width, 0.04, 0.25]}
                color={trim}
              />
            ))}
          </group>
        );
      })}
      {CITY_HOMES.map((h, i) => (
        <group key={i} position={[h.x, h.y, h.z]} rotation={[0, h.angle, 0]}>
          <Palazzo variant={h.variant} night={night} />
        </group>
      ))}
      <group
        position={[CITY_FOUNTAIN.x, CITY_FOUNTAIN.y, CITY_FOUNTAIN.z]}
        scale={[1, 2.6, 1]}
      >
        <Drum radius={2.2} height={0.32} y={0.16} color={trim} />
        <Drum radius={2} height={0.05} y={0.34} color="#35b4d2" />
        <Drum radius={0.64} height={2.5} y={1.6} />
        <Drum radius={1.45} height={0.22} y={2.9} color={trim} />
        <Drum radius={1.28} height={0.06} y={3.04} color="#35b4d2" />
        <Drum radius={0.35} height={2.2} y={4.15} />
        <Drum radius={0.9} height={0.2} y={5.3} color={trim} />
        <Drum radius={0.84} height={0.04} y={5.42} color="#67b8c4" />
        <mesh position={[0, 6.3, 0]} castShadow>
          <coneGeometry args={[0.48, 1.8, 16]} />
          <meshStandardMaterial
            color="#69b8c7"
            metalness={0.2}
            roughness={0.35}
          />
        </mesh>
        {[0, 1, 2, 3].map((i) => (
          <group key={i} rotation={[0, (i * Math.PI) / 2, 0]}>
            <Cascade
              at={[0, 5.44, 0.85]}
              height={2.37}
              width={0.19}
              paused={paused}
              reduced={reduced}
            />
            <Cascade
              at={[0, 3.07, 1.4]}
              height={2.705}
              width={0.3}
              paused={paused}
              reduced={reduced}
            />
          </group>
        ))}
      </group>
    </group>
  );
}
