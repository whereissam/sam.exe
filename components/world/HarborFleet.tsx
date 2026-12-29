'use client';
/* oxlint-disable react/react-compiler -- Vessel transforms and the simulation clock live in refs and advance on animation frames. */
import { useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { Html, useCursor, useGLTF } from '@react-three/drei';
import { useRouter } from 'next/navigation';
import { type Group } from 'three';
import { playSound } from '../audio/sound';
import { cityPoint } from './city-layout';
import {
  givesWay,
  HARBOR_DOCKS,
  VESSELS,
  SEA_LEVEL,
  initialFleet,
  vesselPose,
  advanceVessel,
  commandVessel,
  vesselDock,
  type VesselSpec,
  type Pose,
  cargoTransfer,
  UNLOAD_SECONDS,
} from './harbor-fleet';
import type { SailRide } from './sailing';
import './harbor-fleet.css';

type Vec = [number, number, number];
function Part({
  at,
  size,
  color,
  glow = false,
}: {
  at: Vec;
  size: Vec;
  color: string;
  glow?: boolean;
}) {
  return (
    <mesh position={at}>
      <boxGeometry args={size} />
      <meshStandardMaterial
        color={color}
        roughness={0.8}
        emissive={color}
        emissiveIntensity={glow ? 0.65 : 0}
      />
    </mesh>
  );
}
function BoatModel({ spec }: { spec: VesselSpec }) {
  const { scene } = useGLTF(`/models/harbor/${spec.kind}.glb`);
  const model = useMemo(() => scene.clone(true), [scene]);
  return <primitive object={model} />;
}
function Crate() {
  return (
    <group>
      <Part at={[0, 0, 0]} size={[0.7, 0.5, 0.65]} color="#b99766" />
      {[-0.25, 0.25].map((x) => (
        <Part
          key={x}
          at={[x, 0, 0]}
          size={[0.055, 0.53, 0.68]}
          color="#6e7965"
        />
      ))}
      <Part at={[0, 0.26, 0]} size={[0.72, 0.025, 0.06]} color="#e2cc9c" />
    </group>
  );
}
function Beam({
  a,
  b,
  width = 0.09,
  color = '#806b54',
}: {
  a: Vec;
  b: Vec;
  width?: number;
  color?: string;
}) {
  const dx = b[0] - a[0],
    dy = b[1] - a[1],
    dz = b[2] - a[2];
  const length = Math.hypot(dx, dy, dz);
  return (
    <group
      position={a}
      rotation={[Math.atan2(dz, dy), 0, -Math.atan2(dx, Math.hypot(dy, dz))]}
    >
      <Part
        at={[0, length / 2, 0]}
        size={[width, length, width]}
        color={color}
      />
    </group>
  );
}
function Quay({ cargo, night }: { cargo: boolean; night: boolean }) {
  return (
    <group>
      {/* Broad T-head: ships lie along its seaward face, never through its piles. */}
      <Part at={[0, -4.43, 0.1]} size={[2, 0.28, 3.8]} color="#8c7355" />
      <Part at={[0, -4.43, 1.6]} size={[5.2, 0.28, 1]} color="#8c7355" />
      {Array.from({ length: 15 }, (_, i) => (
        <Part
          key={i}
          at={[0, -4.27, -1.65 + i * 0.25]}
          size={[1.96, 0.04, 0.23]}
          color={i % 3 ? '#bba079' : '#cbb28a'}
        />
      ))}
      {Array.from({ length: 21 }, (_, i) => (
        <Part
          key={`head${i}`}
          at={[-2.5 + i * 0.25, -4.27, 1.6]}
          size={[0.23, 0.04, 0.96]}
          color={i % 3 ? '#bba079' : '#cbb28a'}
        />
      ))}
      {[-2.3, 0, 2.3].flatMap((x) =>
        [1.2, 1.98].map((z) => (
          <group key={`${x}:${z}`}>
            <Part at={[x, -5.03, z]} size={[0.18, 2, 0.18]} color="#75634f" />
            <Part at={[x, -3.99, z]} size={[0.23, 0.1, 0.23]} color="#d3bd91" />
          </group>
        )),
      )}
      {[-0.85, 0.85].map((x) => (
        <group key={x}>
          {/* Continuous stringers and railings make the steep quay stair a structure. */}
          <Beam a={[x, -0.15, -3.25]} b={[x, -4.4, -1.5]} width={0.18} />
          <Beam
            a={[x, 0.65, -3.25]}
            b={[x, -3.5, -1.5]}
            width={0.06}
            color="#d7c6a0"
          />
          {[0, 1, 2, 3, 4].map((i) => (
            <Beam
              key={i}
              a={[x, -0.15 - i * 1.06, -3.25 + i * 0.4375]}
              b={[x, 0.65 - i * 1.04, -3.25 + i * 0.4375]}
              width={0.06}
            />
          ))}
          <Beam a={[x, -5.4, -1.5]} b={[x, -4.4, -1.5]} width={0.18} />
        </group>
      ))}
      {Array.from({ length: 18 }, (_, i) => (
        <Part
          key={`step${i}`}
          at={[0, -0.12 - i * 0.24, -3.25 + i * 0.1]}
          size={[1.75, 0.1, 0.15]}
          color="#d3be98"
        />
      ))}
      {[-2.2, 2.2].map((x) => (
        <group key={x}>
          <Part at={[x, -3.5, 1.2]} size={[0.07, 1.1, 0.07]} color="#526e69" />
          <Part
            at={[x, -2.96, 1.2]}
            size={[0.18, 0.25, 0.18]}
            color="#e4c68d"
            glow={night}
          />
          <Part
            at={[x, -2.81, 1.2]}
            size={[0.25, 0.06, 0.25]}
            color="#526e69"
          />
        </group>
      ))}
      {!cargo && (
        <>
          <Part
            at={[-0.55, -3.95, -0.3]}
            size={[0.48, 0.12, 1.3]}
            color="#6f9589"
          />
          <Part
            at={[-0.77, -3.7, -0.3]}
            size={[0.06, 0.5, 1.3]}
            color="#6f9589"
          />
          <Beam a={[-0.55, -4.25, -0.8]} b={[-0.55, -3.95, -0.8]} />
          <Beam a={[-0.55, -4.25, 0.2]} b={[-0.55, -3.95, 0.2]} />
        </>
      )}
    </group>
  );
}
function CargoCrane({
  fleet,
}: {
  fleet: React.RefObject<ReturnType<typeof initialFleet>>;
}) {
  const jib = useRef<Group>(null),
    load = useRef<Group>(null),
    rope = useRef<Group>(null);
  useFrame(() => {
    const state = fleet.current[0];
    const active = state.phase === 'docked';
    const p = cargoTransfer(active ? state.time : UNLOAD_SECONDS);
    if (jib.current) jib.current.rotation.y = -p.angle;
    if (load.current) {
      load.current.visible = active || state.deliveries > 0;
      load.current.position.set(p.x, p.y, p.z);
    }
    if (rope.current) {
      rope.current.position.set(p.x, -2.1, p.z);
      rope.current.scale.y = Math.max(0.05, -2.1 - p.y - 0.28);
    }
  });
  return (
    <group>
      <Part at={[0, -3.35, 1.6]} size={[0.24, 1.8, 0.24]} color="#64796d" />
      <Part at={[0, -4.12, 1.6]} size={[0.55, 0.25, 0.55]} color="#9d906f" />
      <group ref={jib} position={[0, -2.1, 1.6]}>
        <Part at={[0.6, 0, 0]} size={[2.5, 0.14, 0.15]} color="#64796d" />
        <Beam a={[0, 0.5, 0]} b={[1.7, 0, 0]} width={0.045} color="#bca982" />
        <Part at={[-0.55, -0.13, 0]} size={[0.35, 0.3, 0.35]} color="#8e8066" />
      </group>
      <group ref={rope}>
        <Part at={[0, -0.5, 0]} size={[0.018, 1, 0.018]} color="#7e7761" />
      </group>
      <group ref={load}>
        <Crate />
      </group>
    </group>
  );
}

export function HarborFleet({
  paused,
  reduced,
  night,
  traffic,
  visitor,
}: {
  visitor: React.RefObject<SailRide>;
  /** Where every ship is right now, for the visitor's boat to steer around. */
  traffic: React.RefObject<Pose[]>;
  paused: boolean;
  reduced: boolean;
  night: boolean;
}) {
  const router = useRouter();
  const fleet = useRef(initialFleet());
  const ships = useRef<(Group | null)[]>([]);
  const wakes = useRef<(Group | null)[]>([]);
  /** How briskly each ship is moving, easing to nothing when it gives way. */
  const pace = useRef(VESSELS.map(() => 1));
  const elapsed = useRef(0);
  const [selected, setSelected] = useState<string | null>(null);
  const [, refresh] = useState(0);
  const [hovered, setHovered] = useState(false);
  useCursor(hovered && !paused);
  useFrame(({ invalidate }, delta) => {
    if (paused) return;
    const dt = Math.min(delta, 0.05);
    elapsed.current += dt;
    let changed = false;
    fleet.current = fleet.current.map((state, i) => {
      const under = state.phase !== 'docked' && state.phase !== 'anchored';
      const waits =
        under && givesWay(vesselPose(VESSELS[i], state), visitor.current.at);
      pace.current[i] +=
        (Number(!waits) - pace.current[i]) * (1 - Math.exp(-3 * dt));
      const next = advanceVessel(
        VESSELS[i],
        state,
        under ? dt * pace.current[i] : dt,
        !reduced && selected !== state.id,
      );
      if (next.phase !== state.phase || next.deliveries !== state.deliveries)
        changed = true;
      const pose = vesselPose(VESSELS[i], next);
      traffic.current[i] = pose;
      const model = ships.current[i];
      if (model) {
        model.position.set(
          pose.x,
          SEA_LEVEL +
            (reduced || next.phase === 'docked'
              ? 0
              : Math.sin(elapsed.current * 1.5 + i) * 0.018),
          pose.z,
        );
        model.rotation.set(
          0,
          pose.yaw,
          reduced || next.phase === 'docked'
            ? 0
            : Math.sin(elapsed.current * 1.1 + i) * 0.009,
        );
      }
      if (wakes.current[i])
        wakes.current[i]!.visible =
          next.phase !== 'docked' && next.phase !== 'anchored';
      return next;
    });
    if (changed) refresh((value) => value + 1);
    if (
      !reduced ||
      fleet.current.some(
        (s) =>
          s.phase === 'arriving' ||
          s.phase === 'departing' ||
          (s.id === 'parcel' &&
            s.phase === 'docked' &&
            s.time < UNLOAD_SECONDS),
      )
    )
      invalidate();
  });
  function command(index: number, action: 'call' | 'sail' | 'anchor') {
    if (paused) return;
    fleet.current[index] = commandVessel(
      VESSELS[index],
      fleet.current[index],
      action,
      reduced,
    );
    refresh((value) => value + 1);
    playSound('boat');
  }
  function pick(index: number) {
    if (paused) return;
    setSelected((value) =>
      value === VESSELS[index].id ? null : VESSELS[index].id,
    );
    playSound('boat');
  }
  return (
    <group
      onPointerOver={(event) => {
        event.stopPropagation();
        setHovered(true);
      }}
      onPointerOut={() => setHovered(false)}
    >
      {HARBOR_DOCKS.map((dock) => {
        const at = cityPoint(dock.radius, dock.angle);
        const index = VESSELS.findIndex(
          (spec) => vesselDock(spec)?.id === dock.id,
        );
        const state = fleet.current[index];
        return (
          <group
            key={dock.id}
            position={[at.x, 0, at.z]}
            rotation={[0, dock.angle, 0]}
            onClick={(event) => {
              event.stopPropagation();
              if (event.delta > 5 || paused) return;
              setSelected(VESSELS[index].id);
              if (state.phase === 'cruising') command(index, 'call');
            }}
          >
            <Quay cargo={dock.id === 'cargo'} night={night} />
            {dock.id === 'cargo' && <CargoCrane fleet={fleet} />}
            <Html
              center
              position={[0, -3.5, 0.3]}
              zIndexRange={[9, 0]}
              pointerEvents="none"
            >
              <button
                className="fleet-key"
                disabled={paused}
                onClick={() => {
                  setSelected(VESSELS[index].id);
                  if (state.phase === 'cruising') command(index, 'call');
                }}
                aria-label={`${dock.label}: call ship or inspect berth`}
              >
                {dock.label}
              </button>
            </Html>
          </group>
        );
      })}
      {VESSELS.map((spec, i) => {
        const state = fleet.current[i];
        const pose = vesselPose(spec, state);
        const service = !!vesselDock(spec);
        return (
          <group
            key={spec.id}
            ref={(node) => {
              ships.current[i] = node;
            }}
            position={[pose.x, SEA_LEVEL, pose.z]}
            rotation={[0, pose.yaw, 0]}
            onClick={(event) => {
              event.stopPropagation();
              if (event.delta <= 5) pick(i);
            }}
          >
            <BoatModel spec={spec} />
            {spec.kind === 'cargo' && state.phase === 'arriving' && (
              <group position={[0, 0.65, 0]}>
                <Crate />
              </group>
            )}
            <group
              ref={(node) => {
                wakes.current[i] = node;
              }}
              visible={
                !reduced && !['docked', 'anchored'].includes(state.phase)
              }
            >
              {[-1, 1].map((side) => (
                <mesh
                  key={side}
                  position={[side * 0.46, -0.19, -1.5]}
                  rotation={[-Math.PI / 2, 0, side * 0.25]}
                >
                  <planeGeometry args={[0.08, 1.7]} />
                  <meshBasicMaterial
                    color="#d4e9d8"
                    transparent
                    opacity={0.35}
                    depthWrite={false}
                  />
                </mesh>
              ))}
            </group>
            <Html
              center
              position={[0, 2.25, 0]}
              zIndexRange={[12, 0]}
              pointerEvents="none"
            >
              {selected === spec.id ? (
                <fieldset
                  className="fleet-caption"
                  aria-label={`${spec.kind} boat controls`}
                >
                  <div>
                    <strong>
                      {spec.kind === 'ferry'
                        ? 'Elsewhere ferry'
                        : spec.kind === 'cargo'
                          ? 'Cargo boat'
                          : `${spec.id} · ${spec.kind}`}
                    </strong>
                    <button
                      aria-label="Close boat controls"
                      onClick={() => setSelected(null)}
                    >
                      ×
                    </button>
                  </div>
                  {service ? (
                    <>
                      <small>
                        {state.phase === 'docked'
                          ? spec.kind === 'cargo'
                            ? state.time < UNLOAD_SECONDS
                              ? 'Moored · unloading…'
                              : `${state.deliveries} deliveries · ready to sail`
                            : 'Moored · ready to board'
                          : state.phase === 'arriving'
                            ? 'Coming alongside…'
                            : state.phase === 'departing'
                              ? 'Leaving the quay…'
                              : 'At sea'}
                      </small>
                      {spec.kind === 'ferry' && state.phase === 'docked' && (
                        <button
                          disabled={paused}
                          onClick={() => router.push('/elsewhere')}
                        >
                          Board for Elsewhere ↗
                        </button>
                      )}
                      <button
                        disabled={
                          paused ||
                          state.phase === 'arriving' ||
                          state.phase === 'departing' ||
                          (spec.kind === 'cargo' &&
                            state.phase === 'docked' &&
                            state.time < UNLOAD_SECONDS)
                        }
                        onClick={() =>
                          command(i, state.phase === 'docked' ? 'sail' : 'call')
                        }
                      >
                        {state.phase === 'docked' ? 'Cast off' : 'Call to port'}
                      </button>
                    </>
                  ) : (
                    <button
                      disabled={paused}
                      onClick={() => command(i, 'anchor')}
                    >
                      {state.phase === 'anchored' ? 'Set sail' : 'Drop anchor'}
                    </button>
                  )}
                </fieldset>
              ) : (
                <button
                  className="fleet-key"
                  disabled={paused}
                  onClick={() => pick(i)}
                  aria-label={`Inspect ${spec.id} ${spec.kind}`}
                >
                  {spec.kind}
                </button>
              )}
            </Html>
          </group>
        );
      })}
    </group>
  );
}
