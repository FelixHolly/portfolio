import { createImpulseResponse, createNoiseLoop, Random } from "./noise";

/** Per-room sound: low-pass cutoff of the room tone in hertz, and reverb send gain (0 to 1). */
export interface Acoustics {
  toneCutoffHz: number;
  reverb: number;
}

/** The domed entrance hall has the most reverb; the smaller rooms each differ slightly. */
export const ACOUSTICS = {
  entrance: { toneCutoffHz: 240, reverb: 0.5 },
  developer: { toneCutoffHz: 300, reverb: 0.2 },
  works: { toneCutoffHz: 270, reverb: 0.27 },
  "visitors-book": { toneCutoffHz: 330, reverb: 0.18 },
  correspondence: { toneCutoffHz: 315, reverb: 0.22 },
} as const satisfies Record<string, Acoustics>;

/** Master gain, and the limiter ceiling no output sample exceeds (0.5 is about -6 dBFS). */
export const LEVEL = { master: 0.8, ceiling: 0.5 } as const;
/** Time constants for fading in, fading out and changing room acoustics, in seconds. */
const FADE_S = { in: 0.25, out: 0.04, room: 0.45 } as const;
/** Time after the start of a fade-out at which the output is more than 60 dB down. */
export const SILENT_AFTER_S = 0.3;
/** Peak gain of each sound before the master gain. */
const PEAK_GAIN = { tone: 0.06, air: 0.5, step: 0.2, lamp: 0.16, letter: 0.14 } as const;
const REVERB_S = 2.4;
const NOISE_LOOP_S = 4;
/** Sounds start this far after `currentTime`, which runs slightly ahead of the audio output. */
const SCHEDULE_AHEAD_S = 0.02;
const LIMITER_CURVE_POINTS = 2049;

/** A noise burst through one filter whose frequency moves from `fromHz` to `toHz`. */
interface NoiseBurst {
  peak: number;
  attackS?: number;
  decayS: number;
  filter: BiquadFilterType;
  fromHz: number;
  toHz?: number;
  q: number;
}

/** A short sine tone whose pitch falls, which gives a sound its low body. */
interface Thud {
  peak: number;
  decayS: number;
  fromHz: number;
  toHz: number;
}

/** Soft-clipping (tanh) curve: quiet input passes unchanged, loud input stays under the ceiling. */
function createLimiterCurve(): Float32Array<ArrayBuffer> {
  const curve = new Float32Array(LIMITER_CURVE_POINTS);
  for (let index = 0; index < LIMITER_CURVE_POINTS; index++) {
    const input = (index / (LIMITER_CURVE_POINTS - 1)) * 2 - 1;
    curve[index] = LEVEL.ceiling * Math.tanh(input / LEVEL.ceiling);
  }
  return curve;
}

/**
 * Synthesises the gallery's audio on a given context: a continuous room tone plus one-shot
 * effects. Each effect is scheduled once on the audio clock; the class uses no timers.
 */
export class SoundEngine {
  private readonly noise: AudioBuffer;
  private readonly master: GainNode;
  private readonly effects: GainNode;
  private readonly reverbSend: GainNode;
  private readonly toneFilter: BiquadFilterNode;
  private readonly loopSources: AudioScheduledSourceNode[] = [];
  private readonly retainedNodes: AudioNode[] = [];
  /** One-shot sources that have not ended yet, including those scheduled in the future. */
  private readonly scheduledSources = new Set<AudioScheduledSourceNode>();
  private isLeftFoot = false;

  constructor(
    private readonly context: BaseAudioContext,
    private readonly random: Random = Math.random
  ) {
    this.noise = createNoiseLoop(context, NOISE_LOOP_S, random);

    const limiter = this.retain(context.createWaveShaper());
    limiter.curve = createLimiterCurve();
    limiter.connect(context.destination);
    this.master = this.retain(context.createGain());
    this.master.gain.value = 0;
    this.master.connect(limiter);

    const reverb = this.retain(context.createConvolver());
    reverb.buffer = createImpulseResponse(context, REVERB_S, random);
    reverb.connect(this.master);
    this.reverbSend = this.retain(context.createGain());
    this.reverbSend.gain.value = ACOUSTICS.entrance.reverb;
    this.reverbSend.connect(reverb);
    this.effects = this.retain(context.createGain());
    this.effects.connect(this.master);
    this.effects.connect(this.reverbSend);

    this.toneFilter = this.retain(context.createBiquadFilter());
    this.startRoomTone();
  }

