/** A fixed pool of flying bits: droplets, foam, planks and confetti. Pure state,
 *  drawn as one instanced mesh however much is in the air. */
export type Bit = {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  size: number;
  life: number;
  span: number;
  color: number;
  /** Planks tumble, float and are long; everything else is a round drop. */
  plank: boolean;
  spin: number;
  /** Share of gravity: 1 falls, 0 hangs, below 0 rises. */
  fall?: number;
  /** Where it comes to rest, when that is not the sea. */
  floor?: number;
};
export const POOL = 720;
export const createSpray = () => ({
  next: 0,
  bits: Array.from(
    { length: POOL },
    (): Bit => ({
      x: 0,
      y: 0,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      size: 0,
      life: 0,
      span: 1,
      color: 0,
      plank: false,
      spin: 0,
    }),
  ),
});
export type Spray = ReturnType<typeof createSpray>;

/** Takes the oldest slot, so a big splash recycles old mist instead of growing. */
export function throwBit(spray: Spray, bit: Omit<Bit, 'span'>) {
  Object.assign(spray.bits[spray.next], { fall: 1, floor: undefined }, bit, {
    span: bit.life,
  });
  spray.next = (spray.next + 1) % POOL;
}

export function splash(
  spray: Spray,
  at: { x: number; y: number; z: number },
  count: number,
  force: number,
  drift: { x: number; z: number } = { x: 0, z: 0 },
  random = Math.random,
) {
  for (let i = 0; i < count * 1.7; i++) {
    const angle = random() * Math.PI * 2;
    const out = (0.4 + random()) * force;
    throwBit(spray, {
      x: at.x + Math.sin(angle) * 0.5,
      y: at.y,
      z: at.z + Math.cos(angle) * 0.5,
      vx: Math.sin(angle) * out + drift.x,
      vy: (0.8 + random() * 1.3) * force,
      vz: Math.cos(angle) * out + drift.z,
      size: 0.025 + random() ** 2 * 0.085,
      life: 0.6 + random() * 0.7,
      color: random() < 0.7 ? 0xffffff : 0xb5eef0,
      plank: false,
      spin: 0,
    });
  }
}

export function stepSpray(spray: Spray, sea: number, dt: number) {
  for (const bit of spray.bits) {
    if (bit.life <= 0) continue;
    bit.life -= dt;
    bit.vy -= 9.5 * (bit.fall ?? 1) * dt;
    bit.x += bit.vx * dt;
    bit.y += bit.vy * dt;
    bit.z += bit.vz * dt;
    const floor = bit.floor ?? sea;
    if (bit.y > floor) continue;
    bit.y = floor;
    if (bit.plank) {
      const drag = Math.exp(-3 * dt);
      bit.vx *= drag;
      bit.vz *= drag;
      bit.spin *= drag;
      bit.vy = 0;
    } else bit.life = 0;
  }
}
