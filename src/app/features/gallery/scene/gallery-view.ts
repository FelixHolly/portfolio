import { ContributionYear } from "../contributions/contribution-year";

export interface SceneWork {
  slug: string;
  kind: "commission" | "study" | "self-portrait";
  images: { src: string; portrait: boolean }[];
  film?: string;
}

export interface GalleryViewOptions {
  works: readonly SceneWork[];
  /** Company names shown on the board behind the visitors' book. */
  visitors: readonly string[];
  /** Image for the first frame in Room I. */
  portrait: string;
  /** One wall plaque per skill area in Room I, listing its tools. */
  skills: readonly { area: string; tools: readonly string[] }[];
  /** Contribution data for the window in Room IV; null keeps the window in plain glass. */
  contributions: Promise<ContributionYear | null>;
  /** Name printed on the CV stand at the exit; without it the stand is not built. */
  catalogue?: string;
  reducedMotion: boolean;
  /** False when autoplay is not allowed: reduced motion or data saver. */
  autoplayFilms: boolean;
  assets: { dracoPath: string; lionModel: string };
  /** Called once if the film cannot be played, so the page can remove its control. */
  onFilmLost(): void;
  /** Called once if the frame rate stays too low at the lowest quality tier. */
  onSlow(): void;
  /** Asked after a glide whether a resting mouse is still over the scene, not over a label. */
  isMouseOverScene(): boolean;
  /** Called with the stop of the exhibit under the mouse, or null when there is none. */
  onHover(stop: number | null): void;
  /** Called with the stop of a clicked exhibit; the page decides what the click does. */
  onSelect(stop: number): void;
  /** Called when a room's lamps start switching on: their count and the delay between them (s). */
  onLampsLit?(lampCount: number, staggerS: number): void;
}

/** Where the HTML overlays sit, so the camera can frame each exhibit clear of them. */
export interface PageFraming {
  /** Share of the width covered by a side label (0 to 1); 0 when labels overlay the scene. */
  labelShare: number;
  /** Band the entrance text leaves free for the statue: top and bottom as shares of the height. */
  statueBand: readonly [top: number, bottom: number];
  /** Vertical position of the exit vista's vanishing line, as a share of the height. */
  vistaLine: number;
}

/** Default statue band, used until the entrance text has been measured. */
export const OPEN_BAND: PageFraming["statueBand"] = [0.33, 0.82];
/** Default vanishing line, used until the header and the last label have been measured. */
export const MID_LINE = 0.5;

/** Render statistics for one frame, shown in the panel of the construction view. */
export interface SceneReading {
  /** Milliseconds since the previous frame; undefined for the first frame after a pause. */
  interval?: number;
  calls: number;
  triangles: number;
  /** False on a device that has dropped a quality tier, where the wireframe is not drawn. */
  isWireframeShown: boolean;
  textures: number;
  programs: number;
  /** Current quality tier, 1 being the best, out of `tiers`. */
  tier: number;
  tiers: number;
  /** Canvas size in device pixels. */
  width: number;
  height: number;
  pixelRatio: number;
}

/** The scene's API for the page. Depending on it alone keeps three.js out of the page's chunk. */
export interface GalleryView {
  /**
   * Moves the camera towards a route position in stops (2.5 is halfway between stops 2 and 3).
   * `glideTarget` is the target stop of a glide in progress, if there is one.
   */
  setProgress(progress: number, glideTarget?: number): void;
  jumpTo(progress: number): void;
  /** Mouse position in -1..1 on both axes, for the look-around offset. */
  setPointer(x: number, y: number): void;
  /** Mouse position over the visible scene in -1..1; an exhibit under it is lit and reported. */
  pointAt(x: number, y: number): void;
  /** The mouse has left the visible scene. */
  pointAway(): void;
  /** A click on the visible scene; an exhibit at that position is reported as chosen. */
  click(x: number, y: number): void;
  /** Call when the canvas size or the page framing changes. */
  resize(framing: PageFraming): void;
  setPaused(paused: boolean): void;
  /** Holds or releases the film in its frame; a released film plays when the scene allows it. */
  setFilmHeld(held: boolean): void;
  /** Plays the envelope animation from the writing desk into the letterbox. */
  postLetter(): void;
  /** Turns the wireframe view on and reports every rendered frame; null turns it off. */
  showConstruction(report: ((reading: SceneReading) => void) | null): void;
  dispose(): void;
}

export type GallerySceneFactory = (
  canvas: HTMLCanvasElement,
  options: GalleryViewOptions
) => Promise<GalleryView>;
