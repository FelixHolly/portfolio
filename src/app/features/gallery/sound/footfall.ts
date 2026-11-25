/**
 * A walker's pace, in stops of the route and in seconds: how far the first step and each further one carry,
 * the least time between two, the still time after which a walk counts as a new one, and the move that is a jump.
 */
export const STRIDE = { first: 0.1, length: 0.5, shortest: 0.3, rest: 0.5, jump: 0.75 } as const;

/** Decides when a foot comes down, from where the walk has got to alone. It holds no clock and no timer of its own. */
export class Footfall {
  private at?: number;
  private walked = 0;
  private fresh = true;
  private seen = -Infinity;
  private stepped = -Infinity;

  /** The walk has reached `progress` on the route at `now`, in seconds. True when a step falls. */
  moved(progress: number, now: number): boolean {
    const covered = this.at === undefined ? 0 : Math.abs(progress - this.at);
    if (now - this.seen > STRIDE.rest) this.stand();
    this.at = progress;
    this.seen = now;
    // Set down somewhere else: an address followed, a window resized
    if (covered > STRIDE.jump) return false;

    this.walked += covered;
    if (this.walked < (this.fresh ? STRIDE.first : STRIDE.length) || now - this.stepped < STRIDE.shortest) return false;
    this.walked = 0;
    this.fresh = false;
    this.stepped = now;
    return true;
  }

  /** Forgets the place: what the walk covered unheard is not walked again when it is next heard. */
  reset(): void {
    this.at = undefined;
    this.stand();
  }

  private stand(): void {
    this.walked = 0;
    this.fresh = true;
  }
}
