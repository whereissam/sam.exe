export const districts = [
  {
    id: 'robotics',
    number: '01',
    title: 'Robotics Lab',
    shortTitle: '機器人',
    area: '港灣工坊',
    tag: 'HUMAN × MACHINE',
    color: '#b7f5c4',
    position: [-20, 0, -9] as [number, number, number],
    description:
      'A human moves. A humanoid follows. Exploring robot control through wearable motion capture.',
    technologies: ['Humanoid robotics', 'PICO', 'Noitom', 'Motion capture'],
    note: 'I research humanoid robotics and host robot fights. A person wears PICO equipment or a Noitom mocap suit to control the robot through their own movements. Try the interactive demo below.',
  },
  {
    id: 'frontend',
    number: '02',
    title: 'Project Arcade',
    shortTitle: '作品',
    area: '濱水廣場',
    tag: 'IDEAS → EXPERIENCES',
    color: '#f5bc79',
    position: [-13.5, 0, 0] as [number, number, number],
    description:
      'A collection of things built for the web. Step inside, look closer, and try them for yourself.',
    technologies: ['React', 'TypeScript', 'Three.js', 'WebGL'],
    note: 'Every exhibit connects an idea to a working experience: the problem, the craft, and a way to explore it.',
  },
  {
    id: 'blockchain',
    number: '03',
    title: 'Blockchain Hub',
    shortTitle: '區塊鏈',
    area: '東側平台',
    tag: 'CONNECTED BY DESIGN',
    color: '#d7a0ff',
    position: [5.4, 3.5, -7.9] as [number, number, number],
    description:
      'Step into the trust workshop: little payments get checked, wait their turn, and ride into a record book nobody can secretly edit.',
    technologies: ['DeFi', 'On-chain data', 'AI infrastructure'],
    note: 'An interactive room about money without a bank. Unplug a checker, tip someone to the front, or try to cheat the book.',
  },
  {
    id: 'ai',
    number: '04',
    title: 'AI Observatory',
    shortTitle: 'AI',
    area: '西側平台',
    tag: 'THE NEXT CHAPTER',
    color: '#ff927b',
    position: [-5.95, 3.5, -7.75] as [number, number, number],
    description:
      'Give a little explorer a delivery task. Change its world, and watch it find another way.',
    technologies: ['AI agents', 'Embodied AI', 'Simulation'],
    note: 'Enter the observatory to explore how an agent observes, plans, acts, and adapts when its environment changes.',
  },
  {
    id: 'photography',
    number: '05',
    title: 'The Darkroom',
    shortTitle: '攝影',
    area: '頂層花園',
    tag: 'A DIFFERENT WAY OF SEEING',
    color: '#e8d4a1',
    // Out at the edge, so the car fits between the plinth and the fountain.
    position: [-3.73, 7, -21.84] as [number, number, number],
    description:
      'Looking closer. Staying longer. Collecting the light between destinations.',
    technologies: ['Photography', 'Visual stories', 'Field notes'],
    note: 'A quiet gallery for photographic series. Each frame can carry a place, a date, and the story behind it.',
  },
  {
    id: 'travel',
    number: '06',
    title: 'Elsewhere Station',
    shortTitle: '旅行',
    area: '出發廣場',
    tag: 'HOME IS A MOVING POINT',
    color: '#93dce1',
    position: [0, 0, 6] as [number, number, number],
    description:
      'Pick a city on the departure board, stamp a ticket, and open a suitcase of photographs and travel notes.',
    technologies: ['Slow travel', 'Remote life', 'Travel journals'],
    note: 'An interactive miniature station connecting the existing travel journals and photo atlas. Sample journeys remain clearly marked.',
  },
] as const;
export type District = (typeof districts)[number];

/** The summit is small, so the exhibit up there is too. */
export const exhibitScale = (id: string) => (id === 'photography' ? 0.85 : 1);
/** Radius of the plinth an exhibit stands on, as drawn and as collided with. */
export const exhibitRadius = (id: string) =>
  (id === 'robotics' ? 2.45 : 1.9) * exhibitScale(id);
