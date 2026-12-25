/** Lets any piece of the island ask for sparks and sound without knowing who
 *  draws or plays them. Nothing listens in rooms, and then nothing happens. */
export type IslandEvent = {
  kind:
    | 'windmill'
    | 'pond'
    | 'ignite'
    | 'douse'
    | 'beacon'
    | 'collect'
    | 'wave'
    | 'jump'
    | 'celebrate';
  x: number;
  z: number;
};
const listeners = new Set<(event: IslandEvent) => void>();
export function announce(event: IslandEvent) {
  for (const listener of listeners) listener(event);
}
export function onIslandEvent(listener: (event: IslandEvent) => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
/** What is switched on right now, for the sounds and sparks that keep going. */
export const islandState = { fire: false };
