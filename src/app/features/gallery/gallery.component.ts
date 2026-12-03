import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  DOCUMENT,
  effect,
  ElementRef,
  inject,
  Injector,
  signal,
  viewChild,
} from "@angular/core";
import { DecimalPipe } from "@angular/common";
import { Title } from "@angular/platform-browser";
import { RouterLink } from "@angular/router";
import { environment } from "../../../environments/environment";
import { CORRESPONDENCE } from "../../core/content/correspondence.content";
import { DEVELOPER } from "../../core/content/developer.content";
import { VISITOR_ENTRIES } from "../../core/content/visitors-book.content";
import { KIND_LABEL, Work } from "../../core/content/work.model";
import { WorksService } from "../../core/content/works.service";
import { PlaceService } from "../../core/place/place.service";
import { BASE_TITLE, placeFromHash, titleFor } from "../../core/place/places";
import { ViewEnvironment } from "../../core/view-mode/view-environment";
import { ViewModeService } from "../../core/view-mode/view-mode.service";
import { CvLinkComponent } from "../../shared/cv-link/cv-link.component";
import { ArrowDownIconComponent } from "../../shared/icons/arrow-down.icon";
import { ArrowOutIconComponent } from "../../shared/icons/arrow-out.icon";
import { DownloadIconComponent } from "../../shared/icons/download.icon";
import { LetterComponent } from "../../shared/letter/letter.component";
import { RoomLabelComponent } from "../../shared/room-label/room-label.component";
import { GlideInterruptFilter, GlideOutcome, ScrollGlide } from "../../shared/scroll/scroll-glide";
import { ViewSwitchComponent } from "../../shared/view-switch/view-switch.component";
import { WallLabelComponent } from "../../shared/wall-label/wall-label.component";
import { BehindPanelComponent } from "./behind/behind-panel.component";
import { BehindSwitchComponent } from "./behind/behind-switch.component";
import { FrameMeter } from "./behind/frame-meter";
import { ContributionsService } from "./contributions/contributions.service";
import { FloorPlanComponent } from "./floor-plan/floor-plan.component";
import { GALLERY_SCENE_FACTORY } from "./gallery-scene.factory";
import { nextStopLabel, summariseWorks } from "./label-text";
import { LightboxComponent } from "./lightbox/lightbox.component";
import { isSameFraming, measureFraming } from "./page-framing";
import { RoomTitleCue } from "./room-title/room-title-cue";
import { RoomTitleComponent } from "./room-title/room-title.component";
import { GalleryView, MID_LINE, OPEN_BAND, PageFraming } from "./scene/gallery-view";
import { PANE_COLORS } from "./scene/glazing";
import {
  AT_STOP_TOLERANCE,
  LabelSpan,
  neighbourStop,
  progressFromScroll,
  scrollTargetFor,
} from "./scroll-progress";
import { GallerySound } from "./sound/gallery-sound";
import { SoundSwitchComponent } from "./sound/sound-switch.component";
import { buildStops } from "./stops";
import { GalleryTour, TourEnding } from "./tour/gallery-tour";
import { TourControlComponent } from "./tour/tour-control.component";
import {
  canPressScroll,
  isTourControlEvent,
  TOUR_CONTROL_SELECTOR,
  TOUR_SAFE_SELECTOR,
} from "./tour/tour-input";

/** Space the fixed header needs above a label that is taller than the viewport. */
const HEADER_CLEARANCE_PX = 84;
/** A tall label counts as read to its end once its bottom edge is this close to the viewport's. */
const LABEL_END_MARGIN_PX = 16;
const CROSS_FADE_MS = 260;
/** Route progress beyond which the entrance text is hidden. */
const ENTRANCE_HIDE_PROGRESS = 0.08;
/** Keyboard navigation is ignored while focus is inside one of these. */
const INTERACTIVE_SELECTOR = "input, textarea, select, button, a, dialog, [contenteditable]";
const TEXT_FIELD_SELECTOR = "input, textarea, select, [contenteditable]";
/** Elements through which the canvas is visible; pointer input on them is passed to the scene. */
const SCENE_SURFACE_SELECTOR =
  "canvas, main, .stop, .stop--entrance > .label, .entrance-foot, .plaques";
/** Pointer travel between press and release above which the gesture is a drag, not a click. */
const CLICK_TOLERANCE_PX = 4;
/** Events only a user can cause, unlike scroll events, which scripts and layout cause too. */
const USER_INPUT_EVENTS = ["wheel", "touchmove", "keydown", "pointerdown"] as const;
/** Events with which the user can scroll the page while the tour rests at a stop. */
const TOUR_INTERRUPT_EVENTS = ["wheel", "touchmove", "pointerdown"] as const;
/** Scroll distance from the tour's resting position above which the user must have scrolled. */
const TOUR_SCROLL_TOLERANCE_PX = 8;
/** Seconds after sending at which the envelope animation reaches the letterbox. */
const ENVELOPE_FLIGHT_S = 1.2;

