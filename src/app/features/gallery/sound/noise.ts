export type Random = () => number;

/** Seconds over which the end of the looped noise is blended into its start, so the loop has no seam. */
const SEAM = 0.25;

/** Noise that falls off by about 3 dB an octave: softer on the ear than white noise at the same level. */
function pink(length: number, random: Random): Float32Array {
  const samples = new Float32Array(length);
  let [slow, middle, fast] = [0, 0, 0];
  let sum = 0;
  for (let index = 0; index < length; index++) {
    const white = random() * 2 - 1;
    slow = 0.99765 * slow + white * 0.099046;
    middle = 0.963 * middle + white * 0.2965164;
    fast = 0.57 * fast + white * 1.0526913;
    samples[index] = (slow + middle + fast + white * 0.1848) * 0.2;
    sum += samples[index];
  }
  const mean = sum / length;
  for (let index = 0; index < length; index++) samples[index] -= mean;
  return samples;
}

/** A stretch of soft noise that can be looped without a seam, for the room's tone and for every struck sound. */
export function noiseLoop(context: BaseAudioContext, seconds: number, random: Random): AudioBuffer {
  const length = Math.round(seconds * context.sampleRate);
  const seam = Math.round(SEAM * context.sampleRate);
  const raw = pink(length + seam, random);
  const buffer = context.createBuffer(1, length, context.sampleRate);
  const samples = buffer.getChannelData(0);
  samples.set(raw.subarray(0, length));
  // Equal power: the two stretches blended are unrelated, so their powers add, not their levels
  for (let index = 0; index < seam; index++) {
    const share = index / seam;
    samples[index] = raw[index] * Math.sqrt(share) + raw[length + index] * Math.sqrt(1 - share);
  }
  return buffer;
}

/** A hall's echo without a recording of one: two unrelated channels of noise dying away, the high end first. */
export function impulseResponse(context: BaseAudioContext, seconds: number, random: Random): AudioBuffer {
  const length = Math.round(seconds * context.sampleRate);
  const buffer = context.createBuffer(2, length, context.sampleRate);
  // Down by 60 dB at the end, which is how a room's reverberation time is counted
  const fall = Math.exp(-Math.log(1000) / length);
  for (let channel = 0; channel < 2; channel++) {
    const samples = buffer.getChannelData(channel);
    let held = 0;
    let level = 1;
    let sum = 0;
    for (let index = 0; index < length; index++) {
      const dulling = 0.35 + 0.5 * (index / length);
      held = held * dulling + (random() * 2 - 1) * (1 - dulling);
      samples[index] = held * level;
      level *= fall;
      sum += samples[index];
    }
    const mean = sum / length;
    for (let index = 0; index < length; index++) samples[index] -= mean;
  }
  return buffer;
}
