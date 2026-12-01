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

  it("is a real button named in words", () => {
    show(false);

    expect(button().type).toBe("button");
    expect(button().textContent?.trim()).toBe("Behind the wall");
    expect(button().hasAttribute("aria-label")).toBeFalse();
  });

  it("says whether it is on", () => {
    show(false);
    expect(button().getAttribute("aria-pressed")).toBe("false");
    expect(button().classList.contains("behind-on")).toBeFalse();

    show(true);

    expect(button().getAttribute("aria-pressed")).toBe("true");
    expect(button().classList.contains("behind-on")).toBeTrue();
  });

  it("names the key that does the same", () => {
    show(false);

    expect(button().getAttribute("aria-keyshortcuts")).toBe("B");
  });

  it("asks to be switched when pressed, and switches nothing by itself", () => {
    show(false);
    const toggled = jasmine.createSpy("toggled");
    fixture.componentInstance.toggled.subscribe(toggled);

    button().click();

    expect(toggled).toHaveBeenCalledTimes(1);
    expect(button().getAttribute("aria-pressed")).toBe("false");
  });

  it("draws its icon as SVG, kept from assistive technology", () => {
    show(false);

    expect(button().querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
  });

  it("keeps its words as its name where it is cut down to the icon, and says them to a mouse resting on it", () => {
    show(false, true);

    expect(button().classList.contains("compact")).toBeTrue();
    expect(button().textContent?.trim()).toBe("Behind the wall");
    expect(button().getAttribute("title")).toBe("Behind the wall (B)");
  });

  it("needs no tooltip where its words show", () => {
    show(false);

    expect(button().classList.contains("compact")).toBeFalse();
    expect(button().hasAttribute("title")).toBeFalse();
  });

  it("is a target of at least 24 pixels either way", () => {
    for (const compact of [false, true]) {
      show(false, compact);
      const box = button().getBoundingClientRect();

      expect(box.width).withContext(`compact ${compact}`).toBeGreaterThanOrEqual(24);
      expect(box.height).withContext(`compact ${compact}`).toBeGreaterThanOrEqual(24);
    }
  });
});
