import { ComponentFixture, TestBed } from "@angular/core/testing";
import { Event, NavigationEnd, provideRouter, Router, Scroll } from "@angular/router";
import { Subject } from "rxjs";
import { PlaceService } from "../../../core/place/place.service";
import { ViewEnvironment } from "../../../core/view-mode/view-environment";
import { EmailService } from "../../../core/email/email.service";
import { FakeViewEnvironment } from "../../../core/view-mode/fake-view-environment";
import { FakeScrollGlide } from "../../../shared/scroll/fake-scroll-glide";
import { ScrollGlide } from "../../../shared/scroll/scroll-glide";
import { CatalogueComponent } from "./catalogue.component";

const SITE_TITLE = "Felix Hollndonner, Technical Lead and Full-Stack Developer";

describe("CatalogueComponent", () => {
  let fixture: ComponentFixture<CatalogueComponent>;
  let place: PlaceService;
  let environment: FakeViewEnvironment;
  let glide: FakeScrollGlide;
  /** Stands in for Router.events; in the app, Scroll events follow NavigationEnd. */
  let routerEvents: Subject<Event>;

  beforeEach(async () => {
    environment = new FakeViewEnvironment();
    glide = new FakeScrollGlide();
    routerEvents = new Subject();
    // A real observer would change the place while the specs set it
    spyOn(window, "IntersectionObserver").and.returnValue(
      jasmine.createSpyObj<IntersectionObserver>("IntersectionObserver", [
        "observe",
        "unobserve",
        "disconnect",
      ])
    );
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: ViewEnvironment, useValue: environment },
        { provide: ScrollGlide, useValue: glide },
        {
          provide: EmailService,
          useValue: jasmine.createSpyObj<EmailService>("EmailService", ["sendContactEmail"]),
        },
      ],
    });
    spyOnProperty(TestBed.inject(Router), "events").and.returnValue(routerEvents);
    place = TestBed.inject(PlaceService);
    fixture = TestBed.createComponent(CatalogueComponent);
    fixture.detectChanges();
    await fixture.whenStable();
  });

  afterEach(() => fixture.destroy());

  describe("document title", () => {
    it("uses the site title at the entrance", () => {
      expect(document.title).toBe(SITE_TITLE);
    });

    const rooms: [string, string][] = [
      ["developer", "The Developer - Felix Hollndonner"],
      ["works", "The Works - Felix Hollndonner"],
      ["visitors-book", "Visitors' Book - Felix Hollndonner"],
      ["correspondence", "Correspondence - Felix Hollndonner"],
    ];

    for (const [current, title] of rooms) {
      it(`uses the room title when the place is "${current}"`, () => {
        place.current.set(current);
        fixture.detectChanges();

        expect(document.title).toBe(title);
      });
    }

    it("uses the work title for a work place set by the gallery", () => {
      place.current.set("works/kuechenschelle");
      fixture.detectChanges();

      expect(document.title).toBe("Küchenschelle - Felix Hollndonner");
    });

    it("restores the site title when the user scrolls back to the entrance", () => {
      place.current.set("works");
      fixture.detectChanges();
      place.current.set("entrance");
      fixture.detectChanges();

      expect(document.title).toBe(SITE_TITLE);
    });

    it("restores the site title on destroy", () => {
      place.current.set("correspondence");
      fixture.detectChanges();
      expect(document.title).toBe("Correspondence - Felix Hollndonner");

      fixture.destroy();

      expect(document.title).toBe(SITE_TITLE);
    });
  });

  describe("anchor navigation", () => {
    let glideTo: jasmine.Spy<FakeScrollGlide["to"]>;
    let scrollTo: jasmine.Spy;

    beforeEach(() => {
      glideTo = spyOn(glide, "to").and.callThrough();
      scrollTo = spyOn(window, "scrollTo");
    });

    /** Emits a Scroll event as the router does; `position` is set only for Back and Forward. */
    function emitScroll(
      anchor: string | null,
      position: [number, number] | null = null,
      scroll?: "manual"
    ): void {
      routerEvents.next(new Scroll(new NavigationEnd(1, "/", "/"), position, anchor, scroll));
    }

    const anchorElement = (id: string) => document.getElementById(id)!;
    const topOf = (id: string) => anchorElement(id).getBoundingClientRect().top + window.scrollY;
    const marginOf = (id: string) =>
      parseFloat(getComputedStyle(anchorElement(id)).scrollMarginTop);

    for (const id of ["home", "about", "projects", "works", "visitors-book", "contact"]) {
      it(`glides to "${id}", offset by its 5.5rem scroll margin`, () => {
        emitScroll(id);

        expect(marginOf(id)).toBe(88);
        expect(glideTo).toHaveBeenCalledTimes(1);
        expect(glide.target).toBeCloseTo(topOf(id) - 88, 3);
        expect(scrollTo).withContext("a glide, not a jump").not.toHaveBeenCalled();
      });
    }

    it("uses the larger scroll margin of a work article", () => {
      emitScroll("works-kuechenschelle");

      expect(marginOf("works-kuechenschelle")).toBe(96);
      expect(glide.target).toBeCloseTo(topOf("works-kuechenschelle") - 96, 3);
    });

    it("follows the target when content above it grows", () => {
      emitScroll("contact");
      const before = glide.target!;

      const late = document.createElement("div");
      late.style.height = "240px";
      anchorElement("about").before(late);

      expect(glide.target).toBeCloseTo(before + 240, 3);
      late.remove();
    });

    it("scrolls instantly with prefers-reduced-motion", () => {
      environment.reducedMotion = true;

      emitScroll("contact");

      expect(glideTo).not.toHaveBeenCalled();
      expect(scrollTo).toHaveBeenCalledTimes(1);
      expect(scrollTo.calls.mostRecent().args[0].behavior).toBe("instant");
      expect(scrollTo.calls.mostRecent().args[0].top).toBeCloseTo(topOf("contact") - 88, 3);
    });

    it("leaves scroll restoration on Back and Forward to the browser", () => {
      emitScroll("contact", [0, 400]);

      expect(glideTo).not.toHaveBeenCalled();
      expect(scrollTo).not.toHaveBeenCalled();
    });

    it("cancels a running glide on popstate", () => {
      emitScroll("contact");

      window.dispatchEvent(new PopStateEvent("popstate"));

      expect(glide.active).toBeFalse();
    });

    it("does not scroll without a known anchor, with manual scrolling or on NavigationEnd", () => {
      emitScroll(null);
      emitScroll("attic");
      emitScroll("contact", null, "manual");
      routerEvents.next(new NavigationEnd(2, "/#contact", "/#contact"));

      expect(glideTo).not.toHaveBeenCalled();
      expect(scrollTo).not.toHaveBeenCalled();
    });

    it("keeps a running glide for a repeated link and restarts after an interruption", async () => {
      emitScroll("contact");
      emitScroll("contact");
      expect(glideTo).toHaveBeenCalledTimes(1);

      await glide.interrupt();
      emitScroll("contact");

      expect(glideTo).toHaveBeenCalledTimes(2);
    });

    it("replaces a running glide when a different link is followed", () => {
      emitScroll("contact");
      const contact = glide.target!;

      emitScroll("about");

      expect(glideTo).toHaveBeenCalledTimes(2);
      expect(glide.target).toBeLessThan(contact);
    });

    it("cancels a running glide on destroy", () => {
      emitScroll("contact");
      expect(glide.active).toBeTrue();

      fixture.destroy();

      expect(glide.active).toBeFalse();
    });
  });
});
