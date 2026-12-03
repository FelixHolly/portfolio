import { ComponentFixture, TestBed } from "@angular/core/testing";
import { ROOMS } from "../../../core/place/places";
import { SceneReading } from "../scene/gallery-view";
import { BehindPanelComponent } from "./behind-panel.component";
import { Readout } from "./frame-meter";
import { notesFor } from "./technique-notes";

const READING: SceneReading = {
  interval: 16.7,
  calls: 182,
  triangles: 12214,
  isWireframeShown: true,
  textures: 19,
  programs: 45,
  tier: 2,
  tiers: 6,
  width: 2576,
  height: 1308,
  pixelRatio: 1.5,
};

describe("BehindPanelComponent", () => {
  let fixture: ComponentFixture<BehindPanelComponent>;
  let element: HTMLElement;

  const text = (selector: string) =>
    element.querySelector(selector)?.textContent?.replace(/\s+/g, " ").trim();
  const rows = () =>
    Object.fromEntries(
      Array.from(element.querySelectorAll("dl > div")).map((row) => [
        row.querySelector("dt")?.textContent?.trim(),
        row.querySelector("dd")?.textContent?.replace(/\s+/g, " ").trim(),
      ])
    );
  const expandButton = () => element.querySelector<HTMLButtonElement>("button[aria-expanded]")!;
  const closeButton = () =>
    element.querySelector<HTMLButtonElement>('button[aria-label^="Close"]')!;

  /** `isWide` is the result of the stubbed wide-viewport media query. */
  function render(
    readout: Readout | null,
    room: (typeof ROOMS)[number] = ROOMS[2],
    isWide = true
  ): void {
    spyOn(window, "matchMedia").and.returnValue({ matches: isWide } as MediaQueryList);
    fixture = TestBed.createComponent(BehindPanelComponent);
    element = fixture.nativeElement;
    document.body.append(element);
    fixture.componentRef.setInput("readout", readout);
    fixture.componentRef.setInput("room", room);
    fixture.detectChanges();
  }

  function setReadout(readout: Readout | null): void {
    fixture.componentRef.setInput("readout", readout);
    fixture.detectChanges();
  }

  afterEach(() => element?.remove());

  describe("content", () => {
    it("is a labelled aside with an h2 heading", () => {
      render(null);

      expect(element.querySelector("aside")?.getAttribute("aria-label")).toBe(
        "Behind the wall: how this gallery is drawn"
      );
      expect(text("h2")).toBe("Behind the wall");
    });

    it("shows a waiting message and no statistics before the first frame", () => {
      render(null);

      expect(text(".pulse")).toBe("Waiting for a frame");
      expect(element.querySelector("dl")).toBeNull();
    });

    it("reports 0 frames and an idle message for an idle scene", () => {
      render({ reading: READING, frames: 0 });

      expect(text(".pulse")).toBe("0 frames a second");
      expect(text(".pace")).toBe("At rest. The scene only draws when something moves.");
    });

    it("shows the frame rate and the average frame interval", () => {
      render({ reading: READING, frames: 60, averageIntervalMs: 16.6666 });

      expect(text(".pulse")).toBe("60 frames a second");
      expect(text(".pace")).toBe("16.7 ms from frame to frame.");
    });

    it("uses the singular for one frame", () => {
      render({ reading: READING, frames: 1 });

      expect(text(".pulse")).toBe("1 frame a second");
    });

    it("lists the renderer statistics and the canvas size", () => {
      render({ reading: READING, frames: 0 });

      expect(rows()).toEqual({
        "Draw calls": "182",
        Triangles: "12,214",
        Textures: "19",
        "Shader programs": "45",
        Quality: "tier 2 of 6",
        Canvas: "2576 by 1308 px at 1.5x",
      });
    });

    it("updates when the readout changes", () => {
      render({ reading: READING, frames: 0 });

      setReadout({
        reading: { ...READING, calls: 76, triangles: 8148 },
        frames: 31,
        averageIntervalMs: 33.31,
      });

      expect(rows()["Draw calls"]).toBe("76");
      expect(rows()["Triangles"]).toBe("8,148");
      expect(text(".pace")).toBe("33.3 ms from frame to frame.");
    });

    it("explains the missing wireframe only when it is not drawn", () => {
      render({ reading: READING, frames: 0 });
      expect(element.querySelector(".spared")).toBeNull();

      setReadout({ reading: { ...READING, isWireframeShown: false }, frames: 0 });

      expect(text(".spared")).toBe(
        "The wires are left out here. This device has already given up quality to keep its pace, and they would cost it more."
      );
    });

    it("shows the current room's notes under its name", () => {
      render(null, ROOMS[3]);

      expect(text("h3")).toBe("Room III, Visitors' Book");
      expect(
        Array.from(element.querySelectorAll(".notes li")).map((note) => note.textContent)
      ).toEqual([...notesFor("visitors-book")]);
    });

    it("names the entrance without a numeral and updates the notes with the room", () => {
      render(null, ROOMS[0]);
      expect(text("h3")).toBe("Entrance");

      fixture.componentRef.setInput("room", ROOMS[4]);
      fixture.detectChanges();

      expect(text("h3")).toBe("Room IV, Correspondence");
      expect(element.querySelector(".notes li")?.textContent).toBe(notesFor("correspondence")[0]);
    });
  });

  describe("accessibility", () => {
    it("has no live region, so per-frame numbers are never announced", () => {
      render({ reading: READING, frames: 60, averageIntervalMs: 16.7 });

      expect(
        element.querySelector(
          "[aria-live], [role=status], [role=alert], [role=log], [role=timer], output"
        )
      ).toBeNull();
      expect(element.closest("[aria-live]")).toBeNull();
      expect(element.querySelector("[aria-hidden=true]:not(svg)")).toBeNull();
    });

    it("pairs each value with its name in a description list", () => {
      render({ reading: READING, frames: 0 });

      for (const row of Array.from(element.querySelectorAll("dl > div"))) {
        expect(row.querySelectorAll("dt").length).toBe(1);
        expect(row.querySelectorAll("dd").length).toBe(1);
      }
    });

    it("uses aria-hidden SVG icons and names both buttons in text", () => {
      render(null);

      expect(element.querySelectorAll("button svg[aria-hidden=true]").length).toBe(2);
      expect(expandButton().textContent?.trim()).toBe("Numbers and notes");
      expect(closeButton().getAttribute("aria-label")).toBe(
        "Close, and show the gallery as it was"
      );
    });
  });

  describe("expanding and collapsing", () => {
    it("starts expanded on wide viewports", () => {
      render({ reading: READING, frames: 0 }, ROOMS[2], true);

      expect(expandButton().getAttribute("aria-expanded")).toBe("true");
      expect(element.querySelector("dl")).not.toBeNull();
    });

    it("starts collapsed on narrow viewports and still shows the frame rate", () => {
      render({ reading: READING, frames: 0 }, ROOMS[2], false);

      expect(expandButton().getAttribute("aria-expanded")).toBe("false");
      expect(element.querySelector("dl")).toBeNull();
      expect(element.querySelector(".notes")).toBeNull();
      expect(text(".pulse")).toBe("0 frames a second");
    });

    it("toggles from its button, which sets aria-expanded and aria-controls", () => {
      render({ reading: READING, frames: 0 }, ROOMS[2], false);

      expandButton().click();
      fixture.detectChanges();

      expect(expandButton().getAttribute("aria-expanded")).toBe("true");
      expect(
        element.querySelector(`#${expandButton().getAttribute("aria-controls")} dl`)
      ).not.toBeNull();
      expect(element.querySelector(".notes")).not.toBeNull();

      expandButton().click();
      fixture.detectChanges();

      expect(expandButton().getAttribute("aria-expanded")).toBe("false");
      expect(element.querySelector("dl")).toBeNull();
    });
  });

  describe("layout and events", () => {
    it("emits closed from its close button", () => {
      render(null);
      const closed = jasmine.createSpy("closed");
      fixture.componentInstance.closed.subscribe(closed);

      closeButton().click();

      expect(closed).toHaveBeenCalledTimes(1);
    });

    it("applies the low class at the entrance and the raised class when raised", () => {
      render(null, ROOMS[0]);
      expect(element.classList.contains("low")).toBeTrue();
      expect(element.classList.contains("raised")).toBeFalse();

      fixture.componentRef.setInput("room", ROOMS[1]);
      fixture.componentRef.setInput("raised", true);
      fixture.detectChanges();

      expect(element.classList.contains("low")).toBeFalse();
      expect(element.classList.contains("raised")).toBeTrue();
    });

    it("gives both buttons a target of at least 24 pixels", () => {
      render(null);

      for (const button of [expandButton(), closeButton()]) {
        const box = button.getBoundingClientRect();
        expect(box.width).toBeGreaterThanOrEqual(24);
        expect(box.height).toBeGreaterThanOrEqual(24);
      }
    });
  });
});
