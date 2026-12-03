/** Footstep pacing. Distances are in stops of the route, times in seconds. */
export const STRIDE = {
  /** Distance before the first step once movement starts. */
  first: 0.1,
  /** Distance between later steps. */
  length: 0.5,
  minIntervalS: 0.3,
  /** Gap between updates after which the next movement counts as a new start. */
  pauseS: 0.5,
  /** Larger moves between two updates are jumps, e.g. a hash change or resize, and play no step. */
  maxMove: 0.75,
} as const;

/** Decides when a footstep plays from route progress alone. Holds no clock or timer. */
export class Footfall {
  private lastProgress?: number;
  private distance = 0;
  private isFirstStep = true;
  private lastUpdateS = -Infinity;
  private lastStepS = -Infinity;

  /** Records the progress at `nowS` (seconds) and returns true when a step should play. */
  shouldStep(progress: number, nowS: number): boolean {
    const moved = this.lastProgress === undefined ? 0 : Math.abs(progress - this.lastProgress);
    if (nowS - this.lastUpdateS > STRIDE.pauseS) this.resetStride();
    this.lastProgress = progress;
    this.lastUpdateS = nowS;
    if (moved > STRIDE.maxMove) return false;

    this.distance += moved;
    const stride = this.isFirstStep ? STRIDE.first : STRIDE.length;
    if (this.distance < stride || nowS - this.lastStepS < STRIDE.minIntervalS) return false;
    this.distance = 0;
    this.isFirstStep = false;
    this.lastStepS = nowS;
    return true;
  }

  /** Forgets the last position, so movement while muted does not count towards the next step. */
  reset(): void {
    this.lastProgress = undefined;
    this.resetStride();
  }

  private resetStride(): void {
    this.distance = 0;
    this.isFirstStep = true;
  }
}