type Point = readonly [x: number, y: number];
type StepDirection = -1 | 0 | 1;

function stepDirection(event: KeyboardEvent): StepDirection {
  switch (event.key) {
    case "ArrowDown":
    case "PageDown":
      return 1;
    case "ArrowUp":
    case "PageUp":
      return -1;
    case " ":
      return event.shiftKey ? -1 : 1;
    default:
      return 0;
  }
}

/**
 * The gallery page. It renders every stop as HTML over a fixed canvas, maps the scroll position
 * to a position on the camera route, and connects the scene to navigation, tour and sound.
 */
@Component({
  selector: "app-gallery",
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DecimalPipe,
    RouterLink,
    ArrowDownIconComponent,
    ArrowOutIconComponent,
    BehindPanelComponent,
    BehindSwitchComponent,
    CvLinkComponent,
    DownloadIconComponent,
    FloorPlanComponent,
    LetterComponent,
    LightboxComponent,
    RoomLabelComponent,
    RoomTitleComponent,
    SoundSwitchComponent,
    TourControlComponent,
    ViewSwitchComponent,
    WallLabelComponent,
  ],
  providers: [GallerySound],
  templateUrl: "./gallery.component.html",
  styleUrl: "./gallery.component.scss",
  host: { "[class.cursor-pointer]": "hoveredStop() !== null" },
})
export class GalleryComponent {
  private readonly document = inject(DOCUMENT);
  private readonly place = inject(PlaceService);
  private readonly viewMode = inject(ViewModeService);
  private readonly createScene = inject(GALLERY_SCENE_FACTORY);
  private readonly environment = inject(ViewEnvironment);
  private readonly glide = inject(ScrollGlide);
  private readonly injector = inject(Injector);
  private readonly sound = inject(GallerySound);
  private readonly reducedMotion = this.environment.prefersReducedMotion();
  private readonly works = inject(WorksService).works();
  private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>("canvas");
  private readonly main = viewChild.required<ElementRef<HTMLElement>>("main");
  private readonly header = viewChild.required<ElementRef<HTMLElement>>("header");
  private readonly lightbox = viewChild.required(LightboxComponent);
  private readonly cvLink = viewChild<ElementRef<HTMLAnchorElement>>("cvLink");
  private readonly tourControl = viewChild(TourControlComponent);

  readonly stops = buildStops(this.works);
  readonly lastIndex = this.stops.length - 1;
  readonly letterIndex = this.stops.findIndex((stop) => stop.kind === "correspondence");
  readonly nextStopLabels = this.stops.map((_, index) => nextStopLabel(this.stops, index));
  readonly roomTitle = new RoomTitleCue(this.stops.map((stop) => stop.room));
  readonly developer = DEVELOPER;
  readonly cvHref = CORRESPONDENCE.cvHref;
  readonly links = CORRESPONDENCE.links;
  readonly exitText = this.cvHref
    ? "You have reached the end of the collection, and the catalogue on the stand by the door is my CV, yours to take."
    : "You have reached the end of the collection.";
  readonly visitorEntries = VISITOR_ENTRIES;
  readonly currentYear = new Date().getFullYear();
  readonly worksSummary = summariseWorks(this.works);
  readonly kindLabel = KIND_LABEL;
  readonly contributions = inject(ContributionsService);
  readonly glassTints = PANE_COLORS;

  /** Films autoplay only without reduced motion and data saver. */
  private readonly filmsAllowed = !this.reducedMotion && !this.environment.prefersReducedData();
  /** The scene plays a single film: that of the first work that has one. */
  private readonly filmSlug = this.filmsAllowed
    ? this.works.find((work) => work.film)?.slug
    : undefined;
  readonly isTourAvailable = !this.reducedMotion;
  readonly tour = new GalleryTour(
    this.lastIndex,
    {
      glideTo: (stop, done) => this.glideForTour(stop, done),
      labelDelayMs: () => this.roomTitle.remainingHoldMs,
    },
    (ending) => this.onTourEnded(ending)
  );

