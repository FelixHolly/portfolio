import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  Injector,
  signal,
  viewChild,
  DOCUMENT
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
import { BASE_TITLE, placeFromHash, titleFor } from "../../core/place/places";
import { PlaceService } from "../../core/place/place.service";
import { ViewEnvironment } from "../../core/view-mode/view-environment";
import { ViewModeService } from "../../core/view-mode/view-mode.service";
import { CvLinkComponent } from "../../shared/cv-link/cv-link.component";
import { ArrowDownIconComponent } from "../../shared/icons/arrow-down.icon";
import { ArrowOutIconComponent } from "../../shared/icons/arrow-out.icon";
import { DownloadIconComponent } from "../../shared/icons/download.icon";
import { LetterComponent } from "../../shared/letter/letter.component";
import { RoomLabelComponent } from "../../shared/room-label/room-label.component";
import { GlideOutcome, GlideSpare, ScrollGlide } from "../../shared/scroll/scroll-glide";
import { ViewSwitchComponent } from "../../shared/view-switch/view-switch.component";
import { WallLabelComponent } from "../../shared/wall-label/wall-label.component";
import { BehindPanelComponent } from "./behind/behind-panel.component";
import { BehindSwitchComponent } from "./behind/behind-switch.component";
import { FrameMeter } from "./behind/frame-meter";
import { ContributionsService } from "./contributions/contributions.service";
import { FloorPlanComponent } from "./floor-plan/floor-plan.component";
import { GALLERY_SCENE_FACTORY } from "./gallery-scene.factory";
import { LightboxComponent } from "./lightbox/lightbox.component";
import { RoomTitleCue } from "./room-title/room-title-cue";
import { RoomTitleComponent } from "./room-title/room-title.component";
import { GalleryView, MID_LINE, OPEN_BAND, PageFraming } from "./scene/gallery-view";
import { GLASS } from "./scene/glazing";
import { labelShareOf, LabelSpan, neighbourStop, progressFromScroll, scrollTargetFor } from "./scroll-progress";
import { GallerySound } from "./sound/gallery-sound";
import { SoundSwitchComponent } from "./sound/sound-switch.component";
import { buildStops, GalleryStop } from "./stops";
import { GalleryTour, TourEnding } from "./tour/gallery-tour";
import { TourControlComponent } from "./tour/tour-control.component";

/** Room the fixed header needs above a label that is taller than the screen. */
const HEADER_CLEARANCE = 84;
const CROSS_FADE_MS = 260;
/** How far along the first stride the entrance's own text gives way to the walk. */
const SET_OFF = 0.08;
/** Air kept between the statue and the entrance text above and below it, in pixels. */
const STATUE_CLEARANCE = { above: 22, below: 8 } as const;
/** How far either side of the screen's middle the statue reaches, as a share of the screen's height. */
const STATUE_HALF_WIDTH = 0.2;
/** Breathing room kept between a piece and the label beside it, in pixels. */
const SIDE_GUTTER = 24;
/** Keys must not step the walk while the visitor is typing or operating a control. */
const INTERACTIVE = "input, textarea, select, button, a, dialog, [contenteditable]";
/** Where the scene shows through the page: its empty stretches, and the gaps in the entrance's own layout. */
const BARE = "canvas, main, .stop, .stop--entrance > .label, .entrance-foot, .plaques";
/** A press that travels further than this before it lifts was a drag, not a click, in pixels. */
const CLICK_SLOP = 4;
/** What only a visitor does; the page scrolling says nothing about who moved it. */
const INTENT = ["wheel", "touchmove", "keydown", "pointerdown"] as const;
const COUNT_WORDS = ["no", "one", "two", "three", "four", "five", "six"];
/** The closing view's far end never sits lower than this share of the screen's height, nor right under its top. */
const VISTA_LINE = { highest: 0.06, lowest: 0.6 } as const;
const TOUR_BAR = "app-tour-control";
/** The keys that work the tour's own bar; any other pressed on it is the visitor's step. */
const TOUR_KEYS = ["Enter", " ", "Tab"];
/** Held alone they move nothing, and they begin the shortcuts that only leave the tab, where a tour waits and does not end. */
const MODIFIER_KEYS = ["Shift", "Control", "Alt", "Meta"];
/** Where a visitor writes. A tap into one is no wheel, drag or press, and still no time to be walked away. */
const FIELDS = "input, textarea, select, [contenteditable]";
/** How a visitor moves the page while a tour rests: each takes the walk back from it. */
const TOUR_TAKEOVER = ["wheel", "touchmove", "pointerdown"] as const;
/** Further than this from where its walk ended, in pixels, a resting tour's page was moved by the visitor. */
const TOUR_SLACK = 8;
/** Seconds into its flight at which the posted envelope reaches the slot of the letterbox. */
const AT_THE_SLOT = 1.2;

