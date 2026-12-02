import { ComponentFixture, TestBed } from "@angular/core/testing";
import { ROOMS } from "../../../core/place/places";
import { SceneReading } from "../scene/gallery-view";
import { BehindPanelComponent } from "./behind-panel.component";
import { Readout } from "./frame-meter";
import { notesFor } from "./technique-notes";

const READING: SceneReading = { interval: 16.7, calls: 182, triangles: 12214, wired: true, textures: 19, programs: 45, tier: 2, tiers: 6, width: 2576, height: 1308, pixelRatio: 1.5 };

describe("BehindPanelComponent", () => {
  let fixture: ComponentFixture<BehindPanelComponent>;
  let element: HTMLElement;

  const text = (selector: string) => element.querySelector(selector)?.textContent?.replace(/\s+/g, " ").trim();
  const rows = () =>
    Object.fromEntries(
      Array.from(element.querySelectorAll("dl > div")).map((row) => [row.querySelector("dt")?.textContent?.trim(), row.querySelector("dd")?.textContent?.replace(/\s+/g, " ").trim()]),
    );
  const fold = () => element.querySelector<HTMLButtonElement>("button[aria-expanded]")!;
  const close = () => element.querySelector<HTMLButtonElement>('button[aria-label^="Close"]')!;

  /** `roomy` is whether the window is wide enough for the panel to open unasked. */
  function show(readout: Readout | null, room: (typeof ROOMS)[number] = ROOMS[2], roomy = true): void {
    spyOn(window, "matchMedia").and.returnValue({ matches: roomy } as MediaQueryList);
    fixture = TestBed.createComponent(BehindPanelComponent);
    element = fixture.nativeElement;
    document.body.append(element);
    fixture.componentRef.setInput("readout", readout);
    fixture.componentRef.setInput("room", room);
    fixture.detectChanges();
  }

  function update(readout: Readout | null): void {
    fixture.componentRef.setInput("readout", readout);
    fixture.detectChanges();
  }

  afterEach(() => element?.remove());

  describe("what it says", () => {
    it("names itself as a landmark, and under a heading", () => {
      show(null);

      expect(element.querySelector("aside")?.getAttribute("aria-label")).toBe("Behind the wall: how this gallery is drawn");
      expect(text("h2")).toBe("Behind the wall");
    });

    it("waits for a frame before it shows a number", () => {
      show(null);

      expect(text(".pulse")).toBe("Waiting for a frame");
      expect(element.querySelector("dl")).toBeNull();
    });

    it("says honestly that a still scene draws nothing", () => {
      show({ reading: READING, frames: 0 });

      expect(text(".pulse")).toBe("0 frames a second");
      expect(text(".pace")).toBe("At rest. The scene only draws when something moves.");
    });

    it("counts the frames of a moving scene and the time between them", () => {
      show({ reading: READING, frames: 60, pace: 16.6666 });

      expect(text(".pulse")).toBe("60 frames a second");
      expect(text(".pace")).toBe("16.7 ms from frame to frame.");
    });

    it("says one frame in the singular", () => {
      show({ reading: READING, frames: 1 });

      expect(text(".pulse")).toBe("1 frame a second");
    });

    it("shows what the renderer read: draw calls, triangles, textures, shaders, the quality tier, the canvas and its pixel ratio", () => {
      show({ reading: READING, frames: 0 });

      expect(rows()).toEqual({
        "Draw calls": "182",
        Triangles: "12,214",
        Textures: "19",
        "Shader programs": "45",
        Quality: "tier 2 of 6",
        Canvas: "2576 by 1308 px at 1.5x",
      });
    });

    it("follows the readings as they change", () => {
      show({ reading: READING, frames: 0 });

      update({ reading: { ...READING, calls: 76, triangles: 8148 }, frames: 31, pace: 33.31 });

      expect(rows()["Draw calls"]).toBe("76");
      expect(rows()["Triangles"]).toBe("8,148");
      expect(text(".pace")).toBe("33.3 ms from frame to frame.");
    });

    it("says nothing of the wires where they are drawn, and why they are left out where they are not", () => {
      show({ reading: READING, frames: 0 });
      expect(element.querySelector(".spared")).toBeNull();

      update({ reading: { ...READING, wired: false }, frames: 0 });

      expect(text(".spared")).toBe("The wires are left out here. This device has already given up quality to keep its pace, and they would cost it more.");
    });

    it("gives the notes of the room the visitor stands in, under that room's name", () => {
      show(null, ROOMS[3]);

      expect(text("h3")).toBe("Room III, Visitors' Book");
      expect(Array.from(element.querySelectorAll(".notes li")).map((note) => note.textContent)).toEqual([...notesFor("visitors-book")]);
    });

    it("names the entrance without a numeral, and changes its notes with the room", () => {
      show(null, ROOMS[0]);
      expect(text("h3")).toBe("Entrance");

      fixture.componentRef.setInput("room", ROOMS[4]);
      fixture.detectChanges();

      expect(text("h3")).toBe("Room IV, Correspondence");
      expect(element.querySelector(".notes li")?.textContent).toBe(notesFor("correspondence")[0]);
    });
  });

  describe("for a screen reader", () => {
    it("is plain text in the page and no live region: numbers that change with every frame are never announced", () => {
      show({ reading: READING, frames: 60, pace: 16.7 });

      expect(element.querySelector("[aria-live], [role=status], [role=alert], [role=log], [role=timer], output")).toBeNull();
      expect(element.closest("[aria-live]")).toBeNull();
      expect(element.querySelector("[aria-hidden=true]:not(svg)")).toBeNull();
    });

    it("pairs each number with its name in a description list", () => {
      show({ reading: READING, frames: 0 });

      for (const row of Array.from(element.querySelectorAll("dl > div"))) {
        expect(row.querySelectorAll("dt").length).toBe(1);
        expect(row.querySelectorAll("dd").length).toBe(1);
      }
    });

    it("draws its icons as SVG kept from assistive technology, and names both buttons in words", () => {
      show(null);

      expect(element.querySelectorAll("button svg[aria-hidden=true]").length).toBe(2);
      expect(fold().textContent?.trim()).toBe("Numbers and notes");
      expect(close().getAttribute("aria-label")).toBe("Close, and show the gallery as it was");
    });
  });

  describe("folding", () => {
    it("opens unasked where the window has room for it", () => {
      show({ reading: READING, frames: 0 }, ROOMS[2], true);

      expect(fold().getAttribute("aria-expanded")).toBe("true");
      expect(element.querySelector("dl")).not.toBeNull();
    });

    it("stays folded to its one line on a narrow window, and still says how many frames were drawn", () => {
      show({ reading: READING, frames: 0 }, ROOMS[2], false);

      expect(fold().getAttribute("aria-expanded")).toBe("false");
      expect(element.querySelector("dl")).toBeNull();
      expect(element.querySelector(".notes")).toBeNull();
      expect(text(".pulse")).toBe("0 frames a second");
    });

    it("opens and folds at its button, which says which it is and what it controls", () => {
      show({ reading: READING, frames: 0 }, ROOMS[2], false);

      fold().click();
      fixture.detectChanges();

      expect(fold().getAttribute("aria-expanded")).toBe("true");
      expect(element.querySelector(`#${fold().getAttribute("aria-controls")} dl`)).not.toBeNull();
      expect(element.querySelector(".notes")).not.toBeNull();

      fold().click();
      fixture.detectChanges();

      expect(fold().getAttribute("aria-expanded")).toBe("false");
      expect(element.querySelector("dl")).toBeNull();
    });
  });

  describe("on the page", () => {
    it("asks to be closed at its own button", () => {
      show(null);
      const closed = jasmine.createSpy("closed");
      fixture.componentInstance.closed.subscribe(closed);

      close().click();

      expect(closed).toHaveBeenCalledTimes(1);
    });

    it("keeps lower at the entrance, whose plaques stand under it, and where a notice has lifted the tour's bar", () => {
      show(null, ROOMS[0]);
      expect(element.classList.contains("low")).toBeTrue();
      expect(element.classList.contains("raised")).toBeFalse();

      fixture.componentRef.setInput("room", ROOMS[1]);
      fixture.componentRef.setInput("raised", true);
      fixture.detectChanges();

      expect(element.classList.contains("low")).toBeFalse();
      expect(element.classList.contains("raised")).toBeTrue();
    });

    it("gives both its buttons a target of at least 24 pixels", () => {
      show(null);

      for (const button of [fold(), close()]) {
        const box = button.getBoundingClientRect();
        expect(box.width).toBeGreaterThanOrEqual(24);
        expect(box.height).toBeGreaterThanOrEqual(24);
      }
    });
  });
});