  /** The "Behind the wall" mode: the scene as wireframe plus a panel of render statistics. */
  readonly isConstructionView = signal(false);
  readonly meter = new FrameMeter(this.document.defaultView);
  readonly activeIndex = signal(0);
  /** True while the canvas is faded out for the reduced-motion cut between stops. */
  readonly isFading = signal(false);
  readonly isSlow = signal(false);
  /** True once the user has scrolled past the entrance, which hides its text and buttons. */
  readonly hasLeftEntrance = signal(false);
  readonly isFilmPaused = signal(false);
  /** Index of the stop whose exhibit is under the mouse, as reported by the scene. */
  readonly hoveredStop = signal<number | null>(null);
  private readonly isFilmUnavailable = signal(false);
  /** Slug of the work whose label shows the film's play/pause button. */
  readonly filmControlFor = computed(() => (this.isFilmUnavailable() ? undefined : this.filmSlug));
  readonly currentRoom = computed(() => this.stops[this.activeIndex()].room);
  readonly announcement = computed(() => {
    const { room, title } = this.stops[this.activeIndex()];
    const where = room.numeral ? `Room ${room.numeral}, ${room.name}` : room.name;
    return title ? `${where}, ${title}` : where;
  });

  private labelSpans: LabelSpan[] = [];
  /** Position on the route in stops; 2.5 is halfway between stops 2 and 3. */
  private progress = 0;
  private scene?: GalleryView;
  private fadeTarget = 0;
  private fadeTimer = 0;
  private framing: PageFraming = { labelShare: 0, statueBand: OPEN_BAND, vistaLine: MID_LINE };
  private pressPosition?: Point;
  /** Last mouse position in the viewport, kept because a glide can move a label under it. */
  private mousePosition?: Point;
  /** Stop from the initial URL, re-applied while late layout shifts move it; cleared on input. */
  private initialStop?: { index: number; top?: number; maxScroll?: number };
  /** Stop the current glide is heading for; only meaningful while `glide.active`. */
  private glideTarget?: number;
  /** Scroll position at which the tour last came to rest; undefined after a layout change. */
  private tourScrollTop?: number;

  constructor() {
    this.viewMode.active.set("gallery");
    const destroyRef = inject(DestroyRef);
    const title = inject(Title);
    const workTitles = Object.fromEntries(this.works.map((work) => [work.slug, work.title]));
    effect(() => title.setTitle(titleFor(this.place.current(), workTitles)));
    effect(() => this.sound.setRoom(this.currentRoom().id));
    // The privacy page does not set a title of its own.
    destroyRef.onDestroy(() => title.setTitle(BASE_TITLE));
    afterNextRender(() => this.initialise(destroyRef));
  }

  /** Scrolls to a stop. With `focus`, the stop's heading also receives keyboard focus. */
  goTo(index: number, focus = false): void {
    this.tour.interrupt();
    this.initialStop = undefined;
    if (focus) this.pushHistoryEntry(index);
    this.scrollToStop(index, "smooth");
    if (focus) this.focusHeading(index);
  }

  goToPlace(place: string): void {
    const index = this.stops.findIndex((stop) => stop.place === place);
    if (index >= 0) this.goTo(index, true);
  }

  skipToMain(event: Event): void {
    event.preventDefault();
    this.main().nativeElement.focus();
  }

  onLetterSent(): void {
    this.scene?.postLetter();
    this.sound.playLetter(this.reducedMotion ? 0 : ENVELOPE_FLIGHT_S);
  }

  openLightbox(work: Work): void {
    this.lightbox().open(work);
    this.scene?.pointAway();
    this.updateFilmHold();
    this.sound.setMuted(true);
    this.tour.setHold("lightbox", true);
  }

  onLightboxClosed(): void {
    this.updateFilmHold();
    this.sound.setMuted(false);
    this.tour.setHold("lightbox", false);
  }

  startTour(): void {
    if (this.tour.running()) return;
    const from = this.activeIndex();
    this.initialStop = undefined;
    this.pushHistoryEntry(from + 1);
    this.tourScrollTop = this.document.defaultView?.scrollY ?? 0;
    this.tour.start(from);
    // Focus left on the start button would keep the entrance text visible via :focus-within.
    afterNextRender(() => this.tourControl()?.focus(), { injector: this.injector });
  }

  toggleTour(): void {
    if (this.tour.paused()) this.tour.resume();
    else this.tour.pause();
  }

  toggleFilm(): void {
    this.isFilmPaused.update((paused) => !paused);
    this.updateFilmHold();
  }

  toggleConstructionView(): void {
    this.isConstructionView.update((shown) => !shown);
    this.applyConstructionView();
  }

  /**
   * Closes the construction view from its panel. The panel is removed while it holds focus, so
   * focus moves to a visible switch. A switch in another stop's label would scroll to that stop.
   */
  closeConstructionView(): void {
    this.toggleConstructionView();
    const index = this.activeIndex();
    const button = "app-behind-switch button";
    const candidates = `.hud ${button}, [data-stop="${index}"] ${button}`;
    const visibleSwitch = Array.from(this.document.querySelectorAll<HTMLElement>(candidates)).find(
      (button) => button.getClientRects().length > 0
    );
    if (visibleSwitch) visibleSwitch.focus({ preventScroll: true });
    else this.focusHeading(index);
  }

