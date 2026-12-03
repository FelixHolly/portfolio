import { isSameFraming, measureFraming, PageLayout } from "./page-framing";
import { MID_LINE, OPEN_BAND, PageFraming } from "./scene/gallery-view";

const VW = 1000;
const VH = 1000;

interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

// With VW = VH = 1000 the statue spans x 300 to 700.
const BESIDE_LEFT: Box = { left: 50, top: 700, width: 250, height: 48 };
const BESIDE_RIGHT: Box = { left: 700, top: 700, width: 250, height: 48 };
const HINT: Box = { left: 400, top: 860, width: 200, height: 20 };

describe("measureFraming", () => {
  let host: HTMLElement;

  beforeEach(() => {
    host = document.createElement("div");
    document.body.appendChild(host);
  });

  afterEach(() => host.remove());

  function place(parent: Element, className: string, box: Box): HTMLElement {
    const element = document.createElement("div");
    element.className = className;
    Object.assign(element.style, {
      position: "fixed",
      left: `${box.left}px`,
      top: `${box.top}px`,
      width: `${box.width}px`,
      height: `${box.height}px`,
    });
    parent.appendChild(element);
    return element;
  }

  function header(height: number): HTMLElement {
    return place(host, "hud", { left: 0, top: 0, width: VW, height });
  }

  function entrance(plaques: Box[], hint?: Box, scrollY = 0): HTMLElement {
    const at = (box: Box): Box => ({ ...box, top: box.top - scrollY });
    const label = place(host, "entrance", at({ left: 0, top: 0, width: VW, height: VH }));
    place(label, "entrance-head", at({ left: 300, top: 100, width: 400, height: 100 }));
    const foot = place(label, "entrance-foot", at({ left: 0, top: 600, width: VW, height: 300 }));
    const row = document.createElement("div");
    row.className = "plaques";
    foot.appendChild(row);
    for (const box of plaques) place(row, "plaque", at(box));
    if (hint) place(foot, "hint", at(hint));
    return label;
  }

  function layout(overrides: Partial<PageLayout> = {}): PageLayout {
    return {
      entrance: undefined,
      sideLabel: undefined,
      lastLabel: undefined,
      header: overrides.header ?? header(80),
      headerClearance: 96,
      viewportWidth: VW,
      viewportHeight: VH,
      ...overrides,
    };
  }

  it("returns the defaults when nothing has been measured", () => {
    expect(measureFraming(layout())).toEqual({
      labelShare: 0,
      statueBand: OPEN_BAND,
      vistaLine: MID_LINE,
    });
  });

  it("reports the share of the width covered by a label beside the scene", () => {
    const framing = measureFraming(layout({ sideLabel: new DOMRect(600, 0, 400, 500) }));

    expect(framing.labelShare).toBeCloseTo((VW - 600 + 24) / VW, 6);
  });

  describe("statue band", () => {
    it("is the open band when the entrance lacks its head or its foot", () => {
      const headless = entrance([BESIDE_LEFT], HINT);
      headless.querySelector(".entrance-head")?.remove();
      const footless = entrance([BESIDE_LEFT], HINT);
      footless.querySelector(".entrance-foot")?.remove();

      expect(measureFraming(layout({ entrance: headless })).statueBand).toEqual(OPEN_BAND);
      expect(measureFraming(layout({ entrance: footless })).statueBand).toEqual(OPEN_BAND);
    });

    it("is the open band when the viewport height is not measured", () => {
      const framing = measureFraming(
        layout({ entrance: entrance([BESIDE_LEFT], HINT), viewportHeight: 0 })
      );

      expect(framing.statueBand).toEqual(OPEN_BAND);
    });

    it("runs from below the name down to the hint when the buttons sit beside the statue", () => {
      const framing = measureFraming(
        layout({ entrance: entrance([BESIDE_LEFT, BESIDE_RIGHT], HINT) })
      );

      expect(framing.statueBand).toEqual([0.222, 0.852]);
    });

    it("ends above the first button when the buttons are stacked across the statue", () => {
      const stacked = [
        { left: 400, top: 650, width: 200, height: 48 },
        { left: 400, top: 720, width: 200, height: 48 },
      ];

      const framing = measureFraming(layout({ entrance: entrance(stacked, HINT) }));

      expect(framing.statueBand).toEqual([0.222, 0.642]);
    });

    it("ends at the bottom of the foot when nothing in it crosses the statue", () => {
      const framing = measureFraming(layout({ entrance: entrance([BESIDE_LEFT, BESIDE_RIGHT]) }));

      expect(framing.statueBand).toEqual([0.222, 0.892]);
    });

    it("measures the same band when the page has scrolled", () => {
      const scrolled = entrance([BESIDE_LEFT, BESIDE_RIGHT], HINT, 300);

      expect(measureFraming(layout({ entrance: scrolled })).statueBand).toEqual([0.222, 0.852]);
    });
  });

  describe("vista line", () => {
    const shortLabel = new DOMRect(0, 2000, 400, 400);
    const tallLabel = new DOMRect(0, 2000, 400, 1200);

    it("is the middle line when the viewport height is not measured", () => {
      const framing = measureFraming(layout({ lastLabel: shortLabel, viewportHeight: 0 }));

      expect(framing.vistaLine).toBe(MID_LINE);
    });

    it("centres between header and viewport bottom when the label sits beside the scene", () => {
      const framing = measureFraming(
        layout({ sideLabel: new DOMRect(600, 0, 400, 500), lastLabel: shortLabel })
      );

      expect(framing.vistaLine).toBe(0.54);
    });

    it("centres between header and the top of a short label overlaid on the scene", () => {
      const framing = measureFraming(
        layout({
          sideLabel: new DOMRect(400, 0, 400, 500),
          lastLabel: shortLabel,
          viewportWidth: 800,
        })
      );

      expect(framing.labelShare).toBe(0);
      expect(framing.vistaLine).toBe(0.19);
    });

    it("centres between header and header clearance for a label taller than the viewport", () => {
      expect(measureFraming(layout({ lastLabel: tallLabel })).vistaLine).toBe(0.088);
    });

    it("clamps the line to no less than 0.06", () => {
      const framing = measureFraming(
        layout({ header: header(0), headerClearance: 40, lastLabel: tallLabel })
      );

      expect(framing.vistaLine).toBe(0.06);
    });

    it("clamps the line to no more than 0.6", () => {
      const framing = measureFraming(
        layout({
          header: header(400),
          sideLabel: new DOMRect(600, 0, 400, 500),
          lastLabel: shortLabel,
        })
      );

      expect(framing.vistaLine).toBe(0.6);
    });
  });
});

describe("isSameFraming", () => {
  const framing: PageFraming = { labelShare: 0.4, statueBand: [0.3, 0.8], vistaLine: 0.5 };

  it("returns true for framings with equal values", () => {
    expect(isSameFraming(framing, { ...framing, statueBand: [0.3, 0.8] })).toBeTrue();
  });

  it("returns false when any one value differs", () => {
    const changed: Record<string, PageFraming> = {
      labelShare: { ...framing, labelShare: 0.41 },
      bandTop: { ...framing, statueBand: [0.31, 0.8] },
      bandBottom: { ...framing, statueBand: [0.3, 0.81] },
      vistaLine: { ...framing, vistaLine: 0.51 },
    };

    for (const [field, other] of Object.entries(changed)) {
      expect(isSameFraming(framing, other)).withContext(field).toBeFalse();
    }
  });
});
