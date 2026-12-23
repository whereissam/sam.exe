import { soundOutput } from './sound';

/** The boat's continuous sound, built from layers that each follow one thing the
 *  visitor is doing. Synthesized like everything else here: no downloads. */
export type SeaState = {
  /** -0.3 astern to 1 flat out, about 1.6 on boost. */
  effort: number;
  throttle: number;
  boost: boolean;
  airborne: boolean;
};

/** How the engine and water should sound for what the boat is doing. */
export function seaMix({ effort, throttle, boost, airborne }: SeaState) {
  const way = Math.min(1.6, Math.abs(effort));
  const load = Math.abs(throttle);
  return {
    // The propeller races when it leaves the water.
    pitch: 44 + way * 50 + load * 9 + (boost ? 16 : 0) + (airborne ? 34 : 0),
    engine: 0.2 + load * 0.2 + way * 0.1,
    tone: 240 + way * 620 + load * 260 + (boost ? 700 : 0),
    rush: airborne ? 0.02 : way * 0.42,
    rushTone: 500 + way * 1300,
    wind: Math.max(0, way - 0.5) * 0.22 + (airborne ? 0.2 : 0),
  };
}

function noiseBuffer(context: BaseAudioContext) {
  const buffer = context.createBuffer(
    1,
    context.sampleRate * 2,
    context.sampleRate,
  );
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  return buffer;
}

export type SeaHit = 'wall' | 'barrel' | 'crate' | 'buoy' | 'landing' | 'ramp';

