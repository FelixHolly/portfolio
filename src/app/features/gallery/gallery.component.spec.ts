import { provideLocationMocks } from "@angular/common/testing";
import { ComponentFixture, TestBed } from "@angular/core/testing";
import { By } from "@angular/platform-browser";
import { provideRouter } from "@angular/router";
import { CORRESPONDENCE } from "../../core/content/correspondence.content";
import { DEVELOPER } from "../../core/content/developer.content";
import { Work } from "../../core/content/work.model";
import { WORKS } from "../../core/content/works.content";
import { WorksService } from "../../core/content/works.service";
import { PlaceService } from "../../core/place/place.service";
import { ViewEnvironment } from "../../core/view-mode/view-environment";
import { ViewModeService } from "../../core/view-mode/view-mode.service";
import { EmailService } from "../../core/email/email.service";
import { LetterComponent } from "../../shared/letter/letter.component";
import { FakeScrollGlide } from "../../shared/scroll/fake-scroll-glide";
import { ScrollGlide } from "../../shared/scroll/scroll-glide";
import { FakeViewEnvironment } from "../../core/view-mode/fake-view-environment";
import { ContributionYear } from "./contributions/contribution-year";
import { ContributionsService } from "./contributions/contributions.service";
import { GALLERY_SCENE_FACTORY } from "./gallery-scene.factory";
import { GalleryComponent } from "./gallery.component";
import { LightboxComponent } from "./lightbox/lightbox.component";
import { TITLE_HOLD_MS } from "./room-title/room-title-cue";
import { GallerySceneFactory, GalleryView, GalleryViewOptions, SceneReading } from "./scene/gallery-view";
import { DOOR_XS, pieceSlots, SKILL_PLAQUES, WALL_THICKNESS } from "./scene/layout";
import { GallerySound } from "./sound/gallery-sound";
import { TOUR_REST_MS } from "./tour/gallery-tour";

const SITE_TITLE = "Felix Hollndonner, Technical Lead and Full-Stack Developer";

/** Lets the first paint, the deferred scene start and its promise all run. */
function sceneStarted(): Promise<void> {
  return new Promise((resolve) => requestAnimationFrame(() => setTimeout(() => setTimeout(resolve, 0), 0)));
}

// Chrome drops history calls once a page makes too many in a few seconds, so the address is only reset when a spec changed it.
function clearHash(): void {
  if (location.hash) history.replaceState(null, "", location.pathname);
}