/** Controls beside the walk: working one neither scrolls the page nor takes a tour's walk from it. */
const TOUR_ASIDE = ".hud, app-behind-switch, app-behind-panel";
/** The one of them that scrolls within itself, so a wheel or a finger moving over it turns no page. */
const TOUR_ASIDE_SCROLLER = "app-behind-panel";

/** Empty at the entrance, which has its own plaque for this, and at the last stop, which leads nowhere. */
function onwardText(stops: readonly GalleryStop[], index: number): string {
  const next = stops[index + 1];
  if (index === 0 || !next) return "";
  if (next.work) return `Next: ${next.work.title}`;
  // A stop further along the same room goes by its own name; the room's was said on the way in
  return next.title && next.room === stops[index].room
    ? `Continue to ${next.title}`
    : `Continue to Room ${next.room.numeral}, ${next.room.name}`;
}

function sameFraming(a: PageFraming, b: PageFraming): boolean {
  return (
    a.labelShare === b.labelShare &&
    a.statueBand[0] === b.statueBand[0] &&
    a.statueBand[1] === b.statueBand[1] &&
    a.vistaLine === b.vistaLine
  );
}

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
  host: { "[class.cursor-pointer]": "pointed() !== null" },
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
  private readonly hud = viewChild.required<ElementRef<HTMLElement>>("hud");
  private readonly lightbox = viewChild.required(LightboxComponent);
  private readonly cvLink = viewChild<ElementRef<HTMLAnchorElement>>("cvLink");
  private readonly tourBar = viewChild(TourControlComponent);

  readonly stops = buildStops(this.works);
  readonly last = this.stops.length - 1;
  readonly letter = this.stops.findIndex((stop) => stop.kind === "correspondence");
  readonly onward = this.stops.map((_, index) => onwardText(this.stops, index));
  readonly title = new RoomTitleCue(this.stops.map((stop) => stop.room));
  readonly developer = DEVELOPER;
  readonly cvHref = CORRESPONDENCE.cvHref;
  readonly links = CORRESPONDENCE.links;
  readonly farewell = this.cvHref
    ? "You have reached the end of the collection, and the catalogue on the stand by the door is my CV, yours to take."
    : "You have reached the end of the collection.";
  readonly entries = VISITOR_ENTRIES;
  readonly year = new Date().getFullYear();
  readonly worksSummary = this.summarise();
  readonly kindLabel = KIND_LABEL;
  /** The year in the window of Room IV, for the sentence that says in words what the glass shows. */
  readonly contributions = inject(ContributionsService);
  readonly glass = GLASS;
  /** Nothing plays by itself for a visitor who asked for less motion or is saving data. */
  private readonly filmsAllowed = !this.reducedMotion && !this.environment.savesData();
  /** The scene plays one film, the first work's that has one; only that work's label carries the control. */
  private readonly filmSlug = this.filmsAllowed ? this.works.find((work) => work.film)?.slug : undefined;
  /** Nothing walks by itself for a visitor who asked for less motion. */
  readonly tourOffered = !this.reducedMotion;
  readonly tour = new GalleryTour(
    this.last,
    { walkTo: (stop, done) => this.tourWalk(stop, done), labelWait: () => this.title.holdsFor },
    (ending) => this.tourEnded(ending),
  );

  /** True while the scene shows its wires and the panel its numbers. It lasts for this visit to the gallery only. */
  readonly behind = signal(false);
  readonly meter = new FrameMeter(this.document.defaultView);
  readonly activeIndex = signal(0);
  /** True while the scene cuts between stops for visitors who asked for reduced motion. */
  readonly fading = signal(false);
  readonly slow = signal(false);
  /** True once the visitor has walked on from the entrance, so its plaques stop floating over the walk. */
  readonly setOff = signal(false);
  readonly filmPaused = signal(false);
  /** The stop of the piece under the mouse, as the scene reports it. */
  readonly pointed = signal<number | null>(null);
  private readonly filmLost = signal(false);
  readonly filmControlFor = computed(() => (this.filmLost() ? undefined : this.filmSlug));
  readonly currentRoom = computed(() => this.stops[this.activeIndex()].room);
  readonly announcement = computed(() => {
    const { room, title } = this.stops[this.activeIndex()];
    const where = room.numeral ? `Room ${room.numeral}, ${room.name}` : room.name;
    return title ? `${where}, ${title}` : where;
  });

  private spans: LabelSpan[] = [];
  private progress = 0;
  private scene?: GalleryView;
  private fadeTarget = 0;
  private fadeTimer = 0;
  private framing: PageFraming = { labelShare: 0, statueBand: OPEN_BAND, vistaLine: MID_LINE };
  private pressedAt?: readonly [x: number, y: number];
  /** Where the mouse last was in the window; the scene cannot see what the page has since put under it. */
  private mouseAt?: readonly [x: number, y: number];
  /** The stop an address opened the gallery at, held there until the visitor first acts, and the layout it was last sent to. */
  private opened?: { stop: number; top?: number; reach?: number };
  /** The stop the last walk set off for; it says where the page is going only while the glide is under way. */
  private walkingTo?: number;
  /** Where the tour's last walk left the page, in pixels from its top; unknown once the layout has moved the page under it. */
  private tourRest?: number;

  constructor() {
    this.viewMode.active.set("gallery");
    const destroyRef = inject(DestroyRef);
    const title = inject(Title);
    const workTitles = Object.fromEntries(this.works.map((work) => [work.slug, work.title]));
    effect(() => title.setTitle(titleFor(this.place.current(), workTitles)));
    effect(() => this.sound.enter(this.currentRoom().id));
    // The privacy page sets no title of its own
    destroyRef.onDestroy(() => title.setTitle(BASE_TITLE));
    afterNextRender(() => this.start(destroyRef));
  }

  /** Walks to a stop; with `focus` the stop's heading takes keyboard focus as the walk sets off. */
  goTo(index: number, focus = false): void {
    this.tour.handBack();
    this.opened = undefined;
    if (focus) this.remember(index);
    this.scrollToStop(index, "smooth");
    if (focus) this.focusHeading(index);
  }

  skipToMain(event: Event): void {
    event.preventDefault();
    this.main().nativeElement.focus();
  }

  visit(place: string): void {
    const index = this.stops.findIndex((stop) => stop.place === place);
    if (index >= 0) this.goTo(index, true);
  }

  letterPosted(): void {
    this.scene?.post();
    this.sound.posted(this.reducedMotion ? 0 : AT_THE_SLOT);
  }

  closerLook(work: Work): void {
    this.lightbox().open(work);
    this.scene?.pointAway();
    this.holdFilm();
    this.sound.hush(true);
    this.tour.hold("lightbox", true);
  }

  lookedCloser(): void {
    this.holdFilm();
    this.sound.hush(false);
    this.tour.hold("lightbox", false);
  }

  startTour(): void {
    if (this.tour.running()) return;
    const from = this.activeIndex();
    this.opened = undefined;
    this.remember(from + 1);
    this.tourRest = this.document.defaultView?.scrollY ?? 0;
    this.tour.start(from);
    // Left on the button that began it, the focus would keep the entrance's text up over the whole walk
    afterNextRender(() => this.tourBar()?.focus(), { injector: this.injector });
  }

  toggleTour(): void {
    if (this.tour.paused()) this.tour.resume();
    else this.tour.pause();
  }

  toggleFilm(): void {
    this.filmPaused.update((paused) => !paused);
    this.holdFilm();
  }

  toggleBehind(): void {
    this.behind.update((on) => !on);
    this.showBehind();
  }

  /**
   * Closed from the panel, which goes and would take the focus with it: a switch in sight takes it, or the stop's heading.
   * Never a switch in another stop's label, where the focus would walk the visitor to that stop.
   */
  closeBehind(): void {
    this.toggleBehind();
    const within = `.hud app-behind-switch button, [data-stop="${this.activeIndex()}"] app-behind-switch button`;
    const shown = Array.from(this.document.querySelectorAll<HTMLElement>(within)).find((button) => button.getClientRects().length > 0);
    if (shown) shown.focus({ preventScroll: true });
    else this.focusHeading(this.activeIndex());
  }

  /** The closer look has the film with its own controls; two should not run at once. */
  holdFilm(): void {
    this.scene?.setFilmHeld(this.filmPaused() || this.lightbox().work() !== null);
  }

  private start(destroyRef: DestroyRef): void {
    const window = this.document.defaultView;
    if (!window) return;
    const root = this.document.documentElement;
    const main = this.main().nativeElement;
    let destroyed = false;

    this.document.getElementById("shell")?.remove();
    root.classList.add("gallery-active");
    this.measure();
    this.restoreFromHash("instant");
    this.syncFromScroll();
    // The shared place outlives a page: coming back to the entrance must not keep the room last visited
    this.place.current.set(this.stops[this.activeIndex()].place);
    this.fadeTarget = this.activeIndex();

    // Labels change height when styles and fonts arrive or the letter shows its errors.
    const remeasure = () => {
      const before = this.framing;
      this.measure();
      if (!sameFraming(before, this.framing)) this.scene?.resize(this.framing);
      this.keepOpening();
      this.tourRest = undefined;
    };
    // A walk moves the scene with every step it takes; the browser's own report of a step comes a frame late
    const onScroll = () => {
      if (this.glide.active) return;
      this.syncFromScroll();
      if (!this.tour.running()) return;
      // Whatever moved the page while the tour rested, it was not the tour: a scrollbar dragged, a control scrolled to.
      // The first report after the layout changed says only where that change left the page
      if (this.tourRest === undefined) this.tourRest = window.scrollY;
      else if (Math.abs(window.scrollY - this.tourRest) > TOUR_SLACK) this.tour.handBack();
    };
    const onIntent = () => (this.opened = undefined);
    const onTakeover = (event: Event) => {
      if (!this.tour.running() || this.worksTour(event) || this.lightbox().work() !== null) return;
      // As for a glide: a mouse pressed on a link or a button is working that control, and a tap is no scroll
      const press = event instanceof PointerEvent ? event : undefined;
      if (press && (press.pointerType !== "mouse" || (press.target instanceof Element && press.target.closest("a, button")))) return;
      this.tour.handBack();
    };
    // Chrome reports every step of a glide as a scroll that ended; the walk is over when the glide is
    const onScrollEnd = () => {
      if (!this.glide.active) this.title.settle();
    };
    const onResize = () => {
      this.measure();
      this.scene?.resize(this.framing);
      this.keepOpening();
      this.syncFromScroll();
      this.tourRest = undefined;
    };
    const onKey = (event: KeyboardEvent) => this.onKey(event);
    const across = (event: MouseEvent) => (event.clientX / root.clientWidth) * 2 - 1;
    const down = (event: MouseEvent) => (event.clientY / window.innerHeight) * 2 - 1;
    const onPointer = (event: PointerEvent) => {
      if (event.pointerType !== "mouse") return;
      this.mouseAt = [event.clientX, event.clientY];
      this.scene?.setPointer((event.clientX / window.innerWidth) * 2 - 1, down(event));
      if (this.overScene(event.target)) this.scene?.pointAt(across(event), down(event));
      else this.scene?.pointAway();
    };
    const onLeave = () => {
      this.mouseAt = undefined;
      this.scene?.pointAway();
    };
    const onPress = (event: PointerEvent) => {
      const counts = event.pointerType === "mouse" && event.button === 0 && this.overScene(event.target);
      this.pressedAt = counts ? [event.clientX, event.clientY] : undefined;
    };
    // A press that began in a label and lifts over the scene is the end of a text selection, not a click
    const onClick = (event: MouseEvent) => {
      const from = this.pressedAt;
      this.pressedAt = undefined;
      if (!from || !this.overScene(event.target)) return;
      if (Math.hypot(event.clientX - from[0], event.clientY - from[1]) > CLICK_SLOP) return;
      this.scene?.click(across(event), down(event));
    };
    const onHash = () => this.restoreFromHash("smooth");
    const onBack = () => this.restoreFromHash("smooth");
    const onVisibility = () => {
      this.scene?.setPaused(this.document.hidden);
      this.tour.hold("hidden", this.document.hidden);
    };
    const onFocus = (event: FocusEvent) => this.followFocus(event);

    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("scrollend", onScrollEnd);
    for (const type of INTENT) window.addEventListener(type, onIntent, { passive: true });
    for (const type of TOUR_TAKEOVER) window.addEventListener(type, onTakeover, { capture: true, passive: true });
    window.addEventListener("resize", onResize);
    window.addEventListener("keydown", onKey);
    window.addEventListener("pointermove", onPointer, { passive: true });
    window.addEventListener("pointerdown", onPress, { passive: true });
    window.addEventListener("click", onClick);
    root.addEventListener("pointerleave", onLeave);
    window.addEventListener("hashchange", onHash);
    window.addEventListener("popstate", onBack);
    this.document.addEventListener("visibilitychange", onVisibility);
    main.addEventListener("focusin", onFocus);

    const resizeObserver = new ResizeObserver(() => {
      remeasure();
      this.syncFromScroll();
    });
    resizeObserver.observe(main);

    // The name and plaques paint first; the 3D scene is built in the frame after.
    let sceneTimer = 0;
    const sceneFrame = window.requestAnimationFrame(() => {
      sceneTimer = window.setTimeout(() => {
        this.openScene()
          .then((scene) => {
            if (destroyed) {
              scene.dispose();
              return;
            }
            this.scene = scene;
            scene.resize(this.framing);
            scene.jumpTo(this.reducedMotion ? this.activeIndex() : this.progress);
            this.holdFilm();
            if (this.behind()) this.showBehind();
          })
          .catch(() => {
            if (!destroyed) void this.viewMode.reportBroken();
          });
      });
    });

    destroyRef.onDestroy(() => {
      destroyed = true;
      root.classList.remove("gallery-active");
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("scrollend", onScrollEnd);
      for (const type of INTENT) window.removeEventListener(type, onIntent);
      for (const type of TOUR_TAKEOVER) window.removeEventListener(type, onTakeover, true);
      window.removeEventListener("resize", onResize);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("pointermove", onPointer);
      window.removeEventListener("pointerdown", onPress);
      window.removeEventListener("click", onClick);
      root.removeEventListener("pointerleave", onLeave);
      window.removeEventListener("hashchange", onHash);
      window.removeEventListener("popstate", onBack);
      this.document.removeEventListener("visibilitychange", onVisibility);
      window.clearTimeout(this.fadeTimer);
      this.tour.dispose();
      this.meter.stop();
      this.glide.cancel();
      this.title.dispose();
      window.clearTimeout(sceneTimer);
      window.cancelAnimationFrame(sceneFrame);
      resizeObserver.disconnect();
      this.scene?.dispose();
    });
  }

  private showBehind(): void {
    if (this.behind()) {
      this.meter.start();
      this.scene?.showConstruction((reading) => this.meter.frame(reading));
    } else {
      this.scene?.showConstruction(null);
      this.meter.stop();
    }
  }

  private openScene(): Promise<GalleryView> {
    return this.createScene(this.canvas().nativeElement, {
      works: this.works.map((work) => ({
        slug: work.slug,
        kind: work.kind,
        images: work.images.map((image) => ({ src: image.src, portrait: image.orientation === "portrait" })),
        film: work.film?.src,
      })),
      portrait: this.developer.portrait.src,
      // A company with several entries in the book is lettered on the board once, as in the catalogue
      visitors: [...new Set(this.entries.map((entry) => entry.company))],
      skills: this.developer.skills,
      contributions: this.contributions.settled,
      catalogue: this.cvHref ? CORRESPONDENCE.addressee : undefined,
      reducedMotion: this.reducedMotion,
      films: this.filmsAllowed,
      onFilmLost: () => this.filmLost.set(true),
      assets: { dracoPath: environment.assets.dracoPath, lionModel: environment.assets.models.heroModel },
      onSlow: () => this.slow.set(true),
      mouseOnScene: () => this.mouseOnScene(),
      onPointed: (stop) => this.pointed.set(stop),
      onChosen: (stop) => this.choose(stop),
      onLampsLit: (lamps, stagger) => this.sound.lampsLit(lamps, stagger),
    });
  }

  private overScene(target: EventTarget | null): boolean {
    return target instanceof Element && target.matches(BARE) && this.lightbox().work() === null;
  }

  /** False once a walk has brought a label under a resting mouse, also while a room's title still holds that label back. */
  private mouseOnScene(): boolean {
    const at = this.mouseAt;
    if (!at) return false;
    const [x, y] = at;
    const index = this.activeIndex();
    // The entrance's label spans the screen and lets the scene through between its parts
    const label = index === 0 ? null : this.main().nativeElement.querySelector(`[data-stop="${index}"] [data-label]`);
    const box = label?.getBoundingClientRect();
    if (box && x >= box.left && x <= box.right && y >= box.top && y <= box.bottom) return false;
    return this.overScene(this.document.elementFromPoint(x, y));
  }

  /** A clicked piece is walked to; one the visitor already stands at opens its closer look, and the statue leads on into Room I. */
  private choose(stop: number): void {
    if (this.lightbox().work() !== null || !this.stops[stop]) return;
    const work = this.stops[stop].work;
    if (stop !== this.activeIndex()) this.goTo(stop, true);
    else if (work) this.closerLook(work);
    else if (stop === 0) this.goTo(1, true);
    // A catalogue taken from the stand is the label's own link followed, so the two cannot download differently
    else if (stop === this.last) this.cvLink()?.nativeElement.click();
  }

  /** Input that is no step of the visitor's: a press, a touch or a button's key on the tour's bar or a control beside the walk, a modifier held alone. */
  private worksTour(event: Event): boolean {
    if (event instanceof KeyboardEvent && MODIFIER_KEYS.includes(event.key)) return true;
    const target = event.target instanceof Element ? event.target : null;
    // The wheel turns the page wherever the mouse rests, and a finger dragged from the header does
    if (event.type === "wheel") return target?.closest(TOUR_ASIDE_SCROLLER) != null;
    if (event.type === "touchmove") return target?.closest(`${TOUR_BAR}, ${TOUR_ASIDE_SCROLLER}`) != null;
    const aside = target?.closest(`${TOUR_BAR}, ${TOUR_ASIDE}`) != null;
    return aside && (!(event instanceof KeyboardEvent) || TOUR_KEYS.includes(event.key));
  }

  private tourWalk(stop: number, done: (outcome: GlideOutcome) => void): void {
    const top = this.restingTop(stop);
    if (top === undefined) return done("interrupted");
    this.walk(
      stop,
      top,
      (event) => this.worksTour(event),
      (outcome) => {
        this.tourRest = this.document.defaultView?.scrollY ?? 0;
        done(outcome);
      },
    );
  }

  private tourEnded(ending: TourEnding): void {
    // The bar goes, and the focus it held would go with it: the stop's heading takes it, as after any walk
    const heldFocus = this.document.activeElement?.closest(TOUR_BAR);
    // Stopped in mid-stride, the walk goes on as the visitor's own, to the stop it was bound for
    const bound = ending === "stopped" && this.glide.active ? this.walkingTo : undefined;
    const aside = this.document.activeElement?.closest(TOUR_ASIDE);
    if (ending === "finished" && !aside) this.focusHeading(this.last);
    else if (heldFocus) this.focusHeading(bound ?? this.activeIndex());
  }

  private measure(): void {
    const scrollY = this.document.defaultView?.scrollY ?? 0;
    const width = this.document.documentElement.clientWidth;
    const height = this.document.defaultView?.innerHeight ?? 0;
    const labels = Array.from(this.main().nativeElement.querySelectorAll<HTMLElement>("[data-label]"));
    const boxes = labels.map((label) => label.getBoundingClientRect());
    this.spans = boxes.map((box) => ({ top: box.top + scrollY, bottom: box.bottom + scrollY }));

    // Scroll snapping rests where the keys and the floor plan land: centred, or under the header when too tall.
    labels.forEach((label, index) => {
      const spare = (height - boxes[index].height) / 2;
      // The page already keeps HEADER_CLEARANCE free above every snap point (scroll-padding-top)
      label.style.scrollMarginTop = `${index === 0 ? 0 : Math.max(spare - HEADER_CLEARANCE, 0)}px`;
    });

    const labelShare = labelShareOf(boxes[1]?.left, width, SIDE_GUTTER);
    this.framing = {
      labelShare,
      statueBand: this.statueBand(labels[0], width, height),
      vistaLine: this.vistaLine(boxes[this.last], labelShare > 0, height),
    };
  }

  /** How far down the screen the closing view's far end sits: in the middle of what the header and the last label leave of its height. */
  private vistaLine(label: DOMRect | undefined, beside: boolean, height: number): number {
    if (!label || height <= 0) return MID_LINE;
    const head = this.hud().nativeElement.getBoundingClientRect().bottom;
    // A label beside the scene takes none of its height; one lying over it rests in the middle, or under the header
    const foot = beside ? height : Math.max((height - label.height) / 2, HEADER_CLEARANCE);
    return Math.min(Math.max((head + foot) / 2 / height, VISTA_LINE.highest), VISTA_LINE.lowest);
  }

  /** The stretch of the first screen the statue is framed in: under the name, above whatever lies across its feet. */
  private statueBand(entrance: HTMLElement | undefined, width: number, height: number): PageFraming["statueBand"] {
    const head = entrance?.querySelector(".entrance-head")?.getBoundingClientRect();
    const foot = entrance?.querySelector(".entrance-foot");
    const origin = entrance?.getBoundingClientRect().top ?? 0;
    if (!head || !foot || height <= 0) return OPEN_BAND;

    // Plaques standing either side of the statue leave it room down to the hint; stacked ones stop it sooner.
    const reach = height * STATUE_HALF_WIDTH;
    const tops = Array.from(foot.querySelectorAll<HTMLElement>(".plaques > *, .hint"))
      .map((element) => element.getBoundingClientRect())
      .filter((box) => box.left < width / 2 + reach && box.right > width / 2 - reach)
      .map((box) => box.top);
    const floor = Math.min(...tops, foot.getBoundingClientRect().bottom);
    return [(head.bottom - origin + STATUE_CLEARANCE.above) / height, (floor - origin - STATUE_CLEARANCE.below) / height];
  }

  /** `top` is the position a walk has just set, which the window may not report yet. */
  private syncFromScroll(top?: number): void {
    const window = this.document.defaultView;
    if (!window) return;

    this.progress = progressFromScroll(top ?? window.scrollY, this.spans, window.innerHeight);
    const index = Math.round(this.progress);
    this.setOff.set(this.progress > SET_OFF);
    if (this.reducedMotion) {
      this.crossFadeTo(index);
    } else {
      this.title.follow(this.progress);
      this.scene?.setProgress(this.progress, this.title.bound);
      this.sound.walked(this.progress);
    }
    if (index !== this.activeIndex()) this.arrive(index);
  }

  private arrive(index: number): void {
    const window = this.document.defaultView;
    const stop = this.stops[index];
    this.activeIndex.set(index);
    this.place.current.set(stop.place);
    // Scrolling past stops only rewrites the current entry; history grows on deliberate jumps alone
    window?.history.replaceState(window.history.state, "", this.urlFor(index));
  }

  /** A deliberate jump leaves a history entry behind, so Back walks to where the visitor came from. */
  private remember(index: number): void {
    const window = this.document.defaultView;
    const stop = this.stops[index];
    if (!window || !stop || index === this.activeIndex()) return;
    window.history.pushState(window.history.state, "", this.urlFor(index));
  }

  private urlFor(index: number): string {
    const location = this.document.location;
    return index === 0 ? location.pathname + location.search : `#${this.stops[index].place}`;
  }

  private crossFadeTo(index: number): void {
    if (index === this.fadeTarget) return;
    const window = this.document.defaultView;
    this.fadeTarget = index;
    this.fading.set(true);
    window?.clearTimeout(this.fadeTimer);
    this.fadeTimer =
      window?.setTimeout(() => {
        this.scene?.jumpTo(index);
        this.fading.set(false);
      }, CROSS_FADE_MS) ?? 0;
  }

  private restoreFromHash(behavior: ScrollBehavior): void {
    const window = this.document.defaultView;
    if (!window) return;
    const place = placeFromHash(
      window.location.hash,
      this.works.map((work) => work.slug),
    );
    // No hash is the entrance, which is where Back lands after the first jump
    const index = window.location.hash.length > 1 ? this.stops.findIndex((stop) => stop.place === place) : 0;
    // Back to the stop a walk has only just left finds the visitor still counted there, and must call that walk back
    if (index < 0 || (index === this.activeIndex() && !this.glide.active)) return;
    this.tour.handBack();

    // Only the address the gallery opens at arrives before the page has its final layout
    this.opened = behavior === "instant" ? { stop: index } : undefined;
    if (this.opened) this.keepOpening();
    else this.scrollToStop(index, behavior);
  }

  private scrollToStop(index: number, behavior: ScrollBehavior): void {
    const window = this.document.defaultView;
    const top = this.restingTop(index);
    if (!window || top === undefined) return;

    if (behavior !== "smooth" || this.reducedMotion) {
      window.scrollTo({ top, behavior: "instant" });
      return;
    }
    // A held key, and the focus a walk hands to its heading, ask again for the stop already being walked to
    if (this.glide.active && index === this.walkingTo) return;
    this.walk(index, top);
  }

  private walk(index: number, top: number, spared?: GlideSpare, ended?: (outcome: GlideOutcome) => void): void {
    this.walkingTo = index;
    this.title.walkTo(index);
    void this.glide
      .to(
        () => this.restingTop(index) ?? top,
        (at) => this.syncFromScroll(at),
        spared,
      )
      // Not every Safari says that scrolling ended, and a page too short for the stop never reaches it
      .then((outcome) => {
        if (outcome === "arrived") this.title.settle();
        ended?.(outcome);
      });
  }

  private restingTop(index: number): number | undefined {
    const window = this.document.defaultView;
    const span = this.spans[index];
    if (!window || !span) return undefined;
    return index === 0 ? 0 : scrollTargetFor(span, window.innerHeight, HEADER_CLEARANCE);
  }

  /** Late styles and fonts move every label, or lengthen a page that was too short to reach the stop. */
  private keepOpening(): void {
    const window = this.document.defaultView;
    const opened = this.opened;
    const top = opened && this.restingTop(opened.stop);
    if (!window || !opened || top === undefined) return;

    const reach = this.document.documentElement.scrollHeight - window.innerHeight;
    if (top === opened.top && reach === opened.reach) return;
    opened.top = top;
    opened.reach = reach;
    window.scrollTo({ top, behavior: "instant" });
  }

  private onKey(event: KeyboardEvent): void {
    if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.key === "Tab") return this.tabOffTourBar(event);
    if (event.shiftKey && event.key !== " ") return;
    // A click inside the open lightbox can leave focus on the page body.
    if (this.document.querySelector("dialog[open]")) return;
    if (event.key === "Escape") {
      // Handled, so the key does not end a walk under way as a takeover: it finishes, as it does under the bar's own stop
      if (this.tour.running()) event.preventDefault();
      this.tour.stop();
      return;
    }
    const target = event.target as Element | null;
    // The tour's bar takes Enter and Space for its buttons; any other key pressed on it is the walk's
    const onTourBar = !!target?.closest?.(TOUR_BAR) && event.key !== " " && event.key !== "Enter";
    if (target?.closest?.(INTERACTIVE) && !onTourBar) return;

    if (event.key === "Home" || event.key === "End") {
      event.preventDefault();
      this.goTo(event.key === "Home" ? 0 : this.last, true);
      return;
    }

    const direction = this.direction(event);
    const index = this.activeIndex();
    if (direction === 0) return;
    // The visitor's own step, wherever it leads and whoever takes it, the page or the browser
    this.tour.handBack();
    if (this.labelRunsOffScreen(index, direction)) {
      // On the last steps of a walk the label is not yet where it is read from: a key pointing the walk's own way waits for it,
      // since the browser's step would end the walk short. One pointing back is the browser's, as it is at rest
      const ahead = (this.restingTop(index) ?? 0) - (this.document.defaultView?.scrollY ?? 0);
      if (this.glide.active && index === this.walkingTo && ahead * direction > 0) event.preventDefault();
      return;
    }

    const next = neighbourStop(this.progress, index, direction);
    // Past either end the browser scrolls as usual.
    if (next < 0 || next > this.last) return;

    event.preventDefault();
    this.goTo(next, true);
  }

  /** In the page's own order the tour's bar comes last, after the foot. Tab leaves it for the label the visitor stands at, and back for the header. */
  private tabOffTourBar(event: KeyboardEvent): void {
    const buttons = Array.from(this.document.querySelectorAll<HTMLElement>(`${TOUR_BAR} button`));
    if (event.target !== (event.shiftKey ? buttons[0] : buttons[buttons.length - 1])) return;
    event.preventDefault();
    if (event.shiftKey) Array.from(this.hud().nativeElement.querySelectorAll<HTMLElement>("a, button")).pop()?.focus();
    else this.focusHeading(this.activeIndex());
  }

  private direction(event: KeyboardEvent): -1 | 0 | 1 {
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

  /** A label taller than the screen is read by ordinary scrolling before the keys move on. */
  private labelRunsOffScreen(index: number, direction: -1 | 1): boolean {
    const window = this.document.defaultView;
    const span = this.spans[index];
    if (!window || !span || index === 0 || Math.abs(this.progress - index) > 0.02) return false;
    if (!this.isTall(span)) return false;

    return direction > 0
      ? span.bottom - window.scrollY > window.innerHeight - 16
      : span.top - window.scrollY < HEADER_CLEARANCE - 1;
  }

  /** Tabbing into another stop's label walks the camera there. */
  private followFocus(event: FocusEvent): void {
    const target = event.target as Element | null;
    if (target?.closest?.(FIELDS)) this.tour.handBack();
    const section = target?.closest<HTMLElement>("[data-stop]");
    const index = Number(section?.dataset["stop"]);
    if (!section || index === this.activeIndex()) return;
    // In a label taller than the screen the browser already scrolled the focused control into view.
    if (!this.isTall(this.spans[index])) this.goTo(index);
  }

  private isTall(span: LabelSpan | undefined): boolean {
    const height = this.document.defaultView?.innerHeight ?? 0;
    return !!span && span.bottom - span.top > height - HEADER_CLEARANCE;
  }

  private focusHeading(index: number): void {
    const heading = this.main()
      .nativeElement.querySelector(`[data-stop="${index}"]`)
      ?.querySelector<HTMLElement>("h1, h2, h3");
    if (!heading) return;
    heading.tabIndex = -1;
    heading.focus({ preventScroll: true });
  }

  private summarise(): string {
    const names: Record<Work["kind"], [singular: string, plural: string]> = {
      commission: ["commission", "commissions"],
      study: ["study", "studies"],
      "self-portrait": ["self-portrait", "self-portraits"],
    };
    const counted = Object.entries(names).flatMap(([kind, [singular, plural]]) => {
      const total = this.works.filter((work) => work.kind === kind).length;
      return total ? [`${COUNT_WORDS[total] ?? total} ${total === 1 ? singular : plural}`] : [];
    });
    if (!counted.length) return "";
    const last = counted[counted.length - 1];
    const text = counted.length > 1 ? `${counted.slice(0, -1).join(", ")} and ${last}` : last;
    return `${text[0].toUpperCase()}${text.slice(1)} ${this.works.length === 1 ? "hangs" : "hang"} on this wall.`;
  }
}