  private initialise(destroyRef: DestroyRef): void {
    const window = this.document.defaultView;
    if (!window) return;
    const root = this.document.documentElement;

    this.document.getElementById("shell")?.remove();
    root.classList.add("gallery-active");
    this.measureLayout();
    this.restoreFromHash("instant");
    this.syncFromScroll();
    // PlaceService outlives this component and may still hold the place of a previous visit.
    this.place.current.set(this.stops[this.activeIndex()].place);
    this.fadeTarget = this.activeIndex();

    const listeners = new AbortController();
    this.addScrollListeners(window, listeners.signal);
    this.addInputListeners(window, listeners.signal);
    this.addPointerListeners(window, listeners.signal);

    // Labels change height when fonts and styles load or when the contact form shows errors.
    const resizeObserver = new ResizeObserver(() => {
      this.onLayoutChange();
      this.syncFromScroll();
    });
    resizeObserver.observe(this.main().nativeElement);

    const cancelSceneLoad = this.loadSceneAfterFirstPaint(window);

    destroyRef.onDestroy(() => {
      cancelSceneLoad();
      listeners.abort();
      resizeObserver.disconnect();
      root.classList.remove("gallery-active");
      window.clearTimeout(this.fadeTimer);
      this.tour.dispose();
      this.meter.stop();
      this.glide.cancel();
      this.roomTitle.dispose();
      this.scene?.dispose();
    });
  }

  private addScrollListeners(window: Window, signal: AbortSignal): void {
    window.addEventListener("scroll", () => this.onScroll(window), { passive: true, signal });
    window.addEventListener("scrollend", () => this.onScrollEnd(), { signal });
    window.addEventListener("resize", () => this.onResize(), { signal });
    window.addEventListener("hashchange", () => this.restoreFromHash("smooth"), { signal });
    window.addEventListener("popstate", () => this.restoreFromHash("smooth"), { signal });
  }

  private addInputListeners(window: Window, signal: AbortSignal): void {
    const clearInitialStop = () => {
      this.initialStop = undefined;
    };
    for (const type of USER_INPUT_EVENTS) {
      window.addEventListener(type, clearInitialStop, { passive: true, signal });
    }
    // Captured, so the tour is interrupted before any other listener handles the event.
    for (const type of TOUR_INTERRUPT_EVENTS) {
      window.addEventListener(type, (event) => this.onTourInterruptInput(event), {
        capture: true,
        passive: true,
        signal,
      });
    }
    window.addEventListener("keydown", (event) => this.onKey(event), { signal });
    this.document.addEventListener("visibilitychange", () => this.onVisibilityChange(), { signal });
    this.main().nativeElement.addEventListener("focusin", (event) => this.onFocusIn(event), {
      signal,
    });
  }

  private addPointerListeners(window: Window, signal: AbortSignal): void {
    const passive = { passive: true, signal };
    window.addEventListener("pointermove", (event) => this.onPointerMove(event, window), passive);
    window.addEventListener("pointerdown", (event) => this.onPointerDown(event), passive);
    window.addEventListener("click", (event) => this.onClick(event, window), { signal });
    this.document.documentElement.addEventListener("pointerleave", () => this.onPointerLeave(), {
      signal,
    });
  }

  /** Builds the scene one frame after the first paint, so the entrance text renders first. */
  private loadSceneAfterFirstPaint(window: Window): () => void {
    let cancelled = false;
    let timer = 0;
    const frame = window.requestAnimationFrame(() => {
      timer = window.setTimeout(() => void this.loadScene(() => cancelled));
    });
    return () => {
      cancelled = true;
      window.cancelAnimationFrame(frame);
      window.clearTimeout(timer);
    };
  }

  private async loadScene(isCancelled: () => boolean): Promise<void> {
    try {
      const scene = await this.createGalleryScene();
      if (isCancelled()) {
        scene.dispose();
        return;
      }
      this.scene = scene;
      scene.resize(this.framing);
      scene.jumpTo(this.reducedMotion ? this.activeIndex() : this.progress);
      this.updateFilmHold();
      if (this.isConstructionView()) this.applyConstructionView();
    } catch {
      if (!isCancelled()) void this.viewMode.fallBackToCatalogue();
    }
  }