  /** Fades the output in or out without clicks. */
  setAudible(audible: boolean): void {
    // setTargetAtTime starts from the current value, so a reversed fade has no jump.
    const target = audible ? LEVEL.master : 0;
    const timeConstant = audible ? FADE_S.in : FADE_S.out;
    this.master.gain.setTargetAtTime(target, this.context.currentTime, timeConstant);
  }

  setAcoustics(acoustics: Acoustics): void {
    const now = this.context.currentTime;
    this.toneFilter.frequency.setTargetAtTime(acoustics.toneCutoffHz, now, FADE_S.room);
    this.reverbSend.gain.setTargetAtTime(acoustics.reverb, now, FADE_S.room);
  }

  /** A footstep on stone: heel, body, then sole, panned to alternating sides and randomised. */
  playStep(): void {
    const start = this.context.currentTime + SCHEDULE_AHEAD_S;
    const peak = PEAK_GAIN.step * (0.7 + 0.5 * this.random());
    const frequencyScale = 0.85 + 0.3 * this.random();
    this.isLeftFoot = !this.isLeftFoot;
    const panner = this.context.createStereoPanner();
    panner.pan.value = (this.isLeftFoot ? -1 : 1) * (0.1 + 0.1 * this.random());
    panner.connect(this.effects);

    this.playNoiseBurst(panner, start, {
      peak,
      decayS: 0.09,
      filter: "lowpass",
      fromHz: 850 * frequencyScale,
      q: 0.7,
    });
    this.playThud(panner, start, {
      peak: peak * 0.3,
      decayS: 0.1,
      fromHz: 150 * frequencyScale,
      toHz: 88,
    });
    const soleStart = start + 0.085 + 0.035 * this.random();
    const sole = this.playNoiseBurst(panner, soleStart, {
      peak: peak * 0.4,
      decayS: 0.05,
      filter: "bandpass",
      fromHz: 1300 * frequencyScale,
      q: 0.8,
    });
    sole.addEventListener("ended", () => panner.disconnect());
  }

  /** One switch click per lamp, `staggerS` seconds apart, the first immediately. */
  playLampSwitches(count: number, staggerS: number): void {
    const firstStart = this.context.currentTime + SCHEDULE_AHEAD_S;
    for (let lamp = 0; lamp < count; lamp++) {
      const start = firstStart + lamp * staggerS + 0.012 * this.random();
      const frequencyScale = 0.9 + 0.2 * this.random();
      this.playNoiseBurst(this.effects, start, {
        peak: PEAK_GAIN.lamp,
        attackS: 0.001,
        decayS: 0.02,
        filter: "bandpass",
        fromHz: 2400 * frequencyScale,
        q: 1.6,
      });
      this.playThud(this.effects, start, {
        peak: PEAK_GAIN.lamp * 0.5,
        decayS: 0.035,
        fromHz: 520 * frequencyScale,
        toHz: 380,
      });
    }
  }

  /** The letter sliding through the letterbox slot after `delayS` seconds, then landing. */
  playLetter(delayS: number): void {
    const start = this.context.currentTime + SCHEDULE_AHEAD_S + delayS;
    const landing = start + 0.5;
    this.playNoiseBurst(this.effects, start, {
      peak: PEAK_GAIN.letter,
      attackS: 0.09,
      decayS: 0.3,
      filter: "bandpass",
      fromHz: 2100,
      toHz: 800,
      q: 0.9,
    });
    this.playNoiseBurst(this.effects, landing, {
      peak: PEAK_GAIN.letter * 0.8,
      decayS: 0.07,
      filter: "lowpass",
      fromHz: 600,
      q: 0.7,
    });
    this.playThud(this.effects, landing, {
      peak: PEAK_GAIN.letter * 0.6,
      decayS: 0.09,
      fromHz: 130,
      toHz: 85,
    });
  }

  /** Stops all scheduled one-shots; a suspended context would otherwise play them late. */
  cancelScheduled(): void {
    for (const source of this.scheduledSources) source.stop();
  }

  dispose(): void {
    this.cancelScheduled();
    for (const source of this.loopSources) source.stop();
    for (const node of this.retainedNodes) node.disconnect();
  }

