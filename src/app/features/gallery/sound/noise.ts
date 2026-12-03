export type Random = () => number;

/** Length of the crossfade that joins the end of the noise loop to its start. */
const LOOP_CROSSFADE_S = 0.25;

function removeMean(samples: Float32Array): void {
  let sum = 0;
  for (const sample of samples) sum += sample;
  const mean = sum / samples.length;
  for (let index = 0; index < samples.length; index++) samples[index] -= mean;
}

/** Pink noise (about -3 dB per octave), which sounds softer than white noise at the same level. */
function pinkNoise(length: number, random: Random): Float32Array {
  // Paul Kellet's economy filter: three one-pole low-passes summed with the white input.
  const samples = new Float32Array(length);
  let [slow, middle, fast] = [0, 0, 0];
  for (let index = 0; index < length; index++) {
    const white = random() * 2 - 1;
    slow = 0.99765 * slow + white * 0.099046;
    middle = 0.963 * middle + white * 0.2965164;
    fast = 0.57 * fast + white * 1.0526913;
    samples[index] = (slow + middle + fast + white * 0.1848) * 0.2;
  }
  removeMean(samples);
  return samples;
}

/** Pink noise that loops without a seam; the source of the room tone and of every effect. */
export function createNoiseLoop(
  context: BaseAudioContext,
  seconds: number,
  random: Random
): AudioBuffer {
  const length = Math.round(seconds * context.sampleRate);
  const crossfade = Math.round(LOOP_CROSSFADE_S * context.sampleRate);
  const raw = pinkNoise(length + crossfade, random);
  const buffer = context.createBuffer(1, length, context.sampleRate);
  const samples = buffer.getChannelData(0);
  samples.set(raw.subarray(0, length));
  // Equal-power crossfade: the two segments are uncorrelated, so their powers add, not amplitudes.
  for (let index = 0; index < crossfade; index++) {
    const share = index / crossfade;
    samples[index] = raw[index] * Math.sqrt(share) + raw[length + index] * Math.sqrt(1 - share);
  }
  return buffer;
}

/** Synthetic stereo reverb: decaying noise, low-pass filtered more strongly towards the end. */
export function createImpulseResponse(
  context: BaseAudioContext,
  seconds: number,
  random: Random
): AudioBuffer {
  const length = Math.round(seconds * context.sampleRate);
  const buffer = context.createBuffer(2, length, context.sampleRate);
  // Decays by 60 dB over the buffer, which is how reverberation time (RT60) is defined.
  const decayPerSample = Math.exp(-Math.log(1000) / length);
  for (let channel = 0; channel < 2; channel++) {
    const samples = buffer.getChannelData(channel);
    let filtered = 0;
    let gain = 1;
    for (let index = 0; index < length; index++) {
      const smoothing = 0.35 + 0.5 * (index / length);
      filtered = filtered * smoothing + (random() * 2 - 1) * (1 - smoothing);
      samples[index] = filtered * gain;
      gain *= decayPerSample;
    }
    removeMean(samples);
  }
  return buffer;
}
