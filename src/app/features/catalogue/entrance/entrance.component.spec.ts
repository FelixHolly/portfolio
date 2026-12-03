import { provideLocationMocks } from "@angular/common/testing";
import { ComponentFixture, TestBed } from "@angular/core/testing";
import { By } from "@angular/platform-browser";
import { provideRouter } from "@angular/router";
import { ViewEnvironment } from "../../../core/view-mode/view-environment";
import { ViewModeService } from "../../../core/view-mode/view-mode.service";
import { FakeViewEnvironment } from "../../../core/view-mode/fake-view-environment";
import { SectionLinkDirective } from "../navbar/section-link.directive";
import { EntranceComponent } from "./entrance.component";
import { HERO_SCENE_FACTORY } from "./statue/hero-scene.factory";

describe("EntranceComponent", () => {
  let fixture: ComponentFixture<EntranceComponent>;
  let element: HTMLElement;
  let environment: FakeViewEnvironment;

  beforeEach(() => {
    environment = new FakeViewEnvironment();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideLocationMocks(),
        { provide: ViewEnvironment, useValue: environment },
        // The live scene is covered by the statue's spec; here it never resolves
        { provide: HERO_SCENE_FACTORY, useValue: () => new Promise(() => undefined) },
      ],
    });
    fixture = TestBed.createComponent(EntranceComponent);
  });

  function render(): void {
    fixture.detectChanges();
    element = fixture.nativeElement;
  }

  const actions = () => Array.from(element.querySelectorAll<HTMLAnchorElement>(".actions > a"));
  const door = () => element.querySelector<HTMLButtonElement>(".actions app-gallery-door button");

  describe("heading and statue image", () => {
    beforeEach(render);

    it("renders the name and role before the image loads", () => {
      expect(element.querySelector("h1")?.textContent?.trim()).toBe("Felix Hollndonner");
      expect(element.querySelector(".eyebrow")?.textContent).toContain(
        "Technical Lead, Full Stack"
      );
      expect(element.querySelector(".lion")?.classList.contains("lion--ready")).toBeFalse();
    });

    it("shows the image once it has loaded", () => {
      element.querySelector("img")!.dispatchEvent(new Event("load"));
      fixture.detectChanges();

      expect(element.querySelector(".lion")?.classList.contains("lion--ready")).toBeTrue();
    });

    it("removes the image but keeps the text and actions when it fails", () => {
      element.querySelector("img")!.dispatchEvent(new Event("error"));
      fixture.detectChanges();

      expect(element.querySelector("picture")).toBeNull();
      expect(element.querySelector("img")).toBeNull();
      expect(element.querySelector("h1")?.textContent?.trim()).toBe("Felix Hollndonner");
      expect(actions().length).toBe(2);
    });

    it("has alt text for the statue image", () => {
      expect(element.querySelector("img")?.getAttribute("alt")).toContain("Viennese lion");
    });

    it("matches the markup of the static shell in index.html", () => {
      const name = element.querySelector("h1")!;
      const eyebrow = element.querySelector(".eyebrow")!;

      expect(name.className).toBe(
        "font-display font-medium text-bone text-center leading-none text-5xl sm:text-6xl xl:text-8xl"
      );
      expect(eyebrow.className).toBe("eyebrow eyebrow-entrance");
      expect(name.parentElement).toBe(eyebrow.parentElement);
      expect(name.parentElement?.className).toBe("z-10 flex flex-col items-center gap-4 c-space");
      expect(Array.from(name.parentElement!.children)).toEqual([eyebrow, name]);
      expect(element.querySelector("section#home")?.classList.contains("pt-32")).toBeTrue();
    });
  });

  describe("layout", () => {
    let frame: HTMLIFrameElement | undefined;

    beforeEach(render);
    afterEach(() => {
      frame?.remove();
      frame = undefined;
    });

    const box = (selector: string) => element.querySelector(selector)!.getBoundingClientRect();
    const middle = (rect: DOMRect) => (rect.top + rect.bottom) / 2;
    /** Bounding box of an element's text content, without its padding. */
    function textBox(selector: string): DOMRect {
      const range = element.ownerDocument.createRange();
      range.selectNodeContents(element.querySelector(selector)!);
      return range.getBoundingClientRect();
    }
    /** Statue and plinth boxes, from the image-height fractions where the camera places them. */
    function statueBounds(): { statue: DOMRect; plinth: DOMRect } {
      const picture = box(".frame");
      const centre = picture.left + picture.width / 2;
      return {
        statue: new DOMRect(
          centre - picture.height * 0.11,
          picture.top + picture.height * 0.39,
          picture.height * 0.22,
          picture.height * 0.5
        ),
        plinth: new DOMRect(
          centre - picture.height * 0.262,
          picture.top + picture.height * 0.845,
          picture.height * 0.524,
          picture.height * 0.125
        ),
      };
    }
    const overlaps = (a: DOMRect, b: DOMRect) =>
      a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;

    /** Moves the entrance into a styled iframe of that size so media queries apply to it. */
    async function renderInViewport(width: number, height: number): Promise<void> {
      frame = document.createElement("iframe");
      frame.style.cssText = `width:${width}px;height:${height}px;border:0`;
      document.body.appendChild(frame);
      const frameDocument = frame.contentDocument!;
      frameDocument.open();
      frameDocument.write(
        "<!doctype html><html><head></head><body style='margin:0'></body></html>"
      );
      frameDocument.close();
      const sheets = Array.from(
        document.querySelectorAll<HTMLElement>('style, link[rel="stylesheet"]')
      ).map((sheet) => frameDocument.head.appendChild(sheet.cloneNode(true)));
      await Promise.all(
        sheets
          .filter((sheet) => sheet instanceof HTMLLinkElement)
          .map(
            (link) =>
              new Promise((resolve) =>
                ["load", "error"].forEach((event) => link.addEventListener(event, resolve))
              )
          )
      );
      frameDocument.body.appendChild(element);
    }

    it("places the statue in its own block below the heading", () => {
      const band = box("app-entrance-statue");

      expect(band.height).toBeGreaterThanOrEqual(208);
      expect(box("h1").bottom).toBeLessThanOrEqual(band.top);
    });

    it("keeps the heading and the bottom row clear of the statue and plinth", () => {
      const { statue, plinth } = statueBounds();

      expect(box(".frame").height).toBeGreaterThan(200);
      expect(box("h1").bottom).toBeLessThanOrEqual(statue.top);
      for (const part of [textBox(".stack"), box(".actions a"), box(".plaque-outline")]) {
        expect(overlaps(part, statue)).toBeFalse();
        expect(overlaps(part, plinth)).toBeFalse();
      }
    });

    it("is at least as tall as the viewport", () => {
      expect(box("section#home").height).toBeGreaterThanOrEqual(window.innerHeight);
    });

    it("does not overflow horizontally", () => {
      const section = element.querySelector("section#home")!;

      expect(section.scrollWidth).toBeLessThanOrEqual(section.clientWidth);
    });

    it("orders the heading, statue image, stack line and actions in the DOM", () => {
      const order = Array.from(
        element.querySelectorAll("h1, app-entrance-statue img, .stack, .actions a")
      ).map((node) => node.tagName);

      expect(order).toEqual(["H1", "IMG", "P", "A", "A"]);
    });

    it("stacks the bottom row below the statue on a phone", async () => {
      await renderInViewport(390, 844);
      const { statue } = statueBounds();

      expect(box("h1").bottom).toBeLessThanOrEqual(statue.top);
      expect(box(".foot").top).toBeGreaterThanOrEqual(box("app-entrance-statue").bottom);
      expect(textBox(".stack").bottom).toBeLessThanOrEqual(box(".actions a").top);
      expect(statue.height).toBeGreaterThan(200);
      expect(box("section#home").bottom).toBeLessThanOrEqual(844);
    });

    it("puts the bottom row on one line below the statue at 1024x768", async () => {
      await renderInViewport(1024, 768);

      expect(box(".foot").top).toBeGreaterThanOrEqual(box("app-entrance-statue").bottom);
      expect(textBox(".stack").right).toBeLessThan(box(".actions a").left);
      expect(Math.abs(middle(textBox(".stack")) - middle(box(".actions a")))).toBeLessThan(2);
    });

    it("splits the bottom row around the plinth in a wide, short viewport", async () => {
      await renderInViewport(1280, 720);
      const { statue, plinth } = statueBounds();
      const [stack, works, letter] = [textBox(".stack"), box(".actions a"), box(".plaque-outline")];

      expect(box("h1").bottom).toBeLessThanOrEqual(statue.top);
      expect(box("app-entrance-statue").bottom).toBe(box(".stage").bottom);
      expect(stack.right).toBeLessThanOrEqual(plinth.left);
      expect(works.left).toBeGreaterThanOrEqual(plinth.right);
      expect(Math.abs(middle(stack) - middle(works))).toBeLessThan(2);
      expect(letter.bottom).toBeLessThanOrEqual(box("section#home").bottom);
      for (const part of [stack, works, letter]) expect(overlaps(part, statue)).toBeFalse();
    });
  });

  describe("actions", () => {
    beforeEach(render);

    it("show a filled works link followed by an outlined contact link", () => {
      const [works, letter] = actions();

      expect(actions().length).toBe(2);
      expect(works.textContent?.trim()).toBe("View the works");
      expect(works.getAttribute("href")).toBe("/#works");
      expect(works.classList.contains("plaque")).toBeTrue();
      expect(works.classList.contains("plaque-outline")).toBeFalse();
      expect(letter.textContent?.trim()).toBe("Write to me");
      expect(letter.getAttribute("href")).toBe("/#contact");
      expect(letter.classList.contains("plaque")).toBeTrue();
      expect(letter.classList.contains("plaque-outline")).toBeTrue();
    });

    it("are at least 44px tall", () => {
      for (const action of actions()) {
        expect(action.getBoundingClientRect().height)
          .withContext(action.textContent!.trim())
          .toBeGreaterThanOrEqual(44);
      }
    });

    it("use the section link directive", () => {
      const sectionLinks = fixture.debugElement.queryAll(By.directive(SectionLinkDirective));

      expect(sectionLinks.map((link) => link.nativeElement)).toEqual(actions());
    });

    it("render the stack line and the outlined link without a background", () => {
      const stack = element.querySelector<HTMLElement>(".stack")!;

      expect(stack.textContent?.trim()).toBe("Java · Spring Boot · Angular · TypeScript");
      expect(getComputedStyle(stack).backgroundColor).toBe("rgba(0, 0, 0, 0)");
      expect(getComputedStyle(actions()[1]).backgroundColor).toBe("rgba(0, 0, 0, 0)");
    });
  });

  describe("gallery button", () => {
    it("follows the links as an unfilled button, hidden from lg where the header has one", () => {
      render();

      expect(door()?.textContent?.trim()).toBe("Walk the 3D gallery");
      expect(door()?.classList.contains("plaque")).toBeFalse();
      expect(door()!.closest("app-gallery-door")?.classList.contains("lg:hidden")).toBeTrue();
      expect(
        actions()[1].compareDocumentPosition(door()!) & Node.DOCUMENT_POSITION_FOLLOWING
      ).toBeTruthy();
      expect(element.textContent).not.toContain("Enter the gallery");
    });

    it("switches to the gallery when pressed", () => {
      const switchTo = spyOn(TestBed.inject(ViewModeService), "switchTo").and.resolveTo(true);
      render();

      door()!.click();

      expect(switchTo).toHaveBeenCalledOnceWith("gallery");
    });

    it("is hidden without WebGL and leaves no gap", () => {
      environment.webgl = false;
      render();

      expect(door()).toBeNull();
      expect(actions().length).toBe(2);
      expect(getComputedStyle(element.querySelector(".actions app-gallery-door")!).display).toBe(
        "none"
      );
    });
  });
});
