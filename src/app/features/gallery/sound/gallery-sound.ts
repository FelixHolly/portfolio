import { DestroyRef, DOCUMENT, inject, Injectable, InjectionToken, signal } from "@angular/core";
import { Footfall } from "./footfall";
import { ACOUSTICS, Acoustics, SILENT_AFTER, SoundEngine } from "./sound-engine";

/** Opens the browser's audio output; null where it has none. */
export const AUDIO_CONTEXT = new InjectionToken<(() => AudioContext) | null>("AUDIO_CONTEXT", {
  providedIn: "root",
  factory: () => (typeof AudioContext === "undefined" ? null : () => new AudioContext()),
});

/** A context closed while it was still waking rejects what was asked of it; by then nobody is waiting. */
function settled(asked: Promise<void>): void {
  asked.catch(() => undefined);
}

function acousticsOf(room: string): Acoustics {
  return Object.hasOwn(ACOUSTICS, room) ? ACOUSTICS[room as keyof typeof ACOUSTICS] : ACOUSTICS.entrance;
}

/**
 * The gallery's sound, off until the visitor asks for it. Nothing of it exists before the switch is first pressed,
 * and it runs only while it can be heard: not in a hidden tab, not under a closer look, which may play a film.
 */
@Injectable()
export class GallerySound {
  private readonly document = inject(DOCUMENT);
  private readonly open = inject(AUDIO_CONTEXT);
  private readonly footfall = new Footfall();
  private readonly onVisibility = () => this.settle();

  readonly offered = this.open !== null;
  readonly on = signal(false);

  private context?: AudioContext;
  private engine?: SoundEngine;
  private room = "";
  private hushed = false;
  private timer = 0;

  constructor() {
    // Leaving the gallery fades it out like the switch does, and the context closes after the page has gone
    inject(DestroyRef).onDestroy(() => {
      this.on.set(false);
      this.settle();
    });
  }

  /** Call from the visitor's own press: a browser lets a page open its audio output only then. */
  toggle(): void {
    if (!this.open) return;
    this.on.update((on) => !on);
    if (this.on() && !this.context) {
      this.context = this.open();
      this.engine = new SoundEngine(this.context);
      this.engine.enter(acousticsOf(this.room));
      this.document.addEventListener("visibilitychange", this.onVisibility);
    }
    this.settle();
  }

  enter(room: string): void {
    this.room = room;
    this.engine?.enter(acousticsOf(room));
  }

  /** Something else has the visitor's ear for a while. */
  hush(hushed: boolean): void {
    this.hushed = hushed;
    this.settle();
  }

  /** The walk has reached `progress` on the route. Call as it moves, never while it rests. */
  walked(progress: number): void {
    if (this.audible && this.context && this.footfall.moved(progress, this.context.currentTime)) this.engine?.step();
  }

  lampsLit(count: number, stagger: number): void {
    if (this.audible) this.engine?.lamps(count, stagger);
  }

  posted(after: number): void {
    if (this.audible) this.engine?.post(after);
  }

  private get audible(): boolean {
    return this.on() && !this.hushed && !this.document.hidden;
  }

  /** Fades to what the moment calls for; with nothing left to hear the context sleeps, or closes if the switch is off. */
  private settle(): void {
    const window = this.document.defaultView;
    const context = this.context;
    if (!window || !context) return;
    window.clearTimeout(this.timer);
    this.engine?.fade(this.audible);
    if (this.audible) {
      this.footfall.reset();
      settled(context.resume());
    } else {
      this.timer = window.setTimeout(() => {
        if (!this.on()) return this.shut();
        this.engine?.silence();
        settled(context.suspend());
      }, SILENT_AFTER * 1000);
    }
  }

  private shut(): void {
    this.document.removeEventListener("visibilitychange", this.onVisibility);
    this.engine?.dispose();
    if (this.context) settled(this.context.close());
    this.engine = undefined;
    this.context = undefined;
  }
}
