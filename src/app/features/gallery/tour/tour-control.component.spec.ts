import { ComponentFixture, TestBed } from "@angular/core/testing";
import { TourControlComponent } from "./tour-control.component";

describe("TourControlComponent", () => {
  let fixture: ComponentFixture<TourControlComponent>;
  let element: HTMLElement;

  const buttons = () => Array.from(element.querySelectorAll("button"));
  const named = (name: string) => buttons().find((button) => button.getAttribute("aria-label") === name);

  function show(paused: boolean, at: number, total = 10): void {
    fixture.componentRef.setInput("paused", paused);
    fixture.componentRef.setInput("at", at);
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

  it("says that a guided tour is running and where it has got to", () => {
    expect(element.querySelector(".tour-name")?.textContent).toBe("Guided tour");
    expect(element.querySelector(".tour-count")?.textContent).toBe("Stop 3 of 10");
  });

  it("shows the count without the word a sighted visitor does not need, and keeps the word for a screen reader", () => {
    const count = element.querySelector(".tour-count")!;

    expect(count.querySelector(".sr-only")?.textContent).toBe("Stop ");
    expect(Array.from(count.childNodes).filter((node) => node.nodeType === Node.TEXT_NODE).map((node) => node.textContent).join("")).toBe("3 of 10");
  });

  it("follows the tour from stop to stop", () => {
    show(false, 7);

    expect(element.querySelector(".tour-count")?.textContent).toBe("Stop 7 of 10");
  });

  it("is one named group of two buttons, so a screen reader hears what the buttons belong to", () => {
    const group = element.querySelector('[role="group"]')!;

    expect(group.getAttribute("aria-label")).toBe("Guided tour");
    expect(buttons().every((button) => group.contains(button))).toBeTrue();
    expect(buttons().map((button) => button.getAttribute("aria-label"))).toEqual(["Pause the tour", "Stop the tour"]);
    expect(buttons().every((button) => button.type === "button")).toBeTrue();
  });

  it("announces nothing by itself: the page already reads out every stop the tour reaches", () => {
    expect(element.querySelector("[aria-live], [role='status'], [role='alert']")).toBeNull();
  });

  it("offers to resume instead once it is paused, and says that it is", () => {
    show(true, 3);

    expect(buttons().map((button) => button.getAttribute("aria-label"))).toEqual(["Resume the tour", "Stop the tour"]);
    expect(element.querySelector(".tour-name")?.textContent).toBe("Tour paused");
  });

  it("draws its signs as icons hidden from assistive technology, a different one for pause and for resume", () => {
    const running = named("Pause the tour")!.querySelector("path")!.getAttribute("d");
    expect(buttons().every((button) => button.querySelector("svg[aria-hidden='true']") && button.textContent?.trim() === "")).toBeTrue();

    show(true, 3);

    expect(named("Resume the tour")!.querySelector("path")!.getAttribute("d")).not.toBe(running);
  });

  it("tells the page when the visitor toggles it and when they stop it, and nothing more", () => {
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

  it("can be worked from the keyboard: both buttons take the focus in reading order", () => {
    expect(buttons().every((button) => button.tabIndex === 0 && !button.disabled)).toBeTrue();
  });

  it("takes the focus on its first button when asked, without scrolling the page under the tour", () => {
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

  it("stays on screen while the page scrolls under it", () => {
    expect(getComputedStyle(element).position).toBe("fixed");
  });

  it("stands higher when the page asks it to, clear of whatever the page then shows along its foot", () => {
    const low = element.getBoundingClientRect().bottom;

    fixture.componentRef.setInput("raised", true);
    fixture.detectChanges();

    expect(element.classList.contains("raised")).toBeTrue();
    expect(low - element.getBoundingClientRect().bottom).toBeGreaterThanOrEqual(80);

    fixture.componentRef.setInput("raised", false);
    fixture.detectChanges();
    expect(element.getBoundingClientRect().bottom).toBe(low);
  });

  it("draws how far the tour has come as a line along its foot, hidden from assistive technology", () => {
    const line = element.querySelector<HTMLElement>(".tour-line")!;

    expect(line.getAttribute("aria-hidden")).toBe("true");
    expect(line.style.transform).toBe("scaleX(0.3)");

    show(false, 10);
    expect(line.style.transform).toBe("scaleX(1)");

    show(false, 0);
    expect(line.style.transform).toBe("scaleX(0)");
  });

  it("never draws the line past its end, nor divides by a tour of no stops", () => {
    const line = element.querySelector<HTMLElement>(".tour-line")!;

    show(false, 12);
    expect(line.style.transform).toBe("scaleX(1)");

    show(false, 0, 0);
    expect(line.style.transform).toBe("scaleX(0)");
  });
});