  private createGalleryScene(): Promise<GalleryView> {
    return this.createScene(this.canvas().nativeElement, {
      works: this.works.map((work) => ({
        slug: work.slug,
        kind: work.kind,
        images: work.images.map((image) => ({
          src: image.src,
          portrait: image.orientation === "portrait",
        })),
        film: work.film?.src,
      })),
      portrait: this.developer.portrait.src,
      // A company with several entries appears once, as in the catalogue.
      visitors: [...new Set(this.visitorEntries.map((entry) => entry.company))],
      skills: this.developer.skills,
      contributions: this.contributions.settled,
      catalogue: this.cvHref ? CORRESPONDENCE.addressee : undefined,
      reducedMotion: this.reducedMotion,
      autoplayFilms: this.filmsAllowed,
      onFilmLost: () => this.isFilmUnavailable.set(true),
      assets: {
        dracoPath: environment.assets.dracoPath,
        lionModel: environment.assets.models.heroModel,
      },
      onSlow: () => this.isSlow.set(true),
      isMouseOverScene: () => this.isMouseOverScene(),
      onHover: (stop) => this.hoveredStop.set(stop),
      onSelect: (stop) => this.selectStop(stop),
      onLampsLit: (lamps, stagger) => this.sound.playLampSwitches(lamps, stagger),
    });
  }

  private applyConstructionView(): void {
    if (this.isConstructionView()) {
      this.meter.start();
      this.scene?.showConstruction((reading) => this.meter.recordFrame(reading));
    } else {
      this.scene?.showConstruction(null);
      this.meter.stop();
    }
  }

  /** The lightbox plays the film with its own controls, so the scene's copy is held meanwhile. */
  private updateFilmHold(): void {
    this.scene?.setFilmHeld(this.isFilmPaused() || this.isLightboxOpen());
  }

  private isLightboxOpen(): boolean {
    return this.lightbox().work() !== null;
  }

  private onScroll(window: Window): void {
    // During a glide the scene follows each animation step; scroll events arrive a frame late.
    if (this.glide.active) return;
    this.syncFromScroll();
    if (!this.tour.running()) return;

    // The tour only scrolls through glides, so a scroll while it rests came from the user, e.g.
    // a scrollbar drag. The first scroll after a layout change only records the new position.
    if (this.tourScrollTop === undefined) {
      this.tourScrollTop = window.scrollY;
    } else if (Math.abs(window.scrollY - this.tourScrollTop) > TOUR_SCROLL_TOLERANCE_PX) {
      this.tour.interrupt();
    }
  }

  private onScrollEnd(): void {
    // Chrome fires scrollend after every scripted scroll step, so it is ignored while a glide runs.
    if (!this.glide.active) this.roomTitle.onScrollEnd();
  }

  private onResize(): void {
    this.measureLayout();
    this.scene?.resize(this.framing);
    this.holdInitialStop();
    this.syncFromScroll();
    this.tourScrollTop = undefined;
  }

  /** Re-measures after label heights changed; the scene is resized only if its framing differs. */
  private onLayoutChange(): void {
    const previous = this.framing;
    this.measureLayout();
    if (!isSameFraming(previous, this.framing)) this.scene?.resize(this.framing);
    this.holdInitialStop();
    this.tourScrollTop = undefined;
  }

  private onVisibilityChange(): void {
    this.scene?.setPaused(this.document.hidden);
    this.tour.setHold("hidden", this.document.hidden);
  }

  private onTourInterruptInput(event: Event): void {
    if (!this.tour.running() || isTourControlEvent(event) || this.isLightboxOpen()) return;
    if (event instanceof PointerEvent && !canPressScroll(event)) return;
    this.tour.interrupt();
  }

  private onPointerMove(event: PointerEvent, window: Window): void {
    if (event.pointerType !== "mouse") return;
    this.mousePosition = [event.clientX, event.clientY];
    const [x, y] = this.toCanvasPoint(event, window);
    this.scene?.setPointer((event.clientX / window.innerWidth) * 2 - 1, y);
    if (this.isSceneSurface(event.target)) this.scene?.pointAt(x, y);
    else this.scene?.pointAway();
  }

  private onPointerLeave(): void {
    this.mousePosition = undefined;
    this.scene?.pointAway();
  }

  private onPointerDown(event: PointerEvent): void {
    const isPrimaryMousePress = event.pointerType === "mouse" && event.button === 0;
    this.pressPosition =
      isPrimaryMousePress && this.isSceneSurface(event.target)
        ? [event.clientX, event.clientY]
        : undefined;
  }

  private onClick(event: MouseEvent, window: Window): void {
    const pressPosition = this.pressPosition;
    this.pressPosition = undefined;
    // A press that began inside a label and ends over the scene is a text selection.
    if (!pressPosition || !this.isSceneSurface(event.target)) return;
    const travel = Math.hypot(event.clientX - pressPosition[0], event.clientY - pressPosition[1]);
    if (travel > CLICK_TOLERANCE_PX) return;
    this.scene?.click(...this.toCanvasPoint(event, window));
  }

