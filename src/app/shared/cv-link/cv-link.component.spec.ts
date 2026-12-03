import { ComponentFixture, TestBed } from "@angular/core/testing";
import { CORRESPONDENCE } from "../../core/content/correspondence.content";
import { CvLinkComponent } from "./cv-link.component";

describe("CvLinkComponent", () => {
  const cvHref = CORRESPONDENCE.cvHref;
  let fixture: ComponentFixture<CvLinkComponent>;
  let element: HTMLElement;

  function render(spelledOut = false): HTMLAnchorElement | null {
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

  it("links to the CV PDF", () => {
    expect(render()?.getAttribute("href")).toMatch(/\.pdf$/);
  });

  describe("compact", () => {
    it("shows CV with a full aria-label that contains the visible text", () => {
      const link = render()!;

      expect(link.textContent).toBe("CV");
      expect(link.getAttribute("aria-label")).toBe("Download my CV (PDF)");
      expect(link.getAttribute("aria-label"))
        .withContext("accessible name contains the visible label, for voice control")
        .toContain(link.textContent!);
    });

    it("downloads the CV in the same tab", () => {
      const link = render()!;

      expect(link.getAttribute("href")).toBe(cvHref);
      expect(link.hasAttribute("download")).toBeTrue();
      expect(link.hasAttribute("target")).toBeFalse();
    });

    it("has a target of at least 24 by 24 px", () => {
      const box = render()!.getBoundingClientRect();

      expect(box.width).toBeGreaterThanOrEqual(24);
      expect(box.height).toBeGreaterThanOrEqual(24);
    });

    it("grows to the height set by --cv-target", () => {
      const link = render()!;
      const before = link.getBoundingClientRect().height;

      element.style.setProperty("--cv-target", "2.75rem");

      expect(link.getBoundingClientRect().height).toBe(44);
      expect(before).toBeLessThan(44);
    });

    it("does not wrap", () => {
      expect(getComputedStyle(render()!).whiteSpace).toBe("nowrap");
    });
  });

  describe("spelled out", () => {
    it("shows the full label and has no aria-label", () => {
      const link = render(true)!;

      expect(link.textContent?.trim()).toBe("Download my CV (PDF)");
      expect(link.hasAttribute("aria-label")).toBeFalse();
    });

    it("downloads the same file", () => {
      const link = render(true)!;

      expect(link.getAttribute("href")).toBe(cvHref);
      expect(link.hasAttribute("download")).toBeTrue();
    });

    it("renders an icon hidden from assistive technology", () => {
      expect(
        render(true)!.querySelector("app-icon-download svg")?.getAttribute("aria-hidden")
      ).toBe("true");
    });

    it("fills the available width and is at least 44 px high", () => {
      const link = render(true)!;
      element.style.width = "300px";
      const box = link.getBoundingClientRect();

      expect(box.width).toBe(300);
      expect(box.height).toBeGreaterThanOrEqual(44);
    });
  });

  for (const spelledOut of [false, true]) {
    it(`renders nothing in the ${spelledOut ? "spelled-out" : "compact"} form without a CV`, () => {
      CORRESPONDENCE.cvHref = null;

      expect(render(spelledOut)).toBeNull();
      expect(element.textContent?.trim()).toBe("");
      expect(element.classList.contains("hidden")).toBeTrue();
    });
  }
});
