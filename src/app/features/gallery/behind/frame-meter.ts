import { signal } from "@angular/core";
import { SceneReading } from "../scene/gallery-view";

/** What the panel shows: the last frame's reading, and how the frames of the last second went. */
export interface Readout {
  reading: SceneReading;
  /** Frames drawn in the last second. */
  frames: number;
  /** The average time from one of those frames to the next, in milliseconds; undefined when none followed another. */
  pace?: number;
}

/** How long a frame counts as recent, and how often the panel is brought up to date, in milliseconds. */
export const METER = { span: 1000, every: 500 } as const;

/**
 * Counts the frames the scene reports and publishes them twice a second, never once a frame:
 * the panel must not cost the walk it measures, and a still scene must be seen going quiet.
 */
export class FrameMeter {
  /** Null until the scene has drawn a frame since the meter was started. */
  readonly shown = signal<Readout | null>(null);

  private frames: { at: number; interval?: number }[] = [];
  private latest?: SceneReading;
  private timer?: number;

  constructor(
    private readonly window: Window | null,
    private readonly now: () => number = () => performance.now(),
  ) {}

  get running(): boolean {
    return this.timer !== undefined;
  }

  start(): void {
    if (this.running || !this.window) return;
    this.timer = this.window.setInterval(() => this.publish(), METER.every);
  }

  stop(): void {
    this.window?.clearInterval(this.timer);
    this.timer = undefined;
    this.frames = [];
    this.latest = undefined;
    this.shown.set(null);
  }

  frame(reading: SceneReading): void {
    if (!this.running) return;
    const first = !this.latest;
    this.frames.push({ at: this.now(), interval: reading.interval });
    this.latest = reading;
    // The first frame is shown as it comes, so the panel does not open empty
    if (first) this.publish();
  }

  private publish(): void {
    if (!this.latest) return;
    const since = this.now() - METER.span;
    this.frames = this.frames.filter((frame) => frame.at > since);
    const intervals = this.frames.flatMap((frame) => (frame.interval === undefined ? [] : [frame.interval]));
    const pace = intervals.length ? intervals.reduce((sum, interval) => sum + interval, 0) / intervals.length : undefined;

    const shown = this.shown();
    if (shown?.reading === this.latest && shown.frames === this.frames.length && shown.pace === pace) return;
    this.shown.set({ reading: this.latest, frames: this.frames.length, pace });
  }
}
