import { ContributionYear } from "../contributions/contribution-year";
import { GLASS, levelBounds, levelOf, panes, UNGLAZED } from "./glazing";

function yearOf(weeks: (number | null)[][]): ContributionYear {
  const total = weeks.flat().reduce<number>((sum, day) => sum + (day ?? 0), 0);
  return { from: "2026-01-04", to: "2026-01-10", total, weeks };
}

/** Relative luminance of a colour written as #rrggbb. */
function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16) / 255).map((part) => (part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

describe("levelBounds", () => {
  it("parts the days with anything on them into four by their own quartiles", () => {
    const year = yearOf([
      [1, 2, 3, 4, 5, 6, 7],
      [8, 0, 0, 0, 0, 0, 0],
    ]);

    expect(levelBounds(year)).toEqual([2, 4, 6]);
  });

  it("leaves the quiet days and the days outside the year out of the count", () => {
    const busy = yearOf([[1, 2, 3, 4, 5, 6, 7], [8, 0, 0, 0, 0, 0, 0]]);
    const padded = yearOf([[null, 0, 0, 0, 0, 0, 0], [1, 2, 3, 4, 5, 6, 7], [8, 0, 0, null, null, null, null]]);

    expect(levelBounds(padded)).toEqual(levelBounds(busy));
  });

  it("is not moved by one extreme day", () => {
    const steady = yearOf([[1, 2, 3, 4, 5, 6, 7], [8, 9, 10, 11, 12, 0, 0]]);
    const withARecord = yearOf([[1, 2, 3, 4, 5, 6, 7], [8, 9, 10, 11, 500, 0, 0]]);

    expect(levelBounds(withARecord)).toEqual(levelBounds(steady));
  });

  it("still gives three bounds for a year with a single busy day", () => {
    expect(levelBounds(yearOf([[0, 0, 0, 4, 0, 0, 0]]))).toEqual([4, 4, 4]);
  });
});

describe("levelOf", () => {
  const bounds = [2, 5, 12];

  it("keeps a day with nothing on it apart from every busy one", () => {
    expect(levelOf(0, bounds)).toBe(0);
    expect(levelOf(1, bounds)).toBe(1);
  });

  it("glazes a day one level deeper for every bound it passes", () => {
    expect([1, 2, 3, 5, 6, 12, 13].map((count) => levelOf(count, bounds))).toEqual([1, 1, 2, 2, 3, 3, 4]);
  });

  it("has no level deeper than the fourth, however far past the last bound a day is", () => {
    expect(levelOf(203, bounds)).toBe(4);
    expect(levelOf(203, [1, 2, 3, 4, 5])).toBe(4);
  });

  it("puts every busy day of an even year in the palest amber", () => {
    expect(levelOf(4, [4, 4, 4])).toBe(1);
  });
});

describe("panes", () => {
  const year = yearOf([
    [null, null, 1, 0, 3, 0, 9],
    [0, 0, 0, 0, 0, 0, 0],
    [2, 40, 0, null, null, null, null],
  ]);

  it("lays a row for each week, the oldest first, and seven panes across from Sunday", () => {
    const rows = panes(year);

    expect(rows.length).toBe(3);
    expect(rows.every((row) => row.length === 7)).toBeTrue();
    expect(rows[0].slice(2)).toEqual([1, 0, 2, 0, 3]);
    expect(rows[1]).toEqual([0, 0, 0, 0, 0, 0, 0]);
    expect(rows[2].slice(0, 3)).toEqual([1, 4, 0]);
  });

  it("leaves a day outside the year without a level", () => {
    const rows = panes(year);

    expect(rows[0].slice(0, 2)).toEqual([null, null]);
    expect(rows[2].slice(3)).toEqual([null, null, null, null]);
  });

  it("glazes a busier day no paler than a quieter one", () => {
    const flat = year.weeks.flat();
    const levels = panes(year).flat();

    flat.forEach((count, day) => {
      flat.forEach((other, otherDay) => {
        if (count === null || other === null || count <= other) return;
        expect(levels[day]).withContext(`${count} against ${other}`).toBeGreaterThanOrEqual(levels[otherDay] ?? 0);
      });
    });
  });
});

describe("GLASS", () => {
  it("is five glasses that grow lighter with every level, so the levels read without their colour", () => {
    const light = GLASS.map(luminance);

    expect(GLASS.length).toBe(5);
    for (let level = 1; level < light.length; level++) expect(light[level]).withContext(`level ${level}`).toBeGreaterThan(light[level - 1] + 0.03);
  });

  it("keeps the quiet day grey and turns the busy days to gold", () => {
    const warmth = GLASS.map((hex) => parseInt(hex.slice(1, 3), 16) - parseInt(hex.slice(5, 7), 16));

    expect(warmth[0]).toBeLessThanOrEqual(0);
    for (let level = 2; level < warmth.length; level++) expect(warmth[level]).toBeGreaterThan(warmth[level - 1]);
    expect(warmth[1]).toBeGreaterThan(20);
  });

  it("keeps even the deepest gold well under the letter's paper, which stays the brightest thing in the room", () => {
    expect(luminance(GLASS[4])).toBeLessThan(luminance("#e8e5de") * 0.6);
  });

  it("shows a day still to come darker than any day of the year", () => {
    expect(luminance(UNGLAZED)).toBeLessThan(luminance(GLASS[0]));
  });
});