  /** Low filtered noise, plus a band of "air" noise whose level swells over about ten seconds. */
  private startRoomTone(): void {
    const context = this.context;
    const output = this.retain(context.createGain());
    output.gain.value = PEAK_GAIN.tone;
    const highpass = this.retain(context.createBiquadFilter());
    highpass.type = "highpass";
    highpass.frequency.value = 80;
    highpass.connect(output);
    output.connect(this.master);
    output.connect(this.reverbSend);

    this.toneFilter.type = "lowpass";
    this.toneFilter.frequency.value = ACOUSTICS.entrance.toneCutoffHz;
    this.toneFilter.Q.value = 0.5;
    this.toneFilter.connect(highpass);
    this.startNoiseLoop(1).connect(this.toneFilter);

    const airFilter = this.retain(context.createBiquadFilter());
    airFilter.type = "bandpass";
    airFilter.frequency.value = 520;
    airFilter.Q.value = 0.6;
    const airGain = this.retain(context.createGain());
    airGain.gain.value = PEAK_GAIN.air;
    const modulationDepth = this.retain(context.createGain());
    modulationDepth.gain.value = PEAK_GAIN.air * 0.35;
    const modulator = this.retain(context.createOscillator());
    modulator.frequency.value = 0.09;
    modulator.connect(modulationDepth).connect(airGain.gain);
    modulator.start();
    this.loopSources.push(modulator);
    // A different playback rate keeps the air noise from correlating with the low noise.
    this.startNoiseLoop(0.71).connect(airFilter).connect(airGain).connect(highpass);
  }

  private startNoiseLoop(playbackRate: number): AudioBufferSourceNode {
    const source = this.retain(this.context.createBufferSource());
    source.buffer = this.noise;
    source.loop = true;
    source.playbackRate.value = playbackRate;
    source.start();
    this.loopSources.push(source);
    return source;
  }

  private playNoiseBurst(
    output: AudioNode,
    start: number,
    burst: NoiseBurst
  ): AudioScheduledSourceNode {
    const { peak, decayS, attackS = 0.004 } = burst;
    const end = start + attackS + decayS;
    const source = this.context.createBufferSource();
    source.buffer = this.noise;
    const filter = this.context.createBiquadFilter();
    filter.type = burst.filter;
    filter.Q.value = burst.q;
    filter.frequency.setValueAtTime(burst.fromHz, start);
    if (burst.toHz !== undefined) filter.frequency.exponentialRampToValueAtTime(burst.toHz, end);
    source
      .connect(filter)
      .connect(this.createEnvelope(start, attackS, peak, end))
      .connect(output);
    // A random offset into the noise loop makes each burst sound different.
    source.start(start, this.random() * (NOISE_LOOP_S - 1), end - start);
    return this.trackScheduled(source);
  }

  private playThud(output: AudioNode, start: number, thud: Thud): void {
    const attackS = 0.005;
    const end = start + attackS + thud.decayS;
    const oscillator = this.context.createOscillator();
    oscillator.frequency.setValueAtTime(thud.fromHz, start);
    oscillator.frequency.exponentialRampToValueAtTime(thud.toHz, end);
    oscillator.connect(this.createEnvelope(start, attackS, thud.peak, end)).connect(output);
    oscillator.start(start);
    oscillator.stop(end);
    this.trackScheduled(oscillator);
  }

  /** Linear attack to `peak`, then exponential decay to peak / 1000 (-60 dB) at `end`. */
  private createEnvelope(start: number, attackS: number, peak: number, end: number): GainNode {
    const envelope = this.context.createGain();
    envelope.gain.value = 0;
    envelope.gain.setValueAtTime(0, start);
    envelope.gain.linearRampToValueAtTime(peak, start + attackS);
    envelope.gain.exponentialRampToValueAtTime(peak / 1000, end);
    return envelope;
  }

  private trackScheduled(source: AudioScheduledSourceNode): AudioScheduledSourceNode {
    this.scheduledSources.add(source);
    source.addEventListener("ended", () => this.scheduledSources.delete(source));
    return source;
  }

  /** Keeps a node of the permanent graph so `dispose` can disconnect it. */
  private retain<T extends AudioNode>(node: T): T {
    this.retainedNodes.push(node);
    return node;
  }
}
