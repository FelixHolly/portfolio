import { ComponentFixture, TestBed } from "@angular/core/testing";
import { CORRESPONDENCE } from "../../core/content/correspondence.content";
import { CvLinkComponent } from "./cv-link.component";

describe("CvLinkComponent", () => {
  const cvHref = CORRESPONDENCE.cvHref;
  let fixture: ComponentFixture<CvLinkComponent>;
  let element: HTMLElement;

  function mount(spelledOut = false): HTMLAnchorElement | null {
    fixture = TestBed.createComponent(CvLinkComponent);
    element = fixture.nativeElement;
    fixture.componentRef.setInput("spelledOut", spelledOut);
    document.body.append(element);
    fixture.detectChanges();
    return element.querySelector("a");
  }

  afterEach(() => {
    CORRESPONDENCE.cvHref = cvHref;
    element.remove();
  });

  it("has a CV to hand out: the public PDF the letter also offers", () => {
    expect(mount()?.getAttribute("href")).toMatch(/\.pdf$/);
  });

  describe("in a header", () => {
    it("is two letters that name the whole of what they do to a screen reader", () => {
      const link = mount()!;

      expect(link.textContent).toBe("CV");
      expect(link.getAttribute("aria-label")).toBe("Download my CV (PDF)");
      expect(link.getAttribute("aria-label"))
        .withContext("the name holds what is shown, for voice control")
        .toContain(link.textContent!);
    });

    it("is a real link that downloads the CV, as the one under the letter does", () => {
      const link = mount()!;

      expect(link.getAttribute("href")).toBe(cvHref);
      expect(link.hasAttribute("download")).toBeTrue();
      expect(link.hasAttribute("target")).toBeFalse();
    });

    it("gives its two letters a target of at least 24 by 24 pixels", () => {
      const box = mount()!.getBoundingClientRect();

      expect(box.width).toBeGreaterThanOrEqual(24);
      expect(box.height).toBeGreaterThanOrEqual(24);
    });

    it("grows to the target a taller header asks for", () => {
      const link = mount()!;
      const before = link.getBoundingClientRect().height;

      element.style.setProperty("--cv-target", "2.75rem");

      expect(link.getBoundingClientRect().height).toBe(44);
      expect(before).toBeLessThan(44);
    });

    it("keeps to one line, so it cannot make a header taller", () => {
      expect(getComputedStyle(mount()!).whiteSpace).toBe("nowrap");
    });
  });

  describe("spelled out, as a row of a menu", () => {
    it("says what it does in its own text and needs no other name", () => {
      const link = mount(true)!;

      expect(link.textContent?.trim()).toBe("Download my CV (PDF)");
      expect(link.hasAttribute("aria-label")).toBeFalse();
    });

    it("downloads the same file", () => {
      const link = mount(true)!;

      expect(link.getAttribute("href")).toBe(cvHref);
      expect(link.hasAttribute("download")).toBeTrue();
    });

    it("draws its arrow as an icon hidden from assistive technology", () => {
      expect(mount(true)!.querySelector("app-icon-download svg")?.getAttribute("aria-hidden")).toBe(
        "true"
      );
    });

    it("is a row a finger can find: as wide as it is given and at least 44 pixels high", () => {
      const link = mount(true)!;
      element.style.width = "300px";
      const box = link.getBoundingClientRect();

      expect(box.width).toBe(300);
      expect(box.height).toBeGreaterThanOrEqual(44);
    });
  });

  for (const spelledOut of [false, true]) {
    it(`renders nothing and takes no room ${spelledOut ? "in a menu" : "in a header"} while there is no CV`, () => {
      CORRESPONDENCE.cvHref = null;

      expect(mount(spelledOut)).toBeNull();
      expect(element.textContent?.trim()).toBe("");
      expect(element.classList.contains("hidden")).toBeTrue();
    });
  }
});
