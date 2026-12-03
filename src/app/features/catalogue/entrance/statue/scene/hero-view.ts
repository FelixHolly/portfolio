/**
 * The live statue scene as the entrance uses it. This module has no three.js imports, so the
 * catalogue chunk does not depend on three.js.
 */
export interface HeroView {
  /** Pointer position normalized to -1..1 across the window (left to right, top to bottom). */
  setPointer(x: number, y: number): void;
  /** Scroll progress of the entrance out of the viewport, 0 to 1. */
  setScroll(progress: number): void;
  /**
   * Call when the canvas changes size. Dust is drawn only below `ceiling`, a fraction of the canvas
   * height measured from the top (0 to 1).
   */
  resize(ceiling: number): void;
  setPaused(paused: boolean): void;
  dispose(): void;
}

export interface HeroViewOptions {
  assets: { dracoPath: string; lionModel: string };
  /** Called once, after the first frame that shows the statue has rendered. */
  onReady(): void;
  /**
   * Called once if the scene cannot continue: the model failed to load, the WebGL context was lost,
   * or frames stayed too slow.
   */
  onLost(): void;
}

export type HeroSceneFactory = (
  canvas: HTMLCanvasElement,
  options: HeroViewOptions
) => Promise<HeroView>;

/** Maximum camera orbit in radians: from the pointer at the window edge, and from full scroll. */
export const CAMERA_ORBIT = { pointer: 0.1, scroll: 0.3 } as const;
/** Maximum vertical camera offset in metres, with the pointer at the top or bottom edge. */
export const CAMERA_LIFT = 0.22;
/** The statue's light fades from 1 to `floor` between these scroll progress values. */
const LIGHT_FADE = { floor: 0.1, start: 0.12, end: 0.85 } as const;

function clamp(value: number, low: number, high: number): number {
  return Math.min(Math.max(value, low), high);
}

/** Fraction of `exitScrollY` scrolled, clamped to 0..1 so overscroll above the top counts as 0. */
export function scrollProgress(scrollY: number, exitScrollY: number): number {
  return exitScrollY > 0 ? clamp(scrollY / exitScrollY, 0, 1) : 0;
}

/** Camera orbit angle in radians: towards the pointer, plus a further turn as the page scrolls. */
export function orbitAngleFor(pointerX: number, scroll: number): number {
  return clamp(pointerX, -1, 1) * CAMERA_ORBIT.pointer + clamp(scroll, 0, 1) * CAMERA_ORBIT.scroll;
}

/** Vertical camera offset in metres. It drops as the pointer moves up (y is -1 at the top). */
export function cameraLiftFor(pointerY: number): number {
  return clamp(pointerY, -1, 1) * CAMERA_LIFT;
}

/** Light level on the statue: 1 near the top of the page, easing down to `LIGHT_FADE.floor`. */
export function lightLevelFor(scroll: number): number {
  const fade = clamp((scroll - LIGHT_FADE.start) / (LIGHT_FADE.end - LIGHT_FADE.start), 0, 1);
  return 1 - (1 - LIGHT_FADE.floor) * fade * fade * (3 - 2 * fade);
}
