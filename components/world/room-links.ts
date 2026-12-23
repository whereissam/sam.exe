export const linkedRooms = [
  { id: 'ai', label: 'AI OBSERVATORY', href: '/ai', color: '#aabda7' },
  {
    id: 'elsewhere',
    label: 'ELSEWHERE STATION',
    href: '/elsewhere',
    color: '#8ca89b',
  },
  {
    id: 'blockchain',
    label: 'TRUST WORKSHOP',
    href: '/blockchain',
    color: '#88758d',
  },
  { id: 'room', label: 'SAM’S ROOM', href: '/room', color: '#739b8a' },
  { id: 'robot-lab', label: 'ROBOT LAB', href: '/robot-lab', color: '#b97953' },
  {
    id: 'atlas',
    label: 'MEMORY ATLAS',
    href: '/atlas/world',
    color: '#829dab',
  },
] as const;
export type LinkedRoom = (typeof linkedRooms)[number]['id'];
export function otherRooms(current: LinkedRoom) {
  return linkedRooms.filter((room) => room.id !== current);
}
export function roomForPath(pathname: string) {
  const segment = pathname.split('/')[1];
  return linkedRooms.find((room) => room.id === segment);
}

/** Explicit parents work even when a visitor opens a deep link directly. */
export function roomParent(pathname: string) {
  const parts = pathname.split('/').filter(Boolean);
  if (parts[0] === 'robot-lab' && parts.length > 1)
    return { href: '/robot-lab', label: 'Robot lab' };
  if (parts[0] === 'atlas' && parts.length > 2)
    return { href: `/atlas/${parts[1]}`, label: 'Country album' };
  if (parts[0] === 'atlas' && parts.length === 2 && parts[1] !== 'world')
    return { href: '/atlas', label: 'All countries' };
  return { href: '/', label: 'Island' };
}

/** Connections follow the work and the memories, rather than array order. */
export const roomConnections: Record<
  LinkedRoom,
  { to: LinkedRoom; via: string; action: string }[]
> = {
  ai: [
    { to: 'robot-lab', via: 'Transfer dock', action: 'Give the agent a body' },
    {
      to: 'blockchain',
      via: 'Network terminal',
      action: 'See how machines agree',
    },
    { to: 'room', via: 'Workbench', action: 'Return to the ideas behind it' },
  ],
  'robot-lab': [
    {
      to: 'ai',
      via: 'Training console',
      action: 'Go back to the robot’s brain',
    },
    { to: 'room', via: 'Studio door', action: 'Back to the workbench' },
  ],
  blockchain: [
    {
      to: 'ai',
      via: 'Network terminal',
      action: 'From shared records to decisions',
    },
    { to: 'room', via: 'Keepsake', action: 'Find where the story started' },
  ],
  room: [
    { to: 'ai', via: 'AI core', action: 'Step inside the experiment' },
    {
      to: 'robot-lab',
      via: 'Studio door',
      action: 'Take the prototype to the lab',
    },
    {
      to: 'blockchain',
      via: 'Blockchain relic',
      action: 'Revisit the trust workshop',
    },
    {
      to: 'elsewhere',
      via: 'Packed suitcase',
      action: 'Leave for somewhere new',
    },
    { to: 'atlas', via: 'Globe', action: 'Walk through the memories' },
  ],
  elsewhere: [
    { to: 'atlas', via: 'Contact sheets', action: 'Step into the photographs' },
    {
      to: 'room',
      via: 'Homebound luggage',
      action: 'Go home after the journey',
    },
  ],
  atlas: [
    {
      to: 'elsewhere',
      via: 'Miniature railway',
      action: 'Turn a memory into a journey',
    },
    { to: 'room', via: 'Little house', action: 'Bring the memories home' },
  ],
};
export function connectedRooms(current: LinkedRoom) {
  return roomConnections[current].map((connection) => ({
    ...connection,
    destination: linkedRooms.find((room) => room.id === connection.to)!,
  }));
}
