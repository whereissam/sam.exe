/** The few building blocks every layered sound here is made from. */
export function voices(context: BaseAudioContext, bus: AudioNode) {
  const noise = context.createBuffer(
    1,
    context.sampleRate * 2,
    context.sampleRate,
  );
  const data = noise.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  /** Everything that plays until told to stop. */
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
    to: AudioNode | AudioParam,
  ) => {
    const source = context.createOscillator();
    source.type = type;
    source.frequency.value = frequency;
    if (to instanceof AudioParam) source.connect(to);
    else source.connect(to);
    source.start();
    running.push(source);
    return source;
  };
  /** A puff of filtered noise sweeping from one pitch to another. */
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
    gain.gain.exponentialRampToValueAtTime(
      level,
      start + Math.min(0.012, length / 4),
    );
    gain.gain.exponentialRampToValueAtTime(0.0001, start + length);
    source.connect(filter).connect(gain).connect(bus);
    source.onended = () => gain.disconnect();
    source.start(start, Math.random());
    source.stop(start + length);
  };
  /** A struck or plucked tone gliding from one pitch to another. */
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
  return { running, loopNoise, oscillate, burst, ring };
}