export function buildSea(context: BaseAudioContext, output: AudioNode) {
  const bus = context.createGain();
  bus.gain.value = 0;
  bus.gain.setTargetAtTime(1, context.currentTime, 0.25);
  // Stacked layers peak together on a crash; this keeps them from distorting.
  const limiter = context.createDynamicsCompressor();
  bus.connect(limiter).connect(output);
  const noise = noiseBuffer(context);
  const running: AudioScheduledSourceNode[] = [];

  const loopNoise = (type: BiquadFilterType, frequency: number, q: number) => {
    const source = context.createBufferSource();
    source.buffer = noise;
    source.loop = true;
    const filter = context.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = frequency;
    filter.Q.value = q;
    const gain = context.createGain();
    gain.gain.value = 0;
    source.connect(filter).connect(gain).connect(bus);
    source.start(0, Math.random() * 2);
    running.push(source);
    return { filter, gain };
  };
  const oscillate = (
    type: OscillatorType,
    frequency: number,
    to: AudioNode,
  ) => {
    const source = context.createOscillator();
    source.type = type;
    source.frequency.value = frequency;
    source.connect(to);
    source.start();
    running.push(source);
    return source;
  };

  // Engine: two slightly detuned cylinders and an octave below, all through one
  // muffled exhaust, whose loudness stutters at the firing rate.
  const engine = context.createGain();
  engine.gain.value = 0;
  const exhaust = context.createBiquadFilter();
  exhaust.type = 'lowpass';
  exhaust.frequency.value = 260;
  exhaust.Q.value = 2.5;
  const chug = context.createGain();
  chug.gain.value = 0.7;
  exhaust.connect(chug).connect(engine).connect(bus);
  const cylinders = [
    { ratio: 1, node: oscillate('sawtooth', 44, exhaust) },
    { ratio: 1.012, node: oscillate('sawtooth', 44.5, exhaust) },
    { ratio: 0.5, node: oscillate('square', 22, exhaust) },
  ];
  const stutter = context.createGain();
  stutter.gain.value = 0.3;
  stutter.connect(chug.gain);
  const firing = oscillate('sine', 11, stutter);

  // Water: the swell never stops, the rush along the hull follows the speed.
  const swell = loopNoise('lowpass', 420, 0.4);
  swell.gain.gain.value = 0.16;
  const breathing = context.createGain();
  breathing.gain.value = 0.09;
  breathing.connect(swell.gain.gain);
  oscillate('sine', 0.13, breathing);
  const rush = loopNoise('bandpass', 700, 0.6);
  const wind = loopNoise('highpass', 2600, 0.3);

  const burst = (
    type: BiquadFilterType,
    from: number,
    to: number,
    level: number,
    length: number,
    delay = 0,
  ) => {
    const start = context.currentTime + delay;
    const source = context.createBufferSource();
    source.buffer = noise;
    const filter = context.createBiquadFilter();
    filter.type = type;
    filter.frequency.setValueAtTime(from, start);
    filter.frequency.exponentialRampToValueAtTime(to, start + length);
    const gain = context.createGain();
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(level, start + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + length);
    source.connect(filter).connect(gain).connect(bus);
    source.onended = () => gain.disconnect();
    source.start(start, Math.random());
    source.stop(start + length);
  };
  const ring = (
    type: OscillatorType,
    from: number,
    to: number,
    level: number,
    length: number,
    delay = 0,
  ) => {
    const start = context.currentTime + delay;
    const source = context.createOscillator();
    source.type = type;
    source.frequency.setValueAtTime(from, start);
    source.frequency.exponentialRampToValueAtTime(to, start + length * 0.8);
    const gain = context.createGain();
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(level, start + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + length);
    source.connect(gain).connect(bus);
    source.onended = () => gain.disconnect();
    source.start(start);
    source.stop(start + length);
  };

  return {
    update(state: SeaState) {
      const mix = seaMix(state);
      const now = context.currentTime;
      const ease = (param: AudioParam, value: number, time = 0.09) =>
        param.setTargetAtTime(value, now, time);
      for (const { ratio, node } of cylinders)
        ease(node.frequency, mix.pitch * ratio);
      ease(firing.frequency, mix.pitch / 4);
      ease(engine.gain, mix.engine);
      ease(exhaust.frequency, mix.tone);
      ease(rush.gain.gain, mix.rush, 0.15);
      ease(rush.filter.frequency, mix.rushTone);
      ease(wind.gain.gain, mix.wind, 0.2);
    },
    hit(kind: SeaHit, force: number) {
      const f = Math.max(0.15, Math.min(1, force));
      // A little random pitch, or a row of barrels sounds like a machine gun.
      const vary = 0.88 + Math.random() * 0.24;
      if (kind === 'wall' || kind === 'ramp') {
        ring('sine', 130 * vary, 38, 1.1 * f, 0.4);
        burst('lowpass', 1400, 180, 0.8 * f, 0.28);
      } else if (kind === 'barrel') {
        ring('sine', 210 * vary, 95, 0.8 * f, 0.22);
        ring('triangle', 470 * vary, 330, 0.3 * f, 0.12);
        burst('bandpass', 1100, 420, 0.4 * f, 0.16);
      } else if (kind === 'crate') {
        for (let i = 0; i < 4; i++)
          burst('bandpass', 2400 * vary, 700, 0.9 * f, 0.09, i * 0.035);
        ring('triangle', 260 * vary, 110, 0.6 * f, 0.16);
      } else if (kind === 'buoy') {
        // A bell is a few partials that do not quite agree.
        [1, 2.41, 3.9].forEach((partial, i) =>
          ring(
            'sine',
            620 * partial * vary,
            618 * partial * vary,
            (0.42 * f) / (i + 1),
            1.5 / (i + 1),
          ),
        );
      } else {
        ring('sine', 95, 32, 1.2 * f, 0.5);
      }
      if (kind !== 'ramp')
        burst(
          'lowpass',
          3800,
          380,
          0.75 * f,
          kind === 'landing' ? 1.1 : 0.45,
          0.02,
        );
    },
    /** Each gate rings a step higher, so a lap climbs a scale. */
    gate(step: number) {
      const note = 392 * 2 ** ([0, 2, 4, 7, 9, 12, 14, 16][step % 8] / 12);
      ring('triangle', note, note * 0.999, 0.4, 0.5);
      ring('sine', note * 1.5, note * 1.499, 0.28, 0.6, 0.08);
      ring('sine', note * 2, note * 1.998, 0.2, 0.9, 0.16);
    },
    horn() {
      for (const note of [147, 185, 220])
        ring('sawtooth', note, note * 0.985, 0.22, 0.9);
    },
    gull(level: number) {
      const vary = 0.9 + Math.random() * 0.25;
      for (let i = 0; i < 3; i++)
        ring('triangle', 1500 * vary, 900 * vary, 0.13 * level, 0.2, i * 0.27);
    },
    boost() {
      burst('bandpass', 400, 2600, 0.6, 0.6);
    },
    stop() {
      const now = context.currentTime;
      bus.gain.cancelScheduledValues(now);
      bus.gain.setTargetAtTime(0, now, 0.12);
      for (const source of running) source.stop(now + 0.8);
      running[0].onended = () => limiter.disconnect();
    },
  };
}
export type SeaSound = ReturnType<typeof buildSea>;

/** Starts the layers if sound is on and allowed right now, otherwise null. */
export function openSea(): SeaSound | null {
  const output = soundOutput();
  return output && buildSea(output.context, output.master);
}
