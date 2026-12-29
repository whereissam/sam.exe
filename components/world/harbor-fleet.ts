import { cityPoint } from './city-layout';
export const SEA_LEVEL = -4.72;
export const HARBOR_DOCKS = [
  { id: 'cargo', angle: -0.68, radius: 30.2, label: 'Cargo quay' },
  { id: 'ferry', angle: 0.68, radius: 30.2, label: 'Elsewhere ferry' },
] as const;
export type DockId = (typeof HARBOR_DOCKS)[number]['id'];
export type VesselKind = 'cargo' | 'ferry' | 'sail' | 'fishing' | 'tug';
export type VesselPhase =
  | 'cruising'
  | 'arriving'
  | 'docked'
  | 'departing'
  | 'anchored';
export const VESSELS = [
  {
    id: 'parcel',
    kind: 'cargo',
    color: '#a96f50',
    radius: 35.2,
    angle: -0.68,
    speed: 0.055,
    dock: 'cargo',
  },
  {
    id: 'elsewhere',
    kind: 'ferry',
    color: '#638e86',
    radius: 36.5,
    angle: 0.68,
    speed: -0.06,
    dock: 'ferry',
  },
  {
    id: 'saffron',
    kind: 'sail',
    color: '#d9bd72',
    radius: 39,
    angle: -0.95,
    speed: 0.035,
  },
  {
    id: 'coral',
    kind: 'sail',
    color: '#c5806c',
    radius: 41,
    angle: 1.15,
    speed: -0.028,
  },
  {
    id: 'fisher',
    kind: 'fishing',
    color: '#728eaa',
    radius: 38,
    angle: 2.8,
    speed: 0.04,
  },
  {
    id: 'tug',
    kind: 'tug',
    color: '#b48752',
    radius: 39.5,
    angle: -2.2,
    speed: -0.045,
  },
  {
    id: 'pearl',
    kind: 'sail',
    color: '#e2dbc2',
    radius: 43,
    angle: 0.05,
    speed: 0.025,
  },
] as const;
export type VesselSpec = (typeof VESSELS)[number];
// Hull envelope includes rails and fenders; shared by clearance tests.
export const HULL_HALF_WIDTH = 0.82;
export const HULL_HALF_LENGTH = 2.1;
export const BERTH_RADIUS = 33.5;
const APPROACH = 0.65;
const TAU = Math.PI * 2;
export type Pose = { x: number; z: number; yaw: number };
export type VesselState = {
  id: string;
  phase: VesselPhase;
  angle: number;
  time: number;
  progress: number;
  start: Pose;
  deliveries: number;
  destination: number;
  velocity: number;
};
export function vesselDock(spec: VesselSpec) {
  return 'dock' in spec
    ? HARBOR_DOCKS.find((dock) => dock.id === spec.dock)
    : undefined;
}
export function berthPose(spec: VesselSpec): Pose {
  const dock = vesselDock(spec)!;
  return {
    ...cityPoint(BERTH_RADIUS, dock.angle),
    yaw: dock.angle + (Math.sign(spec.speed) * Math.PI) / 2,
  };
}
export function sailingPose(spec: VesselSpec, angle: number): Pose {
  return {
    ...cityPoint(spec.radius, angle),
    yaw: angle + (Math.sign(spec.speed) * Math.PI) / 2,
  };
}
function lane(spec: VesselSpec, state: VesselState) {
  const direction = Math.sign(spec.speed);
  const distance =
    state.phase === 'arriving'
      ? (state.destination - state.angle) * direction
      : (state.angle - state.destination) * direction;
  const u = Math.max(0, Math.min(1, distance / APPROACH));
  const smooth = u * u * u * (10 + u * (-15 + 6 * u));
  const radius = BERTH_RADIUS + (spec.radius - BERTH_RADIUS) * smooth;
  const derivative =
    (((spec.radius - BERTH_RADIUS) * 30 * u * u * (1 - u) * (1 - u)) /
      APPROACH) *
    direction *
    (state.phase === 'arriving' ? -1 : 1);
  return { radius, derivative };
}
export function vesselPose(spec: VesselSpec, state: VesselState): Pose {
  if (state.phase === 'docked') return berthPose(spec);
  if (state.phase === 'cruising' || state.phase === 'anchored')
    return sailingPose(spec, state.angle);
  const { radius, derivative } = lane(spec, state);
  const a = state.angle;
  const direction = Math.sign(spec.speed);
  // The bow follows the exact tangent of the lane, including its inward bend.
  return {
    ...cityPoint(radius, a),
    yaw: Math.atan2(
      direction * (derivative * Math.sin(a) + radius * Math.cos(a)),
      direction * (derivative * Math.cos(a) - radius * Math.sin(a)),
    ),
  };
}
export function initialFleet(): VesselState[] {
  return VESSELS.map((spec) => ({
    id: spec.id,
    phase: vesselDock(spec) ? 'docked' : 'cruising',
    angle: spec.angle,
    time: 0,
    progress: 0,
    start: sailingPose(spec, spec.angle),
    deliveries: 0,
    destination: spec.angle,
    velocity: vesselDock(spec) ? 0 : Math.abs(spec.speed) * spec.radius,
  }));
}
/** True while the visitor's boat lies in a ship's way: working boats give way
 *  rather than shoving it along or pinning it against a quay. */