  /** Maps a viewport position to -1..1 on both axes of the canvas, which excludes the scrollbar. */
  private toCanvasPoint(event: MouseEvent, window: Window): [x: number, y: number] {
    const width = this.document.documentElement.clientWidth;
    return [(event.clientX / width) * 2 - 1, (event.clientY / window.innerHeight) * 2 - 1];
  }

  private isSceneSurface(target: EventTarget | null): boolean {
    return (
      target instanceof Element && target.matches(SCENE_SURFACE_SELECTOR) && !this.isLightboxOpen()
    );
  }

  /**
   * Re-tests a mouse that rested through a glide. False once a label lies under it, including a
   * label that is still hidden behind the room title.
   */
  private isMouseOverScene(): boolean {
    const position = this.mousePosition;
    if (!position) return false;
    const [x, y] = position;
    const index = this.activeIndex();
    // The entrance label spans the viewport and shows the scene between its parts.
    const label =
      index === 0
        ? null
        : this.main().nativeElement.querySelector(`[data-stop="${index}"] [data-label]`);
    const box = label?.getBoundingClientRect();
    if (box && x >= box.left && x <= box.right && y >= box.top && y <= box.bottom) return false;
    return this.isSceneSurface(this.document.elementFromPoint(x, y));
  }

  /** Handles a click on an exhibit: scrolls to its stop, or acts on it when already there. */
  private selectStop(index: number): void {
    const stop = this.stops[index];
    if (this.isLightboxOpen() || !stop) return;
    if (index !== this.activeIndex()) this.goTo(index, true);
    else if (stop.work) this.openLightbox(stop.work);
    else if (index === 0) this.goTo(1, true);
    // The CV stand triggers the label's own link, so both downloads behave identically.
    else if (index === this.lastIndex) this.cvLink()?.nativeElement.click();
  }

  private glideForTour(stop: number, done: (outcome: GlideOutcome) => void): void {
    const top = this.scrollTopFor(stop);
    if (top === undefined) {
      done("interrupted");
      return;
    }
    this.glideToStop(stop, top, isTourControlEvent, (outcome) => {
      this.tourScrollTop = this.document.defaultView?.scrollY ?? 0;
      done(outcome);
    });
  }

  private onTourEnded(ending: TourEnding): void {
    const focused = this.document.activeElement;
    // The tour control is removed with the tour, so focus inside it has to move to a heading.
    const wasOnTourControl = focused?.closest(TOUR_CONTROL_SELECTOR) != null;
    const isOnSafeControl = focused?.closest(TOUR_SAFE_SELECTOR) != null;
    // A tour stopped mid-glide lets the glide finish, so focus goes to the stop it is heading for.
    const destination = ending === "stopped" && this.glide.active ? this.glideTarget : undefined;

    if (ending === "finished" && !isOnSafeControl) this.focusHeading(this.lastIndex);
    else if (wasOnTourControl) this.focusHeading(destination ?? this.activeIndex());
  }

  private measureLayout(): void {
    const window = this.document.defaultView;
    const scrollY = window?.scrollY ?? 0;
    const viewportHeight = window?.innerHeight ?? 0;
    const labels = Array.from(
      this.main().nativeElement.querySelectorAll<HTMLElement>("[data-label]")
    );
    const boxes = labels.map((label) => label.getBoundingClientRect());
    this.labelSpans = boxes.map((box) => ({
      top: box.top + scrollY,
      bottom: box.bottom + scrollY,
    }));

    // Scroll snapping has to rest where keyboard navigation lands: centred, or below the header
    // for a label taller than the viewport. scroll-padding-top already reserves the header.
    labels.forEach((label, index) => {
      const freeSpace = (viewportHeight - boxes[index].height) / 2;
      const margin = index === 0 ? 0 : Math.max(freeSpace - HEADER_CLEARANCE_PX, 0);
      label.style.scrollMarginTop = `${margin}px`;
    });

    this.framing = measureFraming({
      entrance: labels[0],
      sideLabel: boxes[1],
      lastLabel: boxes[this.lastIndex],
      header: this.header().nativeElement,
      headerClearance: HEADER_CLEARANCE_PX,
      viewportWidth: this.document.documentElement.clientWidth,
      viewportHeight,
    });
  }

  /** `top` overrides `window.scrollY`, which can lag behind a position a glide has just set. */
  private syncFromScroll(top?: number): void {
    const window = this.document.defaultView;
    if (!window) return;

    this.progress = progressFromScroll(top ?? window.scrollY, this.labelSpans, window.innerHeight);
    const index = Math.round(this.progress);
    this.hasLeftEntrance.set(this.progress > ENTRANCE_HIDE_PROGRESS);
    if (this.reducedMotion) {
      this.crossFadeTo(index);
    } else {
      this.roomTitle.setProgress(this.progress);
      this.scene?.setProgress(this.progress, this.roomTitle.glideTarget);
      this.sound.updateProgress(this.progress);
    }
    if (index !== this.activeIndex()) this.setActiveStop(index);
  }

