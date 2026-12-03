import {
  labelShareOf,
  LabelSpan,
  neighbourStop,
  progressFromScroll,
  scrollTargetFor,
} from "./scroll-progress";

const VH = 1000;
// The entrance fills the first viewport; later labels are 400px tall with 1100px between them.
const SPANS: LabelSpan[] = [
  { top: 0, bottom: 1000 },
  { top: 2100, bottom: 2500 },
  { top: 3600, bottom: 4000 },
];

describe("progressFromScroll", () => {
  it("is 0 only at the top and increases with the first scroll", () => {
    expect(progressFromScroll(0, SPANS, VH)).toBe(0);
    expect(progressFromScroll(40, SPANS, VH)).toBeGreaterThan(0);
    expect(progressFromScroll(40, SPANS, VH)).toBeLessThan(0.01);
  });

  it("rises monotonically between stops with ease-in-out", () => {
    const samples = [0, 330, 750, 1170, 1500].map((y) => progressFromScroll(y, SPANS, VH));

    expect(samples[0]).toBe(0);
    expect(samples[4]).toBe(1);
    for (let i = 1; i < samples.length; i++)
      expect(samples[i]).toBeGreaterThanOrEqual(samples[i - 1]);
    expect(samples[2]).toBeCloseTo(0.5, 5);
    expect(samples[1]).toBeLessThan(0.25);
    expect(samples[3]).toBeGreaterThan(0.75);
  });

  it("holds at a stop while its label crosses the hold band", () => {
    expect(progressFromScroll(1500, SPANS, VH)).toBe(1);
    expect(progressFromScroll(1800, SPANS, VH)).toBe(1);
    expect(progressFromScroll(2100, SPANS, VH)).toBe(1);
    expect(progressFromScroll(2101, SPANS, VH)).toBeGreaterThan(1);
  });

  it("stays at the last stop to the end of the document", () => {
    expect(progressFromScroll(3600, SPANS, VH)).toBe(2);
    expect(progressFromScroll(99999, SPANS, VH)).toBe(2);
  });

  it("handles overscroll, unmeasured labels and a single stop", () => {
    expect(progressFromScroll(-200, SPANS, VH)).toBe(0);
    expect(progressFromScroll(500, [], VH)).toBe(0);
    expect(progressFromScroll(5000, [SPANS[0]], VH)).toBe(0);
  });

  it("never returns NaN when the hold ranges of labels overlap", () => {
    const crowded: LabelSpan[] = [
      { top: 0, bottom: 400 },
      { top: 450, bottom: 850 },
      { top: 900, bottom: 1300 },
    ];

    for (let y = -100; y <= 1500; y += 25) {
      const progress = progressFromScroll(y, crowded, 400);
      expect(Number.isFinite(progress)).withContext(`scrollY ${y}`).toBeTrue();
      expect(progress).toBeGreaterThanOrEqual(0);
      expect(progress).toBeLessThanOrEqual(2);
    }
  });
});

describe("scrollTargetFor", () => {
  it("centres a label that fits the viewport", () => {
    expect(scrollTargetFor({ top: 2100, bottom: 2500 }, VH, 96)).toBe(1800);
  });

  it("pins a label taller than the viewport below the header", () => {
    expect(scrollTargetFor({ top: 2100, bottom: 3300 }, VH, 96)).toBe(2004);
  });

  it("never returns a negative scroll position", () => {
    expect(scrollTargetFor({ top: 50, bottom: 150 }, VH, 96)).toBe(0);
  });

  it("returns a position inside the stop's hold range", () => {
    const target = scrollTargetFor(SPANS[1], VH, 96);

    expect(progressFromScroll(target, SPANS, VH)).toBe(1);
  });
});

describe("labelShareOf", () => {
  it("is the label width plus gutter as a share of the viewport width", () => {
    expect(labelShareOf(922, 1440, 24)).toBeCloseTo((1440 - 922 + 24) / 1440, 6);
  });

  it("is 0 below 900px, where labels overlay the scene", () => {
    expect(labelShareOf(400, 899, 24)).toBe(0);
    expect(labelShareOf(209, 850, 24)).toBe(0);
  });

  it("is 0 before the label is measured", () => {
    expect(labelShareOf(undefined, 1440, 24)).toBe(0);
  });

  it("is clamped between 0 and 0.6", () => {
    expect(labelShareOf(100, 1000, 24)).toBe(0.6);
    expect(labelShareOf(5000, 1000, 24)).toBe(0);
  });
});

describe("neighbourStop", () => {
  it("returns the adjacent stop when at a stop", () => {
    expect(neighbourStop(3, 3, 1)).toBe(4);
    expect(neighbourStop(3, 3, -1)).toBe(2);
    expect(neighbourStop(3.01, 3, 1)).toBe(4);
  });

  it("returns the stop ahead when moving forward between stops", () => {
    expect(neighbourStop(2.4, 2, 1)).toBe(3);
    expect(neighbourStop(2.6, 3, 1)).toBe(3);
  });

  it("returns the stop behind when moving backward between stops", () => {
    expect(neighbourStop(2.4, 2, -1)).toBe(2);
    expect(neighbourStop(2.6, 3, -1)).toBe(2);
  });

  it("returns indices beyond either end so the caller can scroll natively", () => {
    expect(neighbourStop(0, 0, -1)).toBe(-1);
    expect(neighbourStop(7, 7, 1)).toBe(8);
  });
});