export function givesWay(ship: Pose, boat: { x: number; z: number }) {
  const dx = boat.x - ship.x;
  const dz = boat.z - ship.z;
  const ahead = dx * Math.sin(ship.yaw) + dz * Math.cos(ship.yaw);
  const aside = dx * Math.cos(ship.yaw) - dz * Math.sin(ship.yaw);
  return ahead > 0.6 && ahead < 5 && Math.abs(aside) < 2.2;
}
export const UNLOAD_SECONDS = 12;
export function commandVessel(
  spec: VesselSpec,
  state: VesselState,
  command: 'call' | 'sail' | 'anchor',
  _reduced = false,
): VesselState {
  const dock = vesselDock(spec);
  if (command === 'anchor' && !dock)
    return {
      ...state,
      phase: state.phase === 'anchored' ? 'cruising' : 'anchored',
    };
  if (!dock || state.phase === 'arriving' || state.phase === 'departing')
    return state;
  if (command === 'call' && state.phase === 'cruising') {
    const direction = Math.sign(spec.speed);
    let distance =
      ((((dock.angle - state.angle) * direction) % TAU) + TAU) % TAU;
    // Never reverse or cut across land. Too late to turn in? Make another circuit.
    if (distance < APPROACH) distance += TAU;
    return {
      ...state,
      phase: 'arriving',
      destination: state.angle + direction * distance,
      time: 0,
    };
  }
  if (
    command === 'sail' &&
    state.phase === 'docked' &&
    (spec.kind !== 'cargo' || state.time >= UNLOAD_SECONDS)
  ) {
    return {
      ...state,
      phase: 'departing',
      angle: dock.angle,
      destination: dock.angle,
      velocity: 0,
      time: 0,
    };
  }
  return state;
}
export function advanceVessel(
  spec: VesselSpec,
  state: VesselState,
  dt: number,
  idle = true,
): VesselState {
  if (state.phase === 'anchored') return state;
  const time = state.time + dt;
  if (state.phase === 'docked') {
    const next = {
      ...state,
      time,
      deliveries:
        state.deliveries +
        (spec.kind === 'cargo' &&
        state.time < UNLOAD_SECONDS &&
        time >= UNLOAD_SECONDS
          ? 1
          : 0),
    };
    return idle && time > 22 ? commandVessel(spec, next, 'sail') : next;
  }
  if (state.phase === 'cruising') {
    if (!idle) return state;
    const next = { ...state, time, angle: state.angle + spec.speed * dt };
    return vesselDock(spec) && time > 35
      ? commandVessel(spec, next, 'call')
      : next;
  }
  const direction = Math.sign(spec.speed);
  const { radius, derivative } = lane(spec, state);
  const remaining = Math.max(0, (state.destination - state.angle) * direction);
  const cruise = Math.abs(spec.speed) * spec.radius;
  const target =
    state.phase === 'arriving'
      ? Math.min(cruise, Math.sqrt(0.8 * remaining * BERTH_RADIUS))
      : cruise;
  const velocity = Math.min(target, state.velocity + dt * 0.35);
  const step = (velocity * dt) / Math.hypot(radius, derivative);
  if (state.phase === 'arriving' && remaining <= Math.max(step, 0.00005)) {
    return {
      ...state,
      phase: 'docked',
      angle: state.destination,
      time: 0,
      velocity: 0,
    };
  }
  const angle = state.angle + direction * step;
  if (
    state.phase === 'departing' &&
    (angle - state.destination) * direction >= APPROACH
  ) {
    return { ...state, phase: 'cruising', angle, time: 0, velocity };
  }
  return { ...state, time, angle, velocity };
}
// Crane travels vertically, slews on its jib, then lowers onto the quay.
// The load stays attached to the hook throughout; it is never teleported.
export function cargoTransfer(time: number) {
  const t = Math.max(0, Math.min(UNLOAD_SECONDS, time));
  const smooth = (v: number) => {
    const u = Math.max(0, Math.min(1, v));
    return u * u * (3 - 2 * u);
  };
  const swing = smooth((t - 4) / 4);
  const angle = (Math.PI / 2) * (1 - swing);
  const radius = 1.7;
  const height =
    -4.07 + 1.45 * smooth((t - 1) / 3) - 1.34 * smooth((t - 8) / 3);
  return {
    x: radius * Math.cos(angle),
    y: height,
    z: 1.6 + radius * Math.sin(angle),
    angle,
  };
}