  private setActiveStop(index: number): void {
    const window = this.document.defaultView;
    this.activeIndex.set(index);
    this.place.current.set(this.stops[index].place);
    // Scrolling past stops replaces the current history entry; only explicit jumps add entries.
    window?.history.replaceState(window.history.state, "", this.urlFor(index));
  }

  /** Adds a history entry for an explicit jump, so Back returns to the stop the user left. */
  private pushHistoryEntry(index: number): void {
    const window = this.document.defaultView;
    if (!window || !this.stops[index] || index === this.activeIndex()) return;
    window.history.pushState(window.history.state, "", this.urlFor(index));
  }

  private urlFor(index: number): string {
    const location = this.document.location;
    return index === 0 ? location.pathname + location.search : `#${this.stops[index].place}`;
  }

  /** The reduced-motion replacement for the camera glide: fade out, cut to the stop, fade in. */
  private crossFadeTo(index: number): void {
    if (index === this.fadeTarget) return;
    const window = this.document.defaultView;
    this.fadeTarget = index;
    this.isFading.set(true);
    window?.clearTimeout(this.fadeTimer);
    this.fadeTimer =
      window?.setTimeout(() => {
        this.scene?.jumpTo(index);
        this.isFading.set(false);
      }, CROSS_FADE_MS) ?? 0;
  }

  private restoreFromHash(behavior: ScrollBehavior): void {
    const window = this.document.defaultView;
    if (!window) return;
    const slugs = this.works.map((work) => work.slug);
    const place = placeFromHash(window.location.hash, slugs);
    // An empty hash is the entrance, which is where Back leads after the first jump.
    const hasHash = window.location.hash.length > 1;
    const index = hasHash ? this.stops.findIndex((stop) => stop.place === place) : 0;
    // Back to the stop a glide has just left finds it still active and has to reverse the glide.
    if (index < 0 || (index === this.activeIndex() && !this.glide.active)) return;
    this.tour.interrupt();

    // Only the initial URL is applied before the page has its final layout.
    this.initialStop = behavior === "instant" ? { index } : undefined;
    if (this.initialStop) this.holdInitialStop();
    else this.scrollToStop(index, behavior);
  }

  private scrollToStop(index: number, behavior: ScrollBehavior): void {
    const window = this.document.defaultView;
    const top = this.scrollTopFor(index);
    if (!window || top === undefined) return;

    if (behavior !== "smooth" || this.reducedMotion) {
      window.scrollTo({ top, behavior: "instant" });
      return;
    }
    // Key repeat, and the focus handler of a glide's own target, request the same stop again.
    if (this.glide.active && index === this.glideTarget) return;
    this.glideToStop(index, top);
  }

  private glideToStop(
    index: number,
    top: number,
    isExempt?: GlideInterruptFilter,
    onEnd?: (outcome: GlideOutcome) => void
  ): void {
    this.glideTarget = index;
    this.roomTitle.setGlideTarget(index);
    void this.glide
      .to(
        () => this.scrollTopFor(index) ?? top,
        (position) => this.syncFromScroll(position),
        isExempt
      )
      .then((outcome) => {
        // Safari does not always fire scrollend, and a short page may never reach the stop.
        if (outcome === "arrived") this.roomTitle.onScrollEnd();
        onEnd?.(outcome);
      });
  }

  /** The scroll position at which the stop's label is centred, or pinned below the header. */
  private scrollTopFor(index: number): number | undefined {
    const window = this.document.defaultView;
    const span = this.labelSpans[index];
    if (!window || !span) return undefined;
    return index === 0 ? 0 : scrollTargetFor(span, window.innerHeight, HEADER_CLEARANCE_PX);
  }

  /**
   * Re-applies the initial stop after a layout change. Late fonts and styles move every label
   * and can lengthen a page that was too short to reach the stop.
   */
  private holdInitialStop(): void {
    const window = this.document.defaultView;
    const initial = this.initialStop;
    const top = initial && this.scrollTopFor(initial.index);
    if (!window || !initial || top === undefined) return;

    const maxScroll = this.document.documentElement.scrollHeight - window.innerHeight;
    if (top === initial.top && maxScroll === initial.maxScroll) return;
    initial.top = top;
    initial.maxScroll = maxScroll;
    window.scrollTo({ top, behavior: "instant" });
  }

