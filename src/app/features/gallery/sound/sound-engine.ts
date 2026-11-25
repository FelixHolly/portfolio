import { impulseResponse, noiseLoop, Random } from "./noise";

/** How a room sounds: what its tone keeps of the low end, in hertz, and how much of every sound its walls give back. */
export interface Acoustics {
  bed: number;
  echo: number;
}

/** The domed hall rings longest; the rooms are smaller, hung with pictures, and each a little different. */
export const ACOUSTICS = {
  entrance: { bed: 240, echo: 0.5 },
  developer: { bed: 300, echo: 0.2 },
  works: { bed: 270, echo: 0.27 },
  "visitors-book": { bed: 330, echo: 0.18 },
  correspondence: { bed: 315, echo: 0.22 },
} as const satisfies Record<string, Acoustics>;

/** No sample leaves louder than `ceiling`, 6 dB under full scale; `master` is the level all of it plays at. */
export const LEVEL = { master: 0.8, ceiling: 0.5 } as const;
/** Time constants, in seconds: the whole coming up, going, and a room's sound turning into the next one's. */
export const FADE = { up: 0.25, down: 0.04, room: 0.45 } as const;
/** Seconds after which a fade down has left nothing to hear, more than 60 dB under where it began. */
export const SILENT_AFTER = 0.3;
/** The loudest each sound is struck, before the master level. */
const VOICE = { tone: 0.06, air: 0.5, step: 0.2, lamp: 0.16, paper: 0.14 } as const;
const HALL_SECONDS = 2.4;
const NOISE_SECONDS = 4;
/** Seconds between hearing of a sound and striking it: the audio clock runs a little ahead of what is heard. */
const AHEAD = 0.02;

/** A shape that passes quiet sound unchanged and bends anything louder under the ceiling, however much arrives. */
function ceilingCurve(): Float32Array<ArrayBuffer> {
  const points = 2049;
  const curve = new Float32Array(points);
  for (let index = 0; index < points; index++) {
    const level = (index / (points - 1)) * 2 - 1;
    curve[index] = LEVEL.ceiling * Math.tanh(level / LEVEL.ceiling);
  }
  return curve;
}

/**
 * Everything the gallery sounds like, built on a context it is handed: the room's tone, and the struck sounds laid over it.
 * It keeps no timers; each sound is scheduled once on the audio clock.
 */
export class SoundEngine {
  private readonly noise: AudioBuffer;
  private readonly master: GainNode;
  private readonly voices: GainNode;
  private readonly echo: GainNode;
  private readonly bed: BiquadFilterNode;
  private readonly running: AudioScheduledSourceNode[] = [];
  private readonly nodes: AudioNode[] = [];
  /** Struck sounds not yet over, some still to come. */
  private readonly struck = new Set<AudioScheduledSourceNode>();
  private leftFoot = false;

  constructor(
    private readonly context: BaseAudioContext,
    private readonly random: Random = Math.random,
  ) {
    this.noise = noiseLoop(context, NOISE_SECONDS, random);

    const ceiling = this.keep(context.createWaveShaper());
    ceiling.curve = ceilingCurve();
    ceiling.connect(context.destination);
    this.master = this.keep(context.createGain());
    this.master.gain.value = 0;
    this.master.connect(ceiling);

    const hall = this.keep(context.createConvolver());
    hall.buffer = impulseResponse(context, HALL_SECONDS, random);
    hall.connect(this.master);
    this.echo = this.keep(context.createGain());
    this.echo.gain.value = ACOUSTICS.entrance.echo;
    this.echo.connect(hall);
    this.voices = this.keep(context.createGain());
    this.voices.connect(this.master);
    this.voices.connect(this.echo);

    this.bed = this.keep(context.createBiquadFilter());
    this.tone();
  }

  /** Brings everything up to its level, or down to nothing, without a click. */
  fade(audible: boolean): void {
    // Approached from wherever the level stands: a fade turned round half way has no step in it
    this.master.gain.setTargetAtTime(audible ? LEVEL.master : 0, this.context.currentTime, audible ? FADE.up : FADE.down);
  }

  enter(room: Acoustics): void {
    const now = this.context.currentTime;
    this.bed.frequency.setTargetAtTime(room.bed, now, FADE.room);
    this.echo.gain.setTargetAtTime(room.echo, now, FADE.room);
  }

  /** A shoe on the stone floor: the heel, the weight behind it, then the sole. No two fall quite alike. */
  step(): void {
    const at = this.context.currentTime + AHEAD;
    const weight = VOICE.step * (0.7 + 0.5 * this.random());
    const colour = 0.85 + 0.3 * this.random();
    this.leftFoot = !this.leftFoot;
    const out = this.context.createStereoPanner();
    out.pan.value = (this.leftFoot ? -1 : 1) * (0.1 + 0.1 * this.random());
    out.connect(this.voices);

    this.strike(out, at, { peak: weight, decay: 0.09, filter: "lowpass", from: 850 * colour, Q: 0.7 });
    this.thud(out, at, { peak: weight * 0.3, decay: 0.1, from: 150 * colour, to: 88 });
    const sole = at + 0.085 + 0.035 * this.random();
    const last = this.strike(out, sole, { peak: weight * 0.4, decay: 0.05, filter: "bandpass", from: 1300 * colour, Q: 0.8 });
    last.addEventListener("ended", () => out.disconnect());
  }

