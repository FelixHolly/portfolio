import { ComponentFixture, TestBed } from "@angular/core/testing";
import { TourControlComponent } from "./tour-control.component";

describe("TourControlComponent", () => {
  let fixture: ComponentFixture<TourControlComponent>;
  let element: HTMLElement;

  const buttons = () => Array.from(element.querySelectorAll("button"));
  const named = (name: string) =>
    buttons().find((button) => button.getAttribute("aria-label") === name);

  function show(paused: boolean, currentStop: number, total = 10): void {
    fixture.componentRef.setInput("paused", paused);
    fixture.componentRef.setInput("currentStop", currentStop);
    fixture.componentRef.setInput("total", total);
    fixture.detectChanges();
  }

  beforeEach(() => {
    fixture = TestBed.createComponent(TourControlComponent);
    element = fixture.nativeElement;
    document.body.append(element);
    show(false, 3);
  });

  afterEach(() => element.remove());

  it("shows the tour name and the current stop count", () => {
    expect(element.querySelector(".tour-name")?.textContent).toBe("Guided tour");
    expect(element.querySelector(".tour-count")?.textContent).toBe("Stop 3 of 10");
  });

  it("hides the word 'Stop' visually but keeps it for screen readers", () => {
    const count = element.querySelector(".tour-count")!;

    expect(count.querySelector(".sr-only")?.textContent).toBe("Stop ");
    expect(
      Array.from(count.childNodes)
        .filter((node) => node.nodeType === Node.TEXT_NODE)
        .map((node) => node.textContent)
        .join("")
    ).toBe("3 of 10");
  });

  it("updates the count when the stop changes", () => {
    show(false, 7);

    expect(element.querySelector(".tour-count")?.textContent).toBe("Stop 7 of 10");
  });

  it("groups both buttons under the label 'Guided tour'", () => {
    const group = element.querySelector('[role="group"]')!;

    expect(group.getAttribute("aria-label")).toBe("Guided tour");
    expect(buttons().every((button) => group.contains(button))).toBeTrue();
    expect(buttons().map((button) => button.getAttribute("aria-label"))).toEqual([
      "Pause the tour",
      "Stop the tour",
    ]);
    expect(buttons().every((button) => button.type === "button")).toBeTrue();
  });

  it("has no live region of its own", () => {
    expect(element.querySelector("[aria-live], [role='status'], [role='alert']")).toBeNull();
  });

  it("offers resume and shows 'Tour paused' while paused", () => {
    show(true, 3);

    expect(buttons().map((button) => button.getAttribute("aria-label"))).toEqual([
      "Resume the tour",
      "Stop the tour",
    ]);
    expect(element.querySelector(".tour-name")?.textContent).toBe("Tour paused");
  });

  it("uses aria-hidden SVG icons, different for pause and resume", () => {
    const running = named("Pause the tour")!.querySelector("path")!.getAttribute("d");
    expect(
      buttons().every(
        (button) =>
          button.querySelector("svg[aria-hidden='true']") && button.textContent?.trim() === ""
      )
    ).toBeTrue();

    show(true, 3);

    expect(named("Resume the tour")!.querySelector("path")!.getAttribute("d")).not.toBe(running);
  });

  it("emits toggled and stopped from the matching buttons only", () => {
    const toggled = jasmine.createSpy("toggled");
    const stopped = jasmine.createSpy("stopped");
    fixture.componentInstance.toggled.subscribe(toggled);
    fixture.componentInstance.stopped.subscribe(stopped);

    named("Pause the tour")!.click();
    expect(toggled).toHaveBeenCalledTimes(1);
    expect(stopped).not.toHaveBeenCalled();

    named("Stop the tour")!.click();
    expect(stopped).toHaveBeenCalledTimes(1);
    expect(toggled).toHaveBeenCalledTimes(1);
  });

  it("keeps both buttons enabled and in the tab order", () => {
    expect(buttons().every((button) => button.tabIndex === 0 && !button.disabled)).toBeTrue();
  });

  it("focuses the pause button without scrolling", () => {
    const focus = spyOn(named("Pause the tour")!, "focus").and.callThrough();

    fixture.componentInstance.focus();

    expect(document.activeElement).toBe(named("Pause the tour")!);
    expect(focus).toHaveBeenCalledOnceWith({ preventScroll: true });
  });

  it("gives both buttons a target of at least 24 by 24 pixels", () => {
    for (const button of buttons()) {
      const box = button.getBoundingClientRect();
      expect(box.width).withContext(button.getAttribute("aria-label")!).toBeGreaterThanOrEqual(24);
      expect(box.height).withContext(button.getAttribute("aria-label")!).toBeGreaterThanOrEqual(24);
    }
  });

  it("is fixed to the viewport", () => {
    expect(getComputedStyle(element).position).toBe("fixed");
  });

  it("moves up by at least 80px when raised", () => {
    const low = element.getBoundingClientRect().bottom;

    fixture.componentRef.setInput("raised", true);
    fixture.detectChanges();

    expect(element.classList.contains("raised")).toBeTrue();
    expect(low - element.getBoundingClientRect().bottom).toBeGreaterThanOrEqual(80);

    fixture.componentRef.setInput("raised", false);
    fixture.detectChanges();
    expect(element.getBoundingClientRect().bottom).toBe(low);
  });

  it("shows tour progress as an aria-hidden line scaled to currentStop / total", () => {
    const line = element.querySelector<HTMLElement>(".tour-line")!;

    expect(line.getAttribute("aria-hidden")).toBe("true");
    expect(line.style.transform).toBe("scaleX(0.3)");

    show(false, 10);
    expect(line.style.transform).toBe("scaleX(1)");

    show(false, 0);
    expect(line.style.transform).toBe("scaleX(0)");
  });

  it("clamps the progress line to 1 and shows 0 for a total of 0", () => {
    const line = element.querySelector<HTMLElement>(".tour-line")!;

    show(false, 12);
    expect(line.style.transform).toBe("scaleX(1)");

    show(false, 0, 0);
    expect(line.style.transform).toBe("scaleX(0)");
  });
});
