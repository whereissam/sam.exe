import { soundOutput } from './sound';
import { voices } from './voices';

export type Surface = 'stone' | 'grass' | 'wood';
export type Listener = {
  /** Distances from the visitor to the sea wall, the fountain and the fire. */
  shore: number;
  fountain: number;
  fire: number;
  /** 0 on open paving, 1 under the trees. */
  green: number;
  night: number;
  lit: boolean;
};

/** Where the visitor stands decides what the island sounds like. */
export function islandMix(at: Listener) {
  const near = (distance: number, reach: number) =>
    Math.exp(-Math.max(0, distance) / reach);
  return {
    surf: 0.05 + near(at.shore, 7) * 0.17,
    fountain: near(at.fountain, 4.5) * 0.24,
    leaves: 0.012 + at.green * 0.05,
    crickets: at.night * (0.014 + at.green * 0.026),
    fire: at.lit ? near(at.fire, 3) * 0.3 : 0,
    /** Chirps a second. */
    birds: (1 - at.night) * (0.12 + at.green * 0.3),
  };
}

export type IslandHit = 'pin' | 'bowl' | 'ball' | 'pot';

export function buildIsland(context: BaseAudioContext, output: AudioNode) {
  const bus = context.createGain();
  bus.gain.value = 0;
  bus.gain.setTargetAtTime(2.4, context.currentTime, 0.6);
  const limiter = context.createDynamicsCompressor();
  bus.connect(limiter).connect(output);
  const { running, loopNoise, oscillate, burst, ring } = voices(context, bus);

  const surf = loopNoise('lowpass', 480, 0.3);
  const fountain = loopNoise('bandpass', 2100, 0.5);
  const leaves = loopNoise('highpass', 3200, 0.2);
  const fire = loopNoise('lowpass', 260, 0.8);
  // Waves come and go, and gusts pass through the leaves at another pace.
  const waves = context.createGain();
  waves.gain.value = 0.045;
  waves.connect(surf.gain.gain);
  oscillate('sine', 0.11, waves);
  const gusts = context.createGain();
  gusts.gain.value = 0.01;
  gusts.connect(leaves.gain.gain);
  oscillate('sine', 0.21, gusts);
  // Crickets: one high tone switched on and off fast, in slow phrases.
  const crickets = context.createGain();
  crickets.gain.value = 0;
  const trill = context.createGain();
  trill.gain.value = 0.5;
  trill.connect(crickets).connect(bus);
  const flutter = context.createGain();
  flutter.gain.value = 0.5;
  flutter.connect(trill.gain);
  oscillate('sine', 4300, trill);
  oscillate('square', 17, flutter);

  let foot = 0;
  return {
    update(at: Listener, dt: number, random = Math.random) {
      const mix = islandMix(at);
      const now = context.currentTime;
      surf.gain.gain.setTargetAtTime(mix.surf, now, 0.3);
      fountain.gain.gain.setTargetAtTime(mix.fountain, now, 0.3);
      leaves.gain.gain.setTargetAtTime(mix.leaves, now, 0.3);
      fire.gain.gain.setTargetAtTime(mix.fire * 0.7, now, 0.3);
      crickets.gain.setTargetAtTime(mix.crickets, now, 0.5);
      if (random() < mix.birds * dt) {
        const note = 2300 + random() * 1500;
        const calls = 2 + Math.floor(random() * 4);
        for (let i = 0; i < calls; i++)
          ring(
            'sine',
            note * (1 + random() * 0.2),
            note * (0.75 + random() * 0.5),
            0.03 + random() * 0.035,
            0.09,
            i * 0.11,
          );
      }
      if (random() < mix.fire * 36 * dt)
        burst(
          'bandpass',
          1500 + random() * 2500,
          900,
          0.5 * mix.fire + 0.05,
          0.03,
        );
    },
    step(surface: Surface) {
      // Heel then toe, and never twice the same.
      foot = 1 - foot;
      const vary = (0.9 + Math.random() * 0.2) * (foot ? 1 : 0.92);
      if (surface === 'grass') {
        burst('bandpass', 2600 * vary, 1500, 0.16, 0.1);
        burst('bandpass', 3400 * vary, 1900, 0.09, 0.08, 0.05);
      } else if (surface === 'wood') {
        ring('sine', 190 * vary, 110, 0.32, 0.09);
        burst('bandpass', 900 * vary, 420, 0.2, 0.05);
      } else {
        burst('lowpass', 1500 * vary, 380, 0.24, 0.05);
        burst('highpass', 3600 * vary, 2800, 0.05, 0.035, 0.035);
      }
    },
    hit(kind: IslandHit, force: number) {
      const f = Math.max(0.12, Math.min(1, force));
      const vary = 0.9 + Math.random() * 0.2;
      if (kind === 'pin') {
        ring('triangle', 880 * vary, 700, 0.42 * f, 0.13);
        ring('sine', 1490 * vary, 1300, 0.2 * f, 0.07);
        burst('bandpass', 2200, 900, 0.35 * f, 0.05);
      } else if (kind === 'bowl') {
        ring('sine', 120 * vary, 62, 0.7 * f, 0.24);
        burst('lowpass', 700, 160, 0.4 * f, 0.18);
      } else if (kind === 'ball') {
        ring('sine', 300 * vary, 170, 0.55 * f, 0.18);
        burst('lowpass', 1100, 400, 0.18 * f, 0.05);
      } else {
        ring('triangle', 620 * vary, 540, 0.36 * f, 0.2);
        burst('bandpass', 1700, 1100, 0.3 * f, 0.07);
        burst('highpass', 3000, 2000, 0.12 * f, 0.22, 0.05);
      }
    },
    splash(force: number) {
      burst('lowpass', 3400, 420, 0.6 * force, 0.4);
      for (let i = 0; i < 4; i++)
        ring(
          'sine',
          700 + Math.random() * 900,
          1500,
          0.12 * force,
          0.07,
          0.08 + i * 0.07,
        );
    },
    /** A note for each place, so walking the island plays a small tune. */
    arrive(step: number) {
      const note = 330 * 2 ** ([0, 2, 4, 7, 9, 12][step % 6] / 12);
      ring('sine', note, note * 0.999, 0.2, 0.9);
      ring('sine', note * 2, note * 1.998, 0.1, 1.2, 0.09);
      ring('sine', note * 3, note * 2.997, 0.05, 1.3, 0.17);
    },
    pop() {
      ring('sine', 420, 880, 0.2, 0.09);
    },
    whoosh(level: number) {
      burst('bandpass', 320, 1500, 0.5 * level, 0.9);
    },
    ignite() {
      burst('lowpass', 300, 1900, 0.8, 0.5);
    },
    sizzle() {
      burst('highpass', 5200, 2600, 0.3, 0.9);
    },
    launch() {
      ring('sine', 480, 1500, 0.09, 0.8);
      burst('bandpass', 900, 2600, 0.14, 0.7);
    },
    boom() {
      ring('sine', 105, 34, 1, 0.7);
      burst('lowpass', 1500, 130, 0.9, 0.6);
      for (let i = 0; i < 9; i++)
        burst('highpass', 4200, 3000, 0.1, 0.03, 0.25 + Math.random() * 0.7);
    },
    fanfare() {
      [523, 659, 784, 1047, 1319].forEach((note, i) => {
        ring('triangle', note, note * 0.999, 0.3, 0.35, i * 0.08);
        ring('sine', note / 2, note / 2.002, 0.2, 0.4, i * 0.08);
      });
    },
    stop() {
      const now = context.currentTime;
      bus.gain.cancelScheduledValues(now);
      bus.gain.setTargetAtTime(0, now, 0.15);
      for (const source of running) source.stop(now + 1);
      running[0].onended = () => limiter.disconnect();
    },
  };
}
export type IslandSound = ReturnType<typeof buildIsland>;
export function openIsland(): IslandSound | null {
  const output = soundOutput();
  return output && buildIsland(output.context, output.master);
}
