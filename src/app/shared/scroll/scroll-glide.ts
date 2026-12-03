import { DestroyRef, DOCUMENT, inject, Injectable } from "@angular/core";

export type GlideOutcome = "arrived" | "interrupted";
/** Returns true for events that must not interrupt the glide, e.g. input on its own controls. */
export type GlideInterruptFilter = (event: Event) => boolean;

/** Desktop Chrome scales its smooth-scroll duration with the square root of the distance. */
const MS_PER_SQRT_PX = 16.7;
/** Short scrolls still need a visible animation; Chrome caps smooth scrolls at 1.5 s. */
const MIN_DURATION_MS = 250;
const MAX_DURATION_MS = 1500;
/** Chrome's smooth-scroll easing as cubic-bezier control points, fitted to within 2%. */
const EASING = [0.4, 0, 0, 1] as const;
const EASING_BISECTION_STEPS = 24;
/** User input that interrupts a glide; a mouse press on a link or button is exempt. */
const INTERRUPT_EVENTS = ["wheel", "touchstart", "touchmove", "pointerdown"] as const;

/** Glide duration in milliseconds for a scroll distance in pixels, in either direction. */
export function glideDuration(pixels: number): number {
  const duration = MS_PER_SQRT_PX * Math.sqrt(Math.abs(pixels));
  return Math.min(Math.max(duration, MIN_DURATION_MS), MAX_DURATION_MS);
}

/** Eased progress for a time progress, both from 0 to 1. */
export function glideEase(progress: number): number {
  const [x1, y1, x2, y2] = EASING;
  // The curve is parametric, so x(t) = progress is solved for t by bisection; x grows with t.
  let low = 0;
  let high = 1;
  for (let iteration = 0; iteration < EASING_BISECTION_STEPS; iteration++) {
    const middle = (low + high) / 2;
    if (cubicBezier(x1, x2, middle) < progress) low = middle;
    else high = middle;
  }
  return cubicBezier(y1, y2, (low + high) / 2);
}

/** One coordinate of a cubic bezier from 0 to 1 with control values `p1` and `p2`, at `t`. */
function cubicBezier(p1: number, p2: number, t: number): number {
  return 3 * p1 * t * (1 - t) ** 2 + 3 * p2 * t * t * (1 - t) + t ** 3;
}

/**
 * Scroll position for a step. Positions before the end are rounded to whole pixels towards the
 * start, so the browser's own rounding of scrollY never reports a step backwards.
 */
function stepPosition(startTop: number, targetTop: number, progress: number): number {
  if (progress === 1) return targetTop;
  const position = startTop + (targetTop - startTop) * glideEase(progress);
  if (targetTop > startTop) return Math.max(Math.floor(position), startTop);
  return Math.min(Math.ceil(position), startTop);
}

/**
 * Largest scrollY of the document. innerHeight and clientHeight can differ by a scrollbar or a
 * mobile toolbar; using the smaller one never ends the range too early.
 */
function maxScrollTop(window: Window): number {
  const root = window.document.documentElement;
  return root.scrollHeight - Math.min(window.innerHeight, root.clientHeight);
}

/** A mouse press on a link or button operates that control rather than starting a scroll. */
function isControlPress(event: Event): boolean {
  if (!(event instanceof PointerEvent) || event.pointerType !== "mouse") return false;
  return event.target instanceof Element && event.target.closest("a, button") !== null;
}

/**
 * Animates the window's scroll position frame by frame with the same duration and easing in every
 * browser; Mobile Safari ends its native smooth scroll after about 0.3 s whatever the distance.
 */
@Injectable({ providedIn: "root" })
export class ScrollGlide {
  private readonly window = inject(DOCUMENT).defaultView;
  private finishCurrent?: (outcome: GlideOutcome) => void;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.cancel());
  }

  /** True from the call to `to()` until the glide arrives or is interrupted. */
  get active(): boolean {
    return this.finishCurrent !== undefined;
  }

  /**
   * Glides to `target()`, re-read every frame, and replaces any running glide. A keydown handler
   * below the window that starts a glide must call preventDefault(), or that keydown interrupts it.
   */
  to(
    target: () => number,
    onStep?: (top: number) => void,
    isExempt?: GlideInterruptFilter
  ): Promise<GlideOutcome> {
    const window = this.window;
    const startTop = window?.scrollY ?? 0;
    this.cancel();
    if (!window) return Promise.resolve("interrupted");

    return new Promise((resolve) => {
      const root = window.document.documentElement;
      const previousSnapType = root.style.scrollSnapType;
      // Scroll snapping would fight the animation, so it is off while the glide runs.
      root.style.scrollSnapType = "none";

      let startTime: number | undefined;
      let duration = 0;
      let frameId = 0;

      const finish = (outcome: GlideOutcome) => {
        this.finishCurrent = undefined;
        window.cancelAnimationFrame(frameId);
        for (const type of INTERRUPT_EVENTS) window.removeEventListener(type, onInterrupt, true);
        window.removeEventListener("keydown", onKeydown);
        root.style.scrollSnapType = previousSnapType;
        resolve(outcome);
      };
      const onInterrupt = (event: Event) => {
        if (!isExempt?.(event) && !isControlPress(event)) finish("interrupted");
      };
      // A key whose default the app prevented is app navigation, e.g. a held arrow key repeating
      // the move that started this glide, so it does not interrupt.
      const onKeydown = (event: Event) => {
        if (!event.defaultPrevented && !isExempt?.(event)) finish("interrupted");
      };
      const step = (now: number) => {
        let progress = 1;
        try {
          // Clamped, or the browser would stop the glide at the document end at full speed.
          const maxTop = maxScrollTop(window);
          const targetTop = Math.max(Math.min(target(), maxTop), 0);
          startTime ??= now;
          duration ||= glideDuration(targetTop - startTop);
          progress = Math.min((now - startTime) / duration, 1);
          const top = stepPosition(startTop, targetTop, progress);
          // Explicit, because CSS scroll-behavior: smooth would animate each step again.
          window.scrollTo({ top, behavior: "instant" });
          onStep?.(top);
        } catch (error) {
          // A throwing callback must not leave listeners and the snap override in place.
          if (this.finishCurrent === finish) finish("interrupted");
          throw error;
        }
        if (this.finishCurrent !== finish) return;
        if (progress < 1) frameId = window.requestAnimationFrame(step);
        else finish("arrived");
      };

      this.finishCurrent = finish;
      // Capture phase, so the interruption is seen whatever other listeners do with the event.
      for (const type of INTERRUPT_EVENTS) {
        window.addEventListener(type, onInterrupt, { capture: true, passive: true });
      }
      // Bubble phase, so the app's own keydown listeners have run and could prevent the default.
      window.addEventListener("keydown", onKeydown);
      frameId = window.requestAnimationFrame(step);
    });
  }

  cancel(): void {
    this.finishCurrent?.("interrupted");
  }
}
