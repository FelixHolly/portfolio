import { computed, signal } from "@angular/core";
import { GlideOutcome } from "../../../shared/scroll/scroll-glide";

/** How long the tour rests at a stop once its label is up: time to take the piece in, not to read the label through. */
export const TOUR_REST_MS = 3700;

/** Why a tour is over: it reached the exit, its own stop button was pressed, or the visitor took the walk back. */
export type TourEnding = "finished" | "stopped" | "handed-back";

/** What keeps a resting tour from walking on though nobody paused it. */
export type TourHold = "hidden" | "lightbox";

/** What the tour asks of the page: the walking, and what the walk has put in the label's way. */
export interface TourWalker {
  /** Sets off for a stop, and tells `done` how the walk ended. */
  walkTo(stop: number, done: (outcome: GlideOutcome) => void): void;
  /** How long a room's title still keeps the label back at the stop just reached, in milliseconds. */
  labelWait(): number;
}

/**
 * Walks the visitor from stop to stop and rests at each. It only ever walks on: once ended, for whatever reason,
 * nothing but `start` sets it going again.
 */
export class GalleryTour {
  private readonly state = signal<"off" | "running" | "paused">("off");
  /** True from the start until the tour has ended, paused or not. */
  readonly running = computed(() => this.state() !== "off");
  readonly paused = computed(() => this.state() === "paused");

  /** The stop the tour last came to rest at. */
  private at = 0;
  private walking = false;
  private readonly holds = new Set<TourHold>();
  private timer?: ReturnType<typeof setTimeout>;
  /** Counts the tours begun, so a walk that outlives its tour is not taken for the next one's. */
  private run = 0;

  /** `last` is the stop the tour ends at; `ended` hears why every tour is over. */
  constructor(
    private readonly last: number,
    private readonly walker: TourWalker,
    private readonly ended: (ending: TourEnding) => void,
  ) {}

  /** Sets off from the stop the visitor stands at. */
  start(from: number): void {
    if (this.running() || from >= this.last) return;
    this.run++;
    this.at = from;
    this.walking = false;
    this.state.set("running");
    this.advance();
  }

  /** A walk under way is finished first: the tour never stands between two stops. */
  pause(): void {
    if (this.state() !== "running") return;
    this.state.set("paused");
    this.idle();
  }

  /** Walks on at once: whoever paused has stood at this stop for as long as they wished. */
  resume(): void {
    if (this.state() !== "paused") return;
    this.state.set("running");
    if (!this.walking && !this.holds.size) this.advance();
  }

  stop(): void {
    this.end("stopped");
  }

  /** The visitor has moved the page themselves. A walk under way is theirs now, and is left alone. */
  handBack(): void {
    this.end("handed-back");
  }

  /** While anything holds it, the tour stays where it is; let go, it rests there in full before it walks on. */
  hold(what: TourHold, held: boolean): void {
    if (held === this.holds.has(what)) return;
    if (held) this.holds.add(what);
    else this.holds.delete(what);
    if (this.state() === "running" && !this.walking) this.rest(TOUR_REST_MS);
  }

  dispose(): void {
    this.idle();
    this.run++;
    this.state.set("off");
  }

  private advance(): void {
    const stop = this.at + 1;
    const run = this.run;
    this.walking = true;
    this.walker.walkTo(stop, (outcome) => {
      if (run !== this.run || !this.running()) return;
      this.walking = false;
      if (outcome !== "arrived") return this.end("handed-back");
      this.at = stop;
      if (stop >= this.last) return this.end("finished");
      if (this.state() === "running") this.rest(TOUR_REST_MS + this.walker.labelWait());
    });
  }

  private rest(time: number): void {
    this.idle();
    if (this.holds.size) return;
    this.timer = setTimeout(() => this.advance(), time);
  }

  private idle(): void {
    clearTimeout(this.timer);
    this.timer = undefined;
  }

  private end(ending: TourEnding): void {
    if (!this.running()) return;
    this.idle();
    this.run++;
    this.walking = false;
    this.state.set("off");
    this.ended(ending);
  }
}
