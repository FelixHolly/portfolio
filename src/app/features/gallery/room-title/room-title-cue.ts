import { computed, signal } from "@angular/core";
import { Room } from "../../../core/place/places";

/**
 * Share of the distance to a stop in another room after which that room's title appears. By then
 * the previous label has scrolled out of view.
 */
const TITLE_APPEAR_AT = 0.42;
/** The title's timing does not depend on scroll speed: a fade-in, then 1.5 s at full opacity. */
export const TITLE_FADE_IN_MS = 300;
export const TITLE_HOLD_MS = TITLE_FADE_IN_MS + 1500;
export const TITLE_FADE_OUT_MS = 500;
/** Without a scrollend event, a glide counts as over after this long without a progress update. */
export const GLIDE_IDLE_MS = 2500;

/**
 * Decides from the route progress when a room's title is shown: once per move into another room,
 * and never while the camera rests at a stop.
 */
export class RoomTitleCue {
  private readonly titledRoom = signal<Room | null>(null);
  private readonly isShowing = signal(false);
  private readonly isPending = signal(false);

  /** Room whose title is displayed; kept until the fade-out has finished. */
  readonly room = this.titledRoom.asReadonly();
  readonly shown = this.isShowing.asReadonly();
  /** True while a title is shown or about to be shown; labels must stay hidden meanwhile. */
  readonly shouldHideLabels = computed(() => this.isShowing() || this.isPending());

  private progress?: number;
  private direction: -1 | 1 = 1;
  private target?: number;
  private currentRoom?: Room;
  private shownAt = 0;
  private hideTimer?: ReturnType<typeof setTimeout>;
  private clearTimer?: ReturnType<typeof setTimeout>;
  private idleTimer?: ReturnType<typeof setTimeout>;

  /** `rooms` holds the room of every stop, in route order. */
  constructor(private readonly rooms: readonly Room[]) {}

  /** Target stop of the current glide; undefined when it has ended or the user took over. */
  get glideTarget(): number | undefined {
    return this.target;
  }

  /** Time until the current title stops hiding the labels; 0 when no title is shown. */
  get remainingHoldMs(): number {
    if (!this.isShowing()) return 0;
    return Math.max(TITLE_HOLD_MS - (Date.now() - this.shownAt), 0);
  }

  /** Call when a glide starts. Only the target room gets a title, not rooms passed on the way. */
  setGlideTarget(stop: number): void {
    if (this.progress === undefined || !this.rooms[stop]) return;
    this.target = stop;
    this.update();
    this.restartIdleTimer();
  }

  /** Call with every new route position, in stops. The first call only sets the starting point. */
  setProgress(progress: number): void {
    if (this.progress === undefined) {
      this.progress = progress;
      this.currentRoom = this.rooms[Math.round(progress)];
      return;
    }
    if (progress !== this.progress) {
      this.direction = progress > this.progress ? 1 : -1;
      // Moving away from the glide target means the user has taken over.
      const isMovingAway =
        this.target !== undefined && (this.target - progress) * this.direction < 0;
      if (isMovingAway) this.target = undefined;
    }
    this.progress = progress;
    this.update();
    if (this.target !== undefined) this.restartIdleTimer();
  }

  /** Call when scrolling has stopped. Ends the current glide, wherever it got to. */
  onScrollEnd(): void {
    if (this.progress === undefined) return;
    clearTimeout(this.idleTimer);
    this.target = undefined;
    this.update();
  }

  dispose(): void {
    clearTimeout(this.hideTimer);
    clearTimeout(this.clearTimer);
    clearTimeout(this.idleTimer);
  }

  private update(): void {
    const progress = this.progress ?? 0;
    const isGlide = this.target !== undefined;
    const nextStop =
      this.target ?? (this.direction > 0 ? Math.ceil(progress) : Math.floor(progress));
    const distance = Math.abs(nextStop - progress);
    const room = this.rooms[nextStop];
    // The entrance hall has no numeral and no title.
    const isEnteringRoom = room !== this.currentRoom && room.numeral !== "";
    const isNear = distance <= 1 - TITLE_APPEAR_AT;
    this.isPending.set(isEnteringRoom && isGlide && !isNear);
    // A glide can cover the last stretch between two frames; its title then shows on arrival.
    if (isEnteringRoom && isNear && (isGlide || distance > 0)) this.show(room);
    if (!isEnteringRoom || !isNear || distance === 0) this.hide();
    if (distance === 0) {
      this.currentRoom = room;
      this.target = undefined;
      clearTimeout(this.idleTimer);
    }
  }

  private show(room: Room): void {
    clearTimeout(this.hideTimer);
    clearTimeout(this.clearTimer);
    this.hideTimer = undefined;
    if (this.isShowing() && this.titledRoom() === room) return;
    this.titledRoom.set(room);
    this.isShowing.set(true);
    this.shownAt = Date.now();
  }

  /** Hides the title once it has been shown for TITLE_HOLD_MS. */
  private hide(): void {
    if (!this.isShowing() || this.hideTimer !== undefined) return;
    const remaining = TITLE_HOLD_MS - (Date.now() - this.shownAt);
    if (remaining <= 0) this.startFadeOut();
    else this.hideTimer = setTimeout(() => this.startFadeOut(), remaining);
  }

  private startFadeOut(): void {
    this.hideTimer = undefined;
    this.isShowing.set(false);
    this.clearTimer = setTimeout(() => this.titledRoom.set(null), TITLE_FADE_OUT_MS);
  }

  private restartIdleTimer(): void {
    clearTimeout(this.idleTimer);
    this.idleTimer = setTimeout(() => this.onScrollEnd(), GLIDE_IDLE_MS);
  }
}
