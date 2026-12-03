/** Rendering settings for one quality level. */
export interface QualityTier {
  /** Maximum device pixels rendered per CSS pixel. */
  readonly pixelRatio: number;
  readonly statueShadow: boolean;
  /** Reflective floor, which renders the scene a second time every frame. */
  readonly reflections: boolean;
}

/** From best to cheapest: reflections go first, then the pixel ratio drops, then the shadow. */
export const QUALITY_LADDER: readonly QualityTier[] = [
  { pixelRatio: 2, statueShadow: true, reflections: true },
  { pixelRatio: 2, statueShadow: true, reflections: false },
  { pixelRatio: 1.5, statueShadow: true, reflections: false },
  { pixelRatio: 1.25, statueShadow: true, reflections: false },
  { pixelRatio: 1, statueShadow: true, reflections: false },
  { pixelRatio: 1, statueShadow: false, reflections: false },
];

/** Average frame time above which quality steps down; at 60 Hz about one frame in three is late. */
const STEP_DOWN_MS = 22;
/** Average frame time at the lowest tier above which `onTooSlow` is called. */
const TOO_SLOW_MS = 35;
/** On displays slower than 60 Hz both limits scale to the display's frame time by this factor. */
const LATE_FACTOR = 1.3;
/** Minimum sample for a decision: this much scene time and at least this many frames. */
const SAMPLE = { seconds: 1, frames: 8 } as const;
/** Frames skipped after a pause, upload or tier change; they measure the change, not the scene. */
const SETTLE_FRAMES = 4;
/** Cap on a single frame's time, so one stall cannot fill the sample by itself. */
const MAX_FRAME_S = 0.25;
/**
 * A lower pixel ratio counts as a step only at or below this fraction of the rendered ratio,
 * i.e. when it removes at least 15% of the pixels.
 */
const RATIO_STEP_FACTOR = 0.92;

/** Steps quality down when frames take too long while the scene runs. It never steps back up. */
export class QualityController {
  private tierIndex: number;
  private frameTimes: number[] = [];
  private sampleSeconds = 0;
  private framesToSkip = SETTLE_FRAMES;
  private hasReportedTooSlow = false;
  /** Idle display frame intervals in seconds, sorted ascending. */
  private readonly displayIntervals: number[] = [];

  constructor(
    private readonly ladder: readonly QualityTier[],
    startAt: number,
    private readonly onStep: (tier: QualityTier) => void,
    private readonly onTooSlow: () => void
  ) {
    this.tierIndex = Math.min(Math.max(startAt, 0), ladder.length - 1);
  }

  get tier(): QualityTier {
    return this.ladder[this.tierIndex];
  }

  /** True only on tiers with reflections, which are the first costly effect to be dropped. */
  get allowsCostlyEffects(): boolean {
    return this.tier.reflections;
  }

  /** Records the seconds between two idle display frames: the fastest any tier can render. */
  displayFrame(seconds: number): void {
    this.displayIntervals.push(seconds);
    this.displayIntervals.sort((a, b) => a - b);
  }

  /** Skips the next few frames, e.g. after a pause, a resize or a texture upload. */
  settle(): void {
    this.framesToSkip = SETTLE_FRAMES;
  }

  /** Records the seconds a frame took at `pixelRatio`; call only for consecutive frames. */
  frame(seconds: number, pixelRatio: number): void {
    if (this.hasReportedTooSlow) return;
    if (this.framesToSkip > 0) {
      this.framesToSkip -= 1;
      return;
    }
    if (!this.addToSample(seconds)) return;

    // The longest frame is excluded, so a single hitch does not skew the average.
    const longest = Math.max(...this.frameTimes);
    const averageMs = ((this.sampleSeconds - longest) / (this.frameTimes.length - 1)) * 1000;
    // The second shortest interval, so one stray short interval does not set the display rate.
    const displayMs = (this.displayIntervals[1] ?? 0) * 1000;
    if (this.tierIndex === this.ladder.length - 1) {
      if (averageMs > Math.max(TOO_SLOW_MS, LATE_FACTOR * displayMs)) {
        this.hasReportedTooSlow = true;
        this.onTooSlow();
      }
      return;
    }
    const limitMs = Math.max(STEP_DOWN_MS, LATE_FACTOR * displayMs);
    if (averageMs <= limitMs) return;

    this.tierIndex = this.nextTierIndex(pixelRatio * Math.sqrt(limitMs / averageMs), pixelRatio);
    this.frameTimes = [];
    this.sampleSeconds = 0;
    this.framesToSkip = SETTLE_FRAMES;
    this.onStep(this.tier);
  }

  /** Adds a frame to the sliding sample and returns whether the sample is large enough. */
  private addToSample(seconds: number): boolean {
    const counted = Math.min(seconds, MAX_FRAME_S);
    this.frameTimes.push(counted);
    this.sampleSeconds += counted;
    while (
      this.frameTimes.length > SAMPLE.frames &&
      this.sampleSeconds - this.frameTimes[0] >= SAMPLE.seconds
    ) {
      this.sampleSeconds -= this.frameTimes[0];
      this.frameTimes.shift();
    }
    return this.frameTimes.length >= SAMPLE.frames && this.sampleSeconds >= SAMPLE.seconds;
  }

  /**
   * Frame time scales with pixel count, so `affordableRatio` may skip several tiers at once. Tiers
   * that would not lower `renderedRatio` are skipped; the shadow goes only after the last ratio.
   */
  private nextTierIndex(affordableRatio: number, renderedRatio: number): number {
    const last = this.ladder.length - 1;
    let next = this.tierIndex + 1;
    // The cost of reflections is unknown, so they are dropped alone and the frame time re-measured.
    if (this.tier.reflections && !this.ladder[next].reflections) return next;
    while (next < last) {
      const { pixelRatio } = this.ladder[next];
      const isLastShadowTier = !this.ladder[next + 1].statueShadow;
      const isBigEnoughStep = pixelRatio <= renderedRatio * RATIO_STEP_FACTOR;
      if (isBigEnoughStep && (pixelRatio <= affordableRatio || isLastShadowTier)) break;
      next += 1;
    }
    return next;
  }
}
