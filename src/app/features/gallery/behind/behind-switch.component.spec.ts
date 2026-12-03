import { ComponentFixture, TestBed } from "@angular/core/testing";
import { BehindSwitchComponent } from "./behind-switch.component";

describe("BehindSwitchComponent", () => {
  let fixture: ComponentFixture<BehindSwitchComponent>;
  let element: HTMLElement;

  const button = () => element.querySelector("button")!;

  function show(pressed: boolean, compact = false): void {
    fixture.componentRef.setInput("pressed", pressed);
    fixture.componentRef.setInput("compact", compact);
    fixture.detectChanges();
  }

  beforeEach(() => {
    fixture = TestBed.createComponent(BehindSwitchComponent);
    element = fixture.nativeElement;
    document.body.append(element);
  });

  afterEach(() => element.remove());

  it("is a button named by its visible text", () => {
    show(false);

    expect(button().type).toBe("button");
    expect(button().textContent?.trim()).toBe("Behind the wall");
    expect(button().hasAttribute("aria-label")).toBeFalse();
  });

  it("reflects the pressed state in aria-pressed and its class", () => {
    show(false);
    expect(button().getAttribute("aria-pressed")).toBe("false");
    expect(button().classList.contains("behind-on")).toBeFalse();

    show(true);

    expect(button().getAttribute("aria-pressed")).toBe("true");
    expect(button().classList.contains("behind-on")).toBeTrue();
  });

  it("emits toggled on click without changing its own state", () => {
    show(false);
    const toggled = jasmine.createSpy("toggled");
    fixture.componentInstance.toggled.subscribe(toggled);

    button().click();

    expect(toggled).toHaveBeenCalledTimes(1);
    expect(button().getAttribute("aria-pressed")).toBe("false");
  });

  it("renders an aria-hidden SVG icon", () => {
    show(false);

    expect(button().querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
  });

  it("keeps its text as the name and adds a title tooltip when compact", () => {
    show(false, true);

    expect(button().classList.contains("compact")).toBeTrue();
    expect(button().textContent?.trim()).toBe("Behind the wall");
    expect(button().getAttribute("title")).toBe("Behind the wall");
  });

  it("has no title when not compact", () => {
    show(false);

    expect(button().classList.contains("compact")).toBeFalse();
    expect(button().hasAttribute("title")).toBeFalse();
  });

  it("has a target of at least 24 pixels in both variants", () => {
    for (const compact of [false, true]) {
      show(false, compact);
      const box = button().getBoundingClientRect();

      expect(box.width).withContext(`compact ${compact}`).toBeGreaterThanOrEqual(24);
      expect(box.height).withContext(`compact ${compact}`).toBeGreaterThanOrEqual(24);
    }
  });
});
