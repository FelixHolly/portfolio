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
import {
  GallerySceneFactory,
  GalleryView,
  GalleryViewOptions,
  SceneReading,
} from "./scene/gallery-view";
import { DOOR_XS, pieceSlots, SKILL_PLAQUES, WALL_THICKNESS } from "./scene/layout";
import { GallerySound } from "./sound/gallery-sound";
import { TOUR_REST_MS } from "./tour/gallery-tour";

const SITE_TITLE = "Felix Hollndonner, Technical Lead and Full-Stack Developer";

/** Resolves after the first frame and the timers that defer scene creation. */
function waitForSceneStart(): Promise<void> {
  return new Promise((resolve) =>
    requestAnimationFrame(() => setTimeout(() => setTimeout(resolve, 0), 0))
  );
}

// Chrome throttles frequent history calls, so the URL is only reset when a spec changed it.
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
  /** Replaces the real works for specs that need other content; reset before each spec. */
  let worksOverride: Work[] | undefined;
  let scrollTo: jasmine.Spy;
  let scrollY: jasmine.Spy | undefined;
  let glide: FakeScrollGlide;
  /** Spy on glide requests; instant jumps go through the `scrollTo` spy instead. */
  let glideTo: jasmine.Spy<FakeScrollGlide["to"]>;
  let previousPlace: string | undefined;
  /** Contribution year for the Room IV window; null unless a spec sets one. */
  let year: ContributionYear | null;

  function mount(): void {
    fixture = TestBed.createComponent(GalleryComponent);
    element = fixture.nativeElement;
    // Prepended as on the site: below the runner's report, Chrome would scroll to the entrance's
    // snap point.
    document.body.prepend(element);
    fixture.detectChanges();
  }

  async function open(sceneFails = false): Promise<void> {
    scene = jasmine.createSpyObj<GalleryView>("GalleryView", [
      "setProgress",
      "jumpTo",
      "setPointer",
      "pointAt",
      "pointAway",
      "click",
      "resize",
      "setPaused",
      "setFilmHeld",
      "postLetter",
      "dispose",
    ]);
    factory = jasmine
      .createSpy("factory")
      .and.callFake((_canvas: HTMLCanvasElement, received: GalleryViewOptions) => {
        options = received;
        return sceneFails ? Promise.reject(new Error("no WebGL")) : Promise.resolve(scene);
      });
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        // The component writes the URL itself; a router would rewrite it between specs.
        provideLocationMocks(),
        { provide: ViewEnvironment, useValue: environment },
        { provide: GALLERY_SCENE_FACTORY, useValue: factory },
        { provide: ScrollGlide, useValue: glide },
        {
          provide: EmailService,
          useValue: jasmine.createSpyObj<EmailService>("EmailService", ["sendContactEmail"]),
        },
        {
          provide: ContributionsService,
          useValue: { year: () => year, settled: Promise.resolve(year) },
        },
        ...(worksOverride
          ? [{ provide: WorksService, useValue: { works: () => worksOverride } }]
          : []),
      ],
    });
    if (previousPlace) TestBed.inject(PlaceService).current.set(previousPlace);
    mount();
    await fixture.whenStable();
    await waitForSceneStart();
    fixture.detectChanges();
  }

  function press(
    key: string,
    init: KeyboardEventInit = {},
    target: EventTarget = document.body
  ): KeyboardEvent {
    const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...init });
    target.dispatchEvent(event);
    return event;
  }

  /** Label box in document coordinates; the test document itself may be scrolled slightly. */
  function labelBox(index: number): { top: number; bottom: number } {
    const box = element
      .querySelector(`[data-stop="${index}"] [data-label]`)!
      .getBoundingClientRect();
    const scrolled = document.documentElement.scrollTop;
    return { top: box.top + scrolled, bottom: box.bottom + scrolled };
  }

  /**
   * Simulates a scroll position, since scrollTo is stubbed and the glide is fake: as a glide step
   * while a glide runs, otherwise as a scroll event.
   */
  function simulateScrollTo(top: number): void {
    scrollY ??= spyOnProperty(window, "scrollY");
    scrollY.and.returnValue(top);
    if (glide.active) glide.step(top);
    else window.dispatchEvent(new Event("scroll"));
    fixture.detectChanges();
  }

  /** Scroll position that centres a stop's label in the viewport. */
  function centredScrollTop(index: number): number {
    const label = labelBox(index);
    return (label.top + label.bottom) / 2 - window.innerHeight / 2;
  }

  function scrollToStop(index: number): void {
    simulateScrollTo(centredScrollTop(index));
  }

  function expectNoScroll(context = ""): void {
    expect(glideTo).withContext(context).not.toHaveBeenCalled();
    expect(scrollTo).withContext(context).not.toHaveBeenCalled();
  }

  function resetScrollSpies(): void {
    glideTo.calls.reset();
    scrollTo.calls.reset();
  }

  beforeEach(() => {
    environment = new FakeViewEnvironment();
    options = undefined;
    worksOverride = undefined;
    scrollY = undefined;
    previousPlace = undefined;
    year = null;
    clearHash();
    window.scrollTo({ top: 0, behavior: "instant" });
    scrollTo = spyOn(window, "scrollTo");
    glide = new FakeScrollGlide();
    glideTo = spyOn(glide, "to").and.callThrough();
  });

  afterEach(() => {
    fixture.destroy();
    element.remove();
    clearHash();
    // The runner's report can make the document scrollable, and other specs expect scrollY 0.
    scrollTo.and.callThrough();
    window.scrollTo({ top: 0, behavior: "instant" });
  });

  describe("content", () => {
    beforeEach(() => open());

    it("renders a heading for every stop in route order", () => {
      const headings = Array.from(element.querySelectorAll("main [data-stop]")).map((section) =>
        section.querySelector("h1, h2, h3")?.textContent?.trim()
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

    it("renders the greeting, bio and location in Room I's first label", () => {
      const label = element.querySelector('[data-stop="1"] [data-label]')!;

      expect(label.querySelector("h3")?.textContent?.trim()).toBe(DEVELOPER.greeting);
      for (const paragraph of DEVELOPER.bio) expect(label.textContent).toContain(paragraph);
      expect(label.textContent).toContain(DEVELOPER.location);
      expect(label.textContent).toContain(DEVELOPER.viennaLine);
    });

    it("keeps the tool list out of the about label", () => {
      const label = element.querySelector('[data-stop="1"] [data-label]')!;
      const bio = DEVELOPER.bio.join(" ");

      for (const tool of DEVELOPER.skills
        .flatMap((group) => [...group.tools])
        .filter((tool) => !bio.includes(tool))) {
        expect(label.textContent).withContext(tool).not.toContain(tool);
      }
      expect(
        Array.from(label.querySelectorAll("p")).some((line) =>
          line.textContent!.includes("TypeScript")
        )
      ).toBeFalse();
    });

    it("ends the about label with a next-stop button named after the skills stop", () => {
      const controls = element.querySelectorAll('[data-stop="1"] [data-label] *');
      const last = controls[controls.length - 1].closest("button");

      expect(last?.classList.contains("onward")).toBeTrue();
      expect(last?.textContent?.trim()).toBe("Continue to Skills");
    });

    it("renders the skills label as a heading, one sentence and a next-stop button", () => {
      const label = element.querySelector('[data-stop="2"] [data-label]')!;
      const seen = Array.from(label.children).filter(
        (child) => !child.classList.contains("sr-only")
      );

      expect(label.querySelector("app-room-label")).toBeNull();
      expect(seen.map((child) => child.tagName)).toEqual(["H3", "P", "DIV"]);
      expect(label.querySelector("h3")?.textContent?.trim()).toBe("Skills");
      expect(label.querySelector("p")?.textContent?.trim()).toBe(
        "The tools behind the works in the next room, grouped by where they sit in an application."
      );
      expect(label.querySelector(".onward")?.textContent?.trim()).toBe(
        "Continue to Room II, The Works"
      );
    });

    it("lists the four skill groups and their tools for screen readers", () => {
      const hidden = element.querySelector('[data-stop="2"] [data-label] .sr-only')!;
      const groups = Array.from(hidden.querySelectorAll(":scope > ul > li"));

      expect(groups.length).toBe(4);
      expect(groups.map((group) => group.firstChild?.textContent?.trim())).toEqual(
        DEVELOPER.skills.map((group) => group.area)
      );
      expect(
        groups.map((group) =>
          Array.from(group.querySelectorAll("ul > li")).map((tool) => tool.textContent!.trim())
        )
      ).toEqual(DEVELOPER.skills.map((group) => [...group.tools]));
      expect(hidden.closest("[aria-hidden]")).toBeNull();
    });

    it("shows no tool names in the visible part of the skills label", () => {
      const label = element.querySelector('[data-stop="2"] [data-label]')!;
      const seen = Array.from(label.children)
        .filter((child) => !child.classList.contains("sr-only"))
        .map((child) => child.textContent)
        .join(" ");

      for (const tool of DEVELOPER.skills.flatMap((group) => [...group.tools]))
        expect(seen).withContext(tool).not.toContain(tool);
    });

    it("summarises the works and lists a button for each one", () => {
      const room = element.querySelector('[data-stop="3"]')!;

      expect(room.textContent).toContain(
        "One commission, two studies and one self-portrait hang on this wall."
      );
      expect(
        Array.from(room.querySelectorAll(".work-list button")).map((button) =>
          button.textContent!.replace(/\s+/g, " ").replace(" ,", ",").trim()
        )
      ).toEqual([
        "Küchenschelle, Commission",
        "WheelWallet, Study",
        "ReLoo, Study",
        "This Gallery, Self-portrait",
      ]);
    });

    it("offers a lightbox for every work and links to the live site and the gallery's code", () => {
      const closer = Array.from(element.querySelectorAll("button")).filter(
        (button) => button.textContent?.trim() === "Closer look"
      );

      expect(closer.length).toBe(4);
      expect(
        Array.from(element.querySelectorAll("app-wall-label a")).map((link) =>
          link.getAttribute("href")
        )
      ).toEqual(["https://kuechenschelle.at", "https://github.com/FelixHolly/portfolio"]);
    });

    it("renders a next-stop button naming its target in all labels but entrance and exit", () => {
      const waysOn = Array.from(element.querySelectorAll("main [data-stop]")).map(
        (section) => section.querySelector(".onward")?.textContent?.trim() ?? null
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

    it("draws the next-stop arrow as an SVG icon next to a work's lightbox button", () => {
      const waysOn = Array.from(element.querySelectorAll(".onward"));
      const foot = element.querySelector('[data-stop="5"] .label-foot')!;

      expect(
        waysOn.every((wayOn) => wayOn.querySelector("app-icon-arrow-down svg[aria-hidden='true']"))
      ).toBeTrue();
      expect(
        Array.from(foot.querySelectorAll("button")).map((button) => button.textContent!.trim())
      ).toEqual(["Closer look", "Next: ReLoo"]);
    });

    it("renders the contact form and no email address", () => {
      expect(element.querySelector("#letter-message")).not.toBeNull();
      expect(element.querySelector('a[href^="mailto:"]')).toBeNull();
    });

    it("starts at the entrance in the floor plan, live region and place service", () => {
      expect(element.querySelector(".stop--active")?.getAttribute("data-stop")).toBe("0");
      expect(element.querySelector("app-floor-plan [aria-current]")?.textContent).toContain(
        "Entrance"
      );
      expect(element.querySelector("[aria-live]")?.textContent?.trim()).toBe("Entrance");
      expect(TestBed.inject(PlaceService).current()).toBe("entrance");
    });

    it("hides the entrance text once the user has left the entrance", () => {
      expect(
        element.querySelector(".stop--entrance")?.classList.contains("stop--left")
      ).toBeFalse();

      fixture.componentInstance.hasLeftEntrance.set(true);
      fixture.detectChanges();

      expect(element.querySelector(".stop--entrance")?.classList.contains("stop--left")).toBeTrue();
      expect(
        element.querySelector('[data-stop="1"]')?.classList.contains("stop--left")
      ).toBeFalse();
    });

    it("styles the entrance eyebrow like the index.html shell, and no other eyebrow", () => {
      const eyebrow = element.querySelector(".stop--entrance .entrance-head .eyebrow")!;

      expect(eyebrow.className).toBe("eyebrow eyebrow-entrance");
      expect(eyebrow.nextElementSibling).toBe(element.querySelector("h1"));
      expect(Array.from(element.querySelectorAll(".eyebrow-entrance"))).toEqual([eyebrow]);
    });

    it("puts the arrow-key part of the hint in its own element, which touch screens hide", () => {
      const hint = element.querySelector(".hint")!;

      expect(hint.textContent?.trim()).toBe("Scroll, or use the arrow keys, to walk through");
      expect(hint.querySelector(".keys")?.textContent).toBe(", or use the arrow keys,");
    });

    it("sets the gallery view mode and the root class that enables scroll snapping", () => {
      expect(TestBed.inject(ViewModeService).active()).toBe("gallery");
      expect(document.documentElement.classList.contains("gallery-active")).toBeTrue();
    });
  });

  describe("the scene", () => {
    it("creates the scene after the first paint with the works and assets", async () => {
      await open();

      expect(factory).toHaveBeenCalledTimes(1);
      expect(factory.calls.mostRecent().args[0]).toBe(element.querySelector("canvas")!);
      expect(
        options?.works.map((work) => `${work.kind}:${work.slug}:${work.images.length}`)
      ).toEqual([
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
      expect(options?.works.map((work) => work.film)).toEqual([
        "assets/works/kuechenschelle-film.webm",
        undefined,
        undefined,
        undefined,
      ]);
      expect(options?.autoplayFilms).toBeTrue();
      expect(scene.setFilmHeld.calls.allArgs()).toEqual([[false]]);
      expect(scene.resize).toHaveBeenCalled();
      expect(scene.jumpTo).toHaveBeenCalledTimes(1);
      expect(scene.jumpTo.calls.mostRecent().args[0]).toBeCloseTo(0, 2);
    });

    it("passes one skill group per plaque, each fitting the plaque's line count", async () => {
      await open();

      expect(options?.skills.length).toBe(SKILL_PLAQUES.count);
      expect(options?.skills).toBe(DEVELOPER.skills);
      expect(options?.skills.map((group) => group.area)).toEqual([
        "Backend",
        "Frontend",
        "Data and operations",
        "Quality",
      ]);
      expect(options?.skills[0].tools).toEqual([
        "Java",
        "Spring Boot",
        "Spring Security",
        "Keycloak",
        "JPA and Hibernate",
        "REST APIs",
      ]);
      expect(Math.max(...(options?.skills ?? []).map((group) => group.tools.length))).toBe(
        SKILL_PLAQUES.lines
      );
    });

    it("passes the statue band between the entrance name and the entrance foot", async () => {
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

    it("measures the statue band independently of the scroll position", async () => {
      await open();
      const before = scene.resize.calls.mostRecent().args[0].statueBand;

      element.querySelector<HTMLElement>("main")!.style.transform = "translateY(-240px)";
      window.dispatchEvent(new Event("resize"));
      const after = scene.resize.calls.mostRecent().args[0].statueBand;

      expect(after[0]).toBeCloseTo(before[0], 6);
      expect(after[1]).toBeCloseTo(before[1], 6);
    });

    it("plays the envelope animation once the letter is sent", async () => {
      await open();
      const letter = fixture.debugElement.query(By.directive(LetterComponent))
        .componentInstance as LetterComponent;

      expect(scene.postLetter).not.toHaveBeenCalled();
      letter.posted.emit();

      expect(scene.postLetter).toHaveBeenCalledTimes(1);
    });

    it("shows a dismissible notice when the scene reports a slow device", async () => {
      await open();

      options!.onSlow();
      fixture.detectChanges();
      const notice = element.querySelector(".notice")!;
      expect(notice.textContent).toContain("running slowly");
      expect(notice.querySelector("app-view-switch button")?.getAttribute("aria-label")).toBe(
        "Read the catalogue"
      );

      notice.querySelector<HTMLButtonElement>('button[aria-label="Dismiss this notice"]')!.click();
      fixture.detectChanges();
      expect(element.querySelector(".notice")).toBeNull();
    });

    it("falls back to the catalogue when the scene cannot start", async () => {
      const fallBackToCatalogue = spyOn(
        ViewModeService.prototype,
        "fallBackToCatalogue"
      ).and.resolveTo(true);

      await open(true);

      expect(fallBackToCatalogue).toHaveBeenCalledTimes(1);
    });

    it("passes mouse movement to the camera look-around and ignores touch", async () => {
      await open();

      window.dispatchEvent(
        new PointerEvent("pointermove", { pointerType: "touch", clientX: 10, clientY: 10 })
      );
      expect(scene.setPointer).not.toHaveBeenCalled();

      window.dispatchEvent(
        new PointerEvent("pointermove", {
          pointerType: "mouse",
          clientX: window.innerWidth,
          clientY: 0,
        })
      );
      expect(scene.setPointer).toHaveBeenCalledOnceWith(1, -1);
    });

    it("disposes the scene and removes the root class on destroy", async () => {
      await open();

      fixture.destroy();

      expect(scene.dispose).toHaveBeenCalledTimes(1);
      expect(document.documentElement.classList.contains("gallery-active")).toBeFalse();
      press("ArrowDown");
      expectNoScroll();
    });

    it("cancels a running glide on destroy so it cannot scroll the next page", async () => {
      await open();
      element.querySelector<HTMLButtonElement>(".to-letter")!.click();
      expect(glide.active).toBeTrue();

      fixture.destroy();

      expect(glide.active).toBeFalse();
    });

    it("disposes a scene that finishes loading after the component was destroyed", async () => {
      let deliver!: (view: GalleryView) => void;
      await open();
      factory.and.returnValue(new Promise<GalleryView>((resolve) => (deliver = resolve)));
      fixture.destroy();
      element.remove();
      scene.dispose.calls.reset();

      mount();
      await waitForSceneStart();
      fixture.destroy();
      deliver(scene);
      await Promise.resolve();
      await Promise.resolve();

      expect(scene.dispose).toHaveBeenCalledTimes(1);
      expect(scene.jumpTo.calls.count()).toBe(1);
    });

    it("passes the scroll progress without a glide target while the user scrolls", async () => {
      await open();

      scrollToStop(2);

      expect(scene.setProgress.calls.mostRecent().args).toEqual([2, undefined]);
    });

    it("passes the glide target with every progress update until the glide arrives", async () => {
      await open();
      const letterStop = fixture.componentInstance.letterIndex;

      element.querySelector<HTMLButtonElement>(".to-letter")!.click();
      scrollToStop(3);
      expect(scene.setProgress.calls.mostRecent().args).toEqual([3, letterStop]);

      await glide.arrive();
      expect(scene.setProgress.calls.mostRecent().args).toEqual([letterStop, undefined]);
    });

    it("updates the scene from each glide step rather than from window.scrollY", async () => {
      await open();
      const letterStop = fixture.componentInstance.letterIndex;
      scrollY = spyOnProperty(window, "scrollY").and.returnValue(0);
      element.querySelector<HTMLButtonElement>(".to-letter")!.click();
      scene.setProgress.calls.reset();

      glide.step(centredScrollTop(2));
      expect(scene.setProgress.calls.allArgs()).toEqual([[2, letterStop]]);

      glide.step(centredScrollTop(5));
      expect(scene.setProgress.calls.allArgs()).toEqual([
        [2, letterStop],
        [5, letterStop],
      ]);
      expect(fixture.componentInstance.activeIndex()).toBe(5);
      expect(location.hash).toBe("#works/wheelwallet");
    });

    it("retargets a running glide when the labels move after a resize", async () => {
      await open();
      element.querySelector<HTMLButtonElement>(".to-letter")!.click();
      const before = glide.target!;

      const main = element.querySelector("main")!;
      main.insertBefore(document.createElement("div"), main.firstChild).style.height = "240px";
      window.dispatchEvent(new Event("resize"));

      expect(glide.target).toBeCloseTo(before + 240, 3);
    });

    it("ignores scroll events during a glide, which can report an older position", async () => {
      await open();
      const letterStop = fixture.componentInstance.letterIndex;
      element.querySelector<HTMLButtonElement>(".to-letter")!.click();
      glide.step(centredScrollTop(5));
      scene.setProgress.calls.reset();

      scrollY = spyOnProperty(window, "scrollY").and.returnValue(centredScrollTop(4));
      window.dispatchEvent(new Event("scroll"));

      expect(scene.setProgress).not.toHaveBeenCalled();
      expect(fixture.componentInstance.activeIndex()).toBe(5);

      await glide.interrupt();
      scrollY.and.returnValue(centredScrollTop(6));
      window.dispatchEvent(new Event("scroll"));

      expect(scene.setProgress.calls.allArgs())
        .withContext("after the glide was interrupted")
        .toEqual([[6, letterStop]]);
      expect(fixture.componentInstance.activeIndex()).toBe(6);
    });
  });

  describe("keyboard navigation", () => {
    beforeEach(() => open());

    for (const key of ["ArrowDown", "PageDown", " "]) {
      it(`steps forward on "${key}" and moves focus to the next stop's heading`, () => {
        const event = press(key);

        expect(event.defaultPrevented).toBeTrue();
        expect(glideTo).toHaveBeenCalledTimes(1);
        expect(glide.target).toBeGreaterThan(0);
        expect(scrollTo).withContext("a glide, not a jump").not.toHaveBeenCalled();
        expect(document.activeElement?.textContent?.trim()).toBe("The Developer");
      });
    }

    it("keeps a running glide on key repeat and starts the next one after it arrives", async () => {
      // At the end of the about label, where keys move on even if it is taller than the viewport.
      simulateScrollTo(labelBox(1).bottom - window.innerHeight + 20);
      press("ArrowDown");
      const skills = glide.target!;

      expect(press("ArrowDown", { repeat: true }).defaultPrevented).toBeTrue();
      press("ArrowDown", { repeat: true });
      expect(glideTo).withContext("while gliding to the skills").toHaveBeenCalledTimes(1);
      expect(glide.target).toBe(skills);

      scrollY!.and.returnValue(skills);
      await glide.arrive();
      const repeat = press("ArrowDown", { repeat: true });

      expect(repeat.defaultPrevented).toBeTrue();
      expect(glideTo).toHaveBeenCalledTimes(2);
      expect(glide.target).toBeGreaterThan(skills);
      expect(document.activeElement?.textContent?.trim()).toBe("The Works");
    });

    it("blocks navigation keys until a glide to a tall label has arrived", async () => {
      spyOnProperty(window, "innerHeight").and.returnValue(150);
      press("ArrowDown");
      const rest = glide.target!;
      // The camera is at the stop but the glide is not; native scrolling would cut it short.
      simulateScrollTo(labelBox(1).top - 0.6 * 150 + 1);
      expect(fixture.componentInstance.activeIndex()).toBe(1);

      const onTheWay = press("ArrowDown", { repeat: true });

      expect(onTheWay.defaultPrevented).toBeTrue();
      expect(glideTo).toHaveBeenCalledTimes(1);
      expect(glide.active).toBeTrue();

      scrollY!.and.returnValue(rest);
      await glide.arrive();
      expect(press("ArrowDown", { repeat: true }).defaultPrevented)
        .withContext("after the glide arrived")
        .toBeFalse();
      expect(glideTo).toHaveBeenCalledTimes(1);
    });

    it("blocks only keys in the glide's direction; the opposite key scrolls natively", () => {
      spyOnProperty(window, "innerHeight").and.returnValue(150);
      simulateScrollTo(labelBox(2).top - 84);
      press("ArrowUp");
      // Gliding up: the about label's top is at the viewport top, 84 px short of its target.
      simulateScrollTo(labelBox(1).top);
      expect(fixture.componentInstance.activeIndex()).toBe(1);

      expect(press("ArrowUp", { repeat: true }).defaultPrevented).toBeTrue();
      expect(press("ArrowDown").defaultPrevented).toBeFalse();
      expect(glideTo).toHaveBeenCalledTimes(1);
    });

    it("glides to the same stop again after the user interrupted the glide", async () => {
      press("ArrowDown");
      const developer = glide.target;
      simulateScrollTo(developer! / 2);

      await glide.interrupt();
      press("ArrowDown");

      expect(glideTo).toHaveBeenCalledTimes(2);
      expect(glide.target).toBe(developer);
    });

    it("reverses to the previous stop when the opposite key is pressed mid-glide", () => {
      press("ArrowDown");
      simulateScrollTo(glide.target! / 2);

      press("ArrowUp");

      expect(glideTo).toHaveBeenCalledTimes(2);
      expect(glide.target).toBe(0);
      expect(document.activeElement?.textContent?.trim()).toBe("Felix Hollndonner");
    });

    it("ignores backward keys at the first stop", () => {
      for (const init of [{ key: "ArrowUp" }, { key: "PageUp" }, { key: " ", shiftKey: true }]) {
        expect(press(init.key, init).defaultPrevented).toBeFalse();
      }
      expectNoScroll();
    });

    it("jumps to the last and first stop on End and Home", () => {
      press("End");
      expect(document.activeElement?.textContent?.trim()).toBe("The Exit");

      press("Home");
      expect(glide.target).toBe(0);
      expect(document.activeElement?.textContent?.trim()).toBe("Felix Hollndonner");
    });

    for (const init of [
      { ctrlKey: true },
      { metaKey: true },
      { altKey: true },
      { shiftKey: true },
    ]) {
      it(`ignores ArrowDown with ${Object.keys(init)[0]}`, () => {
        expect(press("ArrowDown", init).defaultPrevented).toBeFalse();
        expectNoScroll();
      });
    }

    for (const selector of [
      "#letter-message",
      "#letter-name",
      "app-floor-plan button",
      ".wordmark",
      "app-wall-label a",
      ".onward",
      ".to-letter",
      ".hud app-cv-link a",
      ".tour-start",
      '[data-stop="10"] a[download]',
    ]) {
      it(`does not handle keys pressed on ${selector}`, () => {
        const target = element.querySelector(selector)!;

        expect(press(" ", {}, target).defaultPrevented).toBeFalse();
        expect(press("ArrowDown", {}, target).defaultPrevented).toBeFalse();
        expectNoScroll();
      });
    }

    it("ignores navigation keys while the lightbox is open, even from the body", async () => {
      element.querySelector<HTMLButtonElement>('[data-stop="4"] .view-switch')!.click();
      fixture.detectChanges();
      await fixture.whenStable();
      resetScrollSpies();

      expect(press("ArrowDown").defaultPrevented).toBeFalse();
      expectNoScroll();

      element.querySelector("dialog")!.close();
    });

    it("ignores unrelated keys", () => {
      expect(press("a").defaultPrevented).toBeFalse();
      expect(press("Enter").defaultPrevented).toBeFalse();
      expectNoScroll();
    });
  });

  describe("navigation controls", () => {
    beforeEach(() => open());

    it("glides to a room from the floor plan and focuses its heading", () => {
      element.querySelectorAll<HTMLButtonElement>("app-floor-plan button")[3].click();

      expect(glideTo).toHaveBeenCalledTimes(1);
      expect(document.activeElement?.textContent?.trim()).toBe("Visitors' Book");
    });

    it("glides to a work from the Room II list", () => {
      element.querySelectorAll<HTMLButtonElement>('[data-stop="3"] button')[2].click();

      expect(document.activeElement?.textContent?.trim()).toBe("ReLoo");
    });

    it("glides on from a next-stop button, focuses the heading and pushes a history entry", () => {
      element.querySelector<HTMLButtonElement>('[data-stop="1"] .onward')!.click();

      expect(glideTo).toHaveBeenCalledTimes(1);
      expect(glide.target).toBeGreaterThan(0);
      expect(scrollTo).withContext("a glide, not a jump").not.toHaveBeenCalled();
      expect(document.activeElement?.textContent?.trim()).toBe("Skills");
      expect(location.hash).toBe("#developer/skills");
    });

    it("glides from the skills stop to Room II", () => {
      element.querySelector<HTMLButtonElement>('[data-stop="2"] .onward')!.click();

      expect(document.activeElement?.textContent?.trim()).toBe("The Works");
      expect(location.hash).toBe("#works");
    });

    it("glides to the skills on a hash change and back to Room I from the floor plan", () => {
      history.replaceState(null, "", "#developer/skills");
      window.dispatchEvent(new HashChangeEvent("hashchange"));
      const skills = glide.target!;

      element.querySelectorAll<HTMLButtonElement>("app-floor-plan button")[1].click();

      expect(skills).toBeGreaterThan(0);
      expect(glide.target).toBeLessThan(skills);
      expect(document.activeElement?.textContent?.trim()).toBe("The Developer");
    });

    it("keeps Room I in the floor plan at the skills stop and announces the stop", () => {
      scrollToStop(2);

      expect(element.querySelector("app-floor-plan [aria-current]")?.textContent).toContain(
        "Room I, The Developer"
      );
      expect(element.querySelector("app-floor-plan .caption")?.textContent?.trim()).toBe(
        "Room I · The Developer"
      );
      expect(element.querySelector("[aria-live]")?.textContent?.trim()).toBe(
        "Room I, The Developer, Skills"
      );
      expect(TestBed.inject(PlaceService).current()).toBe("developer/skills");
      expect(location.hash).toBe("#developer/skills");
    });

    it("glides from the last work to Room III", () => {
      element.querySelector<HTMLButtonElement>('[data-stop="7"] .onward')!.click();

      expect(document.activeElement?.textContent?.trim()).toBe("Visitors' Book");
      expect(location.hash).toBe("#visitors-book");
    });

    it("glides to the letter from the header and focuses its heading", () => {
      element.querySelector<HTMLButtonElement>(".hud .to-letter")!.click();

      expect(glide.target).toBeGreaterThan(0);
      expect(document.activeElement?.textContent?.trim()).toBe("Write to me");
      expect(location.hash).toBe("#correspondence");
    });

    it("shows the header's letter button everywhere except at the letter", () => {
      expect(element.querySelector(".hud .to-letter")?.textContent?.trim()).toBe("Write to me");

      scrollToStop(8);
      expect(element.querySelector(".hud .to-letter")).not.toBeNull();

      scrollToStop(9);
      expect(element.querySelector(".hud .to-letter")).toBeNull();
      expect(element.querySelector(".hud app-view-switch")).not.toBeNull();

      scrollToStop(10);
      expect(element.querySelector(".hud .to-letter")).not.toBeNull();
    });

    it("enters from the plaque and returns to the entrance from the exit and the wordmark", () => {
      element.querySelector<HTMLButtonElement>(".plaque")!.click();
      expect(document.activeElement?.textContent?.trim()).toBe("The Developer");

      const back = Array.from(
        element.querySelectorAll<HTMLButtonElement>('[data-stop="10"] button')
      ).find((button) => button.textContent?.trim() === "Back to the entrance")!;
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

    it("glides to a stop when focus moves into its label", () => {
      spyOnProperty(window, "innerHeight").and.returnValue(4000);
      element
        .querySelector<HTMLElement>('[data-stop="1"]')!
        .dispatchEvent(new FocusEvent("focusin", { bubbles: true }));

      expect(glideTo).toHaveBeenCalledTimes(1);
    });

    it("leaves focus scrolling to the browser in a label taller than the viewport", () => {
      spyOnProperty(window, "innerHeight").and.returnValue(150);
      element
        .querySelector<HTMLElement>('[data-stop="8"]')!
        .dispatchEvent(new FocusEvent("focusin", { bubbles: true }));

      expectNoScroll();
    });

    it("does not scroll when focus moves within the current stop", () => {
      element
        .querySelector<HTMLElement>('[data-stop="0"] .plaque')!
        .dispatchEvent(new FocusEvent("focusin", { bubbles: true }));

      expectNoScroll();
    });

    it("glides to the stop named by a hash change and ignores unknown hashes", () => {
      history.replaceState(null, "", "#works/reloo");
      window.dispatchEvent(new HashChangeEvent("hashchange"));
      expect(glideTo).toHaveBeenCalledTimes(1);

      resetScrollSpies();
      history.replaceState(null, "", "#attic");
      window.dispatchEvent(new HashChangeEvent("hashchange"));
      expectNoScroll();
    });

    it("pushes a history entry on explicit navigation so Back returns to the previous stop", () => {
      const push = spyOn(history, "pushState").and.callThrough();

      element.querySelectorAll<HTMLButtonElement>("app-floor-plan button")[3].click();

      expect(push).toHaveBeenCalledTimes(1);
      expect(location.hash).toBe("#visitors-book");
    });

    it("pushes no history entry when navigating to the current stop", () => {
      const push = spyOn(history, "pushState").and.callThrough();

      element.querySelector<HTMLButtonElement>(".wordmark")!.click();

      expect(push).not.toHaveBeenCalled();
    });

    it("glides back to the entrance when Back restores the URL without a hash", () => {
      history.replaceState(null, "", "#works");
      window.dispatchEvent(new HashChangeEvent("hashchange"));
      resetScrollSpies();
      fixture.componentInstance.activeIndex.set(2);

      history.replaceState(null, "", location.pathname);
      window.dispatchEvent(new PopStateEvent("popstate"));

      expect(glideTo).toHaveBeenCalledTimes(1);
      expect(glide.target).toBe(0);
    });

    it("reverses a glide when Back returns to the still-active stop it is leaving", () => {
      window.dispatchEvent(new PopStateEvent("popstate"));
      expectNoScroll("at the entrance, with no glide running");

      element.querySelector<HTMLButtonElement>(".to-letter")!.click();
      expect(fixture.componentInstance.activeIndex()).toBe(0);
      resetScrollSpies();
      history.replaceState(null, "", location.pathname);
      window.dispatchEvent(new PopStateEvent("popstate"));

      expect(glideTo).toHaveBeenCalledTimes(1);
      expect(glide.target).toBe(0);
    });

    it("pauses the scene while the tab is hidden", () => {
      document.dispatchEvent(new Event("visibilitychange"));

      expect(scene.setPaused).toHaveBeenCalledOnceWith(document.hidden);
    });
  });

  describe("the self-portrait work", () => {
    beforeEach(() => open());

    it("has its own stop in Room II, the last work before the visitors' book", () => {
      const stop = element.querySelector('[data-stop="7"]')!;

      expect(stop.querySelector("h3")?.textContent?.trim()).toBe("This Gallery");
      expect(stop.querySelector(".room-number")?.textContent?.trim()).toBe("Self-portrait");
      expect(stop.classList.contains("stop--hop")).toBeTrue();
      expect(element.querySelector('[data-stop="8"] h2')?.textContent?.trim()).toBe(
        "Visitors' Book"
      );
    });

    it("fits on the Room II wall at least a metre before the wall to Room III", () => {
      const slots = pieceSlots(options!.works);
      const last = slots[slots.length - 1];

      expect(last.slug).toBe("this-gallery");
      expect(last.centre.x + last.span / 2).toBeLessThan(DOOR_XS[2] - WALL_THICKNESS / 2 - 1);
    });

    it("links to its source code instead of a live site", () => {
      const links = Array.from(element.querySelectorAll<HTMLAnchorElement>('[data-stop="7"] a'));

      expect(links.length).toBe(1);
      expect(links[0].textContent).toContain("View the code");
      expect(links[0].getAttribute("href")).toBe("https://github.com/FelixHolly/portfolio");
      expect(links[0].target).toBe("_blank");
      expect(links[0].rel).toContain("noopener");
    });

    it("is reachable from the Room II list, which pushes its URL to the history", () => {
      element.querySelectorAll<HTMLButtonElement>('[data-stop="3"] button')[3].click();

      expect(glideTo).toHaveBeenCalledTimes(1);
      expect(document.activeElement?.textContent?.trim()).toBe("This Gallery");
      expect(location.hash).toBe("#works/this-gallery");
    });

    for (const [form, hash] of [
      ["the gallery's", "#works/this-gallery"],
      ["the catalogue's", "#works-this-gallery"],
    ]) {
      it(`is reachable through its hash in ${form} form`, () => {
        history.replaceState(null, "", hash);
        window.dispatchEvent(new HashChangeEvent("hashchange"));

        expect(glideTo).toHaveBeenCalledTimes(1);
        expect(glide.target).toBeGreaterThan(0);
      });
    }

    it("shows Room II in the floor plan and live region at its stop", () => {
      fixture.componentInstance.activeIndex.set(7);
      fixture.detectChanges();

      expect(element.querySelector("app-floor-plan [aria-current]")?.textContent).toContain(
        "Room II, The Works"
      );
      expect(element.querySelector("[aria-live]")?.textContent?.trim()).toBe("Room II, The Works");
      expect(element.querySelector(".stop--active h3")?.textContent?.trim()).toBe("This Gallery");
    });

    it("opens the lightbox with its three images, each with alt text", async () => {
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

  describe("works summary", () => {
    const makeWorks = (...kinds: Work["kind"][]): Work[] =>
      kinds.map((kind, index) => ({
        slug: `piece-${index}`,
        title: `Piece ${index}`,
        kind,
        year: "2026",
        materials: [],
        role: "Alone.",
        problem: "A question.",
        built: "A draft.",
        images: [
          {
            src: "assets/works/reloo.webp",
            alt: "A screen",
            caption: "Fig.",
            orientation: "portrait",
          },
        ],
      }));

    async function summaryOf(works: Work[]): Promise<string | undefined> {
      worksOverride = works;
      await open();
      return element.querySelector('[data-stop="3"] .grid-subtext')?.textContent?.trim();
    }

    const cases: [string, Work[], string][] = [
      ["one work", makeWorks("self-portrait"), "One self-portrait hangs on this wall."],
      [
        "several of one kind",
        makeWorks("study", "study", "study"),
        "Three studies hang on this wall.",
      ],
      [
        "two kinds",
        makeWorks("study", "self-portrait", "study"),
        "Two studies and one self-portrait hang on this wall.",
      ],
      [
        "three kinds, in a fixed order regardless of the works' order",
        makeWorks("self-portrait", "study", "commission", "self-portrait", "commission"),
        "Two commissions, one study and two self-portraits hang on this wall.",
      ],
      [
        "more works than there are number words",
        makeWorks(...Array<Work["kind"]>(7).fill("study")),
        "7 studies hang on this wall.",
      ],
      ["no works", [], ""],
    ];

    for (const [name, works, sentence] of cases) {
      it(`writes the summary for ${name}`, async () => {
        expect(await summaryOf(works)).toBe(sentence);
        expect(element.querySelectorAll('[data-stop="3"] li').length).toBe(works.length);
      });
    }
  });

  describe("the document title after an earlier visit", () => {
    it("resets a place left over from an earlier visit to the entrance and its title", async () => {
      previousPlace = "correspondence";

      await open();

      expect(TestBed.inject(PlaceService).current()).toBe("entrance");
      expect(document.title).toBe(SITE_TITLE);
    });
  });

  describe("the document title", () => {
    beforeEach(() => open());

    it("is the site title at the entrance", () => {
      expect(document.title).toBe(SITE_TITLE);
    });

    it("names the current room or work", () => {
      scrollToStop(2);
      expect(document.title).toBe("Skills - Felix Hollndonner");

      scrollToStop(3);
      expect(document.title).toBe("The Works - Felix Hollndonner");

      scrollToStop(4);
      expect(document.title).toBe("Küchenschelle - Felix Hollndonner");

      scrollToStop(9);
      expect(document.title).toBe("Correspondence - Felix Hollndonner");
    });

    it("follows the place service, whoever updates it", () => {
      TestBed.inject(PlaceService).current.set("visitors-book");
      fixture.detectChanges();

      expect(document.title).toBe("Visitors' Book - Felix Hollndonner");
    });

    it("is reset to the site title on destroy", () => {
      scrollToStop(1);
      expect(document.title).toBe("The Developer - Felix Hollndonner");

      fixture.destroy();

      expect(document.title).toBe(SITE_TITLE);
    });
  });

  describe("initial URL hash", () => {
    it("jumps to the named stop without a glide", async () => {
      history.replaceState(null, "", "#visitors-book");

      await open();

      expect(scrollTo.calls.first().args[0].behavior).toBe("instant");
      expect(scrollTo.calls.first().args[0].top).toBeGreaterThan(0);
      expect(glideTo).not.toHaveBeenCalled();
    });

    it("jumps to the skills stop from its hash", async () => {
      history.replaceState(null, "", "#developer/skills");

      await open();

      expect(scrollTo).toHaveBeenCalledTimes(1);
      expect(scrollTo.calls.first().args[0].behavior).toBe("instant");
      expect(scrollTo.calls.first().args[0].top).toBeGreaterThan(0);
    });

    it("accepts the catalogue's legacy anchors", async () => {
      history.replaceState(null, "", "#contact");

      await open();

      expect(scrollTo).toHaveBeenCalledTimes(1);
    });

    // Few specs with many expectations: each opening writes to the URL, which Chrome throttles.
    describe("during late layout shifts", () => {
      const main = () => element.querySelector<HTMLElement>("main")!;
      const root = document.documentElement;
      const nextFrame = () =>
        new Promise<void>((resolve) => requestAnimationFrame(() => setTimeout(resolve, 0)));

      // Real scrolling; snapping and anchoring are off so only the component moves the page.
      beforeEach(() => {
        scrollTo.and.callThrough();
        root.style.scrollSnapType = "none";
        root.style.overflowAnchor = "none";
      });

      afterEach(() => {
        root.style.removeProperty("scroll-snap-type");
        root.style.removeProperty("overflow-anchor");
      });

      /** Opens the gallery at a hash and returns the resulting scroll position. */
      async function openAt(hash: string): Promise<number> {
        history.replaceState(null, "", hash);
        await open();
        await nextFrame();
        scrollTo.calls.reset();
        return window.scrollY;
      }

      /** Moves all labels down by `by` px, as late styles or fonts do, and waits two frames. */
      async function shiftLabels(by: number): Promise<void> {
        const spacer =
          main().querySelector<HTMLElement>("[data-spacer]") ??
          main().insertBefore(document.createElement("div"), main().firstChild);
        spacer.dataset["spacer"] = "";
        spacer.style.height = `${by}px`;
        await nextFrame();
        await nextFrame();
      }

      it("keeps the initial stop in view as labels move, until the first user input", async () => {
        const top = await openAt("#visitors-book");
        expect(location.hash).toBe("#visitors-book");
        expect(top).toBeGreaterThan(0);

        window.dispatchEvent(new Event("scroll"));
        await nextFrame();
        expect(scrollTo).withContext("while nothing moves").not.toHaveBeenCalled();

        await shiftLabels(900);
        fixture.detectChanges();
        expect(Math.abs(window.scrollY - (top + 900)))
          .withContext("the labels moved once")
          .toBeLessThan(2);
        expect(scrollTo.calls.mostRecent().args[0].behavior).toBe("instant");
        expect(location.hash).toBe("#visitors-book");
        expect(document.title).toBe("Visitors' Book - Felix Hollndonner");

        await shiftLabels(400);
        expect(Math.abs(window.scrollY - (top + 400)))
          .withContext("and again")
          .toBeLessThan(2);

        // A small scroll that stays within the stop, so the hash does not change.
        window.dispatchEvent(new WheelEvent("wheel"));
        window.scrollBy({ top: -60, behavior: "instant" });
        await nextFrame();
        scrollTo.calls.reset();
        await shiftLabels(460);
        expect(scrollTo).withContext("after the user scrolled").not.toHaveBeenCalled();
        expect(Math.abs(window.scrollY - (top + 340))).toBeLessThan(2);
      });

      it("reaches the initial stop once a page that was too short has grown", async () => {
        const top = await openAt("#visitors-book");
        // Where a too-short page would have stopped the initial scroll; no user input since.
        window.scrollTo({ top: top - 300, behavior: "instant" });
        await nextFrame();

        await shiftLabels(10);

        expect(Math.abs(window.scrollY - (top + 10))).toBeLessThan(2);
        expect(location.hash).toBe("#visitors-book");
      });

      for (const type of ["keydown", "pointerdown", "touchmove"]) {
        it(`stops keeping the initial stop after the first ${type}`, async () => {
          await openAt("#visitors-book");

          window.dispatchEvent(new Event(type));
          await shiftLabels(200);

          expect(scrollTo).not.toHaveBeenCalled();
        });
      }

      it("stops keeping the initial stop when focus moves into another stop's label", async () => {
        await openAt("#visitors-book");

        element
          .querySelector('[data-stop="2"] .onward')!
          .dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
        expect(glideTo).toHaveBeenCalledTimes(1);
        await shiftLabels(60);

        expect(scrollTo).not.toHaveBeenCalled();
      });

      it("does not keep a position when opened at the entrance", async () => {
        await open();

        await shiftLabels(900);

        expect(scrollTo).not.toHaveBeenCalled();
        expect(window.scrollY).toBe(0);
      });
    });
  });

  describe("the commission's film", () => {
    const filmToggle = () => element.querySelector<HTMLButtonElement>(".film-toggle");

    describe("when films are allowed", () => {
      beforeEach(() => open());

      it("places the pause button between the lightbox and next-stop buttons", () => {
        const foot = element.querySelector('[data-stop="4"] .label-foot')!;

        expect(
          Array.from(foot.querySelectorAll("button")).map((button) => button.textContent!.trim())
        ).toEqual(["Closer look", "Pause the film", "Next: WheelWallet"]);
      });

      it("renders the button only for the work with a film", () => {
        expect(element.querySelectorAll(".film-toggle").length).toBe(1);
        for (const stop of [5, 6, 7]) {
          expect(element.querySelector(`[data-stop="${stop}"] .film-toggle`))
            .withContext(`stop ${stop}`)
            .toBeNull();
        }
      });

      it("pauses the scene's film and switches the button to play", () => {
        filmToggle()!.click();
        fixture.detectChanges();

        expect(scene.setFilmHeld.calls.mostRecent().args).toEqual([true]);
        expect(filmToggle()!.textContent!.trim()).toBe("Play the film");

        filmToggle()!.click();
        fixture.detectChanges();

        expect(scene.setFilmHeld.calls.mostRecent().args).toEqual([false]);
        expect(filmToggle()!.textContent!.trim()).toBe("Pause the film");
      });

      it("conveys its state through its text alone, with a decorative SVG icon", () => {
        expect(filmToggle()!.hasAttribute("aria-pressed")).toBeFalse();
        expect(filmToggle()!.hasAttribute("aria-label")).toBeFalse();
        expect(filmToggle()!.type).toBe("button");
        expect(filmToggle()!.querySelector("svg[aria-hidden='true'] path")).not.toBeNull();

        const pauseIcon = filmToggle()!.querySelector("path")!.getAttribute("d");
        filmToggle()!.click();
        fixture.detectChanges();

        expect(filmToggle()!.querySelector("path")!.getAttribute("d")).not.toBe(pauseIcon);
      });

      it("is a target of at least 24 pixels", () => {
        const box = filmToggle()!.getBoundingClientRect();

        expect(box.height).toBeGreaterThanOrEqual(24);
        expect(box.width).toBeGreaterThanOrEqual(24);
      });

      it("does not handle navigation keys", () => {
        expect(press(" ", {}, filmToggle()!).defaultPrevented).toBeFalse();
        expect(press("ArrowDown", {}, filmToggle()!).defaultPrevented).toBeFalse();
        expectNoScroll();
      });

      it("holds the film while the lightbox is open and releases it on close", async () => {
        element.querySelector<HTMLButtonElement>('[data-stop="4"] .view-switch')!.click();
        fixture.detectChanges();
        await fixture.whenStable();

        expect(scene.setFilmHeld.calls.mostRecent().args).toEqual([true]);

        const dialog = element.querySelector("dialog")!;
        const closed = new Promise((resolve) =>
          dialog.addEventListener("close", resolve, { once: true })
        );
        dialog.close();
        await closed;

        expect(scene.setFilmHeld.calls.mostRecent().args).toEqual([false]);
      });

      it("keeps a user-paused film paused after the lightbox closes", async () => {
        filmToggle()!.click();
        element.querySelector<HTMLButtonElement>('[data-stop="4"] .view-switch')!.click();
        fixture.detectChanges();
        await fixture.whenStable();

        const dialog = element.querySelector("dialog")!;
        const closed = new Promise((resolve) =>
          dialog.addEventListener("close", resolve, { once: true })
        );
        dialog.close();
        await closed;

        expect(scene.setFilmHeld.calls.allArgs()).toEqual([[false], [true], [true], [true]]);
      });
    });

    it("holds the film in a scene that loads after the user paused it", async () => {
      let deliver!: (view: GalleryView) => void;
      await open();
      const late = jasmine.createSpyObj<GalleryView>("GalleryView", [
        "setProgress",
        "jumpTo",
        "setPointer",
        "pointAt",
        "pointAway",
        "click",
        "resize",
        "setPaused",
        "setFilmHeld",
        "postLetter",
        "dispose",
      ]);
      factory.and.returnValue(new Promise<GalleryView>((resolve) => (deliver = resolve)));
      fixture.destroy();
      element.remove();

      mount();
      await fixture.whenStable();
      await waitForSceneStart();
      filmToggle()!.click();
      expect(late.setFilmHeld).not.toHaveBeenCalled();

      deliver(late);
      await waitForSceneStart();

      expect(late.setFilmHeld).toHaveBeenCalledOnceWith(true);
    });

    it("holds the film in a scene that loads after the lightbox was opened", async () => {
      let deliver!: (view: GalleryView) => void;
      await open();
      const late = jasmine.createSpyObj<GalleryView>("GalleryView", [
        "setProgress",
        "jumpTo",
        "setPointer",
        "pointAt",
        "pointAway",
        "click",
        "resize",
        "setPaused",
        "setFilmHeld",
        "postLetter",
        "dispose",
      ]);
      factory.and.returnValue(new Promise<GalleryView>((resolve) => (deliver = resolve)));
      fixture.destroy();
      element.remove();

      mount();
      await fixture.whenStable();
      await waitForSceneStart();
      element.querySelector<HTMLButtonElement>('[data-stop="4"] .view-switch')!.click();
      fixture.detectChanges();
      await fixture.whenStable();

      deliver(late);
      await waitForSceneStart();

      expect(late.setFilmHeld).toHaveBeenCalledOnceWith(true);
      element.querySelector("dialog")!.close();
    });

    it("removes the button when the scene reports the film as unavailable", async () => {
      await open();
      expect(filmToggle()).not.toBeNull();

      options!.onFilmLost();
      fixture.detectChanges();

      expect(filmToggle()).toBeNull();
      expect(element.querySelector('[data-stop="4"] .label-foot .view-switch')).not.toBeNull();
    });

    it("renders the button only for the first work with a film", async () => {
      const film = { src: "assets/works/other.webm", description: "Another film." };
      const works = WORKS.map((work, index): Work => (index === 1 ? { ...work, film } : work));
      worksOverride = works;
      await open();

      expect(element.querySelectorAll(".film-toggle").length).toBe(1);
      expect(element.querySelector('[data-stop="4"] .film-toggle')).not.toBeNull();
    });

    it("disables films and the button with reduced motion", async () => {
      environment.reducedMotion = true;
      await open();

      expect(options?.autoplayFilms).toBeFalse();
      expect(filmToggle()).toBeNull();
      expect(element.querySelector('[data-stop="4"] .label-foot .view-switch')).not.toBeNull();
    });

    it("disables films and the button when data saver is on", async () => {
      environment.dataSaver = true;
      await open();

      expect(options?.autoplayFilms).toBeFalse();
      expect(options?.reducedMotion).toBeFalse();
      expect(filmToggle()).toBeNull();
    });

    it("renders no button when no work has a film", async () => {
      const works = WORKS.map((work): Work => ({ ...work, film: undefined }));
      worksOverride = works;
      await open();

      expect(options?.autoplayFilms).toBeTrue();
      expect(options?.works.every((work) => work.film === undefined)).toBeTrue();
      expect(filmToggle()).toBeNull();
    });
  });

  describe("mouse interaction with the scene", () => {
    beforeEach(() => open());

    const main = () => element.querySelector("main")!;
    const labelText = (stop: number) =>
      element.querySelector(`[data-stop="${stop}"] [data-label] p`)!;
    const dialog = () => element.querySelector("dialog")!;

    function dispatchPointer(
      type: string,
      target: Element,
      at: [number, number] = [200, 150],
      pointerType = "mouse"
    ): void {
      target.dispatchEvent(
        new PointerEvent(type, {
          pointerType,
          bubbles: true,
          button: 0,
          clientX: at[0],
          clientY: at[1],
        })
      );
    }

    function clickAt(
      target: Element,
      at: [number, number] = [200, 150],
      pointerType = "mouse"
    ): void {
      dispatchPointer("pointerdown", target, at, pointerType);
      dispatchPointer("click", target, at, pointerType);
    }

    function reportHovered(stop: number | null): void {
      options!.onHover(stop);
      fixture.detectChanges();
    }

    async function reportChosen(stop: number): Promise<void> {
      options!.onSelect(stop);
      fixture.detectChanges();
      await fixture.whenStable();
    }

    it("passes the mouse position to the scene while it is over the bare scene", () => {
      const width = document.documentElement.clientWidth;

      dispatchPointer("pointermove", main(), [width / 4, window.innerHeight / 2]);

      expect(scene.pointAt).toHaveBeenCalledOnceWith(-0.5, 0);
      expect(scene.pointAway).not.toHaveBeenCalled();
    });

    it("treats empty stop areas and the canvas as scene surface", () => {
      dispatchPointer("pointermove", element.querySelector('[data-stop="3"]')!);
      dispatchPointer("pointermove", element.querySelector("canvas")!);

      expect(scene.pointAt).toHaveBeenCalledTimes(2);
    });

    it("clears the hover when the mouse is over label text, a control or the header", () => {
      for (const target of [
        labelText(1),
        element.querySelector(".plaque")!,
        element.querySelector(".wordmark")!,
        element.querySelector("h1")!,
      ]) {
        scene.pointAway.calls.reset();
        dispatchPointer("pointermove", target);

        expect(scene.pointAway)
          .withContext(target.className || target.tagName)
          .toHaveBeenCalledTimes(1);
      }
      expect(scene.pointAt).not.toHaveBeenCalled();
    });

    it("clears the hover when the mouse leaves the window", () => {
      document.documentElement.dispatchEvent(
        new PointerEvent("pointerleave", { pointerType: "mouse" })
      );

      expect(scene.pointAway).toHaveBeenCalledTimes(1);
    });

    it("ignores touch input", () => {
      dispatchPointer("pointermove", main(), [200, 150], "touch");
      clickAt(main(), [200, 150], "touch");

      expect(scene.pointAt).not.toHaveBeenCalled();
      expect(scene.pointAway).not.toHaveBeenCalled();
      expect(scene.click).not.toHaveBeenCalled();
    });

    it("shows a pointer cursor only while the scene reports an exhibit under the mouse", () => {
      expect(element.classList.contains("cursor-pointer")).toBeFalse();

      reportHovered(6);
      expect(element.classList.contains("cursor-pointer")).toBeTrue();

      reportHovered(null);
      expect(element.classList.contains("cursor-pointer")).toBeFalse();
    });

    it("shows the pointer cursor over the exhibit at the current stop too", () => {
      scrollToStop(1);
      reportHovered(1);

      expect(element.classList.contains("cursor-pointer")).toBeTrue();
    });

    it("hides the canvas from assistive technology and the tab order", () => {
      const canvas = element.querySelector("canvas")!;

      expect(canvas.getAttribute("aria-hidden")).toBe("true");
      expect(canvas.hasAttribute("tabindex")).toBeFalse();
      expect(canvas.getAttribute("role")).toBeNull();
    });

    describe("isMouseOverScene after a glide", () => {
      it("returns true when the element under the mouse is scene surface", () => {
        const under = spyOn(document, "elementFromPoint").and.returnValue(main());
        dispatchPointer("pointermove", main(), [200, 150]);

        expect(options!.isMouseOverScene()).toBeTrue();
        expect(under).toHaveBeenCalledOnceWith(200, 150);
      });

      it("returns false when label text is under the mouse", () => {
        spyOn(document, "elementFromPoint").and.returnValue(labelText(0));
        dispatchPointer("pointermove", main(), [200, 150]);

        expect(options!.isMouseOverScene()).toBeFalse();
      });

      it("returns false within the active stop's label, even while a room title hides it", () => {
        scrollToStop(1);
        const label = element
          .querySelector('[data-stop="1"] [data-label]')!
          .getBoundingClientRect();
        const under = spyOn(document, "elementFromPoint").and.returnValue(main());

        dispatchPointer("pointermove", main(), [
          label.left + label.width / 2,
          label.top + label.height / 2,
        ]);
        expect(options!.isMouseOverScene()).toBeFalse();
        expect(under).not.toHaveBeenCalled();

        dispatchPointer("pointermove", main(), [label.left - 8, label.top + 8]);
        expect(options!.isMouseOverScene()).toBeTrue();
      });

      it("ignores the entrance label's box, which spans the viewport around the scene", () => {
        const label = element
          .querySelector('[data-stop="0"] [data-label]')!
          .getBoundingClientRect();
        spyOn(document, "elementFromPoint").and.returnValue(
          element.querySelector('[data-stop="0"] [data-label]')
        );

        dispatchPointer("pointermove", main(), [
          label.left + label.width / 2,
          label.top + label.height / 2,
        ]);

        expect(options!.isMouseOverScene()).toBeTrue();
      });

      it("returns false before the first mouse move and after the mouse leaves the window", () => {
        spyOn(document, "elementFromPoint").and.returnValue(main());
        expect(options!.isMouseOverScene()).toBeFalse();

        dispatchPointer("pointermove", main());
        expect(options!.isMouseOverScene()).toBeTrue();

        document.documentElement.dispatchEvent(
          new PointerEvent("pointerleave", { pointerType: "mouse" })
        );
        expect(options!.isMouseOverScene()).toBeFalse();
      });

      it("ignores touch pointer moves", () => {
        spyOn(document, "elementFromPoint").and.returnValue(main());

        dispatchPointer("pointermove", main(), [200, 150], "touch");

        expect(options!.isMouseOverScene()).toBeFalse();
      });
    });

    it("passes a click on the bare scene to the scene in canvas coordinates", () => {
      const width = document.documentElement.clientWidth;

      clickAt(main(), [width * 0.75, window.innerHeight * 0.25]);

      // Click coordinates are whole pixels, hence the tolerance.
      expect(scene.click).toHaveBeenCalledTimes(1);
      expect(scene.click.calls.mostRecent().args[0]).toBeCloseTo(0.5, 2);
      expect(scene.click.calls.mostRecent().args[1]).toBeCloseTo(-0.5, 2);
    });

    it("does not pass clicks on labels, their controls or the header to the scene", () => {
      clickAt(labelText(1));
      clickAt(element.querySelector(".wordmark")!);
      element.querySelector<HTMLButtonElement>('[data-stop="3"] .work-list button')!.click();

      expect(scene.click).not.toHaveBeenCalled();
    });

    it("ignores clicks that end a text selection or a drag", () => {
      dispatchPointer("pointerdown", labelText(1), [600, 300]);
      dispatchPointer("click", main(), [400, 300]);

      dispatchPointer("pointerdown", main(), [400, 300]);
      dispatchPointer("click", main(), [440, 300]);

      expect(scene.click).not.toHaveBeenCalled();
    });

    it("requires a new pointerdown for every click", () => {
      dispatchPointer("pointerdown", main());
      dispatchPointer("click", main());
      dispatchPointer("click", main());

      expect(scene.click).toHaveBeenCalledTimes(1);
    });

    it("glides to a chosen exhibit, focuses its heading and pushes a history entry", async () => {
      scrollToStop(3);
      resetScrollSpies();

      await reportChosen(6);

      expect(glideTo).toHaveBeenCalledTimes(1);
      expect(glide.target).toBeGreaterThan(0);
      expect(scrollTo).withContext("a glide, not a jump").not.toHaveBeenCalled();
      expect(document.activeElement).toBe(element.querySelector('[data-stop="6"] h3'));
      expect(location.hash).toBe("#works/reloo");
      expect(dialog().open).toBeFalse();
    });

    it("glides to the skills when their plaques are chosen from the about stop", async () => {
      scrollToStop(1);
      resetScrollSpies();

      await reportChosen(2);

      expect(glideTo).toHaveBeenCalledTimes(1);
      expect(document.activeElement).toBe(element.querySelector('[data-stop="2"] h3'));
    });

    it("opens the lightbox for the current stop's work and focuses its close button", async () => {
      scrollToStop(4);
      resetScrollSpies();

      await reportChosen(4);

      expect(dialog().open).toBeTrue();
      expect(dialog().querySelector("h2")?.textContent?.trim()).toBe("Küchenschelle");
      expect(document.activeElement?.closest("dialog")).toBe(dialog());
      expect(document.activeElement?.tagName).toBe("BUTTON");
      expectNoScroll();
      expect(scene.pointAway).toHaveBeenCalled();

      dialog().close();
    });

    it("does not open the lightbox for a work at another stop", async () => {
      scrollToStop(4);

      await reportChosen(5);

      expect(dialog().open).toBeFalse();
      expect(document.activeElement).toBe(element.querySelector('[data-stop="5"] h3'));
    });

    it("does nothing when an exhibit without a lightbox is chosen at its own stop", async () => {
      scrollToStop(2);
      resetScrollSpies();

      await reportChosen(2);

      expectNoScroll();
      expect(dialog().open).toBeFalse();
    });

    it("enters from the statue at the entrance and glides back to it from elsewhere", async () => {
      await reportChosen(0);
      expect(document.activeElement).toBe(element.querySelector('[data-stop="1"] h2'));

      await glide.arrive();
      resetScrollSpies();
      await reportChosen(0);

      expect(glideTo).toHaveBeenCalledTimes(1);
      expect(glide.target).toBe(0);
      expect(document.activeElement).toBe(element.querySelector('[data-stop="0"] h1'));
    });

    it("ignores an unknown stop index", async () => {
      await reportChosen(99);

      expectNoScroll();
    });

    describe("while the lightbox is open", () => {
      beforeEach(async () => {
        scrollToStop(4);
        element.querySelector<HTMLButtonElement>('[data-stop="4"] .view-switch')!.click();
        fixture.detectChanges();
        await fixture.whenStable();
        resetScrollSpies();
        scene.pointAway.calls.reset();
      });

      afterEach(() => dialog().close());

      it("clears the hover and passes no click to the scene", () => {
        dispatchPointer("pointermove", main());
        clickAt(main());

        expect(scene.pointAt).not.toHaveBeenCalled();
        expect(scene.pointAway).toHaveBeenCalledTimes(1);
        expect(scene.click).not.toHaveBeenCalled();
      });

      it("ignores exhibits the scene reports as chosen", async () => {
        await reportChosen(6);
        await reportChosen(4);

        expectNoScroll();
        expect(dialog().querySelector("h2")?.textContent?.trim()).toBe("Küchenschelle");
      });

      it("reports the mouse as not over the scene", () => {
        spyOn(document, "elementFromPoint").and.returnValue(main());
        dispatchPointer("pointermove", main(), [4, 4]);

        expect(options!.isMouseOverScene()).toBeFalse();
      });
    });
  });

  describe("room title", () => {
    const card = () => element.querySelector<HTMLElement>("app-room-title")!;
    const titleText = () => [
      card().querySelector(".numeral")?.textContent,
      card().querySelector(".name")?.textContent,
    ];
    const isTitleShown = () => card().classList.contains("shown");
    const activeLabelCount = () => element.querySelectorAll(".stop--active").length;

    /** Scroll position at `share` (0 to 1) of the way from stop `from` to the next stop. */
    function scrollTopBetween(from: number, share: number): number {
      const left = from === 0 ? 0 : labelBox(from).bottom - 0.4 * window.innerHeight;
      const reached = labelBox(from + 1).top - 0.6 * window.innerHeight;
      return left + (reached - left) * share;
    }

    function scrollBetween(from: number, share: number): void {
      simulateScrollTo(scrollTopBetween(from, share));
    }

    function wait(ms: number): void {
      jasmine.clock().tick(ms);
      fixture.detectChanges();
    }

    describe("with motion", () => {
      beforeEach(async () => {
        await open();
        jasmine.clock().install();
        jasmine.clock().mockDate(new Date(2026, 0, 1));
      });

      afterEach(() => jasmine.clock().uninstall());

      it("sits below the header, hidden from assistive technology and pointer input", () => {
        expect(card().getAttribute("aria-hidden")).toBe("true");
        expect(card().querySelector("a, button, [tabindex]")).toBeNull();
        expect(getComputedStyle(card()).pointerEvents).toBe("none");
        expect(Number(getComputedStyle(card()).zIndex)).toBeLessThan(
          Number(getComputedStyle(element.querySelector(".hud")!).zIndex)
        );
        expect(isTitleShown()).toBeFalse();
      });

      it("shows Room II's title between the skills and Room II while labels are hidden", () => {
        scrollToStop(2);
        expect(isTitleShown()).toBeFalse();
        expect(activeLabelCount()).toBe(1);

        scrollBetween(2, 0.2);
        expect(isTitleShown()).toBeFalse();

        scrollBetween(2, 0.5);
        expect(isTitleShown()).toBeTrue();
        expect(titleText()).toEqual(["II", "The Works"]);
        expect(activeLabelCount()).toBe(0);

        wait(2000);
        scrollToStop(3);
        expect(isTitleShown()).toBeFalse();
        expect(element.querySelector(".stop--active")?.getAttribute("data-stop")).toBe("3");
      });

      it("shows the title of the room scrolled back into", () => {
        scrollToStop(3);
        scrollBetween(2, 0.5);

        expect(isTitleShown()).toBeTrue();
        expect(titleText()).toEqual(["I", "The Developer"]);
      });

      it("shows no title between stops of one room or towards the entrance", () => {
        scrollToStop(1);
        scrollBetween(1, 0.5);
        expect(isTitleShown()).toBeFalse();
        expect(activeLabelCount()).toBe(1);

        scrollToStop(1);
        scrollBetween(0, 0.5);
        expect(isTitleShown()).toBeFalse();
      });

      it("hides labels for the whole of a long glide and titles only the target room", async () => {
        const letterStop = fixture.componentInstance.letterIndex;
        element.querySelector<HTMLButtonElement>(".to-letter")!.click();
        fixture.detectChanges();
        const letter = element.querySelector<HTMLElement>(
          `[data-stop="${letterStop}"] [data-label]`
        )!;

        expect(activeLabelCount()).toBe(0);
        // The letter's heading has focus, which would show its label via :focus-within.
        expect(letter.contains(document.activeElement)).toBeTrue();
        expect(getComputedStyle(letter).opacity).toBe("0");
        expect(getComputedStyle(letter).pointerEvents).toBe("none");

        for (let from = 0; from < letterStop - 1; from++) {
          scrollBetween(from, 0.5);
          expect(isTitleShown()).withContext(`after stop ${from}`).toBeFalse();
        }
        scrollBetween(letterStop - 1, 0.5);
        expect(titleText()).toEqual(["IV", "Correspondence"]);
        expect(isTitleShown()).toBeTrue();

        await glide.arrive();
        fixture.detectChanges();
        expect(isTitleShown()).toBeTrue();
        expect(activeLabelCount()).toBe(0);

        wait(1700);
        expect(isTitleShown()).toBeTrue();
        expect(activeLabelCount()).toBe(0);
        expect(getComputedStyle(letter).opacity).toBe("0");

        wait(100);
        expect(isTitleShown()).toBeFalse();
        expect(activeLabelCount()).toBe(1);
        expect(letter.classList.contains("!opacity-0")).toBeFalse();
        expect(letter.contains(document.activeElement)).toBeTrue();
      });

      it("shows the labels again after an interrupted glide once scrolling ends", async () => {
        element.querySelector<HTMLButtonElement>(".to-letter")!.click();
        scrollToStop(4);
        expect(activeLabelCount()).toBe(0);

        await glide.interrupt();
        fixture.detectChanges();
        expect(activeLabelCount()).withContext("while the user may still be scrolling").toBe(0);

        window.dispatchEvent(new Event("scrollend"));
        fixture.detectChanges();
        expect(isTitleShown()).toBeFalse();
        expect(element.querySelector(".stop--active")?.getAttribute("data-stop")).toBe("4");
      });

      it("ignores scrollend during a glide, which Chrome fires after every step", () => {
        const letterStop = fixture.componentInstance.letterIndex;
        element.querySelector<HTMLButtonElement>(".to-letter")!.click();
        scrollToStop(4);

        window.dispatchEvent(new Event("scrollend"));
        fixture.detectChanges();

        expect(activeLabelCount()).toBe(0);
        scrollBetween(4, 0.5);
        expect(scene.setProgress.calls.mostRecent().args[1])
          .withContext("glide target is still the letter")
          .toBe(letterStop);
        expect(isTitleShown()).withContext("no title for rooms passed on the way").toBeFalse();
      });

      it("ends the glide on arrival without scrollend, even short of the stop", async () => {
        const letterStop = fixture.componentInstance.letterIndex;
        element.querySelector<HTMLButtonElement>(".to-letter")!.click();
        scrollBetween(letterStop - 1, 0.3);
        expect(activeLabelCount()).toBe(0);
        expect(scene.setProgress.calls.mostRecent().args[1]).toBe(letterStop);

        await glide.arrive(scrollTopBetween(letterStop - 1, 0.3));
        fixture.detectChanges();

        expect(activeLabelCount()).toBe(1);
        expect(element.querySelector(".stop--active")?.getAttribute("data-stop")).toBe(
          String(letterStop - 1)
        );
        scrollBetween(letterStop - 1, 0.31);
        expect(scene.setProgress.calls.mostRecent().args[1])
          .withContext("no glide target")
          .toBeUndefined();
      });
    });

    it("is not shown when opened at a hash deep in the gallery", async () => {
      history.replaceState(null, "", "#visitors-book");
      scrollTo.and.callThrough();

      await open();

      expect(fixture.componentInstance.activeIndex()).toBe(
        fixture.componentInstance.letterIndex - 1
      );
      expect(isTitleShown()).toBeFalse();
      expect(card().textContent?.trim()).toBe("");
      expect(activeLabelCount()).toBe(1);
    });

    describe("with reduced motion", () => {
      beforeEach(async () => {
        environment.reducedMotion = true;
        await open();
        jasmine.clock().install();
      });

      afterEach(() => jasmine.clock().uninstall());

      it("is never shown; the stop and its label appear directly", () => {
        scrollToStop(2);
        scrollBetween(2, 0.45);
        expect(isTitleShown()).toBeFalse();
        scrollBetween(2, 0.6);
        expect(isTitleShown()).toBeFalse();
        expect(activeLabelCount()).toBe(1);

        element.querySelector<HTMLButtonElement>(".to-letter")!.click();
        fixture.detectChanges();
        expect(activeLabelCount()).toBe(1);
        scrollToStop(fixture.componentInstance.letterIndex);
        wait(2000);

        expect(isTitleShown()).toBeFalse();
        expect(card().textContent?.trim()).toBe("");
      });
    });
  });

  describe("reduced motion", () => {
    beforeEach(() => {
      environment.reducedMotion = true;
      return open();
    });

    it("tells the scene and jumps instead of gliding", () => {
      expect(options?.reducedMotion).toBeTrue();

      press("ArrowDown");

      expect(scrollTo).toHaveBeenCalledTimes(1);
      expect(scrollTo.calls.mostRecent().args[0].behavior).toBe("instant");
      expect(scrollTo.calls.mostRecent().args[0].top).toBeGreaterThan(0);
      expect(glideTo).withContext("nothing glides").not.toHaveBeenCalled();
    });

    it("does not report scroll progress to the scene", () => {
      window.dispatchEvent(new Event("scroll"));

      expect(scene.setProgress).not.toHaveBeenCalled();
    });
  });

  describe("the Room IV window", () => {
    const YEAR: ContributionYear = {
      from: "2026-01-04",
      to: "2026-01-10",
      total: 1234,
      weeks: [[0, 1200, 0, 30, 0, 4, 0]],
    };
    const windowNote = () => element.querySelector<HTMLElement>(".label--letter .window-note");

    it("describes the window in one sentence of text with the year's total", async () => {
      year = YEAR;
      await open();

      const said = windowNote()?.textContent?.trim().replace(/\s+/g, " ");

      expect(said).toBe(
        "The window at the end of this room is my last year on GitHub: 1,234 contributions, one pane for each day, the busier the day the deeper the gold."
      );
      expect(windowNote()?.closest("[aria-hidden]"))
        .withContext("not hidden from assistive technology")
        .toBeNull();
    });

    it("shows the five glass tints next to the sentence as a decorative SVG", async () => {
      year = YEAR;
      await open();

      const key = windowNote()?.querySelector("svg");
      const tints = Array.from(key?.querySelectorAll("rect") ?? []).map((pane) =>
        pane.getAttribute("fill")
      );

      expect(key?.getAttribute("aria-hidden")).toBe("true");
      expect(tints.length).toBe(5);
      expect(new Set(tints).size).toBe(5);
    });

    it("renders no window note without a contribution year", async () => {
      await open();

      expect(windowNote()).toBeNull();
      expect(element.textContent).not.toContain("contributions");
    });

    it("passes the contribution year to the scene", async () => {
      year = YEAR;
      await open();

      expect(await options?.contributions).toEqual(YEAR);
    });

    it("passes null to the scene when there is no year", async () => {
      await open();

      expect(await options?.contributions).toBeNull();
    });
  });

  describe("the guided tour", () => {
    /** Longest time the tour stays at a stop: its rest plus a room title shown on arrival. */
    const MAX_STOP_MS = TOUR_REST_MS + TITLE_HOLD_MS;
    const bar = () => element.querySelector<HTMLElement>("app-tour-control");
    const barButton = (name: string) =>
      bar()!.querySelector<HTMLButtonElement>(`button[aria-label="${name}"]`)!;
    const startButton = () => element.querySelector<HTMLButtonElement>(".tour-start");
    const heading = (stop: number) =>
      element.querySelector<HTMLElement>(`[data-stop="${stop}"] :is(h1, h2, h3)`)!;
    const main = () => element.querySelector("main")!;
    const plaqueTexts = () =>
      Array.from(element.querySelector(".plaques")!.children).map((way) =>
        way.textContent?.replace(/\s+/g, " ").trim()
      );

    function wait(ms: number): void {
      jasmine.clock().tick(ms);
      fixture.detectChanges();
    }

    function clickStartTour(): void {
      startButton()!.click();
      fixture.detectChanges();
    }

    /** Scroll position at which the last tour glide ended. */
    let restScrollTop = 0;

    /** Completes the running glide, reporting its target as the final scroll position. */
    async function finishGlide(): Promise<void> {
      restScrollTop = glide.target!;
      scrollY ??= spyOnProperty(window, "scrollY");
      scrollY.and.returnValue(restScrollTop);
      await glide.arrive(restScrollTop);
      fixture.detectChanges();
    }

    /** Starts the tour and runs it until it rests at `stop`. */
    async function runTourTo(stop: number): Promise<void> {
      clickStartTour();
      for (let at = 1; at <= stop; at++) {
        await finishGlide();
        if (at < stop) wait(MAX_STOP_MS);
      }
    }

    describe("start button", () => {
      it("is the second entrance plaque, a button with a decorative SVG icon", async () => {
        await open();

        expect(plaqueTexts()).toEqual([
          "Enter the gallery",
          "Take the tour",
          "Behind the wall",
          "Read the catalogue",
        ]);
        expect(startButton()?.type).toBe("button");
        expect(startButton()?.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
      });

      it("has the same dark background as the catalogue plaque", async () => {
        await open();

        expect(getComputedStyle(startButton()!).backgroundColor).toBe("rgba(20, 20, 23, 0.95)");
        expect(getComputedStyle(startButton()!).backgroundColor).toBe(
          getComputedStyle(element.querySelector(".plaques app-view-switch")!).backgroundColor
        );
      });

      it("is a target of at least 24 by 24 pixels", async () => {
        await open();
        const box = startButton()!.getBoundingClientRect();

        expect(box.width).toBeGreaterThanOrEqual(24);
        expect(box.height).toBeGreaterThanOrEqual(24);
      });

      it("shows no tour bar while no tour runs", async () => {
        await open();

        expect(bar()).toBeNull();
      });

      it("is not rendered with reduced motion, leaving the other plaques", async () => {
        environment.reducedMotion = true;
        await open();

        expect(startButton()).toBeNull();
        expect(plaqueTexts()).toEqual([
          "Enter the gallery",
          "Behind the wall",
          "Read the catalogue",
        ]);
        expect(bar()).toBeNull();
      });
    });

    describe("while running", () => {
      /** History spies without callThrough, because Chrome throttles frequent history calls. */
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

      describe("on start", () => {
        it("glides to the first stop after the entrance immediately", async () => {
          clickStartTour();

          expect(glideTo).toHaveBeenCalledTimes(1);
          expect(glide.target).toBeGreaterThan(0);
          expect(scrollTo).not.toHaveBeenCalled();

          await finishGlide();
          expect(fixture.componentInstance.activeIndex()).toBe(1);
        });

        it("shows the tour bar with pause and stop buttons and the stop count", () => {
          clickStartTour();

          expect(bar()).not.toBeNull();
          expect(bar()!.querySelector(".tour-name")?.textContent).toBe("Guided tour");
          expect(bar()!.querySelector(".tour-count")?.textContent).toBe("Stop 0 of 10");
          expect(
            Array.from(bar()!.querySelectorAll("button")).map((button) =>
              button.getAttribute("aria-label")
            )
          ).toEqual(["Pause the tour", "Stop the tour"]);
        });

        it("focuses the tour bar so :focus-within does not keep the entrance text visible", () => {
          startButton()!.focus();

          clickStartTour();

          expect(document.activeElement).toBe(barButton("Pause the tour"));
          expect(element.querySelector(".stop--entrance :focus")).toBeNull();
        });

        it("pushes one history entry so Back returns to the entrance", () => {
          clickStartTour();

          expect(push).toHaveBeenCalledTimes(1);
          expect(push.calls.mostRecent().args[2]).toBe("#developer");
        });

        it("ignores a second click on the start button", () => {
          clickStartTour();

          startButton()!.click();
          fixture.detectChanges();

          expect(glideTo).toHaveBeenCalledTimes(1);
          expect(push).toHaveBeenCalledTimes(1);
        });

        it("passes the glide target to the scene like any other glide", () => {
          scrollY = spyOnProperty(window, "scrollY").and.returnValue(0);
          clickStartTour();

          glide.step(glide.target! / 2);

          expect(scene.setProgress.calls.mostRecent().args[1]).toBe(1);
        });

        it("exempts only input on the tour bar from interrupting its glides", () => {
          clickStartTour();
          const isExempt = glideTo.calls.mostRecent().args[2]!;
          // Calls the predicate directly; dispatching the events would also trigger their handlers.
          const isExemptOn = (target: EventTarget, event: Event) =>
            isExempt(Object.defineProperty(event, "target", { value: target }));
          const pause = barButton("Pause the tour");

          expect(
            isExemptOn(
              pause,
              new PointerEvent("pointerdown", { pointerType: "mouse", bubbles: true })
            )
          ).toBeTrue();
          expect(
            isExemptOn(
              pause,
              new PointerEvent("pointerdown", { pointerType: "touch", bubbles: true })
            )
          ).toBeTrue();
          expect(isExemptOn(bar()!, new Event("touchstart", { bubbles: true }))).toBeTrue();
          for (const key of ["Enter", " ", "Tab", "Shift"])
            expect(isExemptOn(pause, new KeyboardEvent("keydown", { key, bubbles: true })))
              .withContext(key)
              .toBeTrue();

          for (const key of ["ArrowDown", "PageDown", "Home", "End", "Escape"])
            expect(isExemptOn(pause, new KeyboardEvent("keydown", { key, bubbles: true })))
              .withContext(key)
              .toBeFalse();
          expect(
            isExemptOn(
              main(),
              new PointerEvent("pointerdown", { pointerType: "mouse", bubbles: true })
            )
          ).toBeFalse();
          expect(isExemptOn(document.body, new Event("wheel", { bubbles: true }))).toBeFalse();
          expect(isExemptOn(bar()!, new Event("wheel", { bubbles: true })))
            .withContext("the wheel scrolls the page from anywhere")
            .toBeFalse();
          expect(
            isExemptOn(document.body, new KeyboardEvent("keydown", { key: "Enter", bubbles: true }))
          ).toBeFalse();
          expect(
            isExemptOn(document.body, new KeyboardEvent("keydown", { key: "Tab", bubbles: true }))
          ).toBeFalse();
        });

        it("exempts a lone modifier key anywhere, as it may start a browser shortcut", () => {
          clickStartTour();
          const isExempt = glideTo.calls.mostRecent().args[2]!;

          for (const key of ["Shift", "Control", "Alt", "Meta"]) {
            expect(isExempt(new KeyboardEvent("keydown", { key })))
              .withContext(key)
              .toBeTrue();
          }
          expect(
            isExempt(new KeyboardEvent("keydown", { key: "ArrowDown", shiftKey: true }))
          ).toBeFalse();
        });
      });

      describe("gliding and resting", () => {
        it("hides the label under a room title on arrival, as for manual scrolling", async () => {
          clickStartTour();
          await finishGlide();
          const card = element.querySelector("app-room-title")!;

          expect(card.classList.contains("shown")).toBeTrue();
          expect(card.querySelector(".name")?.textContent).toBe("The Developer");
          expect(element.querySelectorAll(".stop--active").length).toBe(0);

          wait(TITLE_HOLD_MS);
          expect(card.classList.contains("shown")).toBeFalse();
          expect(element.querySelector(".stop--active")?.getAttribute("data-stop")).toBe("1");
        });

        it("rests for TOUR_REST_MS after the room title hides, then glides on", async () => {
          clickStartTour();
          await finishGlide();

          wait(MAX_STOP_MS - 1);
          expect(glideTo).toHaveBeenCalledTimes(1);

          wait(1);
          expect(glideTo).toHaveBeenCalledTimes(2);
          await finishGlide();
          expect(fixture.componentInstance.activeIndex()).toBe(2);
        });

        it("rests for just TOUR_REST_MS where no room title is shown", async () => {
          await runTourTo(2);

          wait(TOUR_REST_MS - 1);
          expect(glideTo).toHaveBeenCalledTimes(2);

          wait(1);
          expect(glideTo).toHaveBeenCalledTimes(3);
        });

        it("neither scrolls nor updates the scene while resting", async () => {
          await runTourTo(2);
          scene.setProgress.calls.reset();
          scene.jumpTo.calls.reset();

          wait(TOUR_REST_MS - 1);

          expect(scene.setProgress).not.toHaveBeenCalled();
          expect(scene.jumpTo).not.toHaveBeenCalled();
          expect(scrollTo).not.toHaveBeenCalled();
          expect(glide.active).toBeFalse();
        });

        it("updates the stop count on the bar as stops are reached", async () => {
          await runTourTo(3);

          expect(bar()!.querySelector(".tour-count")?.textContent).toBe("Stop 3 of 10");
          expect(element.querySelector("[aria-live]")?.textContent?.trim())
            .withContext("announced by the gallery's live region")
            .toBe("Room II, The Works");
          expect(bar()!.querySelector("[aria-live]")).toBeNull();
        });

        it("replaces the URL hash at each stop", async () => {
          await runTourTo(2);

          expect(replace.calls.allArgs().map((args) => args[2])).toEqual([
            "#developer",
            "#developer/skills",
          ]);
        });

        it("visits every stop in order and ends at the exit, focusing its heading", async () => {
          clickStartTour();
          for (let stop = 1; stop <= 10; stop++) {
            await finishGlide();
            expect(fixture.componentInstance.activeIndex()).withContext(`stop ${stop}`).toBe(stop);
            if (stop < 10) {
              expect(bar()).withContext(`still running at stop ${stop}`).not.toBeNull();
              wait(MAX_STOP_MS);
            }
          }

          expect(glideTo).toHaveBeenCalledTimes(10);
          expect(bar()).toBeNull();
          expect(document.activeElement).toBe(heading(10));
          expect(heading(10).textContent?.trim()).toBe("The Exit");
          expect(address()).toBe("#correspondence/exit");
          expect(push).withContext("one entry for the whole tour").toHaveBeenCalledTimes(1);

          wait(MAX_STOP_MS * 5);
          expect(glideTo).withContext("no restart").toHaveBeenCalledTimes(10);
        });

        it("keeps focus on a header switch the user focused when the tour finishes", async () => {
          clickStartTour();
          const sound = element.querySelector<HTMLButtonElement>("header app-sound-switch button")!;
          sound.focus();
          for (let stop = 1; stop <= 10; stop++) {
            await finishGlide();
            if (stop < 10) wait(MAX_STOP_MS);
          }

          expect(bar()).toBeNull();
          expect(document.activeElement).toBe(sound);
        });
      });

      describe("tour bar controls", () => {
        it("pauses the rest timer and offers to resume", async () => {
          await runTourTo(1);

          barButton("Pause the tour").click();
          fixture.detectChanges();

          expect(bar()!.querySelector(".tour-name")?.textContent).toBe("Tour paused");
          expect(barButton("Resume the tour")).not.toBeNull();
          wait(MAX_STOP_MS * 10);
          expect(glideTo).toHaveBeenCalledTimes(1);
          expect(bar()).not.toBeNull();
        });

        it("finishes a running glide before pausing", async () => {
          clickStartTour();
          barButton("Pause the tour").click();
          fixture.detectChanges();
          expect(glide.active).toBeTrue();

          await finishGlide();
          wait(MAX_STOP_MS * 5);

          expect(fixture.componentInstance.activeIndex()).toBe(1);
          expect(glideTo).toHaveBeenCalledTimes(1);
        });

        it("glides on immediately when resumed and continues from there", async () => {
          await runTourTo(1);
          barButton("Pause the tour").click();
          fixture.detectChanges();
          wait(60_000);

          barButton("Resume the tour").click();
          fixture.detectChanges();

          expect(glideTo).toHaveBeenCalledTimes(2);
          expect(bar()!.querySelector(".tour-name")?.textContent).toBe("Guided tour");
          await finishGlide();
          wait(TOUR_REST_MS);
          expect(glideTo).toHaveBeenCalledTimes(3);
        });

        it("keeps focus on the toggle button through pause and resume", async () => {
          await runTourTo(1);
          barButton("Pause the tour").focus();

          barButton("Pause the tour").click();
          fixture.detectChanges();

          expect(document.activeElement).toBe(barButton("Resume the tour"));
        });

        it("stops, removes the bar and moves its focus to the current stop's heading", async () => {
          await runTourTo(2);
          barButton("Stop the tour").focus();

          barButton("Stop the tour").click();
          fixture.detectChanges();

          expect(bar()).toBeNull();
          expect(document.activeElement).toBe(heading(2));
          wait(MAX_STOP_MS * 20);
          expect(glideTo).toHaveBeenCalledTimes(2);
        });

        it("lets a glide finish when stopped and focuses the target stop's heading", async () => {
          clickStartTour();
          barButton("Stop the tour").focus();

          barButton("Stop the tour").click();
          fixture.detectChanges();

          expect(bar()).toBeNull();
          expect(glide.active).toBeTrue();
          expect(document.activeElement).toBe(heading(1));
          await finishGlide();
          wait(MAX_STOP_MS * 20);
          expect(glideTo).toHaveBeenCalledTimes(1);
        });

        it("stops on Escape pressed on the bar", async () => {
          await runTourTo(1);
          const key = press("Escape", {}, barButton("Pause the tour"));
          fixture.detectChanges();

          expect(key.defaultPrevented).toBeTrue();
          expect(bar()).toBeNull();
          expect(document.activeElement).toBe(heading(1));
          wait(MAX_STOP_MS * 20);
          expect(glideTo).toHaveBeenCalledTimes(1);
        });

        it("stops on Escape pressed elsewhere and leaves focus where it was", async () => {
          await runTourTo(1);
          const wordmark = element.querySelector<HTMLElement>(".hud .wordmark")!;
          wordmark.focus();

          press("Escape", {}, wordmark);
          fixture.detectChanges();

          expect(bar()).toBeNull();
          expect(document.activeElement).toBe(wordmark);
        });

        it("stops on Escape mid-glide without cutting the glide short", () => {
          clickStartTour();

          const key = press("Escape");
          fixture.detectChanges();

          expect(key.defaultPrevented)
            .withContext("otherwise the glide treats the key as user input")
            .toBeTrue();
          expect(bar()).toBeNull();
          expect(glide.active).toBeTrue();
        });

        it("leaves Escape to the browser while no tour is running", () => {
          expect(press("Escape").defaultPrevented).toBeFalse();
          expectNoScroll();
        });

        it("tabs from its last button to the current heading and keeps running", async () => {
          await runTourTo(2);
          barButton("Stop the tour").focus();

          const key = press("Tab", {}, barButton("Stop the tour"));
          fixture.detectChanges();

          expect(key.defaultPrevented).toBeTrue();
          expect(document.activeElement).toBe(heading(2));
          expect(bar()).not.toBeNull();
          wait(TOUR_REST_MS);
          expect(glideTo).toHaveBeenCalledTimes(3);
        });

        it("moves focus from its first button to the header on Shift+Tab", async () => {
          await runTourTo(2);

          const key = press("Tab", { shiftKey: true }, barButton("Pause the tour"));
          fixture.detectChanges();

          const inHeader = Array.from(element.querySelectorAll<HTMLElement>(".hud a, .hud button"));
          expect(key.defaultPrevented).toBeTrue();
          expect(document.activeElement).toBe(inHeader[inHeader.length - 1]);
          expect(bar()).not.toBeNull();
        });

        it("leaves Tab between its own two buttons to the browser", async () => {
          await runTourTo(2);

          expect(press("Tab", {}, barButton("Pause the tour")).defaultPrevented).toBeFalse();
          expect(
            press("Tab", { shiftKey: true }, barButton("Stop the tour")).defaultPrevented
          ).toBeFalse();
          expect(press("Tab").defaultPrevented).withContext("outside the bar").toBeFalse();
        });

        it("moves above the slow-device notice at the bottom of the viewport", async () => {
          await runTourTo(1);
          fixture.componentInstance.isSlow.set(true);
          fixture.detectChanges();

          expect(bar()!.classList.contains("raised")).toBeTrue();
          expect(bar()!.getBoundingClientRect().bottom).toBeLessThanOrEqual(
            element.querySelector(".notice")!.getBoundingClientRect().top
          );

          fixture.componentInstance.isSlow.set(false);
          fixture.detectChanges();
          expect(bar()!.classList.contains("raised")).toBeFalse();
        });
      });

      describe("interruption by user input", () => {
        const INPUTS: [string, () => void][] = [
          [
            "the wheel",
            () => document.body.dispatchEvent(new WheelEvent("wheel", { bubbles: true })),
          ],
          ["a touch drag", () => main().dispatchEvent(new Event("touchmove", { bubbles: true }))],
          [
            "a mouse press on the scene",
            () =>
              main().dispatchEvent(
                new PointerEvent("pointerdown", { pointerType: "mouse", bubbles: true })
              ),
          ],
          [
            "a mouse press on label text",
            () =>
              element
                .querySelector('[data-stop="2"] [data-label] p')!
                .dispatchEvent(
                  new PointerEvent("pointerdown", { pointerType: "mouse", bubbles: true })
                ),
          ],
          ["ArrowDown", () => press("ArrowDown")],
          ["ArrowUp", () => press("ArrowUp")],
          ["PageDown", () => press("PageDown")],
          ["PageUp", () => press("PageUp")],
          ["Space", () => press(" ")],
          ["Home", () => press("Home")],
          ["End", () => press("End")],
          [
            "a floor plan click",
            () => element.querySelectorAll<HTMLButtonElement>("app-floor-plan button")[3].click(),
          ],
          [
            "a next-stop button",
            () => element.querySelector<HTMLButtonElement>('[data-stop="2"] .onward')!.click(),
          ],
          [
            "a work in the Room II list",
            () => element.querySelector<HTMLButtonElement>(".work-list button")!.click(),
          ],
          [
            "the wordmark",
            () => element.querySelector<HTMLButtonElement>(".hud .wordmark")!.click(),
          ],
          [
            '"Write to me" in the header',
            () => element.querySelector<HTMLButtonElement>(".hud .to-letter")!.click(),
          ],
          ["an exhibit chosen in the scene", () => options!.onSelect(5)],
          [
            "the wheel over the tour bar",
            () => bar()!.dispatchEvent(new WheelEvent("wheel", { bubbles: true })),
          ],
          [
            "focus in a contact form field",
            () =>
              element
                .querySelector("#letter-message")!
                .dispatchEvent(new FocusEvent("focusin", { bubbles: true })),
          ],
          [
            "focus moved into another stop's label",
            () => {
              // Tall enough for the whole label, so the component glides instead of the browser.
              spyOnProperty(window, "innerHeight").and.returnValue(4000);
              element
                .querySelector('[data-stop="3"] .work-list button')!
                .dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
            },
          ],
          ["Back to the entrance", () => window.dispatchEvent(new PopStateEvent("popstate"))],
          [
            "an external scroll, e.g. a scrollbar drag",
            () => simulateScrollTo(centredScrollTop(6)),
          ],
        ];

        for (const [name, input] of INPUTS) {
          it(`ends on ${name} and does not resume`, async () => {
            await runTourTo(2);

            input();
            fixture.detectChanges();

            expect(bar()).toBeNull();
            const glideCount = glideTo.calls.count();
            wait(MAX_STOP_MS * 20);
            expect(glideTo.calls.count())
              .withContext("glides after the interruption")
              .toBe(glideCount);
          });
        }

        it("ends when the user interrupts a glide", async () => {
          clickStartTour();

          await glide.interrupt();
          fixture.detectChanges();

          expect(bar()).toBeNull();
          wait(MAX_STOP_MS * 20);
          expect(glideTo).toHaveBeenCalledTimes(1);
        });

        it("ends on a navigation key to the same stop and lets that glide finish", async () => {
          clickStartTour();

          const key = press("ArrowDown");
          fixture.detectChanges();

          expect(key.defaultPrevented).toBeTrue();
          expect(bar()).toBeNull();
          expect(glide.active).withContext("the same glide continues").toBeTrue();
          expect(glideTo).toHaveBeenCalledTimes(1);
          await finishGlide();
          expect(fixture.componentInstance.activeIndex()).toBe(1);
          wait(MAX_STOP_MS * 20);
          expect(glideTo).toHaveBeenCalledTimes(1);
        });

        it("ends on a navigation key on its bar and glides where the key leads", async () => {
          await runTourTo(2);

          const key = press("ArrowDown", {}, barButton("Pause the tour"));
          fixture.detectChanges();

          expect(key.defaultPrevented).toBeTrue();
          expect(bar()).toBeNull();
          expect(glideTo).toHaveBeenCalledTimes(3);
          expect(document.activeElement).toBe(heading(3));
        });

        it("ends when a contact form field receives focus at the current stop", async () => {
          scrollToStop(8);
          fixture.componentInstance.startTour();
          fixture.detectChanges();
          await finishGlide();
          expect(fixture.componentInstance.activeIndex()).toBe(9);

          element
            .querySelector("#letter-name")!
            .dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
          fixture.detectChanges();

          expect(bar()).toBeNull();
          wait(MAX_STOP_MS * 20);
          expect(glideTo).withContext("no glide on to the exit").toHaveBeenCalledTimes(1);
        });

        it("keeps running when focus moves to a button in the current stop's label", async () => {
          await runTourTo(2);

          element
            .querySelector('[data-stop="2"] .onward')!
            .dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
          fixture.detectChanges();

          expect(bar()).not.toBeNull();
        });

        it("ends on user input while paused too", async () => {
          await runTourTo(1);
          barButton("Pause the tour").click();
          fixture.detectChanges();

          document.body.dispatchEvent(new WheelEvent("wheel", { bubbles: true }));
          fixture.detectChanges();

          expect(bar()).toBeNull();
        });
      });

      describe("input that does not interrupt", () => {
        it("keeps running on presses, touches and control keys on its own bar", async () => {
          await runTourTo(2);
          const pause = barButton("Pause the tour");

          pause.dispatchEvent(
            new PointerEvent("pointerdown", { pointerType: "mouse", bubbles: true })
          );
          bar()!.dispatchEvent(
            new PointerEvent("pointerdown", { pointerType: "mouse", bubbles: true })
          );
          pause.dispatchEvent(new Event("touchmove", { bubbles: true }));
          for (const key of ["Tab", "Shift", "Enter"]) press(key, {}, pause);
          press("Tab", { shiftKey: true }, pause);
          fixture.detectChanges();

          expect(bar()).not.toBeNull();
          wait(TOUR_REST_MS);
          expect(glideTo).withContext("glides on after the rest").toHaveBeenCalledTimes(3);
        });

        it("keeps running on a tap, a press on a button or link, or mouse movement", async () => {
          await runTourTo(2);

          main().dispatchEvent(
            new PointerEvent("pointerdown", { pointerType: "touch", bubbles: true })
          );
          element
            .querySelector('[data-stop="2"] .onward')!
            .dispatchEvent(
              new PointerEvent("pointerdown", { pointerType: "mouse", bubbles: true })
            );
          element
            .querySelector(".hud app-cv-link a")!
            .dispatchEvent(
              new PointerEvent("pointerdown", { pointerType: "mouse", bubbles: true })
            );
          main().dispatchEvent(
            new PointerEvent("pointermove", {
              pointerType: "mouse",
              bubbles: true,
              clientX: 200,
              clientY: 200,
            })
          );
          fixture.detectChanges();

          expect(bar()).not.toBeNull();
          wait(TOUR_REST_MS);
          expect(glideTo).toHaveBeenCalledTimes(3);
        });

        it("tolerates scroll changes of a few pixels after a glide", async () => {
          await runTourTo(2);

          for (const offset of [3, -6, 8]) simulateScrollTo(restScrollTop + offset);

          expect(bar()).not.toBeNull();
          simulateScrollTo(restScrollTop + 9);
          expect(bar()).withContext("beyond the tolerance").toBeNull();
        });

        it("treats the first scroll after a resize as the new resting position", async () => {
          await runTourTo(2);

          window.dispatchEvent(new Event("resize"));
          simulateScrollTo(restScrollTop + 140);
          expect(bar()).withContext("moved by the layout").not.toBeNull();

          simulateScrollTo(restScrollTop + 146);
          expect(bar()).withContext("within the tolerance").not.toBeNull();
          simulateScrollTo(restScrollTop + 400);
          expect(bar()).withContext("moved by the user").toBeNull();
        });

        it("keeps running on keys that do not navigate", async () => {
          await runTourTo(2);

          for (const key of ["a", "Tab", "Shift", "F5"]) press(key);
          press("ArrowDown", { ctrlKey: true });
          fixture.detectChanges();

          expect(bar()).not.toBeNull();
        });
      });

      describe("on hold", () => {
        it("waits while the tab is hidden and rests in full once it is visible again", async () => {
          await runTourTo(2);
          const hidden = spyOnProperty(document, "hidden").and.returnValue(true);

          document.dispatchEvent(new Event("visibilitychange"));
          wait(MAX_STOP_MS * 5);
          expect(glideTo).toHaveBeenCalledTimes(2);
          expect(bar()).not.toBeNull();

          hidden.and.returnValue(false);
          document.dispatchEvent(new Event("visibilitychange"));
          wait(TOUR_REST_MS - 1);
          expect(glideTo).toHaveBeenCalledTimes(2);
          wait(1);
          expect(glideTo).toHaveBeenCalledTimes(3);
        });

        it("waits while the lightbox is open, ignoring input, and resumes on close", async () => {
          await runTourTo(2);
          const lightbox = fixture.debugElement.query(By.directive(LightboxComponent))
            .componentInstance as LightboxComponent;

          fixture.componentInstance.openLightbox(WORKS[0]);
          fixture.detectChanges();
          document.body.dispatchEvent(new WheelEvent("wheel", { bubbles: true }));
          main().dispatchEvent(new Event("touchmove", { bubbles: true }));
          wait(MAX_STOP_MS * 5);
          expect(glideTo).toHaveBeenCalledTimes(2);
          expect(bar()).not.toBeNull();

          element.querySelector("dialog")!.close();
          lightbox.onClose();
          fixture.detectChanges();
          wait(TOUR_REST_MS - 1);
          expect(glideTo).toHaveBeenCalledTimes(2);
          wait(1);
          expect(glideTo).toHaveBeenCalledTimes(3);
        });

        it("is held, not ended, by opening the lightbox from a work's label", async () => {
          await runTourTo(4);
          const closer = element.querySelector<HTMLButtonElement>('[data-stop="4"] .view-switch')!;

          closer.dispatchEvent(
            new PointerEvent("pointerdown", { pointerType: "mouse", bubbles: true })
          );
          closer.click();
          fixture.detectChanges();

          expect(bar()).not.toBeNull();
          wait(MAX_STOP_MS * 5);
          expect(glideTo).toHaveBeenCalledTimes(4);
          element.querySelector("dialog")!.close();
        });
      });

      it("starts no glide after the component is destroyed", async () => {
        await runTourTo(1);

        fixture.destroy();
        jasmine.clock().tick(MAX_STOP_MS * 5);

        expect(glideTo).toHaveBeenCalledTimes(1);
      });
    });
  });

  describe("the exit", () => {
    const cvHref = CORRESPONDENCE.cvHref;
    const exitLabel = () => element.querySelector<HTMLElement>('[data-stop="10"] [data-label]')!;
    const exitSection = () => element.querySelector<HTMLElement>('[data-stop="10"]')!;
    const footer = () => element.querySelector<HTMLElement>("footer")!;
    const download = () => exitLabel().querySelector<HTMLAnchorElement>("a[download]");
    const childTags = (parent: Element) =>
      Array.from(parent.children).map((child) => child.tagName);
    /** Counts clicks on the label's download link and prevents the actual download. */
    function countDownloadClicks(): { count: number } {
      const clicks = { count: 0 };
      download()!.addEventListener("click", (event) => {
        clicks.count++;
        event.preventDefault();
      });
      return clicks;
    }

    /** History spies without callThrough, because Chrome throttles frequent history calls. */
    let push: jasmine.Spy;
    let replace: jasmine.Spy;

    async function openWithHistorySpies(): Promise<void> {
      await open();
      push = spyOn(history, "pushState");
      replace = spyOn(history, "replaceState");
    }

    afterEach(() => (CORRESPONDENCE.cvHref = cvHref));

    describe("with a CV", () => {
      beforeEach(() => openWithHistorySpies());

      it("is the last stop, after the letter and in the same room", () => {
        const stops = fixture.componentInstance.stops;

        expect(fixture.componentInstance.lastIndex).toBe(10);
        expect(stops[10].kind).toBe("exit");
        expect(stops[10].room).toBe(stops[9].room);
        expect(fixture.componentInstance.letterIndex).toBe(9);
      });

      it("renders a heading, one sentence, the CV, two links, a back button and a switch", () => {
        expect(childTags(exitLabel())).toEqual(["H3", "P", "A", "P", "P"]);
        expect(
          Array.from(exitLabel().lastElementChild!.children).map((child) => child.tagName)
        ).toEqual(["BUTTON", "APP-BEHIND-SWITCH"]);
        expect(exitLabel().querySelector("h3")?.textContent?.trim()).toBe("The Exit");
        expect(exitLabel().querySelector("button")?.textContent?.trim()).toBe(
          "Back to the entrance"
        );
      });

      it("renders one first-person sentence without dashes or exclamation marks", () => {
        const sentence = exitLabel().querySelector("p")!.textContent!.trim();

        expect(sentence).toBe(
          "You have reached the end of the collection, and the catalogue on the stand by the door is my CV, yours to take."
        );
        expect(sentence.match(/[.!?]/g)).toEqual(["."]);
        expect(exitLabel().textContent).not.toMatch(/[‒-―!]/);
      });

      it("offers the CV as a download link, as an alternative to the stand in the scene", () => {
        expect(download()?.textContent?.trim()).toBe("Download my CV (PDF)");
        expect(download()?.getAttribute("href")).toBe(cvHref);
        expect(download()?.hasAttribute("download")).toBeTrue();
        expect(download()?.hasAttribute("target")).toBeFalse();
        expect(download()?.hasAttribute("aria-label")).toBeFalse();
        expect(
          download()?.querySelector("app-icon-download svg")?.getAttribute("aria-hidden")
        ).toBe("true");
        expect(download()!.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
      });

      it("links to LinkedIn and GitHub in new tabs and tells screen readers so", () => {
        const links = Array.from(
          exitLabel().querySelectorAll<HTMLAnchorElement>('a[target="_blank"]')
        );

        expect(links.map((link) => link.getAttribute("href"))).toEqual(
          CORRESPONDENCE.links.map((link) => link.href)
        );
        expect(links.map((link) => link.textContent?.replace(/\s+/g, " ").trim())).toEqual([
          "LinkedIn (opens in a new tab)",
          "GitHub (opens in a new tab)",
        ]);
        expect(links.every((link) => link.rel === "noopener noreferrer")).toBeTrue();
        expect(
          links.every(
            (link) => link.querySelector(".sr-only")?.textContent === " (opens in a new tab)"
          )
        ).toBeTrue();
        expect(
          links.every((link) => link.querySelector("svg")?.getAttribute("aria-hidden") === "true")
        ).toBeTrue();
        expect(links.every((link) => link.getBoundingClientRect().height >= 24)).toBeTrue();
      });

      it("shows no email address and no telephone number", () => {
        expect(exitLabel().textContent).not.toMatch(/@|\d{5,}/);
        expect(element.querySelector('a[href^="mailto:"], a[href^="tel:"]')).toBeNull();
      });

      it("mentions the end of the collection and the way back once, in the label only", () => {
        const text = element.textContent!.toLowerCase();

        expect(text.split("end of the collection").length - 1).toBe(1);
        expect(text.split("back to the entrance").length - 1).toBe(1);
        expect(footer().textContent?.toLowerCase()).not.toContain("collection");
        expect(footer().querySelector("button")).toBeNull();
      });

      it("keeps the privacy policy link and the copyright in the footer", () => {
        const links = Array.from(footer().querySelectorAll("a"));

        expect(links.map((link) => link.textContent?.trim())).toEqual(["Privacy Policy"]);
        expect(links[0].getAttribute("href")).toBe("/privacy-policy");
        expect(links[0].getBoundingClientRect().height).toBeGreaterThanOrEqual(24);
        expect(footer().textContent).toContain(`${new Date().getFullYear()} Felix Hollndonner`);
      });

      it("renders the footer outside main as its own landmark", () => {
        expect(footer().closest("main")).toBeNull();
        expect(footer().parentElement).toBe(element);
      });

      it("positions the footer over the bottom of the exit section", () => {
        expect(getComputedStyle(footer()).position).toBe("absolute");
        expect(footer().getBoundingClientRect().bottom).toBeCloseTo(
          element.getBoundingClientRect().bottom,
          0
        );
        expect(footer().getBoundingClientRect().bottom).toBeCloseTo(
          exitSection().getBoundingClientRect().bottom,
          0
        );
      });

      it("centres the exit label in the last viewport, clear of header and footer", () => {
        const [section, label] = [
          exitSection().getBoundingClientRect(),
          exitLabel().getBoundingClientRect(),
        ];
        const screenful = section.bottom - window.innerHeight;

        expect(section.bottom - label.bottom)
          .withContext("clear of the footer")
          .toBeGreaterThanOrEqual(80 - 0.5);
        if (label.height < window.innerHeight - 160) {
          expect(label.top - screenful)
            .withContext("clear of the header")
            .toBeGreaterThanOrEqual(80 - 0.5);
          expect((label.top + label.bottom) / 2 - screenful)
            .withContext("label centre")
            .toBeCloseTo(window.innerHeight / 2, 0);
        }
      });

      it("glides to the end of the document when navigating to the exit", () => {
        element.querySelector<HTMLButtonElement>('[data-stop="9"] .onward')!.click();
        const [section, label] = [
          exitSection().getBoundingClientRect(),
          exitLabel().getBoundingClientRect(),
        ];
        const scrolled = document.documentElement.scrollTop;

        if (label.height < window.innerHeight - 168) {
          expect(glide.target).toBeCloseTo(section.bottom + scrolled - window.innerHeight, 0);
        } else {
          expect(glide.target).toBeCloseTo(label.top + scrolled - 84, 0);
        }
      });

      it("is reachable from the letter's next-stop button, which names it", () => {
        const onward = element.querySelector<HTMLButtonElement>('[data-stop="9"] .onward')!;

        expect(onward.textContent?.trim()).toBe("Continue to The Exit");
        onward.click();

        expect(document.activeElement?.textContent?.trim()).toBe("The Exit");
        expect(push.calls.mostRecent().args[2]).toBe("#correspondence/exit");
      });

      it("gives the letter's next-stop row its own background, unlike other labels", () => {
        const foot = element.querySelector<HTMLElement>('[data-stop="9"] .label-foot')!;

        expect(getComputedStyle(foot).backgroundColor).toBe("rgba(20, 20, 23, 0.95)");
        expect(
          getComputedStyle(element.querySelector<HTMLElement>('[data-stop="8"] .label-foot')!)
            .backgroundColor
        ).toBe("rgba(0, 0, 0, 0)");
      });

      it("updates the live region, floor plan, title, URL and place at the exit", () => {
        scrollToStop(10);

        expect(element.querySelector("[aria-live]")?.textContent?.trim()).toBe(
          "Room IV, Correspondence, The Exit"
        );
        expect(element.querySelector("app-floor-plan [aria-current]")?.textContent).toContain(
          "Room IV, Correspondence"
        );
        expect(document.title).toBe("The Exit - Felix Hollndonner");
        expect(replace.calls.mostRecent().args[2]).toBe("#correspondence/exit");
        expect(TestBed.inject(PlaceService).current()).toBe("correspondence/exit");
      });

      it("leaves navigation keys to the browser at the exit", () => {
        scrollToStop(10);
        resetScrollSpies();

        expect(press("ArrowDown").defaultPrevented).toBeFalse();
        expect(press("PageDown").defaultPrevented).toBeFalse();
        expect(press(" ").defaultPrevented).toBeFalse();
        expectNoScroll();
      });

      it("passes the catalogue addressee to the scene", () => {
        expect(options?.catalogue).toBe("Felix Hollndonner");
        expect(options?.catalogue).toBe(CORRESPONDENCE.addressee);
      });

      it("passes a vista line centred between the header and the exit label", () => {
        const { labelShare, vistaLine } = scene.resize.calls.mostRecent().args[0];
        const head = element.querySelector(".hud")!.getBoundingClientRect().bottom;
        const label = exitLabel().getBoundingClientRect().height;
        const foot =
          labelShare > 0 ? window.innerHeight : Math.max((window.innerHeight - label) / 2, 84);
        const middle = (head + foot) / 2 / window.innerHeight;

        expect(vistaLine).toBeCloseTo(Math.min(Math.max(middle, 0.06), 0.6), 6);
        expect(vistaLine).toBeGreaterThan(0);
        expect(vistaLine).toBeLessThanOrEqual(0.6);
      });

      it("keeps the vista line above an exit label that overlays the scene", () => {
        spyOnProperty(document.documentElement, "clientWidth").and.returnValue(600);
        window.dispatchEvent(new Event("resize"));
        const over = scene.resize.calls.mostRecent().args[0];

        expect(over.labelShare).toBe(0);
        expect(over.vistaLine * window.innerHeight).toBeLessThanOrEqual(
          Math.max(
            exitLabel().getBoundingClientRect().top -
              (exitSection().getBoundingClientRect().bottom - window.innerHeight),
            84
          )
        );
        expect(over.vistaLine).toBeLessThan(0.5);
      });

      it("clicks the label's download link when the stand is chosen at the exit", () => {
        scrollToStop(10);
        resetScrollSpies();
        const clicks = countDownloadClicks();

        options!.onSelect(10);

        expect(clicks.count).toBe(1);
        expectNoScroll();
      });

      it("glides to the exit without downloading when the stand is chosen elsewhere", () => {
        const clicks = countDownloadClicks();

        options!.onSelect(10);

        expect(clicks.count).toBe(0);
        expect(glideTo).toHaveBeenCalledTimes(1);
        expect(document.activeElement?.textContent?.trim()).toBe("The Exit");
      });

      it("does not download while the lightbox is open", async () => {
        scrollToStop(10);
        const clicks = countDownloadClicks();
        fixture.componentInstance.openLightbox(WORKS[0]);
        fixture.detectChanges();
        await fixture.whenStable();

        options!.onSelect(10);

        expect(clicks.count).toBe(0);
        element.querySelector("dialog")!.close();
      });

      it("glides back to the entrance when the distant statue is chosen at the exit", () => {
        scrollToStop(10);
        resetScrollSpies();

        options!.onSelect(0);

        expect(glideTo).toHaveBeenCalledTimes(1);
        expect(glide.target).toBe(0);
      });
    });

    describe("without a CV", () => {
      beforeEach(() => {
        CORRESPONDENCE.cvHref = null;
        return openWithHistorySpies();
      });

      it("renders no download link and no mention of a CV", () => {
        expect(childTags(exitLabel())).toEqual(["H3", "P", "P", "P"]);
        expect(download()).toBeNull();
        expect(exitLabel().querySelector("p")?.textContent?.trim()).toBe(
          "You have reached the end of the collection."
        );
        expect(exitLabel().textContent).not.toContain("CV");
      });

      it("still renders the external links and the back button", () => {
        expect(exitLabel().querySelectorAll('a[target="_blank"]').length).toBe(
          CORRESPONDENCE.links.length
        );
        expect(exitLabel().querySelector("button")?.textContent?.trim()).toBe(
          "Back to the entrance"
        );
      });

      it("passes no catalogue to the scene", () => {
        expect(options).toBeDefined();
        expect(options?.catalogue).toBeUndefined();
      });

      it("renders no CV link in the header and keeps its other controls", () => {
        expect(element.querySelector(".hud a[download]")).toBeNull();
        expect(element.querySelector(".hud .to-letter")).not.toBeNull();
        expect(element.querySelector(".hud app-view-switch button")).not.toBeNull();
      });

      it("does nothing when the exit is chosen in the scene", () => {
        scrollToStop(10);
        resetScrollSpies();

        expect(() => options!.onSelect(10)).not.toThrow();
        expectNoScroll();
      });
    });

    describe("the header CV link", () => {
      beforeEach(() => openWithHistorySpies());
      const link = () => element.querySelector<HTMLAnchorElement>(".hud app-cv-link a");

      it("has a full accessible name and downloads the same file as the label's link", () => {
        expect(link()?.textContent).toBe("CV");
        expect(link()?.getAttribute("aria-label")).toBe("Download my CV (PDF)");
        expect(link()?.getAttribute("href")).toBe(cvHref);
        expect(link()?.hasAttribute("download")).toBeTrue();
      });

      it("follows the floor plan and precedes the letter and view switch at every stop", () => {
        const follows = (first: Node, second: Node) =>
          !!(first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING);

        for (const stop of [0, 1, 4, 8, 9, 10]) {
          scrollToStop(stop);
          expect(link()).withContext(`stop ${stop}`).not.toBeNull();
          expect(follows(link()!, element.querySelector(".hud app-view-switch")!))
            .withContext(`stop ${stop}`)
            .toBeTrue();
        }
        expect(follows(element.querySelector("app-floor-plan")!, link()!)).toBeTrue();
        scrollToStop(0);
        expect(follows(link()!, element.querySelector(".hud .to-letter")!)).toBeTrue();
      });

      it("is a 24 by 24 px target no taller than the other header controls", () => {
        const box = link()!.getBoundingClientRect();
        const others = Array.from(
          element.querySelectorAll<HTMLElement>(".hud .wordmark, .hud app-view-switch button")
        ).map((part) => part.getBoundingClientRect().height);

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

    it("renders an unpressed switch in the header and starts with the sound off", async () => {
      await openWithSound();
      const button = element.querySelector<HTMLButtonElement>("header app-sound-switch button")!;

      expect(button.getAttribute("aria-pressed")).toBe("false");
      expect(sound.isOn()).toBeFalse();
      expect(TestBed.inject(GallerySound, null))
        .withContext("provided by the gallery component only")
        .toBeNull();
    });

    it("toggles the sound from the header switch", async () => {
      await openWithSound();
      const toggle = spyOn(sound, "toggle").and.callFake(() => sound.isOn.update((on) => !on));
      const button = element.querySelector<HTMLButtonElement>("header app-sound-switch button")!;

      button.click();
      fixture.detectChanges();

      expect(toggle).toHaveBeenCalledTimes(1);
      expect(button.getAttribute("aria-pressed")).toBe("true");
    });

    it("reports progress and the current room to the sound service", async () => {
      await openWithSound();
      const updateProgress = spyOn(sound, "updateProgress");
      const setRoom = spyOn(sound, "setRoom");

      simulateScrollTo(centredScrollTop(1) / 2);
      scrollToStop(1);

      expect(updateProgress.calls.count()).toBe(2);
      expect(updateProgress.calls.mostRecent().args[0]).toBeCloseTo(1, 1);
      expect(setRoom.calls.allArgs()).toEqual([["developer"]]);
    });

    it("reports no progress with reduced motion", async () => {
      environment.reducedMotion = true;
      await openWithSound();
      const updateProgress = spyOn(sound, "updateProgress");

      scrollToStop(1);

      expect(updateProgress).not.toHaveBeenCalled();
    });

    it("forwards lamp and letter events and mutes while the lightbox is open", async () => {
      await openWithSound();
      const playLampSwitches = spyOn(sound, "playLampSwitches");
      const playLetter = spyOn(sound, "playLetter");
      const setMuted = spyOn(sound, "setMuted");

      options?.onLampsLit?.(5, 0.22);
      (
        fixture.debugElement.query(By.directive(LetterComponent))
          .componentInstance as LetterComponent
      ).posted.emit();
      fixture.componentInstance.openLightbox(WORKS[0]);
      fixture.componentInstance.onLightboxClosed();

      expect(playLampSwitches.calls.allArgs()).toEqual([[5, 0.22]]);
      expect(playLetter).toHaveBeenCalledTimes(1);
      expect(playLetter.calls.mostRecent().args[0]).toBeGreaterThan(0);
      expect(setMuted.calls.allArgs()).toEqual([[true], [false]]);
    });
  });

  describe("the construction view", () => {
    const READING: SceneReading = {
      interval: 16.7,
      calls: 182,
      triangles: 12214,
      isWireframeShown: true,
      textures: 19,
      programs: 45,
      tier: 1,
      tiers: 6,
      width: 2576,
      height: 1308,
      pixelRatio: 2,
    };
    const switches = () =>
      Array.from(element.querySelectorAll<HTMLButtonElement>("app-behind-switch button"));
    const headerSwitch = () =>
      element.querySelector<HTMLButtonElement>(".hud app-behind-switch button")!;
    const panel = () => element.querySelector<HTMLElement>("app-behind-panel");
    const pressedStates = () => switches().map((button) => button.getAttribute("aria-pressed"));
    const isOn = () => fixture.componentInstance.isConstructionView();
    /** Last argument of showConstruction: the frame callback, or null. */
    const frameCallback = () => showConstruction.calls.mostRecent().args[0];
    let showConstruction: jasmine.Spy<GalleryView["showConstruction"]>;

    async function openWithScene(): Promise<void> {
      await open();
      showConstruction = scene.showConstruction = jasmine.createSpy("showConstruction");
    }

    function toggle(): void {
      headerSwitch().click();
      fixture.detectChanges();
    }

    describe("the switch", () => {
      beforeEach(() => openWithScene());

      it("is off initially, with no panel and no call to the scene", () => {
        expect(isOn()).toBeFalse();
        expect(panel()).toBeNull();
        expect(pressedStates()).toEqual(["false", "false", "false"]);
        expect(showConstruction).not.toHaveBeenCalled();
      });

      it("is compact in the header and labelled in full at the entrance and exit", () => {
        expect(headerSwitch().classList.contains("compact")).toBeTrue();
        expect(
          element
            .querySelector('[data-stop="0"] .plaques app-behind-switch button')
            ?.classList.contains("compact")
        ).toBeFalse();
        expect(
          element
            .querySelector('[data-stop="10"] app-behind-switch button')
            ?.classList.contains("compact")
        ).toBeFalse();
        expect(switches().map((button) => button.textContent?.trim())).toEqual([
          "Behind the wall",
          "Behind the wall",
          "Behind the wall",
        ]);
      });

      it("is positioned next to the wordmark, outside the header grid", () => {
        const header = element.querySelector(".hud")!;
        const host = header.querySelector<HTMLElement>("app-behind-switch")!;

        expect(host.previousElementSibling?.classList.contains("wordmark")).toBeTrue();
        expect(getComputedStyle(host).position).toBe("absolute");
        expect(
          Array.from(header.children)
            .filter((child) => getComputedStyle(child).position !== "absolute")
            .map((child) => child.tagName)
        ).toEqual(["BUTTON", "APP-FLOOR-PLAN", "DIV"]);
        expect(header.querySelector(":scope > div app-behind-switch")).toBeNull();
      });

      it("is hidden in a narrow header, leaving the view switch as its last control", () => {
        const narrow = Array.from(document.styleSheets)
          .flatMap((sheet) => Array.from(sheet.cssRules))
          .filter(
            (rule): rule is CSSMediaRule =>
              rule instanceof CSSMediaRule && rule.conditionText.includes("max-width: 899px")
          )
          .flatMap((rule) => Array.from(rule.cssRules))
          .map((rule) => rule.cssText)
          .filter((text) => text.includes(".behind-header"));

        expect(narrow.length).toBe(1);
        expect(narrow[0]).toContain("display: none");
        expect(
          Array.from(element.querySelectorAll(".hud a, .hud button"))
            .pop()
            ?.closest("app-view-switch")
        ).not.toBeNull();
      });

      it("keeps the view switch last among the entrance plaques, as the layout requires", () => {
        expect(element.querySelector(".plaques")!.lastElementChild?.tagName).toBe(
          "APP-VIEW-SWITCH"
        );
      });

      it("shows the panel and the scene's construction view when pressed", () => {
        toggle();

        expect(isOn()).toBeTrue();
        expect(panel()).not.toBeNull();
        expect(pressedStates()).toEqual(["true", "true", "true"]);
        expect(showConstruction).toHaveBeenCalledTimes(1);
        expect(frameCallback()).toEqual(jasmine.any(Function));
      });

      it("restores the scene and removes the panel when pressed again", () => {
        toggle();
        toggle();

        expect(isOn()).toBeFalse();
        expect(panel()).toBeNull();
        expect(pressedStates()).toEqual(["false", "false", "false"]);
        expect(showConstruction).toHaveBeenCalledTimes(2);
        expect(frameCallback()).toBeNull();
      });

      it("shares one state across all instances", () => {
        switches()[2].click();
        fixture.detectChanges();
        expect(isOn()).toBeTrue();

        switches()[1].click();
        fixture.detectChanges();

        expect(isOn()).toBeFalse();
        expect(frameCallback()).toBeNull();
      });

      it("neither scrolls nor changes the URL", () => {
        const before = location.href;
        resetScrollSpies();

        toggle();
        toggle();

        expectNoScroll();
        expect(location.href).toBe(before);
        expect(fixture.componentInstance.activeIndex()).toBe(0);
      });

      it("persists nothing to storage or cookies", () => {
        const stored = spyOn(Storage.prototype, "setItem");
        const cookies = document.cookie;

        toggle();

        expect(stored).not.toHaveBeenCalled();
        expect(document.cookie).toBe(cookies);
      });

      it("adds a dark background to the entrance name without changing its height", () => {
        const head = element.querySelector<HTMLElement>(".entrance-head")!;
        const height = head.getBoundingClientRect().height;
        expect(head.classList.contains("bg-graphite")).toBeFalse();

        toggle();
        expect(head.classList.contains("bg-graphite")).toBeTrue();
        expect(getComputedStyle(head).backgroundColor).toBe("rgb(20, 20, 23)");
        // The statue is framed below the name, so a taller name would move it.
        expect(head.getBoundingClientRect().height).toBe(height);

        toggle();
        expect(head.classList.contains("bg-graphite")).toBeFalse();
      });
    });

    describe("keyboard", () => {
      beforeEach(() => openWithScene());

      it("has no single-letter shortcut, which would conflict with speech input", () => {
        for (const key of ["b", "B"]) {
          const event = press(key);

          expect(isOn()).withContext(key).toBeFalse();
          expect(event.defaultPrevented).withContext(key).toBeFalse();
        }
      });

      it("keeps keyboard navigation working while on", () => {
        toggle();
        resetScrollSpies();

        press("ArrowDown");

        expect(glideTo).toHaveBeenCalledTimes(1);
      });
    });

    describe("the panel", () => {
      beforeEach(() => openWithScene());

      it("shows the scene's frame statistics and updates at most twice a second", () => {
        jasmine.clock().install();
        try {
          toggle();
          const report = frameCallback()!;
          expect(panel()!.querySelector(".pulse")?.textContent).toBe("Waiting for a frame");

          report(READING);
          fixture.detectChanges();

          expect(panel()!.querySelector(".pulse")?.textContent).toBe("1 frame a second");

          report({ ...READING, calls: 76 });
          fixture.detectChanges();
          expect(fixture.componentInstance.meter.readout()?.reading.calls).toBe(182);

          jasmine.clock().tick(500);
          fixture.detectChanges();
          expect(fixture.componentInstance.meter.readout()?.reading.calls).toBe(76);
        } finally {
          jasmine.clock().uninstall();
        }
      });

      it("clears its readout when switched off and starts empty when switched on again", () => {
        toggle();
        frameCallback()!(READING);
        toggle();

        expect(fixture.componentInstance.meter.readout()).toBeNull();
        expect(fixture.componentInstance.meter.running).toBeFalse();

        toggle();

        expect(panel()!.querySelector(".pulse")?.textContent).toBe("Waiting for a frame");
      });

      it("ignores frames reported after it was switched off", () => {
        toggle();
        const report = frameCallback()!;
        toggle();

        report(READING);

        expect(fixture.componentInstance.meter.readout()).toBeNull();
      });

      it("shows the notes for the current room and updates on navigation", () => {
        toggle();
        panel()!.querySelector<HTMLButtonElement>("button[aria-expanded=false]")?.click();
        fixture.detectChanges();
        expect(panel()!.querySelector("h3")?.textContent).toBe("Entrance");

        scrollToStop(4);

        expect(panel()!.querySelector("h3")?.textContent).toBe("Room II, The Works");
      });

      it("is not a live region and leaves the existing announcements unchanged", () => {
        const spoken = () =>
          Array.from(element.querySelectorAll("[aria-live], [role=status]")).map((region) =>
            region.textContent?.trim()
          );
        const before = spoken();

        toggle();
        frameCallback()!(READING);
        fixture.detectChanges();

        expect(panel()!.closest("[aria-live], [role=status]")).toBeNull();
        expect(panel()!.querySelector("[aria-live], [role=status]")).toBeNull();
        expect(spoken()).toEqual(before);
      });

      it("gets the raised class when the slow-device notice shows", () => {
        toggle();
        expect(panel()!.classList.contains("raised")).toBeFalse();

        options!.onSlow();
        fixture.detectChanges();

        expect(panel()!.classList.contains("raised")).toBeTrue();
      });

      it("is stacked above main and below the header and the notice", () => {
        toggle();
        options!.onSlow();
        fixture.detectChanges();
        const level = (selector: string) =>
          Number(getComputedStyle(element.querySelector(selector)!).zIndex);

        expect(getComputedStyle(panel()!).position).toBe("fixed");
        expect(level("app-behind-panel")).toBeLessThan(level(".hud"));
        expect(level("app-behind-panel")).toBeLessThan(level(".notice"));
        expect(level("app-behind-panel")).toBeGreaterThan(level("main"));
      });

      it("does not count as scene surface for mouse hover", () => {
        toggle();
        scene.pointAt.calls.reset();
        scene.pointAway.calls.reset();

        panel()!
          .querySelector("aside")!
          .dispatchEvent(
            new PointerEvent("pointermove", {
              pointerType: "mouse",
              bubbles: true,
              clientX: 60,
              clientY: 120,
            })
          );

        expect(scene.pointAt).not.toHaveBeenCalled();
        expect(scene.pointAway).toHaveBeenCalled();
      });

      describe("close button", () => {
        const close = () =>
          panel()!.querySelector<HTMLButtonElement>('button[aria-label^="Close"]')!;

        it("turns the construction view off", () => {
          toggle();

          close().click();
          fixture.detectChanges();

          expect(isOn()).toBeFalse();
          expect(panel()).toBeNull();
          expect(frameCallback()).toBeNull();
        });

        it("moves focus to a visible switch or the stop's heading", () => {
          toggle();
          close().focus();

          close().click();
          fixture.detectChanges();

          const inSight = headerSwitch().getClientRects().length > 0;
          const entrance = element.querySelector<HTMLElement>(
            '[data-stop="0"] app-behind-switch button'
          )!;
          const expected = inSight
            ? headerSwitch()
            : entrance.getClientRects().length > 0
              ? entrance
              : element.querySelector('[data-stop="0"] h1');
          expect(document.activeElement).toBe(expected);
        });

        it("never focuses a switch in another stop's label, which would scroll there", () => {
          scrollToStop(4);
          toggle();
          resetScrollSpies();

          close().click();
          fixture.detectChanges();

          expect(document.activeElement?.closest('[data-stop="0"], [data-stop="10"]')).toBeNull();
          expectNoScroll();
          expect(fixture.componentInstance.activeIndex()).toBe(4);
        });
      });
    });

    describe("integration", () => {
      it("works with reduced motion", async () => {
        environment.reducedMotion = true;
        await openWithScene();

        toggle();

        expect(panel()).not.toBeNull();
        expect(frameCallback()).toEqual(jasmine.any(Function));
      });

      it("enables the view in a scene that loads after it was switched on", async () => {
        let deliver!: (view: GalleryView) => void;
        await open();
        const late = jasmine.createSpyObj<GalleryView>("GalleryView", [
          "setProgress",
          "jumpTo",
          "setPointer",
          "pointAt",
          "pointAway",
          "click",
          "resize",
          "setPaused",
          "setFilmHeld",
          "postLetter",
          "showConstruction",
          "dispose",
        ]);
        factory.and.returnValue(new Promise<GalleryView>((resolve) => (deliver = resolve)));
        fixture.destroy();
        element.remove();

        mount();
        await fixture.whenStable();
        await waitForSceneStart();
        toggle();
        expect(panel()).not.toBeNull();
        expect(late.showConstruction).not.toHaveBeenCalled();

        deliver(late);
        await waitForSceneStart();

        expect(late.showConstruction).toHaveBeenCalledOnceWith(jasmine.any(Function));
      });

      it("leaves a late-loading scene alone while it is off", async () => {
        let deliver!: (view: GalleryView) => void;
        await open();
        const late = jasmine.createSpyObj<GalleryView>("GalleryView", [
          "setProgress",
          "jumpTo",
          "setPointer",
          "pointAt",
          "pointAway",
          "click",
          "resize",
          "setPaused",
          "setFilmHeld",
          "postLetter",
          "showConstruction",
          "dispose",
        ]);
        factory.and.returnValue(new Promise<GalleryView>((resolve) => (deliver = resolve)));
        fixture.destroy();
        element.remove();

        mount();
        await fixture.whenStable();
        await waitForSceneStart();
        toggle();
        toggle();
        deliver(late);
        await waitForSceneStart();

        expect(late.showConstruction).not.toHaveBeenCalled();
      });

      it("does not interrupt a running tour", async () => {
        await openWithScene();
        element.querySelector<HTMLButtonElement>(".tour-start")!.click();
        fixture.detectChanges();
        expect(fixture.componentInstance.tour.running()).toBeTrue();

        const isExempt = (target: EventTarget, event: Event) =>
          glide.isExempt(Object.defineProperty(event, "target", { value: target }));
        expect(isExempt(headerSwitch(), new Event("touchstart", { bubbles: true }))).toBeTrue();
        expect(
          isExempt(
            headerSwitch(),
            new PointerEvent("pointerdown", { pointerType: "touch", bubbles: true })
          )
        ).toBeTrue();
        for (const key of ["Enter", " ", "Tab"])
          expect(isExempt(headerSwitch(), new KeyboardEvent("keydown", { key, bubbles: true })))
            .withContext(key)
            .toBeTrue();
        expect(
          isExempt(
            headerSwitch(),
            new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true })
          )
        ).toBeFalse();
        expect(isExempt(headerSwitch(), new Event("wheel", { bubbles: true })))
          .withContext("the wheel over the header scrolls the page")
          .toBeFalse();
        toggle();

        expect(fixture.componentInstance.tour.running()).toBeTrue();
        expect(glide.active).toBeTrue();
        expect(isOn()).toBeTrue();
      });

      it("lets the panel scroll during a tour; the wheel elsewhere interrupts it", async () => {
        await openWithScene();
        toggle();
        element.querySelector<HTMLButtonElement>(".tour-start")!.click();
        fixture.detectChanges();

        panel()!.dispatchEvent(new Event("wheel", { bubbles: true }));
        panel()!.dispatchEvent(new Event("touchmove", { bubbles: true }));
        expect(fixture.componentInstance.tour.running()).toBeTrue();
        expect(
          glide.isExempt(
            Object.defineProperty(new Event("wheel", { bubbles: true }), "target", {
              value: panel()!,
            })
          )
        ).toBeTrue();

        document.body.dispatchEvent(new Event("wheel", { bubbles: true }));
        expect(fixture.componentInstance.tour.running()).toBeFalse();
      });

      it("stops the frame meter on destroy", async () => {
        await openWithScene();
        toggle();
        const meter = fixture.componentInstance.meter;
        expect(meter.running).toBeTrue();

        fixture.destroy();

        expect(meter.running).toBeFalse();
      });

      it("starts off again when the gallery is opened again", async () => {
        await openWithScene();
        toggle();
        fixture.destroy();
        element.remove();

        mount();
        await fixture.whenStable();

        expect(isOn()).toBeFalse();
        expect(panel()).toBeNull();
      });
    });
  });

  describe("initial URL at the exit", () => {
    it("jumps to the exit in Room IV without a glide", async () => {
      history.replaceState(null, "", "#correspondence/exit");
      scrollTo.and.callThrough();

      await open();

      expect(fixture.componentInstance.activeIndex()).toBe(10);
      expect(glideTo).not.toHaveBeenCalled();
      expect(element.querySelector(".stop--active")?.getAttribute("data-stop")).toBe("10");
      expect(element.querySelector("app-floor-plan [aria-current]")?.textContent).toContain(
        "Room IV"
      );
      expect(document.title).toBe("The Exit - Felix Hollndonner");
    });
  });
});
