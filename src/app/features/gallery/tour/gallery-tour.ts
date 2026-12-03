import { computed, signal } from "@angular/core";
import { GlideOutcome } from "../../../shared/scroll/scroll-glide";

/** Time the tour waits at a stop once its label is visible. */
export const TOUR_REST_MS = 3700;

/** "interrupted" means the user scrolled or navigated during the tour. */
export type TourEnding = "finished" | "stopped" | "interrupted";

/** Conditions that keep a running tour at its current stop without pausing it. */
export type TourHoldReason = "hidden" | "lightbox";

/** Operations the tour needs from the component that hosts it. */
export interface TourNavigator {
  glideTo(stop: number, done: (outcome: GlideOutcome) => void): void;
  /** Time until the room title stops hiding the label of the stop just reached. */
  labelDelayMs(): number;
}

/**
 * The automatic walkthrough: glides from stop to stop and rests at each. Once it has ended,
 * for any reason, only `start` runs it again.
 */
export class GalleryTour {
  private readonly state = signal<"off" | "running" | "paused">("off");
  readonly running = computed(() => this.state() !== "off");
  readonly paused = computed(() => this.state() === "paused");

  private currentStop = 0;
  private isGliding = false;
  private readonly holds = new Set<TourHoldReason>();
  private restTimer?: ReturnType<typeof setTimeout>;
  /** Incremented per run, so the callback of a glide from an earlier run is ignored. */
  private runId = 0;

  constructor(
    private readonly lastStop: number,
    private readonly navigator: TourNavigator,
    private readonly onEnd: (ending: TourEnding) => void
  ) {}

  start(from: number): void {
    if (this.running() || from >= this.lastStop) return;
    this.runId++;
    this.currentStop = from;
    this.isGliding = false;
    this.state.set("running");
    this.glideToNextStop();
  }

  /** A glide in progress still finishes; the tour then waits at that stop. */
  pause(): void {
    if (this.state() !== "running") return;
    this.state.set("paused");
    this.clearRestTimer();
  }

  /** Glides on immediately, without another rest, unless a glide runs or a hold is set. */
  resume(): void {
    if (this.state() !== "paused") return;
    this.state.set("running");
    if (!this.isGliding && this.holds.size === 0) this.glideToNextStop();
  }

  stop(): void {
    this.end("stopped");
  }

  /** Ends the tour after user input. A glide in progress is left to finish. */
  interrupt(): void {
    this.end("interrupted");
  }

  /** While any hold is set the tour stays put; once all are released it rests in full again. */
  setHold(reason: TourHoldReason, isHeld: boolean): void {
    if (isHeld === this.holds.has(reason)) return;
    if (isHeld) this.holds.add(reason);
    else this.holds.delete(reason);
    if (this.state() === "running" && !this.isGliding) this.scheduleNextStop(TOUR_REST_MS);
  }

  dispose(): void {
    this.clearRestTimer();
    this.runId++;
    this.state.set("off");
  }

  private glideToNextStop(): void {
    const stop = this.currentStop + 1;
    const runId = this.runId;
    this.isGliding = true;
    this.navigator.glideTo(stop, (outcome) => {
      if (runId !== this.runId || !this.running()) return;
      this.isGliding = false;
      if (outcome !== "arrived") {
        this.end("interrupted");
        return;
      }
      this.currentStop = stop;
      if (stop >= this.lastStop) {
        this.end("finished");
        return;
      }
      if (this.state() === "running") {
        this.scheduleNextStop(TOUR_REST_MS + this.navigator.labelDelayMs());
      }
    });
  }

  private scheduleNextStop(delayMs: number): void {
    this.clearRestTimer();
    if (this.holds.size > 0) return;
    this.restTimer = setTimeout(() => this.glideToNextStop(), delayMs);
  }

  private clearRestTimer(): void {
    clearTimeout(this.restTimer);
    this.restTimer = undefined;
  }

  private end(ending: TourEnding): void {
    if (!this.running()) return;
    this.clearRestTimer();
    this.runId++;
    this.isGliding = false;
    this.state.set("off");
    this.onEnd(ending);
  }
}