describe("GalleryComponent", () => {
  let fixture: ComponentFixture<GalleryComponent>;
  let element: HTMLElement;
  let environment: FakeViewEnvironment;
  let scene: jasmine.SpyObj<GalleryView>;
  let factory: jasmine.Spy<GallerySceneFactory>;
  let options: GalleryViewOptions | undefined;
  /** A hanging other than the real one, for the specs that need it; provided afresh so it cannot outlive its spec. */
  let collection: Work[] | undefined;
  let scrollTo: jasmine.Spy;
  let scrollY: jasmine.Spy | undefined;
  let glide: FakeScrollGlide;
  /** Every walk the page sets off on: a glide it asks for, as against a jump made with `scrollTo`. */
  let walk: jasmine.Spy<FakeScrollGlide["to"]>;
  let placeLeftBehind: string | undefined;
  /** The year the window is glazed with; none unless a spec gives one, so no spec waits on the snapshot. */
  let year: ContributionYear | null;

  function mount(): void {
    fixture = TestBed.createComponent(GalleryComponent);
    element = fixture.nativeElement;
    // First in the page, as on the site: under the test runner's report the entrance's snap point lies off the top, and Chrome scrolls to it
    document.body.prepend(element);
    fixture.detectChanges();
  }

  async function open(sceneFails = false): Promise<void> {
    scene = jasmine.createSpyObj<GalleryView>("GalleryView", ["setProgress", "jumpTo", "setPointer", "pointAt", "pointAway", "click", "resize", "setPaused", "setFilmHeld", "post", "dispose"]);
    factory = jasmine.createSpy("factory").and.callFake((_canvas: HTMLCanvasElement, received: GalleryViewOptions) => {
      options = received;
      return sceneFails ? Promise.reject(new Error("no WebGL")) : Promise.resolve(scene);
    });
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        // The page drives the real address bar itself; a router listening to it too would rewrite the URL between specs
        provideLocationMocks(),
        { provide: ViewEnvironment, useValue: environment },
        { provide: GALLERY_SCENE_FACTORY, useValue: factory },
        { provide: ScrollGlide, useValue: glide },
        { provide: EmailService, useValue: jasmine.createSpyObj<EmailService>("EmailService", ["sendContactEmail"]) },
        { provide: ContributionsService, useValue: { year: () => year, settled: Promise.resolve(year) } },
        ...(collection ? [{ provide: WorksService, useValue: { works: () => collection } }] : []),
      ],
    });
    if (placeLeftBehind) TestBed.inject(PlaceService).current.set(placeLeftBehind);
    mount();
    await fixture.whenStable();
    await sceneStarted();
    fixture.detectChanges();
  }

  function press(key: string, init: KeyboardEventInit = {}, target: EventTarget = document.body): KeyboardEvent {
    const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...init });
    target.dispatchEvent(event);
    return event;
  }

  // The page itself may rest a little off its top, so a faked position is counted from the document, not from the window.
  function labelBox(index: number): { top: number; bottom: number } {
    const box = element.querySelector(`[data-stop="${index}"] [data-label]`)!.getBoundingClientRect();
    const scrolled = document.documentElement.scrollTop;
    return { top: box.top + scrolled, bottom: box.bottom + scrolled };
  }

  /**
   * `window.scrollTo` is stubbed and the glide is a fake, so nothing moves the page. This reports a position the way
   * the page learns of it: from the step of its own walk while one is under way, from the browser otherwise.
   */
  function standAt(top: number): void {
    scrollY ??= spyOnProperty(window, "scrollY");
    scrollY.and.returnValue(top);
    if (glide.active) glide.step(top);
    else window.dispatchEvent(new Event("scroll"));
    fixture.detectChanges();
  }

  /** The position that centres a stop's label on the screen. */
  function centreOf(index: number): number {
    const label = labelBox(index);
    return (label.top + label.bottom) / 2 - window.innerHeight / 2;
  }

  function arriveAt(index: number): void {
    standAt(centreOf(index));
  }

  function expectStill(context = ""): void {
    expect(walk).withContext(context).not.toHaveBeenCalled();
    expect(scrollTo).withContext(context).not.toHaveBeenCalled();
  }

  function forgetMoves(): void {
    walk.calls.reset();
    scrollTo.calls.reset();
  }

  beforeEach(() => {
    environment = new FakeViewEnvironment();
    options = undefined;
    collection = undefined;
    scrollY = undefined;
    placeLeftBehind = undefined;
    year = null;
    clearHash();
    window.scrollTo({ top: 0, behavior: "instant" });
    scrollTo = spyOn(window, "scrollTo");
    glide = new FakeScrollGlide();
    walk = spyOn(glide, "to").and.callThrough();
  });

  afterEach(() => {
    fixture.destroy();
    element.remove();
    clearHash();
    // The runner's report alone can be taller than the window, and other specs take the page to be at its top
    scrollTo.and.callThrough();
    window.scrollTo({ top: 0, behavior: "instant" });
  });

  describe("what is on the page", () => {
    beforeEach(() => open());

    it("renders every stop as real content in walking order, not only inside the canvas", () => {
      const headings = Array.from(element.querySelectorAll("main [data-stop]")).map((section) =>
        section.querySelector("h1, h2, h3")?.textContent?.trim(),
      );

      expect(headings).toEqual([
        "Felix Hollndonner",
        "The Developer",
        "Skills",
        "The Works",
        "Küchenschelle",
        "WheelWallet",
        "ReLoo",
        "This Gallery",
        "Visitors' Book",
        "Write to me",
        "The Exit",
      ]);
    });

    it("hides the canvas from assistive technology", () => {
      expect(element.querySelector("canvas")?.getAttribute("aria-hidden")).toBe("true");
    });

    it("makes Room I's first label the about text: greeting, bio, where the developer is based", () => {
      const label = element.querySelector('[data-stop="1"] [data-label]')!;

      expect(label.querySelector("h3")?.textContent?.trim()).toBe(DEVELOPER.greeting);
      for (const paragraph of DEVELOPER.bio) expect(label.textContent).toContain(paragraph);
      expect(label.textContent).toContain(DEVELOPER.location);
      expect(label.textContent).toContain(DEVELOPER.viennaLine);
    });

    it("leaves the skills to their own stop: the about label has no line listing the stack", () => {
      const label = element.querySelector('[data-stop="1"] [data-label]')!;
      const bio = DEVELOPER.bio.join(" ");

      for (const tool of DEVELOPER.skills.flatMap((group) => [...group.tools]).filter((tool) => !bio.includes(tool))) {
        expect(label.textContent).withContext(tool).not.toContain(tool);
      }
      expect(Array.from(label.querySelectorAll("p")).some((line) => line.textContent!.includes("TypeScript"))).toBeFalse();
    });

    it("ends the about label with the way on to the skills, named by their own title and not the room's", () => {
      const controls = element.querySelectorAll('[data-stop="1"] [data-label] *');
      const last = controls[controls.length - 1].closest("button");

      expect(last?.classList.contains("onward")).toBeTrue();
      expect(last?.textContent?.trim()).toBe("Continue to Skills");
    });

    it("keeps the skills label short: a heading, one sentence and the way on to Room II", () => {
      const label = element.querySelector('[data-stop="2"] [data-label]')!;
      const seen = Array.from(label.children).filter((child) => !child.classList.contains("sr-only"));

      expect(label.querySelector("app-room-label")).toBeNull();
      expect(seen.map((child) => child.tagName)).toEqual(["H3", "P", "DIV"]);
      expect(label.querySelector("h3")?.textContent?.trim()).toBe("Skills");
      expect(label.querySelector("p")?.textContent?.trim()).toBe(
        "The tools behind the works in the next room, grouped by where they sit in an application.",
      );
      expect(label.querySelector(".onward")?.textContent?.trim()).toBe("Continue to Room II, The Works");
    });

    it("lists the four groups and their tools in the skills label for those who cannot see the wall", () => {
      const hidden = element.querySelector('[data-stop="2"] [data-label] .sr-only')!;
      const groups = Array.from(hidden.querySelectorAll(":scope > ul > li"));

      expect(groups.length).toBe(4);
      expect(groups.map((group) => group.firstChild?.textContent?.trim())).toEqual(DEVELOPER.skills.map((group) => group.area));
      expect(groups.map((group) => Array.from(group.querySelectorAll("ul > li")).map((tool) => tool.textContent!.trim()))).toEqual(
        DEVELOPER.skills.map((group) => [...group.tools]),
      );
      expect(hidden.closest("[aria-hidden]")).toBeNull();
    });

    it("says nothing else about the tools where the wall can be seen", () => {
      const label = element.querySelector('[data-stop="2"] [data-label]')!;
      const seen = Array.from(label.children)
        .filter((child) => !child.classList.contains("sr-only"))
        .map((child) => child.textContent)
        .join(" ");

      for (const tool of DEVELOPER.skills.flatMap((group) => [...group.tools])) expect(seen).withContext(tool).not.toContain(tool);
    });

    it("summarises the wall and offers a jump to each work", () => {
      const room = element.querySelector('[data-stop="3"]')!;

      expect(room.textContent).toContain("One commission, two studies and one self-portrait hang on this wall.");
      expect(Array.from(room.querySelectorAll(".work-list button")).map((button) => button.textContent!.replace(/\s+/g, " ").replace(" ,", ",").trim())).toEqual([
        "Küchenschelle, Commission",
        "WheelWallet, Study",
        "ReLoo, Study",
        "This Gallery, Self-portrait",
      ]);
    });

    it("gives every work a closer look, the commission a live link and the self-portrait its code", () => {
      const closer = Array.from(element.querySelectorAll("button")).filter((button) => button.textContent?.trim() === "Closer look");

      expect(closer.length).toBe(4);
      expect(Array.from(element.querySelectorAll("app-wall-label a")).map((link) => link.getAttribute("href"))).toEqual([
        "https://kuechenschelle.at",
        "https://github.com/FelixHolly/treejs-portfolio",
      ]);
    });

    it("offers the way on at the foot of every label but the entrance and the exit, naming where it leads", () => {
      const waysOn = Array.from(element.querySelectorAll("main [data-stop]")).map(
        (section) => section.querySelector(".onward")?.textContent?.trim() ?? null,
      );

      expect(waysOn).toEqual([
        null,
        "Continue to Skills",
        "Continue to Room II, The Works",
        "Next: Küchenschelle",
        "Next: WheelWallet",
        "Next: ReLoo",
        "Next: This Gallery",
        "Continue to Room III, Visitors' Book",
        "Continue to Room IV, Correspondence",
        "Continue to The Exit",
        null,
      ]);
    });

    it("draws the way on's arrow as an icon and keeps it beside a work's closer look", () => {
      const waysOn = Array.from(element.querySelectorAll(".onward"));
      const foot = element.querySelector('[data-stop="5"] .label-foot')!;

      expect(waysOn.every((wayOn) => wayOn.querySelector("app-icon-arrow-down svg[aria-hidden='true']"))).toBeTrue();
      expect(Array.from(foot.querySelectorAll("button")).map((button) => button.textContent!.trim())).toEqual([
        "Closer look",
        "Next: ReLoo",
      ]);
    });

    it("carries the letter form and never an email address", () => {
      expect(element.querySelector("#letter-message")).not.toBeNull();
      expect(element.querySelector('a[href^="mailto:"]')).toBeNull();
    });

    it("starts at the entrance: plan, live region and shared place agree", () => {
      expect(element.querySelector(".stop--active")?.getAttribute("data-stop")).toBe("0");
      expect(element.querySelector("app-floor-plan [aria-current]")?.textContent).toContain("Entrance");
      expect(element.querySelector("[aria-live]")?.textContent?.trim()).toBe("Entrance");
      expect(TestBed.inject(PlaceService).current()).toBe("entrance");
    });

    it("shows the entrance text until the visitor walks on", () => {
      expect(element.querySelector(".stop--entrance")?.classList.contains("stop--left")).toBeFalse();

      fixture.componentInstance.setOff.set(true);
      fixture.detectChanges();

      expect(element.querySelector(".stop--entrance")?.classList.contains("stop--left")).toBeTrue();
      expect(element.querySelector('[data-stop="1"]')?.classList.contains("stop--left")).toBeFalse();
    });

    it("sets the line over the name as the static shell in index.html paints it, in the entrance's lighter stone and nowhere else", () => {
      const eyebrow = element.querySelector(".stop--entrance .entrance-head .eyebrow")!;

      expect(eyebrow.className).toBe("eyebrow eyebrow-entrance");
      expect(eyebrow.nextElementSibling).toBe(element.querySelector("h1"));
      expect(Array.from(element.querySelectorAll(".eyebrow-entrance"))).toEqual([eyebrow]);
    });

    it("offers the arrow keys in its hint in a part a touch screen can drop", () => {
      const hint = element.querySelector(".hint")!;

      expect(hint.textContent).toBe("Scroll, or use the arrow keys, to walk through");
      expect(hint.querySelector(".keys")?.textContent).toBe(", or use the arrow keys,");
    });

    it("tells the app the gallery is on screen and marks the page for scroll snapping", () => {
      expect(TestBed.inject(ViewModeService).active()).toBe("gallery");
      expect(document.documentElement.classList.contains("gallery-active")).toBeTrue();
    });
  });

  describe("the scene", () => {
    it("is started after the first paint with the collection and assets", async () => {
      await open();

      expect(factory).toHaveBeenCalledTimes(1);
      expect(factory.calls.mostRecent().args[0]).toBe(element.querySelector("canvas")!);
      expect(options?.works.map((work) => `${work.kind}:${work.slug}:${work.images.length}`)).toEqual([
        "commission:kuechenschelle:3",
        "study:wheelwallet:1",
        "study:reloo:1",
        "self-portrait:this-gallery:1",
      ]);
      expect(options?.works[1].images[0].portrait).toBeTrue();
      expect(options?.portrait).toBe(DEVELOPER.portrait.src);
      expect(options?.visitors).toEqual(["Polypoint AG", "Eurotours"]);
      expect(options?.assets.lionModel).toMatch(/\.glb$/);
      expect(options?.reducedMotion).toBeFalse();
      expect(options?.works.map((work) => work.film)).toEqual(["assets/works/kuechenschelle-film.webm", undefined, undefined, undefined]);
      expect(options?.films).toBeTrue();
      expect(scene.setFilmHeld.calls.allArgs()).toEqual([[false]]);
      expect(scene.resize).toHaveBeenCalled();
      expect(scene.jumpTo).toHaveBeenCalledTimes(1);
      expect(scene.jumpTo.calls.mostRecent().args[0]).toBeCloseTo(0, 2);
    });

    it("is given one skill area for each plaque on Room I's wall, none with more tools than a plaque has lines", async () => {
      await open();

      expect(options?.skills.length).toBe(SKILL_PLAQUES.count);
      expect(options?.skills).toBe(DEVELOPER.skills);
      expect(options?.skills.map((group) => group.area)).toEqual(["Backend", "Frontend", "Data and operations", "Quality"]);
      expect(options?.skills[0].tools).toEqual(["Java", "Spring Boot", "Spring Security", "Keycloak", "JPA and Hibernate", "REST APIs"]);
      expect(Math.max(...(options?.skills ?? []).map((group) => group.tools.length))).toBe(SKILL_PLAQUES.lines);
    });

    it("is told where the entrance text leaves room for the statue: under the name, above the foot", async () => {
      await open();

      const { labelShare, statueBand } = scene.resize.calls.mostRecent().args[0];
      const [top, bottom] = statueBand;
      const entrance = element.querySelector<HTMLElement>("[data-label]")!.getBoundingClientRect();
      const name = element.querySelector(".entrance-head")!.getBoundingClientRect();
      const foot = element.querySelector(".entrance-foot")!.getBoundingClientRect();

      expect(labelShare).toBeGreaterThanOrEqual(0);
      expect(labelShare).toBeLessThanOrEqual(0.6);
      expect(top * window.innerHeight).toBeGreaterThan(name.bottom - entrance.top);
      expect(bottom * window.innerHeight).toBeLessThan(foot.bottom - entrance.top);
      expect(bottom).toBeGreaterThan(top);
    });

    it("measures the statue's band the same wherever the page happens to be scrolled", async () => {
      await open();
      const before = scene.resize.calls.mostRecent().args[0].statueBand;

      element.querySelector<HTMLElement>("main")!.style.transform = "translateY(-240px)";
      window.dispatchEvent(new Event("resize"));
      const after = scene.resize.calls.mostRecent().args[0].statueBand;

      expect(after[0]).toBeCloseTo(before[0], 6);
      expect(after[1]).toBeCloseTo(before[1], 6);
    });

    it("posts the envelope once a letter has gone, and not before", async () => {
      await open();
      const letter = fixture.debugElement.query(By.directive(LetterComponent)).componentInstance as LetterComponent;

      expect(scene.post).not.toHaveBeenCalled();
      letter.posted.emit();

      expect(scene.post).toHaveBeenCalledTimes(1);
    });

    it("shows a dismissible notice when the scene reports a slow device", async () => {
      await open();

      options!.onSlow();
      fixture.detectChanges();
      const notice = element.querySelector(".notice")!;
      expect(notice.textContent).toContain("running slowly");
      expect(notice.querySelector("app-view-switch button")?.getAttribute("aria-label")).toBe("Read the catalogue");

      notice.querySelector<HTMLButtonElement>('button[aria-label="Dismiss this notice"]')!.click();
      fixture.detectChanges();
      expect(element.querySelector(".notice")).toBeNull();
    });

    it("falls back to the catalogue when the scene cannot start", async () => {
      const reportBroken = spyOn(ViewModeService.prototype, "reportBroken").and.resolveTo(true);

      await open(true);

      expect(reportBroken).toHaveBeenCalledTimes(1);
    });

    it("follows the mouse for the look-around, ignoring touch", async () => {
      await open();

      window.dispatchEvent(new PointerEvent("pointermove", { pointerType: "touch", clientX: 10, clientY: 10 }));
      expect(scene.setPointer).not.toHaveBeenCalled();

      window.dispatchEvent(new PointerEvent("pointermove", { pointerType: "mouse", clientX: window.innerWidth, clientY: 0 }));
      expect(scene.setPointer).toHaveBeenCalledOnceWith(1, -1);
    });

    it("is disposed and the page mark removed when the visitor leaves", async () => {
      await open();

      fixture.destroy();

      expect(scene.dispose).toHaveBeenCalledTimes(1);
      expect(document.documentElement.classList.contains("gallery-active")).toBeFalse();
      press("ArrowDown");
      expectStill();
    });

    it("ends a walk still under way when the visitor leaves, so it cannot scroll the page that comes next", async () => {
      await open();
      element.querySelector<HTMLButtonElement>(".to-letter")!.click();
      expect(glide.active).toBeTrue();

      fixture.destroy();

      expect(glide.active).toBeFalse();
    });

    it("is disposed at once if it arrives after the visitor already left", async () => {
      let deliver!: (view: GalleryView) => void;
      await open();
      factory.and.returnValue(new Promise<GalleryView>((resolve) => (deliver = resolve)));
      fixture.destroy();
      element.remove();
      scene.dispose.calls.reset();

      mount();
      await sceneStarted();
      fixture.destroy();
      deliver(scene);
      await Promise.resolve();
      await Promise.resolve();

      expect(scene.dispose).toHaveBeenCalledTimes(1);
      expect(scene.jumpTo.calls.count()).toBe(1);
    });

    it("is told where the page has scrolled to, bound nowhere further while the visitor scrolls by hand", async () => {
      await open();

      arriveAt(2);

      expect(scene.setProgress.calls.mostRecent().args).toEqual([2, undefined]);
    });

    it("is told which stop a walk the page began is bound for, at every stop passed on the way, until the walk gets there", async () => {
      await open();
      const letterStop = fixture.componentInstance.letter;

      element.querySelector<HTMLButtonElement>(".to-letter")!.click();
      arriveAt(3);
      expect(scene.setProgress.calls.mostRecent().args).toEqual([3, letterStop]);

      await glide.arrive();
      expect(scene.setProgress.calls.mostRecent().args).toEqual([letterStop, undefined]);
    });

    it("is moved by every step of a walk, from the position the step set and not from what the window reports", async () => {
      await open();
      const letterStop = fixture.componentInstance.letter;
      scrollY = spyOnProperty(window, "scrollY").and.returnValue(0);
      element.querySelector<HTMLButtonElement>(".to-letter")!.click();
      scene.setProgress.calls.reset();

      glide.step(centreOf(2));
      expect(scene.setProgress.calls.allArgs()).toEqual([[2, letterStop]]);

      glide.step(centreOf(5));
      expect(scene.setProgress.calls.allArgs()).toEqual([
        [2, letterStop],
        [5, letterStop],
      ]);
      expect(fixture.componentInstance.activeIndex()).toBe(5);
      expect(location.hash).toBe("#works/wheelwallet");
    });

    it("keeps a walk aimed at its stop while the labels still move, as late styles and fonts move them", async () => {
      await open();
      element.querySelector<HTMLButtonElement>(".to-letter")!.click();
      const before = glide.target!;

      const main = element.querySelector("main")!;
      main.insertBefore(document.createElement("div"), main.firstChild).style.height = "240px";
      window.dispatchEvent(new Event("resize"));

      expect(glide.target).toBeCloseTo(before + 240, 3);
    });

    it("is not moved by the browser's own reports while a walk is under way: they can name a step already left behind", async () => {
      await open();
      const letterStop = fixture.componentInstance.letter;
      element.querySelector<HTMLButtonElement>(".to-letter")!.click();
      glide.step(centreOf(5));
      scene.setProgress.calls.reset();

      scrollY = spyOnProperty(window, "scrollY").and.returnValue(centreOf(4));
      window.dispatchEvent(new Event("scroll"));

      expect(scene.setProgress).not.toHaveBeenCalled();
      expect(fixture.componentInstance.activeIndex()).toBe(5);

      await glide.interrupt();
      scrollY.and.returnValue(centreOf(6));
      window.dispatchEvent(new Event("scroll"));

      expect(scene.setProgress.calls.allArgs()).withContext("once the visitor has taken over").toEqual([[6, letterStop]]);
      expect(fixture.componentInstance.activeIndex()).toBe(6);
    });
  });

  describe("walking with the keyboard", () => {
    beforeEach(() => open());

    for (const key of ["ArrowDown", "PageDown", " "]) {
      it(`steps forward on "${key}" and moves focus to the next stop's heading`, () => {
        const event = press(key);

        expect(event.defaultPrevented).toBeTrue();
        expect(walk).toHaveBeenCalledTimes(1);
        expect(glide.target).toBeGreaterThan(0);
        expect(scrollTo).withContext("a glide, not a jump").not.toHaveBeenCalled();
        expect(document.activeElement?.textContent?.trim()).toBe("The Developer");
      });
    }

    it("walks on through the repeats of a held key: the walk under way is left alone, and the next begins where it ends", async () => {
      // At the foot of the portrait's label, read to its end: the keys walk on from there even where it is taller than the screen
      standAt(labelBox(1).bottom - window.innerHeight + 20);
      press("ArrowDown");
      const skills = glide.target!;

      expect(press("ArrowDown", { repeat: true }).defaultPrevented).toBeTrue();
      press("ArrowDown", { repeat: true });
      expect(walk).withContext("while still walking to the skills").toHaveBeenCalledTimes(1);
      expect(glide.target).toBe(skills);

      scrollY!.and.returnValue(skills);
      await glide.arrive();
      const repeat = press("ArrowDown", { repeat: true });

      expect(repeat.defaultPrevented).toBeTrue();
      expect(walk).toHaveBeenCalledTimes(2);
      expect(glide.target).toBeGreaterThan(skills);
      expect(document.activeElement?.textContent?.trim()).toBe("The Works");
    });

    it("holds a walking key back on the last steps of a walk to a label taller than the screen, then leaves it to the browser to read on", async () => {
      spyOnProperty(window, "innerHeight").and.returnValue(150);
      press("ArrowDown");
      const rest = glide.target!;
      // The camera has arrived, the page has a few pixels to go: left to the browser now, the key would scroll and end the walk here
      standAt(labelBox(1).top - 0.6 * 150 + 1);
      expect(fixture.componentInstance.activeIndex()).toBe(1);

      const onTheWay = press("ArrowDown", { repeat: true });

      expect(onTheWay.defaultPrevented).toBeTrue();
      expect(walk).toHaveBeenCalledTimes(1);
      expect(glide.active).toBeTrue();

      scrollY!.and.returnValue(rest);
      await glide.arrive();
      expect(press("ArrowDown", { repeat: true }).defaultPrevented).withContext("standing at the label").toBeFalse();
      expect(walk).toHaveBeenCalledTimes(1);
    });

    it("holds back only a key that points the walk's own way: one pointing back on those last steps is the browser's, as at rest", () => {
      spyOnProperty(window, "innerHeight").and.returnValue(150);
      standAt(labelBox(2).top - 84);
      press("ArrowUp");
      // Walking up, the portrait's label has reached the top of the screen and is 84 pixels short of where it rests
      standAt(labelBox(1).top);
      expect(fixture.componentInstance.activeIndex()).toBe(1);

      expect(press("ArrowUp", { repeat: true }).defaultPrevented).toBeTrue();
      expect(press("ArrowDown").defaultPrevented).toBeFalse();
      expect(walk).toHaveBeenCalledTimes(1);
    });

    it("sets off again for the same stop once the visitor has broken the walk off", async () => {
      press("ArrowDown");
      const developer = glide.target;
      standAt(developer! / 2);

      await glide.interrupt();
      press("ArrowDown");

      expect(walk).toHaveBeenCalledTimes(2);
      expect(glide.target).toBe(developer);
    });

    it("turns back to the stop left behind when the other key is pressed on the way", () => {
      press("ArrowDown");
      standAt(glide.target! / 2);

      press("ArrowUp");

      expect(walk).toHaveBeenCalledTimes(2);
      expect(glide.target).toBe(0);
      expect(document.activeElement?.textContent?.trim()).toBe("Felix Hollndonner");
    });

    it("leaves the keys alone at the first stop when walking backwards", () => {
      for (const init of [{ key: "ArrowUp" }, { key: "PageUp" }, { key: " ", shiftKey: true }]) {
        expect(press(init.key, init).defaultPrevented).toBeFalse();
      }
      expectStill();
    });

    it("jumps to the last and first stop on End and Home", () => {
      press("End");
      expect(document.activeElement?.textContent?.trim()).toBe("The Exit");

      press("Home");
      expect(glide.target).toBe(0);
      expect(document.activeElement?.textContent?.trim()).toBe("Felix Hollndonner");
    });

    for (const init of [{ ctrlKey: true }, { metaKey: true }, { altKey: true }, { shiftKey: true }]) {
      it(`ignores ArrowDown with ${Object.keys(init)[0]}`, () => {
        expect(press("ArrowDown", init).defaultPrevented).toBeFalse();
        expectStill();
      });
    }

    for (const selector of ["#letter-message", "#letter-name", "app-floor-plan button", ".wordmark", "app-wall-label a", ".onward", ".to-letter", ".hud app-cv-link a", ".tour-start", '[data-stop="10"] a[download]']) {
      it(`never steals keys from ${selector}`, () => {
        const target = element.querySelector(selector)!;

        expect(press(" ", {}, target).defaultPrevented).toBeFalse();
        expect(press("ArrowDown", {}, target).defaultPrevented).toBeFalse();
        expectStill();
      });
    }

    it("stands still while the closer look is open, even with focus on the page body", async () => {
      element.querySelector<HTMLButtonElement>('[data-stop="4"] .view-switch')!.click();
      fixture.detectChanges();
      await fixture.whenStable();
      forgetMoves();

      expect(press("ArrowDown").defaultPrevented).toBeFalse();
      expectStill();

      element.querySelector("dialog")!.close();
    });

    it("ignores unrelated keys", () => {
      expect(press("a").defaultPrevented).toBeFalse();
      expect(press("Enter").defaultPrevented).toBeFalse();
      expectStill();
    });
  });

  describe("wayfinding", () => {
    beforeEach(() => open());

    it("walks to a room from the floor plan and focuses its heading", () => {
      element.querySelectorAll<HTMLButtonElement>("app-floor-plan button")[3].click();

      expect(walk).toHaveBeenCalledTimes(1);
      expect(document.activeElement?.textContent?.trim()).toBe("Visitors' Book");
    });

    it("walks to a work from the Room II list", () => {
      element.querySelectorAll<HTMLButtonElement>('[data-stop="3"] button')[2].click();

      expect(document.activeElement?.textContent?.trim()).toBe("ReLoo");
    });

    it("walks on from a label's foot to the next stop, focuses its heading and leaves a history entry", () => {
      element.querySelector<HTMLButtonElement>('[data-stop="1"] .onward')!.click();

      expect(walk).toHaveBeenCalledTimes(1);
      expect(glide.target).toBeGreaterThan(0);
      expect(scrollTo).withContext("a glide, not a jump").not.toHaveBeenCalled();
      expect(document.activeElement?.textContent?.trim()).toBe("Skills");
      expect(location.hash).toBe("#developer/skills");
    });

    it("walks on from the skills into Room II", () => {
      element.querySelector<HTMLButtonElement>('[data-stop="2"] .onward')!.click();

      expect(document.activeElement?.textContent?.trim()).toBe("The Works");
      expect(location.hash).toBe("#works");
    });

    it("walks to the skills when their address is typed, and to the portrait from the floor plan's Room I", () => {
      history.replaceState(null, "", "#developer/skills");
      window.dispatchEvent(new HashChangeEvent("hashchange"));
      const skills = glide.target!;

      element.querySelectorAll<HTMLButtonElement>("app-floor-plan button")[1].click();

      expect(skills).toBeGreaterThan(0);
      expect(glide.target).toBeLessThan(skills);
      expect(document.activeElement?.textContent?.trim()).toBe("The Developer");
    });

    it("stays in Room I at the skills: the plan and the caption keep the room, the live region adds the stop", () => {
      arriveAt(2);

      expect(element.querySelector("app-floor-plan [aria-current]")?.textContent).toContain("Room I, The Developer");
      expect(element.querySelector("app-floor-plan .caption")?.textContent?.trim()).toBe("Room I · The Developer");
      expect(element.querySelector("[aria-live]")?.textContent?.trim()).toBe("Room I, The Developer, Skills");
      expect(TestBed.inject(PlaceService).current()).toBe("developer/skills");
      expect(location.hash).toBe("#developer/skills");
    });

    it("walks on from the last work into Room III", () => {
      element.querySelector<HTMLButtonElement>('[data-stop="7"] .onward')!.click();

      expect(document.activeElement?.textContent?.trim()).toBe("Visitors' Book");
      expect(location.hash).toBe("#visitors-book");
    });

    it("walks to the letter from the header and focuses its heading", () => {
      element.querySelector<HTMLButtonElement>(".hud .to-letter")!.click();

      expect(glide.target).toBeGreaterThan(0);
      expect(document.activeElement?.textContent?.trim()).toBe("Write to me");
      expect(location.hash).toBe("#correspondence");
    });

    it("offers the letter from the header everywhere but at the letter itself", () => {
      expect(element.querySelector(".hud .to-letter")?.textContent?.trim()).toBe("Write to me");

      arriveAt(8);
      expect(element.querySelector(".hud .to-letter")).not.toBeNull();

      arriveAt(9);
      expect(element.querySelector(".hud .to-letter")).toBeNull();
      expect(element.querySelector(".hud app-view-switch")).not.toBeNull();

      arriveAt(10);
      expect(element.querySelector(".hud .to-letter")).not.toBeNull();
    });

    it("enters from the plaque and returns from the exit and the wordmark", () => {
      element.querySelector<HTMLButtonElement>(".plaque")!.click();
      expect(document.activeElement?.textContent?.trim()).toBe("The Developer");

      const back = Array.from(element.querySelectorAll<HTMLButtonElement>('[data-stop="10"] button')).find((button) => button.textContent?.trim() === "Back to the entrance")!;
      back.click();
      expect(glide.target).toBe(0);

      element.querySelector<HTMLButtonElement>(".wordmark")!.click();
      expect(document.activeElement?.textContent?.trim()).toBe("Felix Hollndonner");
    });

    it("moves focus to the content from the skip link without navigating", () => {
      const link = element.querySelector<HTMLAnchorElement>(".skip-link")!;
      const event = new MouseEvent("click", { bubbles: true, cancelable: true });

      link.dispatchEvent(event);

      expect(event.defaultPrevented).toBeTrue();
      expect(document.activeElement?.id).toBe("main");
    });

    it("walks the camera to a stop when focus lands inside its label", () => {
      spyOnProperty(window, "innerHeight").and.returnValue(4000);
      element.querySelector<HTMLElement>('[data-stop="1"]')!.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));

      expect(walk).toHaveBeenCalledTimes(1);
    });

    it("leaves the browser's own focus scrolling alone in a label taller than the screen", () => {
      spyOnProperty(window, "innerHeight").and.returnValue(150);
      element.querySelector<HTMLElement>('[data-stop="8"]')!.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));

      expectStill();
    });

    it("does not re-walk when focus moves within the stop the visitor is at", () => {
      element.querySelector<HTMLElement>('[data-stop="0"] .plaque')!.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));

      expectStill();
    });

    it("walks to the stop named by a hash typed into the address bar, and ignores unknown ones", () => {
      history.replaceState(null, "", "#works/reloo");
      window.dispatchEvent(new HashChangeEvent("hashchange"));
      expect(walk).toHaveBeenCalledTimes(1);

      forgetMoves();
      history.replaceState(null, "", "#attic");
      window.dispatchEvent(new HashChangeEvent("hashchange"));
      expectStill();
    });

    it("leaves a history entry on a deliberate jump, so Back returns to the stop before", () => {
      const push = spyOn(history, "pushState").and.callThrough();

      element.querySelectorAll<HTMLButtonElement>("app-floor-plan button")[3].click();

      expect(push).toHaveBeenCalledTimes(1);
      expect(location.hash).toBe("#visitors-book");
    });

    it("adds no history entry when asked to walk to the stop the visitor is already at", () => {
      const push = spyOn(history, "pushState").and.callThrough();

      element.querySelector<HTMLButtonElement>(".wordmark")!.click();

      expect(push).not.toHaveBeenCalled();
    });

    it("walks back to the entrance when Back returns to the address without a hash", () => {
      history.replaceState(null, "", "#works");
      window.dispatchEvent(new HashChangeEvent("hashchange"));
      forgetMoves();
      fixture.componentInstance.activeIndex.set(2);

      history.replaceState(null, "", location.pathname);
      window.dispatchEvent(new PopStateEvent("popstate"));

      expect(walk).toHaveBeenCalledTimes(1);
      expect(glide.target).toBe(0);
    });

    it("walks back when Back returns to the stop a walk has only just left, where the visitor is still counted", () => {
      window.dispatchEvent(new PopStateEvent("popstate"));
      expectStill("standing at the entrance, with no walk under way");

      element.querySelector<HTMLButtonElement>(".to-letter")!.click();
      expect(fixture.componentInstance.activeIndex()).toBe(0);
      forgetMoves();
      history.replaceState(null, "", location.pathname);
      window.dispatchEvent(new PopStateEvent("popstate"));

      expect(walk).toHaveBeenCalledTimes(1);
      expect(glide.target).toBe(0);
    });

    it("pauses the scene while the tab is hidden", () => {
      document.dispatchEvent(new Event("visibilitychange"));

      expect(scene.setPaused).toHaveBeenCalledOnceWith(document.hidden);
    });
  });

  describe("the gallery hung in itself", () => {
    beforeEach(() => open());

    it("stands at its own stop in Room II, the last work before the visitors' book", () => {
      const stop = element.querySelector('[data-stop="7"]')!;

      expect(stop.querySelector("h3")?.textContent?.trim()).toBe("This Gallery");
      expect(stop.querySelector(".room-number")?.textContent?.trim()).toBe("Self-portrait");
      expect(stop.classList.contains("stop--hop")).toBeTrue();
      expect(element.querySelector('[data-stop="8"] h2')?.textContent?.trim()).toBe("Visitors' Book");
    });

    it("fits on the wall of Room II with the works before it, a metre short of the wall to Room III", () => {
      const slots = pieceSlots(options!.works);
      const last = slots[slots.length - 1];

      expect(last.slug).toBe("this-gallery");
      expect(last.centre.x + last.span / 2).toBeLessThan(DOOR_XS[2] - WALL_THICKNESS / 2 - 1);
    });

    it("links to its code and not to a live site, since the visitor is standing in it", () => {
      const links = Array.from(element.querySelectorAll<HTMLAnchorElement>('[data-stop="7"] a'));

      expect(links.length).toBe(1);
      expect(links[0].textContent).toContain("View the code");
      expect(links[0].getAttribute("href")).toBe("https://github.com/FelixHolly/treejs-portfolio");
      expect(links[0].target).toBe("_blank");
      expect(links[0].rel).toContain("noopener");
    });

    it("is walked to from the Room II list, which leaves its own address behind for Back", () => {
      element.querySelectorAll<HTMLButtonElement>('[data-stop="3"] button')[3].click();

      expect(walk).toHaveBeenCalledTimes(1);
      expect(document.activeElement?.textContent?.trim()).toBe("This Gallery");
      expect(location.hash).toBe("#works/this-gallery");
    });

    for (const [form, hash] of [
      ["the gallery's", "#works/this-gallery"],
      ["the catalogue's", "#works-this-gallery"],
    ]) {
      it(`is walked to when its address is typed in ${form} form`, () => {
        history.replaceState(null, "", hash);
        window.dispatchEvent(new HashChangeEvent("hashchange"));

        expect(walk).toHaveBeenCalledTimes(1);
        expect(glide.target).toBeGreaterThan(0);
      });
    }

    it("keeps the floor plan and the live region in Room II while the visitor stands at it", () => {
      fixture.componentInstance.activeIndex.set(7);
      fixture.detectChanges();

      expect(element.querySelector("app-floor-plan [aria-current]")?.textContent).toContain("Room II, The Works");
      expect(element.querySelector("[aria-live]")?.textContent?.trim()).toBe("Room II, The Works");
      expect(element.querySelector(".stop--active h3")?.textContent?.trim()).toBe("This Gallery");
    });

    it("opens a closer look at its three pictures, each described", async () => {
      element.querySelector<HTMLButtonElement>('[data-stop="7"] .view-switch')!.click();
      fixture.detectChanges();
      await fixture.whenStable();
      const dialog = element.querySelector("dialog")!;
      const pictures = Array.from(dialog.querySelectorAll("img"));

      expect(dialog.open).toBeTrue();
      expect(dialog.querySelector("h2")?.textContent?.trim()).toBe("This Gallery");
      expect(pictures.map((picture) => picture.getAttribute("src")?.split("/").pop())).toEqual([
        "this-gallery-entrance.webp",
        "this-gallery-room-1.webp",
        "this-gallery-room-4.webp",
      ]);
      expect(pictures.every((picture) => picture.alt.length > 10)).toBeTrue();

      dialog.close();
    });
  });

  describe("the summary of the wall", () => {
    const hang = (...kinds: Work["kind"][]): Work[] =>
      kinds.map((kind, index) => ({
        slug: `piece-${index}`,
        title: `Piece ${index}`,
        kind,
        year: "2026",
        materials: [],
        role: "Alone.",
        problem: "A question.",
        built: "A draft.",
        images: [{ src: "assets/works/reloo.webp", alt: "A screen", caption: "Fig.", orientation: "portrait" }],
      }));

    async function summaryOf(works: Work[]): Promise<string | undefined> {
      collection = works;
      await open();
      return element.querySelector('[data-stop="3"] .grid-subtext')?.textContent?.trim();
    }

    const collections: [string, Work[], string][] = [
      ["one work", hang("self-portrait"), "One self-portrait hangs on this wall."],
      ["several of one kind", hang("study", "study", "study"), "Three studies hang on this wall."],
      ["two kinds", hang("study", "self-portrait", "study"), "Two studies and one self-portrait hang on this wall."],
      [
        "three kinds, named in the same order however they hang",
        hang("self-portrait", "study", "commission", "self-portrait", "commission"),
        "Two commissions, one study and two self-portraits hang on this wall.",
      ],
      ["more works than there are number words", hang(...Array<Work["kind"]>(7).fill("study")), "7 studies hang on this wall."],
      ["an empty wall", [], ""],
    ];

    for (const [name, works, sentence] of collections) {
      it(`reads naturally for ${name}`, async () => {
        expect(await summaryOf(works)).toBe(sentence);
        expect(element.querySelectorAll('[data-stop="3"] li').length).toBe(works.length);
      });
    }
  });

  describe("the tab title", () => {
    it("is the site's own at the entrance, even when the visitor left another room behind on an earlier page", async () => {
      placeLeftBehind = "correspondence";

      await open();

      expect(TestBed.inject(PlaceService).current()).toBe("entrance");
      expect(document.title).toBe(SITE_TITLE);
    });
  });

  describe("the tab title", () => {
    beforeEach(() => open());

    it("is the site's own at the entrance", () => {
      expect(document.title).toBe(SITE_TITLE);
    });

    it("names the room or the work the visitor has walked to", () => {
      arriveAt(2);
      expect(document.title).toBe("Skills - Felix Hollndonner");

      arriveAt(3);
      expect(document.title).toBe("The Works - Felix Hollndonner");

      arriveAt(4);
      expect(document.title).toBe("Küchenschelle - Felix Hollndonner");

      arriveAt(9);
      expect(document.title).toBe("Correspondence - Felix Hollndonner");
    });

    it("follows the shared place, whoever moves it", () => {
      TestBed.inject(PlaceService).current.set("visitors-book");
      fixture.detectChanges();

      expect(document.title).toBe("Visitors' Book - Felix Hollndonner");
    });

    it("is the site's own again once the visitor leaves the gallery", () => {
      arriveAt(1);
      expect(document.title).toBe("The Developer - Felix Hollndonner");

      fixture.destroy();

      expect(document.title).toBe(SITE_TITLE);
    });
  });

  describe("arriving with a hash", () => {
    it("opens at the named stop without animating", async () => {
      history.replaceState(null, "", "#visitors-book");

      await open();

      expect(scrollTo.calls.first().args[0].behavior).toBe("instant");
      expect(scrollTo.calls.first().args[0].top).toBeGreaterThan(0);
      expect(walk).not.toHaveBeenCalled();
    });

    it("opens at the skills when their address is the one shared", async () => {
      history.replaceState(null, "", "#developer/skills");

      await open();

      expect(scrollTo).toHaveBeenCalledTimes(1);
      expect(scrollTo.calls.first().args[0].behavior).toBe("instant");
      expect(scrollTo.calls.first().args[0].top).toBeGreaterThan(0);
    });

    it("understands the catalogue's older anchors", async () => {
      history.replaceState(null, "", "#contact");

      await open();

      expect(scrollTo).toHaveBeenCalledTimes(1);
    });

    // Few openings for many expectations: every one of them writes to the address bar, and Chrome drops such calls when a page makes too many
    describe("while the page still settles", () => {
      const main = () => element.querySelector<HTMLElement>("main")!;
      const root = document.documentElement;
      const nextFrame = () => new Promise<void>((resolve) => requestAnimationFrame(() => setTimeout(resolve, 0)));

      // The page really scrolls here, and nothing but the page itself may keep it at a stop
      beforeEach(() => {
        scrollTo.and.callThrough();
        root.style.scrollSnapType = "none";
        root.style.overflowAnchor = "none";
      });

      afterEach(() => {
        root.style.removeProperty("scroll-snap-type");
        root.style.removeProperty("overflow-anchor");
      });

      /** Opens the gallery at an address and returns where the page came to rest. */
      async function openAt(hash: string): Promise<number> {
        history.replaceState(null, "", hash);
        await open();
        await nextFrame();
        scrollTo.calls.reset();
        return window.scrollY;
      }

      /** Moves every label down the page, as a stylesheet or a font arriving late does, and lets the page notice. */
      async function labelsMove(by: number): Promise<void> {
        const spacer = main().querySelector<HTMLElement>("[data-spacer]") ?? main().insertBefore(document.createElement("div"), main().firstChild);
        spacer.dataset["spacer"] = "";
        spacer.style.height = `${by}px`;
        await nextFrame();
        await nextFrame();
      }

      it("stays with the stop its address named each time the labels move, until the visitor first acts", async () => {
        const top = await openAt("#visitors-book");
        expect(location.hash).toBe("#visitors-book");
        expect(top).toBeGreaterThan(0);

        window.dispatchEvent(new Event("scroll"));
        await nextFrame();
        expect(scrollTo).withContext("while nothing moves").not.toHaveBeenCalled();

        await labelsMove(900);
        fixture.detectChanges();
        expect(Math.abs(window.scrollY - (top + 900))).withContext("the labels moved once").toBeLessThan(2);
        expect(scrollTo.calls.mostRecent().args[0].behavior).toBe("instant");
        expect(location.hash).toBe("#visitors-book");
        expect(document.title).toBe("Visitors' Book - Felix Hollndonner");

        await labelsMove(400);
        expect(Math.abs(window.scrollY - (top + 400))).withContext("and again").toBeLessThan(2);

        // Near enough to stay at the stop, so that no address is written for leaving it
        window.dispatchEvent(new WheelEvent("wheel"));
        window.scrollBy({ top: -60, behavior: "instant" });
        await nextFrame();
        scrollTo.calls.reset();
        await labelsMove(460);
        expect(scrollTo).withContext("after the visitor scrolled").not.toHaveBeenCalled();
        expect(Math.abs(window.scrollY - (top + 340))).toBeLessThan(2);
      });

      it("reaches the stop once a page that was too short for it has grown", async () => {
        const top = await openAt("#visitors-book");
        // Where a short page would have stopped the opening scroll: no one acted, so the stop is still owed
        window.scrollTo({ top: top - 300, behavior: "instant" });
        await nextFrame();

        await labelsMove(10);

        expect(Math.abs(window.scrollY - (top + 10))).toBeLessThan(2);
        expect(location.hash).toBe("#visitors-book");
      });

      for (const type of ["keydown", "pointerdown", "touchmove"]) {
        it(`lets go at the visitor's first ${type}, so a label that grows later moves nothing under them`, async () => {
          await openAt("#visitors-book");

          window.dispatchEvent(new Event(type));
          await labelsMove(200);

          expect(scrollTo).not.toHaveBeenCalled();
        });
      }

      it("lets go when the visitor walks on, here by tabbing into another stop's label", async () => {
        await openAt("#visitors-book");

        element.querySelector('[data-stop="2"] .onward')!.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
        expect(walk).toHaveBeenCalledTimes(1);
        await labelsMove(60);

        expect(scrollTo).not.toHaveBeenCalled();
      });

      it("holds nothing for a visitor who arrived at the entrance", async () => {
        await open();

        await labelsMove(900);

        expect(scrollTo).not.toHaveBeenCalled();
        expect(window.scrollY).toBe(0);
      });
    });
  });

  describe("the film in the commission's frame", () => {
    const control = () => element.querySelector<HTMLButtonElement>(".film-toggle");

    describe("when films may play", () => {
      beforeEach(() => open());

      it("offers a way to pause it in the commission's label, between the closer look and the way on", () => {
        const foot = element.querySelector('[data-stop="4"] .label-foot')!;

        expect(Array.from(foot.querySelectorAll("button")).map((button) => button.textContent!.trim())).toEqual([
          "Closer look",
          "Pause the film",
          "Next: WheelWallet",
        ]);
      });

      it("offers it only for the work that has a film", () => {
        expect(element.querySelectorAll(".film-toggle").length).toBe(1);
        for (const stop of [5, 6, 7]) {
          expect(element.querySelector(`[data-stop="${stop}"] .film-toggle`)).withContext(`stop ${stop}`).toBeNull();
        }
      });

      it("pauses the film in the scene and turns into the way to play it again", () => {
        control()!.click();
        fixture.detectChanges();

        expect(scene.setFilmHeld.calls.mostRecent().args).toEqual([true]);
        expect(control()!.textContent!.trim()).toBe("Play the film");

        control()!.click();
        fixture.detectChanges();

        expect(scene.setFilmHeld.calls.mostRecent().args).toEqual([false]);
        expect(control()!.textContent!.trim()).toBe("Pause the film");
      });

      it("says its state in its name alone, with a drawn icon that assistive technology skips", () => {
        expect(control()!.hasAttribute("aria-pressed")).toBeFalse();
        expect(control()!.hasAttribute("aria-label")).toBeFalse();
        expect(control()!.type).toBe("button");
        expect(control()!.querySelector("svg[aria-hidden='true'] path")).not.toBeNull();

        const pauseIcon = control()!.querySelector("path")!.getAttribute("d");
        control()!.click();
        fixture.detectChanges();

        expect(control()!.querySelector("path")!.getAttribute("d")).not.toBe(pauseIcon);
      });

      it("is a target of at least 24 pixels", () => {
        const box = control()!.getBoundingClientRect();

        expect(box.height).toBeGreaterThanOrEqual(24);
        expect(box.width).toBeGreaterThanOrEqual(24);
      });

      it("never steals the walking keys", () => {
        expect(press(" ", {}, control()!).defaultPrevented).toBeFalse();
        expect(press("ArrowDown", {}, control()!).defaultPrevented).toBeFalse();
        expectStill();
      });

      it("holds the film while the closer look is open and lets it go when that closes", async () => {
        element.querySelector<HTMLButtonElement>('[data-stop="4"] .view-switch')!.click();
        fixture.detectChanges();
        await fixture.whenStable();

        expect(scene.setFilmHeld.calls.mostRecent().args).toEqual([true]);

        const dialog = element.querySelector("dialog")!;
        const closed = new Promise((resolve) => dialog.addEventListener("close", resolve, { once: true }));
        dialog.close();
        await closed;

        expect(scene.setFilmHeld.calls.mostRecent().args).toEqual([false]);
      });

      it("keeps a film the visitor paused paused after the closer look closes", async () => {
        control()!.click();
        element.querySelector<HTMLButtonElement>('[data-stop="4"] .view-switch')!.click();
        fixture.detectChanges();
        await fixture.whenStable();

        const dialog = element.querySelector("dialog")!;
        const closed = new Promise((resolve) => dialog.addEventListener("close", resolve, { once: true }));
        dialog.close();
        await closed;

        expect(scene.setFilmHeld.calls.allArgs()).toEqual([[false], [true], [true], [true]]);
      });
    });

    it("tells a scene that arrives late that the visitor already paused the film", async () => {
      let deliver!: (view: GalleryView) => void;
      await open();
      const late = jasmine.createSpyObj<GalleryView>("GalleryView", ["setProgress", "jumpTo", "setPointer", "pointAt", "pointAway", "click", "resize", "setPaused", "setFilmHeld", "post", "dispose"]);
      factory.and.returnValue(new Promise<GalleryView>((resolve) => (deliver = resolve)));
      fixture.destroy();
      element.remove();

      mount();
      await fixture.whenStable();
      await sceneStarted();
      control()!.click();
      expect(late.setFilmHeld).not.toHaveBeenCalled();

      deliver(late);
      await sceneStarted();

      expect(late.setFilmHeld).toHaveBeenCalledOnceWith(true);
    });

    it("holds the film in a scene that arrives after the closer look was opened", async () => {
      let deliver!: (view: GalleryView) => void;
      await open();
      const late = jasmine.createSpyObj<GalleryView>("GalleryView", ["setProgress", "jumpTo", "setPointer", "pointAt", "pointAway", "click", "resize", "setPaused", "setFilmHeld", "post", "dispose"]);
      factory.and.returnValue(new Promise<GalleryView>((resolve) => (deliver = resolve)));
      fixture.destroy();
      element.remove();

      mount();
      await fixture.whenStable();
      await sceneStarted();
      element.querySelector<HTMLButtonElement>('[data-stop="4"] .view-switch')!.click();
      fixture.detectChanges();
      await fixture.whenStable();

      deliver(late);
      await sceneStarted();

      expect(late.setFilmHeld).toHaveBeenCalledOnceWith(true);
      element.querySelector("dialog")!.close();
    });

    it("withdraws the control when the scene says the film cannot be played", async () => {
      await open();
      expect(control()).not.toBeNull();

      options!.onFilmLost();
      fixture.detectChanges();

      expect(control()).toBeNull();
      expect(element.querySelector('[data-stop="4"] .label-foot .view-switch')).not.toBeNull();
    });

    it("offers the control for the one film the scene plays, not for a second work's", async () => {
      const film = { src: "assets/works/other.webm", description: "Another film." };
      const works = WORKS.map((work, index): Work => (index === 1 ? { ...work, film } : work));
      collection = works;
      await open();

      expect(element.querySelectorAll(".film-toggle").length).toBe(1);
      expect(element.querySelector('[data-stop="4"] .film-toggle')).not.toBeNull();
    });

    it("plays nothing and offers no control to a visitor who asked for less motion", async () => {
      environment.reducedMotion = true;
      await open();

      expect(options?.films).toBeFalse();
      expect(control()).toBeNull();
      expect(element.querySelector('[data-stop="4"] .label-foot .view-switch')).not.toBeNull();
    });

    it("plays nothing and offers no control to a visitor saving data", async () => {
      environment.dataSaver = true;
      await open();

      expect(options?.films).toBeFalse();
      expect(options?.reducedMotion).toBeFalse();
      expect(control()).toBeNull();
    });

    it("offers no control when no work has a film", async () => {
      const works = WORKS.map((work): Work => ({ ...work, film: undefined }));
      collection = works;
      await open();

      expect(options?.films).toBeTrue();
      expect(options?.works.every((work) => work.film === undefined)).toBeTrue();
      expect(control()).toBeNull();
    });
  });

  describe("pointing at a piece with the mouse", () => {
    beforeEach(() => open());

    const main = () => element.querySelector("main")!;
    const labelText = (stop: number) => element.querySelector(`[data-stop="${stop}"] [data-label] p`)!;
    const dialog = () => element.querySelector("dialog")!;

    function mouse(type: string, target: Element, at: [number, number] = [200, 150], pointerType = "mouse"): void {
      target.dispatchEvent(new PointerEvent(type, { pointerType, bubbles: true, button: 0, clientX: at[0], clientY: at[1] }));
    }

    function clickAt(target: Element, at: [number, number] = [200, 150], pointerType = "mouse"): void {
      mouse("pointerdown", target, at, pointerType);
      mouse("click", target, at, pointerType);
    }

    function pointed(stop: number | null): void {
      options!.onPointed(stop);
      fixture.detectChanges();
    }

    async function chosen(stop: number): Promise<void> {
      options!.onChosen(stop);
      fixture.detectChanges();
      await fixture.whenStable();
    }

    it("tells the scene where the mouse is while it is over the bare scene", () => {
      const width = document.documentElement.clientWidth;

      mouse("pointermove", main(), [width / 4, window.innerHeight / 2]);

      expect(scene.pointAt).toHaveBeenCalledOnceWith(-0.5, 0);
      expect(scene.pointAway).not.toHaveBeenCalled();
    });

    it("counts the empty stretch of a stop and the canvas itself as the scene", () => {
      mouse("pointermove", element.querySelector('[data-stop="3"]')!);
      mouse("pointermove", element.querySelector("canvas")!);

      expect(scene.pointAt).toHaveBeenCalledTimes(2);
    });

    it("points away once the mouse is over a label's text, a control or the header", () => {
      for (const target of [labelText(1), element.querySelector(".plaque")!, element.querySelector(".wordmark")!, element.querySelector("h1")!]) {
        scene.pointAway.calls.reset();
        mouse("pointermove", target);

        expect(scene.pointAway).withContext(target.className || target.tagName).toHaveBeenCalledTimes(1);
      }
      expect(scene.pointAt).not.toHaveBeenCalled();
    });

    it("points away when the mouse leaves the window", () => {
      document.documentElement.dispatchEvent(new PointerEvent("pointerleave", { pointerType: "mouse" }));

      expect(scene.pointAway).toHaveBeenCalledTimes(1);
    });

    it("ignores touch altogether", () => {
      mouse("pointermove", main(), [200, 150], "touch");
      clickAt(main(), [200, 150], "touch");

      expect(scene.pointAt).not.toHaveBeenCalled();
      expect(scene.pointAway).not.toHaveBeenCalled();
      expect(scene.click).not.toHaveBeenCalled();
    });

    it("shows a pointer cursor while the scene reports a piece under the mouse, and the usual one otherwise", () => {
      expect(element.classList.contains("cursor-pointer")).toBeFalse();

      pointed(6);
      expect(element.classList.contains("cursor-pointer")).toBeTrue();

      pointed(null);
      expect(element.classList.contains("cursor-pointer")).toBeFalse();
    });

    it("shows the same cursor over the piece the visitor already stands at", () => {
      arriveAt(1);
      pointed(1);

      expect(element.classList.contains("cursor-pointer")).toBeTrue();
    });

    it("keeps the canvas out of the way of assistive technology and the Tab key", () => {
      const canvas = element.querySelector("canvas")!;

      expect(canvas.getAttribute("aria-hidden")).toBe("true");
      expect(canvas.hasAttribute("tabindex")).toBeFalse();
      expect(canvas.getAttribute("role")).toBeNull();
    });

    describe("a mouse that rested through a walk, which the scene asks about before testing it again", () => {
      it("still has the scene under it where the page shows the scene there", () => {
        const under = spyOn(document, "elementFromPoint").and.returnValue(main());
        mouse("pointermove", main(), [200, 150]);

        expect(options!.mouseOnScene()).toBeTrue();
        expect(under).toHaveBeenCalledOnceWith(200, 150);
      });

      it("has not once the walk has brought a label's text under it", () => {
        spyOn(document, "elementFromPoint").and.returnValue(labelText(0));
        mouse("pointermove", main(), [200, 150]);

        expect(options!.mouseOnScene()).toBeFalse();
      });

      it("has not anywhere within the label of the stop walked to, shown or still held back by a room's title", () => {
        arriveAt(1);
        const label = element.querySelector('[data-stop="1"] [data-label]')!.getBoundingClientRect();
        const under = spyOn(document, "elementFromPoint").and.returnValue(main());

        mouse("pointermove", main(), [label.left + label.width / 2, label.top + label.height / 2]);
        expect(options!.mouseOnScene()).toBeFalse();
        expect(under).not.toHaveBeenCalled();

        mouse("pointermove", main(), [label.left - 8, label.top + 8]);
        expect(options!.mouseOnScene()).toBeTrue();
      });

      it("is not held off by the entrance's label, which spans the screen and shows the scene between its parts", () => {
        const label = element.querySelector('[data-stop="0"] [data-label]')!.getBoundingClientRect();
        spyOn(document, "elementFromPoint").and.returnValue(element.querySelector('[data-stop="0"] [data-label]'));

        mouse("pointermove", main(), [label.left + label.width / 2, label.top + label.height / 2]);

        expect(options!.mouseOnScene()).toBeTrue();
      });

      it("is not spoken for before it has moved, nor once it has left the window", () => {
        spyOn(document, "elementFromPoint").and.returnValue(main());
        expect(options!.mouseOnScene()).toBeFalse();

        mouse("pointermove", main());
        expect(options!.mouseOnScene()).toBeTrue();

        document.documentElement.dispatchEvent(new PointerEvent("pointerleave", { pointerType: "mouse" }));
        expect(options!.mouseOnScene()).toBeFalse();
      });

      it("is a mouse only: a finger never speaks for one", () => {
        spyOn(document, "elementFromPoint").and.returnValue(main());

        mouse("pointermove", main(), [200, 150], "touch");

        expect(options!.mouseOnScene()).toBeFalse();
      });
    });

    it("passes a click on the bare scene to the scene, at the place it happened", () => {
      const width = document.documentElement.clientWidth;

      clickAt(main(), [width * 0.75, window.innerHeight * 0.25]);

      // A click happens at whole pixels
      expect(scene.click).toHaveBeenCalledTimes(1);
      expect(scene.click.calls.mostRecent().args[0]).toBeCloseTo(0.5, 2);
      expect(scene.click.calls.mostRecent().args[1]).toBeCloseTo(-0.5, 2);
    });

    it("leaves clicks on labels, their controls and the header to them", () => {
      clickAt(labelText(1));
      clickAt(element.querySelector(".wordmark")!);
      element.querySelector<HTMLButtonElement>('[data-stop="3"] .work-list button')!.click();

      expect(scene.click).not.toHaveBeenCalled();
    });

    it("does not take the end of a text selection for a click: a press that began in a label, or travelled", () => {
      mouse("pointerdown", labelText(1), [600, 300]);
      mouse("click", main(), [400, 300]);

      mouse("pointerdown", main(), [400, 300]);
      mouse("click", main(), [440, 300]);

      expect(scene.click).not.toHaveBeenCalled();
    });

    it("needs a fresh press for every click", () => {
      mouse("pointerdown", main());
      mouse("click", main());
      mouse("click", main());

      expect(scene.click).toHaveBeenCalledTimes(1);
    });

    it("walks to a chosen piece exactly as the controls do: the scroll, the heading's focus and a history entry", async () => {
      arriveAt(3);
      forgetMoves();

      await chosen(6);

      expect(walk).toHaveBeenCalledTimes(1);
      expect(glide.target).toBeGreaterThan(0);
      expect(scrollTo).withContext("a glide, not a jump").not.toHaveBeenCalled();
      expect(document.activeElement).toBe(element.querySelector('[data-stop="6"] h3'));
      expect(location.hash).toBe("#works/reloo");
      expect(dialog().open).toBeFalse();
    });

    it("walks to the skills when their plaques are chosen from the portrait", async () => {
      arriveAt(1);
      forgetMoves();

      await chosen(2);

      expect(walk).toHaveBeenCalledTimes(1);
      expect(document.activeElement).toBe(element.querySelector('[data-stop="2"] h3'));
    });

    it("opens the closer look when the visitor already stands at the chosen work, with focus on its close button", async () => {
      arriveAt(4);
      forgetMoves();

      await chosen(4);

      expect(dialog().open).toBeTrue();
      expect(dialog().querySelector("h2")?.textContent?.trim()).toBe("Küchenschelle");
      expect(document.activeElement?.closest("dialog")).toBe(dialog());
      expect(document.activeElement?.tagName).toBe("BUTTON");
      expectStill();
      expect(scene.pointAway).toHaveBeenCalled();

      dialog().close();
    });

    it("opens no closer look for a work the visitor is not standing at", async () => {
      arriveAt(4);

      await chosen(5);

      expect(dialog().open).toBeFalse();
      expect(document.activeElement).toBe(element.querySelector('[data-stop="5"] h3'));
    });

    it("does nothing when a piece without a closer look is chosen from its own stop", async () => {
      arriveAt(2);
      forgetMoves();

      await chosen(2);

      expectStill();
      expect(dialog().open).toBeFalse();
    });

    it("enters the gallery when the statue is chosen at the entrance, and walks back to it from anywhere else", async () => {
      await chosen(0);
      expect(document.activeElement).toBe(element.querySelector('[data-stop="1"] h2'));

      await glide.arrive();
      forgetMoves();
      await chosen(0);

      expect(walk).toHaveBeenCalledTimes(1);
      expect(glide.target).toBe(0);
      expect(document.activeElement).toBe(element.querySelector('[data-stop="0"] h1'));
    });

    it("ignores a stop the route does not have", async () => {
      await chosen(99);

      expectStill();
    });

    describe("while the closer look is open", () => {
      beforeEach(async () => {
        arriveAt(4);
        element.querySelector<HTMLButtonElement>('[data-stop="4"] .view-switch')!.click();
        fixture.detectChanges();
        await fixture.whenStable();
        forgetMoves();
        scene.pointAway.calls.reset();
      });

      afterEach(() => dialog().close());

      it("points at nothing and passes no click on", () => {
        mouse("pointermove", main());
        clickAt(main());

        expect(scene.pointAt).not.toHaveBeenCalled();
        expect(scene.pointAway).toHaveBeenCalledTimes(1);
        expect(scene.click).not.toHaveBeenCalled();
      });

      it("ignores a piece the scene still reports as chosen", async () => {
        await chosen(6);
        await chosen(4);

        expectStill();
        expect(dialog().querySelector("h2")?.textContent?.trim()).toBe("Küchenschelle");
      });

      it("tells the scene that a resting mouse has no scene under it", () => {
        spyOn(document, "elementFromPoint").and.returnValue(main());
        mouse("pointermove", main(), [4, 4]);

        expect(options!.mouseOnScene()).toBeFalse();
      });
    });
  });

  describe("a room's title over the walk", () => {
    const card = () => element.querySelector<HTMLElement>("app-room-title")!;
    const lettering = () => [card().querySelector(".numeral")?.textContent, card().querySelector(".name")?.textContent];
    const shown = () => card().classList.contains("shown");
    const labelsShowing = () => element.querySelectorAll(".stop--active").length;

    /** The scroll position `share` of the way from one stop's label to the next one's. */
    function strideAt(from: number, share: number): number {
      const left = from === 0 ? 0 : labelBox(from).bottom - 0.4 * window.innerHeight;
      const reached = labelBox(from + 1).top - 0.6 * window.innerHeight;
      return left + (reached - left) * share;
    }

    function stride(from: number, share: number): void {
      standAt(strideAt(from, share));
    }

    function wait(ms: number): void {
      jasmine.clock().tick(ms);
      fixture.detectChanges();
    }

    describe("for a visitor who walks", () => {
      beforeEach(async () => {
        await open();
        jasmine.clock().install();
        jasmine.clock().mockDate(new Date(2026, 0, 1));
      });

      afterEach(() => jasmine.clock().uninstall());

      it("lies over the scene and under the header, out of reach of assistive technology, the Tab key and the mouse", () => {
        expect(card().getAttribute("aria-hidden")).toBe("true");
        expect(card().querySelector("a, button, [tabindex]")).toBeNull();
        expect(getComputedStyle(card()).pointerEvents).toBe("none");
        expect(Number(getComputedStyle(card()).zIndex)).toBeLessThan(Number(getComputedStyle(element.querySelector(".hud")!).zIndex));
        expect(shown()).toBeFalse();
      });

      it("shows Room II's on the walk from the skills, with no label beside it, and has gone before the label comes", () => {
        arriveAt(2);
        expect(shown()).toBeFalse();
        expect(labelsShowing()).toBe(1);

        stride(2, 0.2);
        expect(shown()).toBeFalse();

        stride(2, 0.5);
        expect(shown()).toBeTrue();
        expect(lettering()).toEqual(["II", "The Works"]);
        expect(labelsShowing()).toBe(0);

        wait(2000);
        arriveAt(3);
        expect(shown()).toBeFalse();
        expect(element.querySelector(".stop--active")?.getAttribute("data-stop")).toBe("3");
      });

      it("shows the room walked back into", () => {
        arriveAt(3);
        stride(2, 0.5);

        expect(shown()).toBeTrue();
        expect(lettering()).toEqual(["I", "The Developer"]);
      });

      it("shows nothing between the stops of one room, nor on the way back into the hall", () => {
        arriveAt(1);
        stride(1, 0.5);
        expect(shown()).toBeFalse();
        expect(labelsShowing()).toBe(1);

        arriveAt(1);
        stride(0, 0.5);
        expect(shown()).toBeFalse();
      });

      it("on a jump across the rooms holds every label from the start, and titles only the room the jump ends in", async () => {
        const letterStop = fixture.componentInstance.letter;
        element.querySelector<HTMLButtonElement>(".to-letter")!.click();
        fixture.detectChanges();
        const letter = element.querySelector<HTMLElement>(`[data-stop="${letterStop}"] [data-label]`)!;

        expect(labelsShowing()).toBe(0);
        // The letter's heading took the focus as the walk set off, which alone would show its label
        expect(letter.contains(document.activeElement)).toBeTrue();
        expect(getComputedStyle(letter).opacity).toBe("0");
        expect(getComputedStyle(letter).pointerEvents).toBe("none");

        for (let from = 0; from < letterStop - 1; from++) {
          stride(from, 0.5);
          expect(shown()).withContext(`stride ${from}`).toBeFalse();
        }
        stride(letterStop - 1, 0.5);
        expect(lettering()).toEqual(["IV", "Correspondence"]);
        expect(shown()).toBeTrue();

        await glide.arrive();
        fixture.detectChanges();
        expect(shown()).toBeTrue();
        expect(labelsShowing()).toBe(0);

        wait(1700);
        expect(shown()).toBeTrue();
        expect(labelsShowing()).toBe(0);
        expect(getComputedStyle(letter).opacity).toBe("0");

        wait(100);
        expect(shown()).toBeFalse();
        expect(labelsShowing()).toBe(1);
        expect(letter.classList.contains("!opacity-0")).toBeFalse();
        expect(letter.contains(document.activeElement)).toBeTrue();
      });

      it("lets the labels show again when a jump is broken off on the way, once the page has come to rest", async () => {
        element.querySelector<HTMLButtonElement>(".to-letter")!.click();
        arriveAt(4);
        expect(labelsShowing()).toBe(0);

        await glide.interrupt();
        fixture.detectChanges();
        expect(labelsShowing()).withContext("while the visitor may still be scrolling on").toBe(0);

        window.dispatchEvent(new Event("scrollend"));
        fixture.detectChanges();
        expect(shown()).toBeFalse();
        expect(element.querySelector(".stop--active")?.getAttribute("data-stop")).toBe("4");
      });

      it("does not take the end of one step for the end of the walk: Chrome reports every step of a glide as a scroll that ended", () => {
        const letterStop = fixture.componentInstance.letter;
        element.querySelector<HTMLButtonElement>(".to-letter")!.click();
        arriveAt(4);

        window.dispatchEvent(new Event("scrollend"));
        fixture.detectChanges();

        expect(labelsShowing()).toBe(0);
        stride(4, 0.5);
        expect(scene.setProgress.calls.mostRecent().args[1]).withContext("still bound for the letter").toBe(letterStop);
        expect(shown()).withContext("and no room passed on the way is titled").toBeFalse();
      });

      it("ends the walk when its glide arrives, without the browser saying so and even short of the stop on a page too short for it", async () => {
        const letterStop = fixture.componentInstance.letter;
        element.querySelector<HTMLButtonElement>(".to-letter")!.click();
        stride(letterStop - 1, 0.3);
        expect(labelsShowing()).toBe(0);
        expect(scene.setProgress.calls.mostRecent().args[1]).toBe(letterStop);

        await glide.arrive(strideAt(letterStop - 1, 0.3));
        fixture.detectChanges();

        expect(labelsShowing()).toBe(1);
        expect(element.querySelector(".stop--active")?.getAttribute("data-stop")).toBe(String(letterStop - 1));
        stride(letterStop - 1, 0.31);
        expect(scene.setProgress.calls.mostRecent().args[1]).withContext("bound nowhere further").toBeUndefined();
      });
    });

    it("is not shown on arriving at an address deep in the gallery", async () => {
      history.replaceState(null, "", "#visitors-book");
      scrollTo.and.callThrough();

      await open();

      expect(fixture.componentInstance.activeIndex()).toBe(fixture.componentInstance.letter - 1);
      expect(shown()).toBeFalse();
      expect(card().textContent?.trim()).toBe("");
      expect(labelsShowing()).toBe(1);
    });

    describe("for a visitor who asked for less motion", () => {
      beforeEach(async () => {
        environment.reducedMotion = true;
        await open();
        jasmine.clock().install();
      });

      afterEach(() => jasmine.clock().uninstall());

      it("is left out: the page cuts straight to the stop and its label", () => {
        arriveAt(2);
        stride(2, 0.45);
        expect(shown()).toBeFalse();
        stride(2, 0.6);
        expect(shown()).toBeFalse();
        expect(labelsShowing()).toBe(1);

        element.querySelector<HTMLButtonElement>(".to-letter")!.click();
        fixture.detectChanges();
        expect(labelsShowing()).toBe(1);
        arriveAt(fixture.componentInstance.letter);
        wait(2000);

        expect(shown()).toBeFalse();
        expect(card().textContent?.trim()).toBe("");
      });
    });
  });

  describe("reduced motion", () => {
    beforeEach(() => {
      environment.reducedMotion = true;
      return open();
    });

    it("tells the scene and cuts instead of smooth scrolling", () => {
      expect(options?.reducedMotion).toBeTrue();

      press("ArrowDown");

      expect(scrollTo).toHaveBeenCalledTimes(1);
      expect(scrollTo.calls.mostRecent().args[0].behavior).toBe("instant");
      expect(scrollTo.calls.mostRecent().args[0].top).toBeGreaterThan(0);
      expect(walk).withContext("nothing glides").not.toHaveBeenCalled();
    });

    it("never glides the camera from scrolling", () => {
      window.dispatchEvent(new Event("scroll"));

      expect(scene.setProgress).not.toHaveBeenCalled();
    });
  });

  describe("the window of Room IV", () => {
    const YEAR: ContributionYear = { from: "2026-01-04", to: "2026-01-10", total: 1234, weeks: [[0, 1200, 0, 30, 0, 4, 0]] };
    const note = () => element.querySelector<HTMLElement>(".label--letter .window-note");

    it("says in one sentence of real text what the glass shows, with the year's own total", async () => {
      year = YEAR;
      await open();

      const said = note()?.textContent?.trim().replace(/\s+/g, " ");

      expect(said).toBe(
        "The window at the end of this room is my last year on GitHub: 1,234 contributions, one pane for each day, the busier the day the deeper the gold.",
      );
      expect(note()?.closest("[aria-hidden]")).withContext("read out like any other text").toBeNull();
    });

    it("shows the five glasses beside the sentence, for the eye only", async () => {
      year = YEAR;
      await open();

      const key = note()?.querySelector("svg");
      const tints = Array.from(key?.querySelectorAll("rect") ?? []).map((pane) => pane.getAttribute("fill"));

      expect(key?.getAttribute("aria-hidden")).toBe("true");
      expect(tints.length).toBe(5);
      expect(new Set(tints).size).toBe(5);
    });

    it("says nothing about the window while there is no year to show in it", async () => {
      await open();

      expect(note()).toBeNull();
      expect(element.textContent).not.toContain("contributions");
    });

    it("hands the scene the year to glaze the window with, or nothing to leave it in plain glass", async () => {
      year = YEAR;
      await open();

      expect(await options?.contributions).toEqual(YEAR);
    });

    it("hands the scene nothing when there is no year", async () => {
      await open();

      expect(await options?.contributions).toBeNull();
    });
  });

  describe("the guided tour", () => {
    /** As long as any stop holds the tour: its rest, and before it the title of a room just entered. */
    const AT_REST = TOUR_REST_MS + TITLE_HOLD_MS;
    const bar = () => element.querySelector<HTMLElement>("app-tour-control");
    const barButton = (name: string) => bar()!.querySelector<HTMLButtonElement>(`button[aria-label="${name}"]`)!;
    const startButton = () => element.querySelector<HTMLButtonElement>(".tour-start");
    const heading = (stop: number) => element.querySelector<HTMLElement>(`[data-stop="${stop}"] :is(h1, h2, h3)`)!;
    const main = () => element.querySelector("main")!;
    const ways = () => Array.from(element.querySelector(".plaques")!.children).map((way) => way.textContent?.replace(/\s+/g, " ").trim());

    function wait(ms: number): void {
      jasmine.clock().tick(ms);
      fixture.detectChanges();
    }

    function start(): void {
      startButton()!.click();
      fixture.detectChanges();
    }

    /** Where the tour's last walk left the page. */
    let restedAt = 0;

    /** The tour's walk comes to rest at the stop it set off for, as the last step of its glide reports it. */
    async function reach(): Promise<void> {
      restedAt = glide.target!;
      scrollY ??= spyOnProperty(window, "scrollY");
      scrollY.and.returnValue(restedAt);
      await glide.arrive(restedAt);
      fixture.detectChanges();
    }

    /** Starts the tour and lets it come to rest at `stop`. */
    async function tourTo(stop: number): Promise<void> {
      start();
      for (let at = 1; at <= stop; at++) {
        await reach();
        if (at < stop) wait(AT_REST);
      }
    }

    describe("at the entrance", () => {
      it("is offered between the way in and the way to the catalogue, as a button with a drawn arrow", async () => {
        await open();

        expect(ways()).toEqual(["Enter the gallery", "Take the tour", "Behind the wall", "Read the catalogue"]);
        expect(startButton()?.type).toBe("button");
        expect(startButton()?.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
      });

      it("stands on a dark ground of its own, as the other outlined plaque does, to be read over the lit plinth", async () => {
        await open();

        expect(getComputedStyle(startButton()!).backgroundColor).toBe("rgba(20, 20, 23, 0.95)");
        expect(getComputedStyle(startButton()!).backgroundColor).toBe(getComputedStyle(element.querySelector(".plaques app-view-switch")!).backgroundColor);
      });

      it("is a target of at least 24 by 24 pixels", async () => {
        await open();
        const box = startButton()!.getBoundingClientRect();

        expect(box.width).toBeGreaterThanOrEqual(24);
        expect(box.height).toBeGreaterThanOrEqual(24);
      });

      it("shows no bar while no tour is running", async () => {
        await open();

        expect(bar()).toBeNull();
      });

      it("is not offered to a visitor who asked for less motion, and leaves the other plaques as they were", async () => {
        environment.reducedMotion = true;
        await open();

        expect(startButton()).toBeNull();
        expect(ways()).toEqual(["Enter the gallery", "Behind the wall", "Read the catalogue"]);
        expect(bar()).toBeNull();
      });
    });

    describe("once it is taken", () => {
      /** What the page writes to the address bar. Kept from the real one: Chrome drops such calls when a page makes too many. */
      let push: jasmine.Spy;
      let replace: jasmine.Spy;
      const address = () => replace.calls.mostRecent()?.args[2] as string | undefined;

      beforeEach(async () => {
        await open();
        push = spyOn(history, "pushState");
        replace = spyOn(history, "replaceState");
        jasmine.clock().install();
        jasmine.clock().mockDate(new Date(2026, 0, 1));
      });

      afterEach(() => jasmine.clock().uninstall());

      describe("setting off", () => {
        it("walks at once to the first stop past the entrance, by a glide and not a jump", async () => {
          start();

          expect(walk).toHaveBeenCalledTimes(1);
          expect(glide.target).toBeGreaterThan(0);
          expect(scrollTo).not.toHaveBeenCalled();

          await reach();
          expect(fixture.componentInstance.activeIndex()).toBe(1);
        });

        it("shows its bar, with pause and stop and how far it has come", () => {
          start();

          expect(bar()).not.toBeNull();
          expect(bar()!.querySelector(".tour-name")?.textContent).toBe("Guided tour");
          expect(bar()!.querySelector(".tour-count")?.textContent).toBe("Stop 0 of 10");
          expect(Array.from(bar()!.querySelectorAll("button")).map((button) => button.getAttribute("aria-label"))).toEqual(["Pause the tour", "Stop the tour"]);
        });

        it("hands its bar the keyboard: left on the button that began it, the focus would keep the entrance's text up over the walk", () => {
          startButton()!.focus();

          start();

          expect(document.activeElement).toBe(barButton("Pause the tour"));
          expect(element.querySelector(".stop--entrance :focus")).toBeNull();
        });

        it("leaves one history entry behind, so Back leads to the entrance again", () => {
          start();

          expect(push).toHaveBeenCalledTimes(1);
          expect(push.calls.mostRecent().args[2]).toBe("#developer");
        });

        it("takes a second press of its button for nothing", () => {
          start();

          startButton()!.click();
          fixture.detectChanges();

          expect(walk).toHaveBeenCalledTimes(1);
          expect(push).toHaveBeenCalledTimes(1);
        });

        it("tells the scene which stop its walk is bound for, as any walk the page begins does: the lamps and the room's title go by it", () => {
          scrollY = spyOnProperty(window, "scrollY").and.returnValue(0);
          start();

          glide.step(glide.target! / 2);

          expect(scene.setProgress.calls.mostRecent().args[1]).toBe(1);
        });

        it("spares its own bar in the glides it begins, and nothing else", () => {
          start();
          const spared = walk.calls.mostRecent().args[2]!;
          // Asked directly, as the glide asks: sent through the page, each of these would also do what it does
          const on = (target: EventTarget, event: Event) => spared(Object.defineProperty(event, "target", { value: target }));
          const pause = barButton("Pause the tour");

          expect(on(pause, new PointerEvent("pointerdown", { pointerType: "mouse", bubbles: true }))).toBeTrue();
          expect(on(pause, new PointerEvent("pointerdown", { pointerType: "touch", bubbles: true }))).toBeTrue();
          expect(on(bar()!, new Event("touchstart", { bubbles: true }))).toBeTrue();
          for (const key of ["Enter", " ", "Tab", "Shift"]) expect(on(pause, new KeyboardEvent("keydown", { key, bubbles: true }))).withContext(key).toBeTrue();

          for (const key of ["ArrowDown", "PageDown", "Home", "End", "Escape"]) expect(on(pause, new KeyboardEvent("keydown", { key, bubbles: true }))).withContext(key).toBeFalse();
          expect(on(main(), new PointerEvent("pointerdown", { pointerType: "mouse", bubbles: true }))).toBeFalse();
          expect(on(document.body, new Event("wheel", { bubbles: true }))).toBeFalse();
          expect(on(bar()!, new Event("wheel", { bubbles: true }))).withContext("the wheel turns the page wherever the mouse rests").toBeFalse();
          expect(on(document.body, new KeyboardEvent("keydown", { key: "Enter", bubbles: true }))).toBeFalse();
          expect(on(document.body, new KeyboardEvent("keydown", { key: "Tab", bubbles: true }))).toBeFalse();
        });

        it("spares a modifier held alone wherever the focus is: it moves nothing, and it begins the shortcuts that only leave the tab", () => {
          start();
          const spared = walk.calls.mostRecent().args[2]!;

          for (const key of ["Shift", "Control", "Alt", "Meta"]) {
            expect(spared(new KeyboardEvent("keydown", { key }))).withContext(key).toBeTrue();
          }
          expect(spared(new KeyboardEvent("keydown", { key: "ArrowDown", shiftKey: true }))).toBeFalse();
        });
      });

      describe("walking and resting", () => {
        it("holds the label back under the title of a room it enters, exactly as when a visitor walks there", async () => {
          start();
          await reach();
          const card = element.querySelector("app-room-title")!;

          expect(card.classList.contains("shown")).toBeTrue();
          expect(card.querySelector(".name")?.textContent).toBe("The Developer");
          expect(element.querySelectorAll(".stop--active").length).toBe(0);

          wait(TITLE_HOLD_MS);
          expect(card.classList.contains("shown")).toBeFalse();
          expect(element.querySelector(".stop--active")?.getAttribute("data-stop")).toBe("1");
        });

        it("rests at a stop until its time is up, counted from when the room's title lets the label show, then walks on by itself", async () => {
          start();
          await reach();

          wait(AT_REST - 1);
          expect(walk).toHaveBeenCalledTimes(1);

          wait(1);
          expect(walk).toHaveBeenCalledTimes(2);
          await reach();
          expect(fixture.componentInstance.activeIndex()).toBe(2);
        });

        it("waits no longer than its rest where no room's title is in the way", async () => {
          await tourTo(2);

          wait(TOUR_REST_MS - 1);
          expect(walk).toHaveBeenCalledTimes(2);

          wait(1);
          expect(walk).toHaveBeenCalledTimes(3);
        });

        it("moves neither the page nor the scene while it rests: a visitor standing still costs no frame", async () => {
          await tourTo(2);
          scene.setProgress.calls.reset();
          scene.jumpTo.calls.reset();

          wait(TOUR_REST_MS - 1);

          expect(scene.setProgress).not.toHaveBeenCalled();
          expect(scene.jumpTo).not.toHaveBeenCalled();
          expect(scrollTo).not.toHaveBeenCalled();
          expect(glide.active).toBeFalse();
        });

        it("counts the stops on its bar as the page reaches them", async () => {
          await tourTo(3);

          expect(bar()!.querySelector(".tour-count")?.textContent).toBe("Stop 3 of 10");
          expect(element.querySelector("[aria-live]")?.textContent?.trim()).withContext("read out by the page's one announcement").toBe("Room II, The Works");
          expect(bar()!.querySelector("[aria-live]")).toBeNull();
        });

        it("writes each stop into the address as it comes to it, as a walk does", async () => {
          await tourTo(2);

          expect(replace.calls.allArgs().map((args) => args[2])).toEqual(["#developer", "#developer/skills"]);
        });

        it("walks to every stop in turn and ends at the exit, where the label offers the way out", async () => {
          start();
          for (let stop = 1; stop <= 10; stop++) {
            await reach();
            expect(fixture.componentInstance.activeIndex()).withContext(`stop ${stop}`).toBe(stop);
            if (stop < 10) {
              expect(bar()).withContext(`still running at stop ${stop}`).not.toBeNull();
              wait(AT_REST);
            }
          }

          expect(walk).toHaveBeenCalledTimes(10);
          expect(bar()).toBeNull();
          expect(document.activeElement).toBe(heading(10));
          expect(heading(10).textContent?.trim()).toBe("The Exit");
          expect(address()).toBe("#correspondence/exit");
          expect(push).withContext("one entry for the whole tour").toHaveBeenCalledTimes(1);

          wait(AT_REST * 5);
          expect(walk).withContext("it does not start over").toHaveBeenCalledTimes(10);
        });
      });

      describe("from its bar", () => {
        it("pauses: the rest stops counting, and the bar says so and offers to resume", async () => {
          await tourTo(1);

          barButton("Pause the tour").click();
          fixture.detectChanges();

          expect(bar()!.querySelector(".tour-name")?.textContent).toBe("Tour paused");
          expect(barButton("Resume the tour")).not.toBeNull();
          wait(AT_REST * 10);
          expect(walk).toHaveBeenCalledTimes(1);
          expect(bar()).not.toBeNull();
        });

        it("finishes a walk under way before it stays put: it never stands between two stops", async () => {
          start();
          barButton("Pause the tour").click();
          fixture.detectChanges();
          expect(glide.active).toBeTrue();

          await reach();
          wait(AT_REST * 5);

          expect(fixture.componentInstance.activeIndex()).toBe(1);
          expect(walk).toHaveBeenCalledTimes(1);
        });

        it("walks on at once when resumed, and runs on from there", async () => {
          await tourTo(1);
          barButton("Pause the tour").click();
          fixture.detectChanges();
          wait(60_000);

          barButton("Resume the tour").click();
          fixture.detectChanges();

          expect(walk).toHaveBeenCalledTimes(2);
          expect(bar()!.querySelector(".tour-name")?.textContent).toBe("Guided tour");
          await reach();
          wait(TOUR_REST_MS);
          expect(walk).toHaveBeenCalledTimes(3);
        });

        it("keeps the keyboard on the same button through pause and resume", async () => {
          await tourTo(1);
          barButton("Pause the tour").focus();

          barButton("Pause the tour").click();
          fixture.detectChanges();

          expect(document.activeElement).toBe(barButton("Resume the tour"));
        });

        it("stops: the bar goes, the heading of the stop takes the focus the bar held, and nothing walks on", async () => {
          await tourTo(2);
          barButton("Stop the tour").focus();

          barButton("Stop the tour").click();
          fixture.detectChanges();

          expect(bar()).toBeNull();
          expect(document.activeElement).toBe(heading(2));
          wait(AT_REST * 20);
          expect(walk).toHaveBeenCalledTimes(2);
        });

        it("stopped in mid-stride, lets the walk finish as the visitor's own and gives the focus to the heading it is bound for", async () => {
          start();
          barButton("Stop the tour").focus();

          barButton("Stop the tour").click();
          fixture.detectChanges();

          expect(bar()).toBeNull();
          expect(glide.active).toBeTrue();
          expect(document.activeElement).toBe(heading(1));
          await reach();
          wait(AT_REST * 20);
          expect(walk).toHaveBeenCalledTimes(1);
        });

        it("stops on Escape pressed on the bar", async () => {
          await tourTo(1);
          const key = press("Escape", {}, barButton("Pause the tour"));
          fixture.detectChanges();

          expect(key.defaultPrevented).toBeTrue();
          expect(bar()).toBeNull();
          expect(document.activeElement).toBe(heading(1));
          wait(AT_REST * 20);
          expect(walk).toHaveBeenCalledTimes(1);
        });

        it("stops on Escape pressed anywhere else, on a control as on the page, and leaves the focus where the visitor put it", async () => {
          await tourTo(1);
          const wordmark = element.querySelector<HTMLElement>(".hud .wordmark")!;
          wordmark.focus();

          press("Escape", {}, wordmark);
          fixture.detectChanges();

          expect(bar()).toBeNull();
          expect(document.activeElement).toBe(wordmark);
        });

        it("stops on Escape in mid-stride as its own button does: the key is the tour's, so the walk is not cut short between two stops", () => {
          start();

          const key = press("Escape");
          fixture.detectChanges();

          expect(key.defaultPrevented).withContext("or the glide would take the key for a takeover").toBeTrue();
          expect(bar()).toBeNull();
          expect(glide.active).toBeTrue();
        });

        it("leaves Escape to the browser while no tour is running", () => {
          expect(press("Escape").defaultPrevented).toBeFalse();
          expectStill();
        });

        it("leads on from its last button by Tab to the label the visitor stands at, and the tour runs on", async () => {
          await tourTo(2);
          barButton("Stop the tour").focus();

          const key = press("Tab", {}, barButton("Stop the tour"));
          fixture.detectChanges();

          expect(key.defaultPrevented).toBeTrue();
          expect(document.activeElement).toBe(heading(2));
          expect(bar()).not.toBeNull();
          wait(TOUR_REST_MS);
          expect(walk).toHaveBeenCalledTimes(3);
        });

        it("leads back from its first button by Shift and Tab to the header, not to the foot of the page the bar follows in its markup", async () => {
          await tourTo(2);

          const key = press("Tab", { shiftKey: true }, barButton("Pause the tour"));
          fixture.detectChanges();

          const inHeader = Array.from(element.querySelectorAll<HTMLElement>(".hud a, .hud button"));
          expect(key.defaultPrevented).toBeTrue();
          expect(document.activeElement).toBe(inHeader[inHeader.length - 1]);
          expect(bar()).not.toBeNull();
        });

        it("leaves Tab between its own two buttons to the browser", async () => {
          await tourTo(2);

          expect(press("Tab", {}, barButton("Pause the tour")).defaultPrevented).toBeFalse();
          expect(press("Tab", { shiftKey: true }, barButton("Stop the tour")).defaultPrevented).toBeFalse();
          expect(press("Tab").defaultPrevented).withContext("and anywhere off the bar").toBeFalse();
        });

        it("stands clear of the notice about a slow device, which lies along the same foot of the screen", async () => {
          await tourTo(1);
          fixture.componentInstance.slow.set(true);
          fixture.detectChanges();

          expect(bar()!.classList.contains("raised")).toBeTrue();
          expect(bar()!.getBoundingClientRect().bottom).toBeLessThanOrEqual(element.querySelector(".notice")!.getBoundingClientRect().top);

          fixture.componentInstance.slow.set(false);
          fixture.detectChanges();
          expect(bar()!.classList.contains("raised")).toBeFalse();
        });
      });

      describe("handing the walk back", () => {
        const INPUTS: [string, () => void][] = [
          ["the wheel", () => document.body.dispatchEvent(new WheelEvent("wheel", { bubbles: true }))],
          ["a finger dragging the page", () => main().dispatchEvent(new Event("touchmove", { bubbles: true }))],
          ["a mouse pressed on the scene", () => main().dispatchEvent(new PointerEvent("pointerdown", { pointerType: "mouse", bubbles: true }))],
          ["a mouse pressed on a label's text", () => element.querySelector('[data-stop="2"] [data-label] p')!.dispatchEvent(new PointerEvent("pointerdown", { pointerType: "mouse", bubbles: true }))],
          ["the down arrow", () => press("ArrowDown")],
          ["the up arrow", () => press("ArrowUp")],
          ["Page Down", () => press("PageDown")],
          ["Page Up", () => press("PageUp")],
          ["the space bar", () => press(" ")],
          ["Home", () => press("Home")],
          ["End", () => press("End")],
          ["a room clicked in the floor plan", () => element.querySelectorAll<HTMLButtonElement>("app-floor-plan button")[3].click()],
          ["the way on at the foot of a label", () => element.querySelector<HTMLButtonElement>('[data-stop="2"] .onward')!.click()],
          ["a work chosen from the list in Room II", () => element.querySelector<HTMLButtonElement>(".work-list button")!.click()],
          ["the wordmark", () => element.querySelector<HTMLButtonElement>(".hud .wordmark")!.click()],
          ['"Write to me" in the header', () => element.querySelector<HTMLButtonElement>(".hud .to-letter")!.click()],
          ["a piece clicked in the scene", () => options!.onChosen(5)],
          ["the wheel turned over the tour's own bar", () => bar()!.dispatchEvent(new WheelEvent("wheel", { bubbles: true }))],
          ["a field of the letter taking the focus, as a tap into it does", () => element.querySelector("#letter-message")!.dispatchEvent(new FocusEvent("focusin", { bubbles: true }))],
          [
            "focus moved into another stop's label",
            () => {
              // On a screen with room for the whole label, where the page walks to it and does not leave that to the browser
              spyOnProperty(window, "innerHeight").and.returnValue(4000);
              element.querySelector('[data-stop="3"] .work-list button')!.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
            },
          ],
          ["Back, which leads to the entrance the tour set off from", () => window.dispatchEvent(new PopStateEvent("popstate"))],
          ["a page moved by something else: a scrollbar dragged, a control scrolled into view", () => standAt(centreOf(6))],
        ];

        for (const [name, input] of INPUTS) {
          it(`ends at once on ${name}, and never resumes by itself`, async () => {
            await tourTo(2);

            input();
            fixture.detectChanges();

            expect(bar()).toBeNull();
            const walked = walk.calls.count();
            wait(AT_REST * 20);
            expect(walk.calls.count()).withContext("walks begun after the visitor took over").toBe(walked);
          });
        }

        it("ends when the visitor takes its walk over in mid-stride", async () => {
          start();

          await glide.interrupt();
          fixture.detectChanges();

          expect(bar()).toBeNull();
          wait(AT_REST * 20);
          expect(walk).toHaveBeenCalledTimes(1);
        });

        it("leaves a walk under way to the visitor whose walking key asked for the same stop: it arrives, and nothing follows", async () => {
          start();

          const key = press("ArrowDown");
          fixture.detectChanges();

          expect(key.defaultPrevented).toBeTrue();
          expect(bar()).toBeNull();
          expect(glide.active).withContext("the same walk, now the visitor's").toBeTrue();
          expect(walk).toHaveBeenCalledTimes(1);
          await reach();
          expect(fixture.componentInstance.activeIndex()).toBe(1);
          wait(AT_REST * 20);
          expect(walk).toHaveBeenCalledTimes(1);
        });

        it("takes a walking key pressed on its own bar for the visitor's step: the tour ends and the walk goes where the key leads", async () => {
          await tourTo(2);

          const key = press("ArrowDown", {}, barButton("Pause the tour"));
          fixture.detectChanges();

          expect(key.defaultPrevented).toBeTrue();
          expect(bar()).toBeNull();
          expect(walk).toHaveBeenCalledTimes(3);
          expect(document.activeElement).toBe(heading(3));
        });

        it("ends when the visitor begins to write at the stop it rests at: a tap into the letter is no wheel, drag or press", async () => {
          arriveAt(8);
          fixture.componentInstance.startTour();
          fixture.detectChanges();
          await reach();
          expect(fixture.componentInstance.activeIndex()).toBe(9);

          element.querySelector("#letter-name")!.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
          fixture.detectChanges();

          expect(bar()).toBeNull();
          wait(AT_REST * 20);
          expect(walk).withContext("no walk on to the exit under their hands").toHaveBeenCalledTimes(1);
        });

        it("is not ended by the focus coming to a button or a link of the label it rests at", async () => {
          await tourTo(2);

          element.querySelector('[data-stop="2"] .onward')!.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
          fixture.detectChanges();

          expect(bar()).not.toBeNull();
        });

        it("hands back while paused too: a paused tour does not hold the visitor's page", async () => {
          await tourTo(1);
          barButton("Pause the tour").click();
          fixture.detectChanges();

          document.body.dispatchEvent(new WheelEvent("wheel", { bubbles: true }));
          fixture.detectChanges();

          expect(bar()).toBeNull();
        });
      });

      describe("what does not end it", () => {
        it("is not ended by what works its own bar: a press, a touch, and the keys that operate its buttons", async () => {
          await tourTo(2);
          const pause = barButton("Pause the tour");

          pause.dispatchEvent(new PointerEvent("pointerdown", { pointerType: "mouse", bubbles: true }));
          bar()!.dispatchEvent(new PointerEvent("pointerdown", { pointerType: "mouse", bubbles: true }));
          pause.dispatchEvent(new Event("touchmove", { bubbles: true }));
          for (const key of ["Tab", "Shift", "Enter"]) press(key, {}, pause);
          press("Tab", { shiftKey: true }, pause);
          fixture.detectChanges();

          expect(bar()).not.toBeNull();
          wait(TOUR_REST_MS);
          expect(walk).withContext("and it walks on when its rest is up").toHaveBeenCalledTimes(3);
        });

        it("is not ended by a tap, by a mouse pressed on a button or a link, or by the mouse moving", async () => {
          await tourTo(2);

          main().dispatchEvent(new PointerEvent("pointerdown", { pointerType: "touch", bubbles: true }));
          element.querySelector('[data-stop="2"] .onward')!.dispatchEvent(new PointerEvent("pointerdown", { pointerType: "mouse", bubbles: true }));
          element.querySelector(".hud app-cv-link a")!.dispatchEvent(new PointerEvent("pointerdown", { pointerType: "mouse", bubbles: true }));
          main().dispatchEvent(new PointerEvent("pointermove", { pointerType: "mouse", bubbles: true, clientX: 200, clientY: 200 }));
          fixture.detectChanges();

          expect(bar()).not.toBeNull();
          wait(TOUR_REST_MS);
          expect(walk).toHaveBeenCalledTimes(3);
        });

        it("is not ended by a page that only settles a few pixels where its walk left it", async () => {
          await tourTo(2);

          for (const stir of [3, -6, 8]) standAt(restedAt + stir);

          expect(bar()).not.toBeNull();
          standAt(restedAt + 9);
          expect(bar()).withContext("further than a settling page moves").toBeNull();
        });

        it("is not ended by the page a change of layout moved: the first report after the window changed says only where the page now rests", async () => {
          await tourTo(2);

          window.dispatchEvent(new Event("resize"));
          standAt(restedAt + 140);
          expect(bar()).withContext("moved by the layout").not.toBeNull();

          standAt(restedAt + 146);
          expect(bar()).withContext("settling there").not.toBeNull();
          standAt(restedAt + 400);
          expect(bar()).withContext("moved on by the visitor").toBeNull();
        });

        it("is not ended by a key the walk does not know", async () => {
          await tourTo(2);

          for (const key of ["a", "Tab", "Shift", "F5"]) press(key);
          press("ArrowDown", { ctrlKey: true });
          fixture.detectChanges();

          expect(bar()).not.toBeNull();
        });
      });

      describe("held", () => {
        it("waits while the tab is hidden, and rests in full when the visitor comes back", async () => {
          await tourTo(2);
          const hidden = spyOnProperty(document, "hidden").and.returnValue(true);

          document.dispatchEvent(new Event("visibilitychange"));
          wait(AT_REST * 5);
          expect(walk).toHaveBeenCalledTimes(2);
          expect(bar()).not.toBeNull();

          hidden.and.returnValue(false);
          document.dispatchEvent(new Event("visibilitychange"));
          wait(TOUR_REST_MS - 1);
          expect(walk).toHaveBeenCalledTimes(2);
          wait(1);
          expect(walk).toHaveBeenCalledTimes(3);
        });

        it("waits while the closer look is open, whatever is scrolled or pressed inside it, and walks on once it is closed", async () => {
          await tourTo(2);
          const lightbox = fixture.debugElement.query(By.directive(LightboxComponent)).componentInstance as LightboxComponent;

          fixture.componentInstance.closerLook(WORKS[0]);
          fixture.detectChanges();
          document.body.dispatchEvent(new WheelEvent("wheel", { bubbles: true }));
          main().dispatchEvent(new Event("touchmove", { bubbles: true }));
          wait(AT_REST * 5);
          expect(walk).toHaveBeenCalledTimes(2);
          expect(bar()).not.toBeNull();

          element.querySelector("dialog")!.close();
          lightbox.forget();
          fixture.detectChanges();
          wait(TOUR_REST_MS - 1);
          expect(walk).toHaveBeenCalledTimes(2);
          wait(1);
          expect(walk).toHaveBeenCalledTimes(3);
        });

        it("is held, not ended, by the closer look opened from a work's own label", async () => {
          await tourTo(4);
          const closer = element.querySelector<HTMLButtonElement>('[data-stop="4"] .view-switch')!;

          closer.dispatchEvent(new PointerEvent("pointerdown", { pointerType: "mouse", bubbles: true }));
          closer.click();
          fixture.detectChanges();

          expect(bar()).not.toBeNull();
          wait(AT_REST * 5);
          expect(walk).toHaveBeenCalledTimes(4);
          element.querySelector("dialog")!.close();
        });
      });

      it("is dropped with the page: no walk is begun after the visitor has left", async () => {
        await tourTo(1);

        fixture.destroy();
        jasmine.clock().tick(AT_REST * 5);

        expect(walk).toHaveBeenCalledTimes(1);
      });
    });
  });

  describe("the exit", () => {
    const cvHref = CORRESPONDENCE.cvHref;
    const exit = () => element.querySelector<HTMLElement>('[data-stop="10"] [data-label]')!;
    const stage = () => element.querySelector<HTMLElement>('[data-stop="10"]')!;
    const footer = () => element.querySelector<HTMLElement>("footer")!;
    const download = () => exit().querySelector<HTMLAnchorElement>("a[download]");
    const shown = (parent: Element) => Array.from(parent.children).map((child) => child.tagName);
    /** Counts the clicks that reach the label's download link, and keeps the file from really being fetched. */
    function followed(): { count: number } {
      const clicks = { count: 0 };
      download()!.addEventListener("click", (event) => {
        clicks.count++;
        event.preventDefault();
      });
      return clicks;
    }

    /** What the page writes to the address bar. Kept from the real one: Chrome drops such calls when a page makes too many. */
    let push: jasmine.Spy;
    let replace: jasmine.Spy;

    async function openQuietly(): Promise<void> {
      await open();
      push = spyOn(history, "pushState");
      replace = spyOn(history, "replaceState");
    }

    afterEach(() => (CORRESPONDENCE.cvHref = cvHref));

    describe("with a CV to hand out", () => {
      beforeEach(() => openQuietly());

      it("is the last stop of the route, after the letter and in its room", () => {
        const stops = fixture.componentInstance.stops;

        expect(fixture.componentInstance.last).toBe(10);
        expect(stops[10].kind).toBe("exit");
        expect(stops[10].room).toBe(stops[9].room);
        expect(fixture.componentInstance.letter).toBe(9);
      });

      it("keeps its label short: a heading, one sentence, the CV, two links elsewhere, the way back and the look behind the wall", () => {
        expect(shown(exit())).toEqual(["H3", "P", "A", "P", "P"]);
        expect(Array.from(exit().lastElementChild!.children).map((child) => child.tagName)).toEqual(["BUTTON", "APP-BEHIND-SWITCH"]);
        expect(exit().querySelector("h3")?.textContent?.trim()).toBe("The Exit");
        expect(exit().querySelector("button")?.textContent?.trim()).toBe("Back to the entrance");
      });

      it("says one plain sentence in the first person, with no dash and no exclamation mark", () => {
        const sentence = exit().querySelector("p")!.textContent!.trim();

        expect(sentence).toBe("You have reached the end of the collection, and the catalogue on the stand by the door is my CV, yours to take.");
        expect(sentence.match(/[.!?]/g)).toEqual(["."]);
        expect(exit().textContent).not.toMatch(/[‒-―!]/);
      });

      it("offers the CV as a real link that downloads the file, for whoever cannot see or point at the stand", () => {
        expect(download()?.textContent?.trim()).toBe("Download my CV (PDF)");
        expect(download()?.getAttribute("href")).toBe(cvHref);
        expect(download()?.hasAttribute("download")).toBeTrue();
        expect(download()?.hasAttribute("target")).toBeFalse();
        expect(download()?.hasAttribute("aria-label")).toBeFalse();
        expect(download()?.querySelector("app-icon-download svg")?.getAttribute("aria-hidden")).toBe("true");
        expect(download()!.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
      });

      it("links to LinkedIn and GitHub in new tabs, and says so to a screen reader", () => {
        const links = Array.from(exit().querySelectorAll<HTMLAnchorElement>('a[target="_blank"]'));

        expect(links.map((link) => link.getAttribute("href"))).toEqual(CORRESPONDENCE.links.map((link) => link.href));
        expect(links.map((link) => link.textContent?.replace(/\s+/g, " ").trim())).toEqual(["LinkedIn (opens in a new tab)", "GitHub (opens in a new tab)"]);
        expect(links.every((link) => link.rel === "noopener noreferrer")).toBeTrue();
        expect(links.every((link) => link.querySelector(".sr-only")?.textContent === " (opens in a new tab)")).toBeTrue();
        expect(links.every((link) => link.querySelector("svg")?.getAttribute("aria-hidden") === "true")).toBeTrue();
        expect(links.every((link) => link.getBoundingClientRect().height >= 24)).toBeTrue();
      });

      it("shows no email address and no telephone number", () => {
        expect(exit().textContent).not.toMatch(/@|\d{5,}/);
        expect(element.querySelector('a[href^="mailto:"], a[href^="tel:"]')).toBeNull();
      });

      it("folds the page's old foot into the label: the end of the collection and the way back are each said once", () => {
        const text = element.textContent!.toLowerCase();

        expect(text.split("end of the collection").length - 1).toBe(1);
        expect(text.split("back to the entrance").length - 1).toBe(1);
        expect(footer().textContent?.toLowerCase()).not.toContain("collection");
        expect(footer().querySelector("button")).toBeNull();
      });

      it("keeps the privacy policy and the copyright within reach in the page's foot", () => {
        const links = Array.from(footer().querySelectorAll("a"));

        expect(links.map((link) => link.textContent?.trim())).toEqual(["Privacy Policy"]);
        expect(links[0].getAttribute("href")).toBe("/privacy-policy");
        expect(links[0].getBoundingClientRect().height).toBeGreaterThanOrEqual(24);
        expect(footer().textContent).toContain(`${new Date().getFullYear()} Felix Hollndonner`);
      });

      it("leaves the foot a landmark of the page, outside the main content", () => {
        expect(footer().closest("main")).toBeNull();
        expect(footer().parentElement).toBe(element);
      });

      it("lays the foot over the end of the last stop, so the page ends where the exit's label rests", () => {
        expect(getComputedStyle(footer()).position).toBe("absolute");
        expect(footer().getBoundingClientRect().bottom).toBeCloseTo(element.getBoundingClientRect().bottom, 0);
        expect(footer().getBoundingClientRect().bottom).toBeCloseTo(stage().getBoundingClientRect().bottom, 0);
      });

      it("gives the exit the last screenful to itself: its label in the middle, with room for the header above and the foot below", () => {
        const [section, label] = [stage().getBoundingClientRect(), exit().getBoundingClientRect()];
        const screenful = section.bottom - window.innerHeight;

        expect(section.bottom - label.bottom).withContext("room for the foot").toBeGreaterThanOrEqual(80 - 0.5);
        if (label.height < window.innerHeight - 160) {
          expect(label.top - screenful).withContext("room for the header").toBeGreaterThanOrEqual(80 - 0.5);
          expect((label.top + label.bottom) / 2 - screenful).withContext("the middle of the label").toBeCloseTo(window.innerHeight / 2, 0);
        }
      });

      it("rests the exit's label where the page ends, so the walk there and the foot of the page are one place", () => {
        element.querySelector<HTMLButtonElement>('[data-stop="9"] .onward')!.click();
        const [section, label] = [stage().getBoundingClientRect(), exit().getBoundingClientRect()];
        const scrolled = document.documentElement.scrollTop;

        if (label.height < window.innerHeight - 168) {
          expect(glide.target).toBeCloseTo(section.bottom + scrolled - window.innerHeight, 0);
        } else {
          expect(glide.target).toBeCloseTo(label.top + scrolled - 84, 0);
        }
      });

      it("is walked to from the letter by the way on under it, which names it", () => {
        const onward = element.querySelector<HTMLButtonElement>('[data-stop="9"] .onward')!;

        expect(onward.textContent?.trim()).toBe("Continue to The Exit");
        onward.click();

        expect(document.activeElement?.textContent?.trim()).toBe("The Exit");
        expect(push.calls.mostRecent().args[2]).toBe("#correspondence/exit");
      });

      it("gives the way on under the letter a ground of its own: the letter is type on the scene, not a panel", () => {
        const foot = element.querySelector<HTMLElement>('[data-stop="9"] .label-foot')!;

        expect(getComputedStyle(foot).backgroundColor).toBe("rgba(20, 20, 23, 0.95)");
        expect(getComputedStyle(element.querySelector<HTMLElement>('[data-stop="8"] .label-foot')!).backgroundColor).toBe("rgba(0, 0, 0, 0)");
      });

      it("announces itself, keeps Room IV lit on the plan and names the tab and the address", () => {
        arriveAt(10);

        expect(element.querySelector("[aria-live]")?.textContent?.trim()).toBe("Room IV, Correspondence, The Exit");
        expect(element.querySelector("app-floor-plan [aria-current]")?.textContent).toContain("Room IV, Correspondence");
        expect(document.title).toBe("The Exit - Felix Hollndonner");
        expect(replace.calls.mostRecent().args[2]).toBe("#correspondence/exit");
        expect(TestBed.inject(PlaceService).current()).toBe("correspondence/exit");
      });

      it("ends the route: past it a walking key is the browser's, as it was past the letter when that came last", () => {
        arriveAt(10);
        forgetMoves();

        expect(press("ArrowDown").defaultPrevented).toBeFalse();
        expect(press("PageDown").defaultPrevented).toBeFalse();
        expect(press(" ").defaultPrevented).toBeFalse();
        expectStill();
      });

      it("tells the scene whose catalogues stand by the door", () => {
        expect(options?.catalogue).toBe("Felix Hollndonner");
        expect(options?.catalogue).toBe(CORRESPONDENCE.addressee);
      });

      it("tells the scene where the far end of the closing view may sit: in the middle of what the header and the label leave of the height", () => {
        const { labelShare, vistaLine } = scene.resize.calls.mostRecent().args[0];
        const head = element.querySelector(".hud")!.getBoundingClientRect().bottom;
        const label = exit().getBoundingClientRect().height;
        const foot = labelShare > 0 ? window.innerHeight : Math.max((window.innerHeight - label) / 2, 84);
        const middle = (head + foot) / 2 / window.innerHeight;

        expect(vistaLine).toBeCloseTo(Math.min(Math.max(middle, 0.06), 0.6), 6);
        expect(vistaLine).toBeGreaterThan(0);
        expect(vistaLine).toBeLessThanOrEqual(0.6);
      });

      it("sets that far end above a label that lies over the scene, and lower beside one that stands next to it", () => {
        spyOnProperty(document.documentElement, "clientWidth").and.returnValue(600);
        window.dispatchEvent(new Event("resize"));
        const over = scene.resize.calls.mostRecent().args[0];

        expect(over.labelShare).toBe(0);
        expect(over.vistaLine * window.innerHeight).toBeLessThanOrEqual(Math.max(exit().getBoundingClientRect().top - (stage().getBoundingClientRect().bottom - window.innerHeight), 84));
        expect(over.vistaLine).toBeLessThan(0.5);
      });

      it("hands a catalogue over when the stand is clicked at the exit: the label's own link is followed, and nothing walks", () => {
        arriveAt(10);
        forgetMoves();
        const clicks = followed();

        options!.onChosen(10);

        expect(clicks.count).toBe(1);
        expectStill();
      });

      it("walks to the exit when the stand is clicked from elsewhere, and hands nothing over on the way", () => {
        const clicks = followed();

        options!.onChosen(10);

        expect(clicks.count).toBe(0);
        expect(walk).toHaveBeenCalledTimes(1);
        expect(document.activeElement?.textContent?.trim()).toBe("The Exit");
      });

      it("hands nothing over while a closer look is open over the page", async () => {
        arriveAt(10);
        const clicks = followed();
        fixture.componentInstance.closerLook(WORKS[0]);
        fixture.detectChanges();
        await fixture.whenStable();

        options!.onChosen(10);

        expect(clicks.count).toBe(0);
        element.querySelector("dialog")!.close();
      });

      it("leads back to the entrance by the statue seen at the far end, as by the label's button", () => {
        arriveAt(10);
        forgetMoves();

        options!.onChosen(0);

        expect(walk).toHaveBeenCalledTimes(1);
        expect(glide.target).toBe(0);
      });
    });

    describe("without a CV", () => {
      beforeEach(() => {
        CORRESPONDENCE.cvHref = null;
        return openQuietly();
      });

      it("offers no download in the label and speaks of no catalogue", () => {
        expect(shown(exit())).toEqual(["H3", "P", "P", "P"]);
        expect(download()).toBeNull();
        expect(exit().querySelector("p")?.textContent?.trim()).toBe("You have reached the end of the collection.");
        expect(exit().textContent).not.toContain("CV");
      });

      it("still links elsewhere and leads back to the entrance", () => {
        expect(exit().querySelectorAll('a[target="_blank"]').length).toBe(CORRESPONDENCE.links.length);
        expect(exit().querySelector("button")?.textContent?.trim()).toBe("Back to the entrance");
      });

      it("has the scene build no stand", () => {
        expect(options).toBeDefined();
        expect(options?.catalogue).toBeUndefined();
      });

      it("has no CV in the header, and nothing else moves for it", () => {
        expect(element.querySelector(".hud a[download]")).toBeNull();
        expect(element.querySelector(".hud .to-letter")).not.toBeNull();
        expect(element.querySelector(".hud app-view-switch button")).not.toBeNull();
      });

      it("does nothing when the exit's place in the scene is clicked", () => {
        arriveAt(10);
        forgetMoves();

        expect(() => options!.onChosen(10)).not.toThrow();
        expectStill();
      });
    });

    describe("the CV in the header", () => {
      beforeEach(() => openQuietly());
      const link = () => element.querySelector<HTMLAnchorElement>(".hud app-cv-link a");

      it("is two letters named in full for a screen reader, and downloads the same file as the label's link", () => {
        expect(link()?.textContent).toBe("CV");
        expect(link()?.getAttribute("aria-label")).toBe("Download my CV (PDF)");
        expect(link()?.getAttribute("href")).toBe(cvHref);
        expect(link()?.hasAttribute("download")).toBeTrue();
      });

      it("stands before the letter and the way to the catalogue, at every stop of the walk", () => {
        const follows = (first: Node, second: Node) => !!(first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING);

        for (const stop of [0, 1, 4, 8, 9, 10]) {
          arriveAt(stop);
          expect(link()).withContext(`stop ${stop}`).not.toBeNull();
          expect(follows(link()!, element.querySelector(".hud app-view-switch")!)).withContext(`stop ${stop}`).toBeTrue();
        }
        expect(follows(element.querySelector("app-floor-plan")!, link()!)).toBeTrue();
        arriveAt(0);
        expect(follows(link()!, element.querySelector(".hud .to-letter")!)).toBeTrue();
      });

      it("is a target of at least 24 by 24 pixels that leaves the header its height", () => {
        const box = link()!.getBoundingClientRect();
        const others = Array.from(element.querySelectorAll<HTMLElement>(".hud .wordmark, .hud app-view-switch button")).map((part) => part.getBoundingClientRect().height);

        expect(box.width).toBeGreaterThanOrEqual(24);
        expect(box.height).toBeGreaterThanOrEqual(24);
        expect(box.height).toBeLessThanOrEqual(Math.max(...others));
      });
    });
  });

  describe("the sound", () => {
    let sound: GallerySound;

    async function openWithSound(): Promise<void> {
      await open();
      sound = fixture.debugElement.injector.get(GallerySound);
    }

    it("has its switch in the header, off, and nothing sounding until it is pressed", async () => {
      await openWithSound();
      const button = element.querySelector<HTMLButtonElement>("header app-sound-switch button")!;

      expect(button.getAttribute("aria-pressed")).toBe("false");
      expect(sound.on()).toBeFalse();
      expect(TestBed.inject(GallerySound, null)).withContext("the catalogue shares none of it").toBeNull();
    });

    it("switches on and off from the header", async () => {
      await openWithSound();
      const toggle = spyOn(sound, "toggle").and.callFake(() => sound.on.update((on) => !on));
      const button = element.querySelector<HTMLButtonElement>("header app-sound-switch button")!;

      button.click();
      fixture.detectChanges();

      expect(toggle).toHaveBeenCalledTimes(1);
      expect(button.getAttribute("aria-pressed")).toBe("true");
    });

    it("hears the walk as it moves, and the room the visitor comes to", async () => {
      await openWithSound();
      const walked = spyOn(sound, "walked");
      const enter = spyOn(sound, "enter");

      standAt(centreOf(1) / 2);
      arriveAt(1);

      expect(walked.calls.count()).toBe(2);
      expect(walked.calls.mostRecent().args[0]).toBeCloseTo(1, 1);
      expect(enter.calls.allArgs()).toEqual([["developer"]]);
    });

    it("hears no walk where the scene cuts from stop to stop for a visitor who asked for less motion", async () => {
      environment.reducedMotion = true;
      await openWithSound();
      const walked = spyOn(sound, "walked");

      arriveAt(1);

      expect(walked).not.toHaveBeenCalled();
    });

    it("passes on the lamps the scene lights, the letter posted, and makes way for the closer look", async () => {
      await openWithSound();
      const lampsLit = spyOn(sound, "lampsLit");
      const posted = spyOn(sound, "posted");
      const hush = spyOn(sound, "hush");

      options?.onLampsLit?.(5, 0.22);
      (fixture.debugElement.query(By.directive(LetterComponent)).componentInstance as LetterComponent).posted.emit();
      fixture.componentInstance.closerLook(WORKS[0]);
      fixture.componentInstance.lookedCloser();

      expect(lampsLit.calls.allArgs()).toEqual([[5, 0.22]]);
      expect(posted).toHaveBeenCalledTimes(1);
      expect(posted.calls.mostRecent().args[0]).toBeGreaterThan(0);
      expect(hush.calls.allArgs()).toEqual([[true], [false]]);
    });
  });

  describe("behind the wall", () => {
    const READING: SceneReading = { interval: 16.7, calls: 182, triangles: 12214, wired: true, textures: 19, programs: 45, tier: 1, tiers: 6, width: 2576, height: 1308, pixelRatio: 2 };
    const switches = () => Array.from(element.querySelectorAll<HTMLButtonElement>("app-behind-switch button"));
    const headerSwitch = () => element.querySelector<HTMLButtonElement>(".hud app-behind-switch button")!;
    const panel = () => element.querySelector<HTMLElement>("app-behind-panel");
    const pressed = () => switches().map((button) => button.getAttribute("aria-pressed"));
    const on = () => fixture.componentInstance.behind();
    /** What the scene was last told: the function it reports its frames to, or null. */
    const told = () => show.calls.mostRecent().args[0];
    let show: jasmine.Spy<GalleryView["showConstruction"]>;

    async function openWithScene(): Promise<void> {
      await open();
      show = scene.showConstruction = jasmine.createSpy("showConstruction");
    }

    function toggle(): void {
      headerSwitch().click();
      fixture.detectChanges();
    }

    describe("the switch", () => {
      beforeEach(() => openWithScene());

      it("is off when the gallery opens: no panel, and the scene is told nothing", () => {
        expect(on()).toBeFalse();
        expect(panel()).toBeNull();
        expect(pressed()).toEqual(["false", "false", "false"]);
        expect(show).not.toHaveBeenCalled();
      });

      it("stands in the header, cut down to its icon there, and in words at the entrance and at the exit", () => {
        expect(headerSwitch().classList.contains("compact")).toBeTrue();
        expect(element.querySelector('[data-stop="0"] .plaques app-behind-switch button')?.classList.contains("compact")).toBeFalse();
        expect(element.querySelector('[data-stop="10"] app-behind-switch button')?.classList.contains("compact")).toBeFalse();
        expect(switches().map((button) => button.textContent?.trim())).toEqual(["Behind the wall", "Behind the wall", "Behind the wall"]);
      });

      it("stands beside the wordmark and out of the header's grid, so the floor plan stays where it was", () => {
        const header = element.querySelector(".hud")!;
        const host = header.querySelector<HTMLElement>("app-behind-switch")!;

        expect(host.previousElementSibling?.classList.contains("wordmark")).toBeTrue();
        expect(getComputedStyle(host).position).toBe("absolute");
        expect(Array.from(header.children).filter((child) => getComputedStyle(child).position !== "absolute").map((child) => child.tagName)).toEqual(["BUTTON", "APP-FLOOR-PLAN", "DIV"]);
        expect(header.querySelector(":scope > div app-behind-switch")).toBeNull();
      });

      it("is not in the header of a narrow screen, and leaves the catalogue's switch last in it", () => {
        const narrow = Array.from(document.styleSheets)
          .flatMap((sheet) => Array.from(sheet.cssRules))
          .filter((rule): rule is CSSMediaRule => rule instanceof CSSMediaRule && rule.conditionText.includes("max-width: 899px"))
          .flatMap((rule) => Array.from(rule.cssRules))
          .map((rule) => rule.cssText)
          .filter((text) => text.includes(".behind-header"));

        expect(narrow.length).toBe(1);
        expect(narrow[0]).toContain("display: none");
        expect(Array.from(element.querySelectorAll(".hud a, .hud button")).pop()?.closest("app-view-switch")).not.toBeNull();
      });

      it("keeps the catalogue's switch last among the entrance's plaques, where the page's layout counts on it", () => {
        expect(element.querySelector(".plaques")!.lastElementChild?.tagName).toBe("APP-VIEW-SWITCH");
      });

      it("shows the panel and has the scene show its construction when pressed", () => {
        toggle();

        expect(on()).toBeTrue();
        expect(panel()).not.toBeNull();
        expect(pressed()).toEqual(["true", "true", "true"]);
        expect(show).toHaveBeenCalledTimes(1);
        expect(told()).toEqual(jasmine.any(Function));
      });

      it("puts the scene back and takes the panel away when pressed again", () => {
        toggle();
        toggle();

        expect(on()).toBeFalse();
        expect(panel()).toBeNull();
        expect(pressed()).toEqual(["false", "false", "false"]);
        expect(show).toHaveBeenCalledTimes(2);
        expect(told()).toBeNull();
      });

      it("is the same switch wherever it is pressed", () => {
        switches()[2].click();
        fixture.detectChanges();
        expect(on()).toBeTrue();

        switches()[1].click();
        fixture.detectChanges();

        expect(on()).toBeFalse();
        expect(told()).toBeNull();
      });

      it("moves nothing: no walk, no jump, and the address stays", () => {
        const before = location.href;
        forgetMoves();

        toggle();
        toggle();

        expectStill();
        expect(location.href).toBe(before);
        expect(fixture.componentInstance.activeIndex()).toBe(0);
      });

      it("is kept for this visit only: nothing is written where a later visit could find it", () => {
        const stored = spyOn(Storage.prototype, "setItem");
        const cookies = document.cookie;

        toggle();

        expect(stored).not.toHaveBeenCalled();
        expect(document.cookie).toBe(cookies);
      });

      it("gives the name a dark ground of its own while the wires cross behind it, and no other height", () => {
        const head = element.querySelector<HTMLElement>(".entrance-head")!;
        const height = head.getBoundingClientRect().height;
        expect(head.classList.contains("bg-graphite")).toBeFalse();

        toggle();
        expect(head.classList.contains("bg-graphite")).toBeTrue();
        expect(getComputedStyle(head).backgroundColor).toBe("rgb(20, 20, 23)");
        // The statue is framed under the name: a name that grew would move it
        expect(head.getBoundingClientRect().height).toBe(height);

        toggle();
        expect(head.classList.contains("bg-graphite")).toBeFalse();
      });
    });

    describe("the B key", () => {
      beforeEach(() => openWithScene());

      it("switches it on and off", () => {
        press("b");
        fixture.detectChanges();
        expect(on()).toBeTrue();
        expect(panel()).not.toBeNull();

        press("b");
        fixture.detectChanges();
        expect(on()).toBeFalse();
        expect(panel()).toBeNull();
      });

      it("works with the capitals locked", () => {
        press("B");

        expect(on()).toBeTrue();
      });

      it("is no key of the walk", () => {
        forgetMoves();

        press("b");

        expectStill();
        expect(fixture.componentInstance.activeIndex()).toBe(0);
      });

      it("is handled, so it does not end a walk under way as a takeover", () => {
        expect(press("b").defaultPrevented).toBeTrue();
      });

      it("works with the focus on a button, where the keys of the walk do not: on the switch itself after a click", () => {
        headerSwitch().focus();
        press("b", {}, headerSwitch());
        expect(on()).toBeTrue();

        press("b", {}, headerSwitch());
        expect(on()).toBeFalse();
      });

      it("is left alone while the visitor writes in the letter", () => {
        const fields = Array.from(element.querySelectorAll<HTMLElement>("app-letter input, app-letter textarea"));
        expect(fields.length).toBeGreaterThan(0);

        for (const field of fields) {
          const event = press("b", {}, field);

          expect(on()).withContext(field.tagName).toBeFalse();
          expect(event.defaultPrevented).withContext(field.tagName).toBeFalse();
        }
      });

      it("is left alone in anything else a visitor types into", () => {
        const editable = document.createElement("div");
        editable.contentEditable = "true";
        const select = document.createElement("select");
        element.append(editable, select);

        press("b", {}, editable);
        press("b", {}, select);

        expect(on()).toBeFalse();
      });

      it("is left to the browser with a modifier held: its shortcuts are not the gallery's", () => {
        for (const modifier of ["ctrlKey", "metaKey", "altKey", "shiftKey"] as const) {
          const event = press("b", { [modifier]: true });

          expect(on()).withContext(modifier).toBeFalse();
          expect(event.defaultPrevented).withContext(modifier).toBeFalse();
        }
      });

      it("does not flicker while the key is held down", () => {
        press("b");
        const held = press("b", { repeat: true });
        press("b", { repeat: true });

        expect(on()).toBeTrue();
        expect(show).toHaveBeenCalledTimes(1);
        expect(held.defaultPrevented).toBeTrue();
      });

      it("is left alone under the closer look", () => {
        arriveAt(4);
        element.querySelector<HTMLButtonElement>('[data-stop="4"] .view-switch')!.click();
        fixture.detectChanges();

        press("b");

        expect(on()).toBeFalse();
        element.querySelector("dialog")!.close();
      });

      it("is left alone when another handler already took the key", () => {
        const event = new KeyboardEvent("keydown", { key: "b", bubbles: true, cancelable: true });
        const taken = (taking: Event) => taking.preventDefault();
        document.body.addEventListener("keydown", taken);

        document.body.dispatchEvent(event);
        document.body.removeEventListener("keydown", taken);

        expect(on()).toBeFalse();
      });

      it("leaves the keys of the walk as they were, on or off", () => {
        press("b");
        forgetMoves();

        press("ArrowDown");

        expect(walk).toHaveBeenCalledTimes(1);
      });
    });

    describe("the panel", () => {
      beforeEach(() => openWithScene());

      it("shows what the scene reports of its frames, and is told at most twice a second", () => {
        jasmine.clock().install();
        try {
          toggle();
          const report = told()!;
          expect(panel()!.querySelector(".pulse")?.textContent).toBe("Waiting for a frame");

          report(READING);
          fixture.detectChanges();

          expect(panel()!.querySelector(".pulse")?.textContent).toBe("1 frame a second");

          report({ ...READING, calls: 76 });
          fixture.detectChanges();
          expect(fixture.componentInstance.meter.shown()?.reading.calls).toBe(182);

          jasmine.clock().tick(500);
          fixture.detectChanges();
          expect(fixture.componentInstance.meter.shown()?.reading.calls).toBe(76);
        } finally {
          jasmine.clock().uninstall();
        }
      });

      it("forgets its readings when switched off, and starts from none when switched on again", () => {
        toggle();
        told()!(READING);
        toggle();

        expect(fixture.componentInstance.meter.shown()).toBeNull();
        expect(fixture.componentInstance.meter.running).toBeFalse();

        toggle();

        expect(panel()!.querySelector(".pulse")?.textContent).toBe("Waiting for a frame");
      });

      it("takes no reading from a scene that reports after it was switched off", () => {
        toggle();
        const report = told()!;
        toggle();

        report(READING);

        expect(fixture.componentInstance.meter.shown()).toBeNull();
      });

      it("is for the room the visitor stands in, and follows the walk", () => {
        toggle();
        panel()!.querySelector<HTMLButtonElement>("button[aria-expanded=false]")?.click();
        fixture.detectChanges();
        expect(panel()!.querySelector("h3")?.textContent).toBe("Entrance");

        arriveAt(4);

        expect(panel()!.querySelector("h3")?.textContent).toBe("Room II, The Works");
      });

      it("is no live region and stands in none: the page's own announcement is all that speaks", () => {
        const spoken = () => Array.from(element.querySelectorAll("[aria-live], [role=status]")).map((region) => region.textContent?.trim());
        const before = spoken();

        toggle();
        told()!(READING);
        fixture.detectChanges();

        expect(panel()!.closest("[aria-live], [role=status]")).toBeNull();
        expect(panel()!.querySelector("[aria-live], [role=status]")).toBeNull();
        expect(spoken()).toEqual(before);
      });

      it("keeps clear of the tour's bar where the notice of a slow device has lifted it", () => {
        toggle();
        expect(panel()!.classList.contains("raised")).toBeFalse();

        options!.onSlow();
        fixture.detectChanges();

        expect(panel()!.classList.contains("raised")).toBeTrue();
      });

      it("lies under the header and the notice, and over the scene", () => {
        toggle();
        options!.onSlow();
        fixture.detectChanges();
        const level = (selector: string) => Number(getComputedStyle(element.querySelector(selector)!).zIndex);

        expect(getComputedStyle(panel()!).position).toBe("fixed");
        expect(level("app-behind-panel")).toBeLessThan(level(".hud"));
        expect(level("app-behind-panel")).toBeLessThan(level(".notice"));
        expect(level("app-behind-panel")).toBeGreaterThan(level("main"));
      });

      it("is no part of the bare scene: a mouse over it points at no piece", () => {
        toggle();
        scene.pointAt.calls.reset();
        scene.pointAway.calls.reset();

        panel()!.querySelector("aside")!.dispatchEvent(new PointerEvent("pointermove", { pointerType: "mouse", bubbles: true, clientX: 60, clientY: 120 }));

        expect(scene.pointAt).not.toHaveBeenCalled();
        expect(scene.pointAway).toHaveBeenCalled();
      });

      describe("closed at its own button", () => {
        const close = () => panel()!.querySelector<HTMLButtonElement>('button[aria-label^="Close"]')!;

        it("puts the scene back", () => {
          toggle();

          close().click();
          fixture.detectChanges();

          expect(on()).toBeFalse();
          expect(panel()).toBeNull();
          expect(told()).toBeNull();
        });

        it("hands the focus to a switch in sight, or to the heading of the stop: it is not lost with the panel", () => {
          toggle();
          close().focus();

          close().click();
          fixture.detectChanges();

          const inSight = headerSwitch().getClientRects().length > 0;
          const entrance = element.querySelector<HTMLElement>('[data-stop="0"] app-behind-switch button')!;
          const expected = inSight ? headerSwitch() : entrance.getClientRects().length > 0 ? entrance : element.querySelector('[data-stop="0"] h1');
          expect(document.activeElement).toBe(expected);
        });

        it("never hands the focus to the switch in another stop's label, which would walk the visitor there", () => {
          arriveAt(4);
          toggle();
          forgetMoves();

          close().click();
          fixture.detectChanges();

          expect(document.activeElement?.closest('[data-stop="0"], [data-stop="10"]')).toBeNull();
          expectStill();
          expect(fixture.componentInstance.activeIndex()).toBe(4);
        });
      });
    });

    describe("with the rest of the gallery", () => {
      it("works for a visitor who asked for less motion", async () => {
        environment.reducedMotion = true;
        await openWithScene();

        toggle();

        expect(panel()).not.toBeNull();
        expect(told()).toEqual(jasmine.any(Function));
      });

      it("tells a scene that arrives late that it was already switched on", async () => {
        let deliver!: (view: GalleryView) => void;
        await open();
        const late = jasmine.createSpyObj<GalleryView>("GalleryView", ["setProgress", "jumpTo", "setPointer", "pointAt", "pointAway", "click", "resize", "setPaused", "setFilmHeld", "post", "showConstruction", "dispose"]);
        factory.and.returnValue(new Promise<GalleryView>((resolve) => (deliver = resolve)));
        fixture.destroy();
        element.remove();

        mount();
        await fixture.whenStable();
        await sceneStarted();
        press("b");
        fixture.detectChanges();
        expect(panel()).not.toBeNull();
        expect(late.showConstruction).not.toHaveBeenCalled();

        deliver(late);
        await sceneStarted();

        expect(late.showConstruction).toHaveBeenCalledOnceWith(jasmine.any(Function));
      });

      it("tells a scene that arrives late nothing while it is off", async () => {
        let deliver!: (view: GalleryView) => void;
        await open();
        const late = jasmine.createSpyObj<GalleryView>("GalleryView", ["setProgress", "jumpTo", "setPointer", "pointAt", "pointAway", "click", "resize", "setPaused", "setFilmHeld", "post", "showConstruction", "dispose"]);
        factory.and.returnValue(new Promise<GalleryView>((resolve) => (deliver = resolve)));
        fixture.destroy();
        element.remove();

        mount();
        await fixture.whenStable();
        await sceneStarted();
        press("b");
        press("b");
        deliver(late);
        await sceneStarted();

        expect(late.showConstruction).not.toHaveBeenCalled();
      });

      it("does not take the walk from a guided tour", async () => {
        await openWithScene();
        element.querySelector<HTMLButtonElement>(".tour-start")!.click();
        fixture.detectChanges();
        expect(fixture.componentInstance.tour.running()).toBeTrue();

        press("b");
        fixture.detectChanges();

        expect(fixture.componentInstance.tour.running()).toBeTrue();
        expect(glide.active).toBeTrue();
        expect(on()).toBeTrue();
      });

      it("stops counting when the gallery is left", async () => {
        await openWithScene();
        toggle();
        const meter = fixture.componentInstance.meter;
        expect(meter.running).toBeTrue();

        fixture.destroy();

        expect(meter.running).toBeFalse();
      });

      it("starts off again on the next visit to the gallery", async () => {
        await openWithScene();
        toggle();
        fixture.destroy();
        element.remove();

        mount();
        await fixture.whenStable();

        expect(on()).toBeFalse();
        expect(panel()).toBeNull();
      });
    });
  });

  describe("arriving at the exit's own address", () => {
    it("opens at the exit without animating, in Room IV", async () => {
      history.replaceState(null, "", "#correspondence/exit");
      scrollTo.and.callThrough();

      await open();

      expect(fixture.componentInstance.activeIndex()).toBe(10);
      expect(walk).not.toHaveBeenCalled();
      expect(element.querySelector(".stop--active")?.getAttribute("data-stop")).toBe("10");
      expect(element.querySelector("app-floor-plan [aria-current]")?.textContent).toContain("Room IV");
      expect(document.title).toBe("The Exit - Felix Hollndonner");
    });
  });
});
