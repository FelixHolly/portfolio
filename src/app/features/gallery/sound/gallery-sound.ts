import { DestroyRef, DOCUMENT, inject, Injectable, InjectionToken, signal } from "@angular/core";
import { Footfall } from "./footfall";
import { ACOUSTICS, Acoustics, SILENT_AFTER_S, SoundEngine } from "./sound-engine";

/** Creates an AudioContext; null where the browser has no Web Audio API. */
export const AUDIO_CONTEXT = new InjectionToken<(() => AudioContext) | null>("AUDIO_CONTEXT", {
  providedIn: "root",
  factory: () => (typeof AudioContext === "undefined" ? null : () => new AudioContext()),
});

/** Context calls reject when the context is closed meanwhile; nothing waits for them then. */
function ignoreRejection(promise: Promise<void>): void {
  promise.catch(() => undefined);
}

function hasAcoustics(roomId: string): roomId is keyof typeof ACOUSTICS {
  return Object.hasOwn(ACOUSTICS, roomId);
}

function acousticsFor(roomId: string): Acoustics {
  return hasAcoustics(roomId) ? ACOUSTICS[roomId] : ACOUSTICS.entrance;
}

/**
 * The gallery's sound, off by default. The AudioContext is created on the first toggle, and audio
 * runs only while audible: not in a hidden tab and not while muted for the lightbox.
 */
@Injectable()
export class GallerySound {
  private readonly document = inject(DOCUMENT);
  private readonly createContext = inject(AUDIO_CONTEXT);
  private readonly footfall = new Footfall();
  private readonly onVisibilityChange = () => this.applyState();

  readonly isSupported = this.createContext !== null;
  readonly isOn = signal(false);

  private context?: AudioContext;
  private engine?: SoundEngine;
  private roomId = "";
  private isMuted = false;
  private suspendTimer = 0;

  constructor() {
    // Leaving the gallery fades out like the switch does; the context closes after the fade.
    inject(DestroyRef).onDestroy(() => {
      this.isOn.set(false);
      this.applyState();
    });
  }

  /** Call from a user gesture handler; browsers only allow audio output to start in one. */
  toggle(): void {
    if (!this.createContext) return;
    this.isOn.update((on) => !on);
    if (this.isOn() && !this.context) {
      this.context = this.createContext();
      this.engine = new SoundEngine(this.context);
      this.engine.setAcoustics(acousticsFor(this.roomId));
      this.document.addEventListener("visibilitychange", this.onVisibilityChange);
    }
    this.applyState();
  }

  setRoom(roomId: string): void {
    this.roomId = roomId;
    this.engine?.setAcoustics(acousticsFor(roomId));
  }

  /** Silences the sound while something else plays audio, such as a film in the lightbox. */
  setMuted(muted: boolean): void {
    this.isMuted = muted;
    this.applyState();
  }

  /** Plays footsteps as the camera moves. Call on every change of route progress, in stops. */
  updateProgress(progress: number): void {
    if (!this.isAudible || !this.context) return;
    if (this.footfall.shouldStep(progress, this.context.currentTime)) this.engine?.playStep();
  }

  playLampSwitches(count: number, staggerS: number): void {
    if (this.isAudible) this.engine?.playLampSwitches(count, staggerS);
  }

  /** Plays the letter dropping into the letterbox, starting `delayS` seconds from now. */
  playLetter(delayS: number): void {
    if (this.isAudible) this.engine?.playLetter(delayS);
  }

  private get isAudible(): boolean {
    return this.isOn() && !this.isMuted && !this.document.hidden;
  }

  /**
   * Fades in or out to match the current state. After a fade-out the context is suspended, or
   * closed if the sound was switched off.
   */
  private applyState(): void {
    const window = this.document.defaultView;
    const context = this.context;
    if (!window || !context) return;
    window.clearTimeout(this.suspendTimer);
    this.engine?.setAudible(this.isAudible);
    if (this.isAudible) {
      this.footfall.reset();
      ignoreRejection(context.resume());
      return;
    }
    this.suspendTimer = window.setTimeout(() => {
      if (!this.isOn()) {
        this.close();
        return;
      }
      this.engine?.cancelScheduled();
      ignoreRejection(context.suspend());
    }, SILENT_AFTER_S * 1000);
  }

  private close(): void {
    this.document.removeEventListener("visibilitychange", this.onVisibilityChange);
    this.engine?.dispose();
    if (this.context) ignoreRejection(this.context.close());
    this.engine = undefined;
    this.context = undefined;
  }
}
