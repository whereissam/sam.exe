export type SummitRide = {
  active: boolean;
  returning: boolean;
  firstPerson: boolean;
  progress: number;
  character: 'sam' | 'companion';
  pose: { x: number; y: number; z: number };
};
export const createSummitRide = (): SummitRide => ({
  active: false,
  returning: false,
  firstPerson: false,
  progress: 0,
  character: 'sam',
  pose: { x: 3.5, y: 7.12, z: -18 },
});
export const SUMMIT_TIP_Y = 7 + 7.2 * 2.6;
export const SUMMIT_DOCK_Y = SUMMIT_TIP_Y + 0.21;
export function summitPose(progress: number) {
  const t = Math.max(0, Math.min(1, progress));
  const smooth = (v: number) => {
    const u = Math.max(0, Math.min(1, v));
    return u * u * (3 - 2 * u);
  };
  // Rise clear of the spire before sliding above it; descend along the same path.
  return {
    x: 3.5 * (1 - smooth((t - 0.78) / 0.22)),
    y: 7.12 + (SUMMIT_DOCK_Y - 7.12) * smooth(t / 0.78),
    z: -18,
  };
}
