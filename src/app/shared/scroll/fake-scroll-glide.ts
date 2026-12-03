import { GlideOutcome, GlideInterruptFilter, ScrollGlide } from "./scroll-glide";

interface RunningGlide {
  target: () => number;
  onStep?: (top: number) => void;
  isExempt?: GlideInterruptFilter;
  finish: (outcome: GlideOutcome) => void;
}

/** Test double for ScrollGlide that specs advance by hand; it never touches the window. */
export class FakeScrollGlide implements Pick<ScrollGlide, "active" | "to" | "cancel"> {
  private running?: RunningGlide;

  get active(): boolean {
    return this.running !== undefined;
  }

  /** Target of the running glide, re-read on every access as the real glide does every frame. */
  get target(): number | undefined {
    return this.running?.target();
  }

  to(
    target: () => number,
    onStep?: (top: number) => void,
    isExempt?: GlideInterruptFilter
  ): Promise<GlideOutcome> {
    this.cancel();
    return new Promise((resolve) => {
      this.running = { target, onStep, isExempt, finish: resolve };
    });
  }

  cancel(): void {
    this.finish("interrupted");
  }

  /** Runs one frame of the running glide at scroll position `top`. */
  step(top: number): void {
    this.runningGlide().onStep?.(top);
  }

  /**
   * Runs the last frame at `top` (default: the target; pass another value when the document end
   * stops the glide short) and resolves after code awaiting the outcome has run.
   */
  async arrive(top = this.runningGlide().target()): Promise<void> {
    this.step(top);
    this.finish("arrived");
    await Promise.resolve();
  }

  /** Simulates user input that interrupts the glide; resolves after code awaiting it has run. */
  async interrupt(): Promise<void> {
    this.runningGlide();
    this.finish("interrupted");
    await Promise.resolve();
  }

  /** Returns the running glide's GlideInterruptFilter result for `event`, or false without a callback. */
  isExempt(event: Event): boolean {
    return this.runningGlide().isExempt?.(event) ?? false;
  }

  /** Throws when no glide is running, so a spec driving a glide that never started fails. */
  private runningGlide(): RunningGlide {
    if (!this.running) throw new Error("No glide is under way");
    return this.running;
  }

  private finish(outcome: GlideOutcome): void {
    const glide = this.running;
    this.running = undefined;
    glide?.finish(outcome);
  }
}