  /** A small switch for each lamp, the first at once. */
  lamps(count: number, stagger: number): void {
    const first = this.context.currentTime + AHEAD;
    for (let lamp = 0; lamp < count; lamp++) {
      const at = first + lamp * stagger + 0.012 * this.random();
      const colour = 0.9 + 0.2 * this.random();
      this.strike(this.voices, at, { peak: VOICE.lamp, decay: 0.02, filter: "bandpass", from: 2400 * colour, Q: 1.6, attack: 0.001 });
      this.thud(this.voices, at, { peak: VOICE.lamp * 0.5, decay: 0.035, from: 520 * colour, to: 380 });
    }
  }

  /** The envelope drawn through the slot of the letterbox, `after` seconds from now, and its soft landing inside. */
  post(after: number): void {
    const at = this.context.currentTime + AHEAD + after;
    this.strike(this.voices, at, { peak: VOICE.paper, attack: 0.09, decay: 0.3, filter: "bandpass", from: 2100, to: 800, Q: 0.9 });
    this.strike(this.voices, at + 0.5, { peak: VOICE.paper * 0.8, decay: 0.07, filter: "lowpass", from: 600, Q: 0.7 });
    this.thud(this.voices, at + 0.5, { peak: VOICE.paper * 0.6, decay: 0.09, from: 130, to: 85 });
  }

  /** Drops every struck sound still to come: a clock that stops would hold them back and play them late. */
  silence(): void {
    for (const source of this.struck) source.stop();
  }

  /** Nothing is left holding the context's nodes. */
  dispose(): void {
    this.silence();
    for (const source of this.running) source.stop();
    for (const node of this.nodes) node.disconnect();
  }

  /** The bed: a low murmur, and above it a breath of moving air that comes and goes over some ten seconds. */
  private tone(): void {
    const context = this.context;
    const out = this.keep(context.createGain());
    out.gain.value = VOICE.tone;
    const rumble = this.keep(context.createBiquadFilter());
    rumble.type = "highpass";
    rumble.frequency.value = 80;
    rumble.connect(out);
    out.connect(this.master);
    out.connect(this.echo);

    this.bed.type = "lowpass";
    this.bed.frequency.value = ACOUSTICS.entrance.bed;
    this.bed.Q.value = 0.5;
    this.bed.connect(rumble);
    this.loop(1).connect(this.bed);

    const air = this.keep(context.createBiquadFilter());
    air.type = "bandpass";
    air.frequency.value = 520;
    air.Q.value = 0.6;
    const breath = this.keep(context.createGain());
    breath.gain.value = VOICE.air;
    const sway = this.keep(context.createGain());
    sway.gain.value = VOICE.air * 0.35;
    const slow = this.keep(context.createOscillator());
    slow.frequency.value = 0.09;
    slow.connect(sway).connect(breath.gain);
    slow.start();
    this.running.push(slow);
    // Played slower, the same noise never lines up with itself in the bed
    this.loop(0.71).connect(air).connect(breath).connect(rumble);
  }

  private loop(rate: number): AudioBufferSourceNode {
    const source = this.keep(this.context.createBufferSource());
    source.buffer = this.noise;
    source.loop = true;
    source.playbackRate.value = rate;
    source.start();
    this.running.push(source);
    return source;
  }

  /** A burst of noise through one filter, struck at `at`: up in `attack` seconds, away in `decay`, its colour sliding `from` to `to`. */
  private strike(
    out: AudioNode,
    at: number,
    shape: { peak: number; decay: number; filter: BiquadFilterType; from: number; to?: number; Q: number; attack?: number },
  ): AudioScheduledSourceNode {
    const { peak, decay, attack = 0.004 } = shape;
    const end = at + attack + decay;
    const source = this.context.createBufferSource();
    source.buffer = this.noise;
    const filter = this.context.createBiquadFilter();
    filter.type = shape.filter;
    filter.Q.value = shape.Q;
    filter.frequency.setValueAtTime(shape.from, at);
    if (shape.to) filter.frequency.exponentialRampToValueAtTime(shape.to, end);
    source.connect(filter).connect(this.swell(at, attack, peak, end)).connect(out);
    source.start(at, this.random() * (NOISE_SECONDS - 1), end - at);
    return this.pending(source);
  }

  /** A low note falling `from` one pitch `to` another: the weight in a sound, where the noise is its surface. */
  private thud(out: AudioNode, at: number, shape: { peak: number; decay: number; from: number; to: number }): void {
    const attack = 0.005;
    const end = at + attack + shape.decay;
    const note = this.context.createOscillator();
    note.frequency.setValueAtTime(shape.from, at);
    note.frequency.exponentialRampToValueAtTime(shape.to, end);
    note.connect(this.swell(at, attack, shape.peak, end)).connect(out);
    note.start(at);
    note.stop(end);
    this.pending(note);
  }

  /** A gain that opens from nothing and dies away to a thousandth of its peak, so its source can end there unheard. */
  private swell(at: number, attack: number, peak: number, end: number): GainNode {
    const gain = this.context.createGain();
    gain.gain.value = 0;
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(peak, at + attack);
    gain.gain.exponentialRampToValueAtTime(peak / 1000, end);
    return gain;
  }

  private pending(source: AudioScheduledSourceNode): AudioScheduledSourceNode {
    this.struck.add(source);
    source.addEventListener("ended", () => this.struck.delete(source));
    return source;
  }

  private keep<T extends AudioNode>(node: T): T {
    this.nodes.push(node);
    return node;
  }
}
