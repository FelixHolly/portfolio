import { ContributionYear } from "../contributions/contribution-year";
import { levelBounds, levelOf, PANE_COLORS, panes, UNGLAZED } from "./glazing";

function yearOf(weeks: (number | null)[][]): ContributionYear {
  const total = weeks.flat().reduce<number>((sum, day) => sum + (day ?? 0), 0);
  return { from: "2026-01-04", to: "2026-01-10", total, weeks };
}

/** Relative luminance of a #rrggbb color. */
function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5]
    .map((at) => parseInt(hex.slice(at, at + 2), 16) / 255)
    .map((part) => (part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

describe("levelBounds", () => {
  it("splits the non-zero days into quartiles", () => {
    const year = yearOf([
      [1, 2, 3, 4, 5, 6, 7],
      [8, 0, 0, 0, 0, 0, 0],
    ]);

    expect(levelBounds(year)).toEqual([2, 4, 6]);
  });

  it("ignores zero days and days outside the year", () => {
    const busy = yearOf([
      [1, 2, 3, 4, 5, 6, 7],
      [8, 0, 0, 0, 0, 0, 0],
    ]);
    const padded = yearOf([
      [null, 0, 0, 0, 0, 0, 0],
      [1, 2, 3, 4, 5, 6, 7],
      [8, 0, 0, null, null, null, null],
    ]);

    expect(levelBounds(padded)).toEqual(levelBounds(busy));
  });

  it("is not shifted by a single outlier day", () => {
    const steady = yearOf([
      [1, 2, 3, 4, 5, 6, 7],
      [8, 9, 10, 11, 12, 0, 0],
    ]);
    const withOutlier = yearOf([
      [1, 2, 3, 4, 5, 6, 7],
      [8, 9, 10, 11, 500, 0, 0],
    ]);

    expect(levelBounds(withOutlier)).toEqual(levelBounds(steady));
  });

  it("returns three bounds for a year with a single active day", () => {
    expect(levelBounds(yearOf([[0, 0, 0, 4, 0, 0, 0]]))).toEqual([4, 4, 4]);
  });
});

describe("levelOf", () => {
  const bounds = [2, 5, 12];

  it("returns 0 only for days without contributions", () => {
    expect(levelOf(0, bounds)).toBe(0);
    expect(levelOf(1, bounds)).toBe(1);
  });

  it("adds one level for every bound the count exceeds", () => {
    expect([1, 2, 3, 5, 6, 12, 13].map((count) => levelOf(count, bounds))).toEqual([
      1, 1, 2, 2, 3, 3, 4,
    ]);
  });

  it("caps the level at 4", () => {
    expect(levelOf(203, bounds)).toBe(4);
    expect(levelOf(203, [1, 2, 3, 4, 5])).toBe(4);
  });

  it("returns level 1 when the count equals every bound", () => {
    expect(levelOf(4, [4, 4, 4])).toBe(1);
  });
});

describe("panes", () => {
  const year = yearOf([
    [null, null, 1, 0, 3, 0, 9],
    [0, 0, 0, 0, 0, 0, 0],
    [2, 40, 0, null, null, null, null],
  ]);

  it("returns one row of seven days per week, oldest week first", () => {
    const rows = panes(year);

    expect(rows.length).toBe(3);
    expect(rows.every((row) => row.length === 7)).toBeTrue();
    expect(rows[0].slice(2)).toEqual([1, 0, 2, 0, 3]);
    expect(rows[1]).toEqual([0, 0, 0, 0, 0, 0, 0]);
    expect(rows[2].slice(0, 3)).toEqual([1, 4, 0]);
  });

  it("returns null for days outside the year", () => {
    const rows = panes(year);

    expect(rows[0].slice(0, 2)).toEqual([null, null]);
    expect(rows[2].slice(3)).toEqual([null, null, null, null]);
  });

  it("never gives a busier day a lower level than a quieter one", () => {
    const flat = year.weeks.flat();
    const levels = panes(year).flat();

    flat.forEach((count, day) => {
      flat.forEach((other, otherDay) => {
        if (count === null || other === null || count <= other) return;
        expect(levels[day])
          .withContext(`${count} against ${other}`)
          .toBeGreaterThanOrEqual(levels[otherDay] ?? 0);
      });
    });
  });
});

describe("PANE_COLORS", () => {
  it("has five colors that get lighter with each level", () => {
    const light = PANE_COLORS.map(luminance);

    expect(PANE_COLORS.length).toBe(5);
    for (let level = 1; level < light.length; level++)
      expect(light[level])
        .withContext(`level ${level}`)
        .toBeGreaterThan(light[level - 1] + 0.03);
  });

  it("is grey at level 0 and gets warmer with each level", () => {
    const warmth = PANE_COLORS.map(
      (hex) => parseInt(hex.slice(1, 3), 16) - parseInt(hex.slice(5, 7), 16)
    );

    expect(warmth[0]).toBeLessThanOrEqual(0);
    for (let level = 2; level < warmth.length; level++)
      expect(warmth[level]).toBeGreaterThan(warmth[level - 1]);
    expect(warmth[1]).toBeGreaterThan(20);
  });

  it("keeps the highest level well below the luminance of the paper color", () => {
    expect(luminance(PANE_COLORS[4])).toBeLessThan(luminance("#e8e5de") * 0.6);
  });

  it("makes UNGLAZED darker than every level", () => {
    expect(luminance(UNGLAZED)).toBeLessThan(luminance(PANE_COLORS[0]));
  });
});