  private onKey(event: KeyboardEvent): void {
    if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.key === "Tab") {
      this.moveFocusFromTourControl(event);
      return;
    }
    if (event.shiftKey && event.key !== " ") return;
    // Focus can be on the body while the lightbox is open, e.g. after a click inside it.
    if (this.document.querySelector("dialog[open]")) return;
    if (event.key === "Escape") {
      // A handled key does not interrupt ScrollGlide, so a glide in progress still finishes.
      if (this.tour.running()) event.preventDefault();
      this.tour.stop();
      return;
    }

    const target = event.target instanceof Element ? event.target : null;
    // On the tour control, Enter and Space press its buttons; every other key navigates.
    const isButtonKey = event.key === " " || event.key === "Enter";
    const navigatesFromTourControl = !!target?.closest(TOUR_CONTROL_SELECTOR) && !isButtonKey;
    if (target?.closest(INTERACTIVE_SELECTOR) && !navigatesFromTourControl) return;

    if (event.key === "Home" || event.key === "End") {
      event.preventDefault();
      this.goTo(event.key === "Home" ? 0 : this.lastIndex, true);
      return;
    }

    const direction = stepDirection(event);
    if (direction === 0) return;
    const index = this.activeIndex();
    // A navigation key is the user's own input, whether this component or the browser handles it.
    this.tour.interrupt();
    if (this.hasMoreLabelToRead(index, direction)) {
      // The browser scrolls a tall label natively. While a glide towards it is still running, a
      // key in the same direction is swallowed, because native scrolling would cut the glide short.
      if (this.isGlidingTowards(index, direction)) event.preventDefault();
      return;
    }

    const next = neighbourStop(this.progress, index, direction);
    // Beyond the first and the last stop the browser scrolls natively.
    if (next < 0 || next > this.lastIndex) return;

    event.preventDefault();
    this.goTo(next, true);
  }

  /**
   * The tour control is last in DOM order, after the footer. Tab leaves it for the active
   * stop's label and Shift+Tab for the header, which is where it sits visually.
   */
  private moveFocusFromTourControl(event: KeyboardEvent): void {
    const buttons = Array.from(
      this.document.querySelectorAll<HTMLElement>(`${TOUR_CONTROL_SELECTOR} button`)
    );
    const edgeButton = event.shiftKey ? buttons[0] : buttons[buttons.length - 1];
    if (event.target !== edgeButton) return;

    event.preventDefault();
    if (event.shiftKey) {
      const headerControls = this.header().nativeElement.querySelectorAll<HTMLElement>("a, button");
      Array.from(headerControls).pop()?.focus();
    } else {
      this.focusHeading(this.activeIndex());
    }
  }

  /** True when a label taller than the viewport has more content to scroll to in `direction`. */
  private hasMoreLabelToRead(index: number, direction: -1 | 1): boolean {
    const window = this.document.defaultView;
    const span = this.labelSpans[index];
    const isAtStop = Math.abs(this.progress - index) <= AT_STOP_TOLERANCE;
    if (!window || !span || index === 0 || !isAtStop) return false;
    if (!this.isTallerThanViewport(span)) return false;

    return direction > 0
      ? span.bottom - window.scrollY > window.innerHeight - LABEL_END_MARGIN_PX
      : span.top - window.scrollY < HEADER_CLEARANCE_PX - 1;
  }

  private isGlidingTowards(index: number, direction: -1 | 1): boolean {
    if (!this.glide.active || index !== this.glideTarget) return false;
    const remaining = (this.scrollTopFor(index) ?? 0) - (this.document.defaultView?.scrollY ?? 0);
    return remaining * direction > 0;
  }

  /** Scrolls to the stop whose label received focus, so tabbing moves through the gallery. */
  private onFocusIn(event: FocusEvent): void {
    const target = event.target instanceof Element ? event.target : null;
    if (target?.closest(TEXT_FIELD_SELECTOR)) this.tour.interrupt();
    const section = target?.closest<HTMLElement>("[data-stop]");
    const index = Number(section?.dataset["stop"]);
    if (!section || index === this.activeIndex()) return;
    // The browser has already scrolled a control inside a tall label into view.
    if (!this.isTallerThanViewport(this.labelSpans[index])) this.goTo(index);
  }

  private isTallerThanViewport(span: LabelSpan | undefined): boolean {
    const viewportHeight = this.document.defaultView?.innerHeight ?? 0;
    return !!span && span.bottom - span.top > viewportHeight - HEADER_CLEARANCE_PX;
  }

  private focusHeading(index: number): void {
    const heading = this.main()
      .nativeElement.querySelector(`[data-stop="${index}"]`)
      ?.querySelector<HTMLElement>("h1, h2, h3");
    if (!heading) return;
    heading.tabIndex = -1;
    heading.focus({ preventScroll: true });
  }
}
