import { signal } from "@angular/core";
import { SceneReading } from "../scene/gallery-view";

/** Statistics shown in the "Behind the wall" panel. */
export interface Readout {
  /** Renderer statistics of the latest frame. */
  reading: SceneReading;
  /** Frames rendered in the last second. */
  frames: number;
  /** Mean interval between those frames; undefined if no frame followed another. */
  averageIntervalMs?: number;
}

/** Frames within `windowMs` count towards the readout, which is published every `intervalMs`. */
export const METER = { windowMs: 1000, intervalMs: 500 } as const;

/**
 * Collects the frames the scene reports and publishes statistics twice a second rather than per
 * frame, so the panel adds little cost and shows the frame rate falling to zero when idle.
 */
export class FrameMeter {
  /** Null until the scene renders a frame after `start`. */
  readonly readout = signal<Readout | null>(null);

  private frames: { time: number; interval?: number }[] = [];
  private latest?: SceneReading;
  private timer?: number;

  constructor(
    private readonly window: Window | null,
    private readonly now: () => number = () => performance.now()
  ) {}

  get running(): boolean {
    return this.timer !== undefined;
  }

  start(): void {
    if (this.running || !this.window) return;
    this.timer = this.window.setInterval(() => this.publish(), METER.intervalMs);
  }

  stop(): void {
    this.window?.clearInterval(this.timer);
    this.timer = undefined;
    this.frames = [];
    this.latest = undefined;
    this.readout.set(null);
  }

  recordFrame(reading: SceneReading): void {
    if (!this.running) return;
    const isFirst = !this.latest;
    this.frames.push({ time: this.now(), interval: reading.interval });
    this.latest = reading;
    // Published at once, so the panel does not open empty.
    if (isFirst) this.publish();
  }

  private publish(): void {
    if (!this.latest) return;
    const windowStart = this.now() - METER.windowMs;
    this.frames = this.frames.filter((frame) => frame.time > windowStart);
    const intervals = this.frames.flatMap((frame) =>
      frame.interval === undefined ? [] : [frame.interval]
    );
    const averageIntervalMs = intervals.length
      ? intervals.reduce((sum, interval) => sum + interval, 0) / intervals.length
      : undefined;

    // An unchanged readout is not set again, so an idle scene triggers no change detection.
    const current = this.readout();
    const isUnchanged =
      current?.reading === this.latest &&
      current.frames === this.frames.length &&
      current.averageIntervalMs === averageIntervalMs;
    if (isUnchanged) return;
    this.readout.set({ reading: this.latest, frames: this.frames.length, averageIntervalMs });
  }
}
