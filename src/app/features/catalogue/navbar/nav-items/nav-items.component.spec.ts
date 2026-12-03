import { provideLocationMocks } from "@angular/common/testing";
import { ComponentFixture, TestBed } from "@angular/core/testing";
import { By } from "@angular/platform-browser";
import { provideRouter } from "@angular/router";
import { PlaceService } from "../../../../core/place/place.service";
import { SectionLinkDirective } from "../section-link.directive";
import { NavItemsComponent } from "./nav-items.component";

describe("NavItemsComponent", () => {
  let fixture: ComponentFixture<NavItemsComponent>;
  let element: HTMLElement;
  let place: PlaceService;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideLocationMocks()] });
    place = TestBed.inject(PlaceService);
    fixture = TestBed.createComponent(NavItemsComponent);
    fixture.detectChanges();
    element = fixture.nativeElement;
  });

  const links = () => Array.from(element.querySelectorAll("a"));
  /** The link's own text, without the note on the current row. */
  const label = (link: HTMLAnchorElement) => link.childNodes[0].textContent?.trim();
  const current = () =>
    Array.from(element.querySelectorAll<HTMLAnchorElement>("[aria-current='location']"));

  describe("in the header", () => {
    it("lists the four sections in order, on their existing anchors", () => {
      expect(links().map(label)).toEqual(["About", "Work", "References", "Contact"]);
      expect(links().map((link) => link.getAttribute("href"))).toEqual([
        "/#about",
        "/#projects",
        "/#visitors-book",
        "/#contact",
      ]);
    });

    it("omits the Home link", () => {
      expect(element.querySelector('a[href="/#home"]')).toBeNull();
    });

    it("marks no link as current at the entrance", () => {
      expect(current()).toEqual([]);
    });

    for (const [where, href] of [
      ["developer", "/#about"],
      ["works", "/#projects"],
      ["works/kuechenschelle", "/#projects"],
      ["visitors-book", "/#visitors-book"],
      ["correspondence", "/#contact"],
    ]) {
      it(`marks only the section of "${where}" as current`, () => {
        place.current.set(where);
        fixture.detectChanges();

        expect(current().map((link) => link.getAttribute("href"))).toEqual([href]);
        expect(current()[0].classList.contains("nav-active")).toBeTrue();
      });
    }

    it("shows no text note beside the current link", () => {
      place.current.set("works");
      fixture.detectChanges();

      expect(element.querySelector(".nav-here")).toBeNull();
      expect(element.querySelector("ul")?.classList.contains("nav-ul--sheet")).toBeFalse();
    });
  });

  describe("in the mobile menu", () => {
    beforeEach(() => {
      fixture.componentRef.setInput("sheet", true);
      fixture.detectChanges();
    });

    it("lists Home first, then the four sections", () => {
      expect(links().map(label)).toEqual(["Home", "About", "Work", "References", "Contact"]);
      expect(links()[0].getAttribute("href")).toBe("/#home");
    });

    it("renders rows at least 48px tall", () => {
      expect(element.querySelector("ul")?.classList.contains("nav-ul--sheet")).toBeTrue();
      for (const link of links()) {
        expect(link.getBoundingClientRect().height)
          .withContext(label(link)!)
          .toBeGreaterThanOrEqual(48);
      }
    });

    it("marks Home as current at the entrance", () => {
      expect(current().map(label)).toEqual(["Home"]);
    });

    for (const [where, name] of [
      ["developer", "About"],
      ["works/reloo", "Work"],
      ["visitors-book", "References"],
      ["correspondence", "Contact"],
    ]) {
      it(`shows an aria-hidden "You are here" beside ${name} at "${where}"`, () => {
        place.current.set(where);
        fixture.detectChanges();

        const notes = Array.from(element.querySelectorAll(".nav-here"));
        expect(current().map(label)).toEqual([name]);
        expect(notes.length).toBe(1);
        expect(notes[0].textContent).toBe("You are here");
        expect(notes[0].getAttribute("aria-hidden")).toBe("true");
        expect(notes[0].closest("a")).toBe(current()[0]);
      });
    }
  });

  it("uses none of the gallery room names", () => {
    fixture.componentRef.setInput("sheet", true);
    fixture.detectChanges();

    expect(element.textContent).not.toMatch(/Entrance|Developer|Works|Visitors|Correspondence/);
  });

  it("applies the section link directive to every link", () => {
    const sectionLinks = fixture.debugElement.queryAll(By.directive(SectionLinkDirective));

    expect(sectionLinks.length).toBe(links().length);
  });

  it("emits linkClick when a link is clicked", () => {
    let clicks = 0;
    fixture.componentInstance.linkClick.subscribe(() => clicks++);

    links()[0].click();

    expect(clicks).toBe(1);
  });
});
