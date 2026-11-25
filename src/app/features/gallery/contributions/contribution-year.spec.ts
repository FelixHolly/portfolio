import { ContributionYear, readContributionYear } from "./contribution-year";

/** Seven days in two weeks, from Wednesday the 7th to Tuesday the 13th of January 2026. */
function fortnight(): { from: string; to: string; total: number; weeks: (number | null)[][] } {
  return {
    from: "2026-01-07",
    to: "2026-01-13",
    total: 9,
    weeks: [
      [null, null, null, 2, 0, 0, 1],
      [0, 5, 1, null, null, null, null],
    ],
  };
}

describe("readContributionYear", () => {
  it("reads a year whose first week begins late and whose last week ends early", () => {
    const year = readContributionYear(fortnight());

    expect(year).toEqual(fortnight());
  });

  it("reads the snapshot the site ships with", async () => {
    const response = await fetch("assets/data/contributions.json");
    expect(response.ok).toBeTrue();
    const year = readContributionYear(await response.json());

    expect(year).not.toBeNull();
    expect(year?.weeks.length).toBeGreaterThanOrEqual(52);
    expect(year?.weeks.every((week) => week.length === 7)).toBeTrue();
  });

  it("takes anything that is not an object for no year at all", () => {
    for (const raw of [undefined, null, "", 12, [], "[]", [fortnight()]]) {
      expect(readContributionYear(raw)).withContext(JSON.stringify(raw)).toBeNull();
    }
  });

  it("refuses a file with a part missing or of the wrong kind", () => {
    const broken: Record<string, unknown>[] = [
      { ...fortnight(), from: undefined },
      { ...fortnight(), to: 20260113 },
      { ...fortnight(), total: "9" },
      { ...fortnight(), weeks: "none" },
      { ...fortnight(), weeks: [] },
    ];

    for (const raw of broken) expect(readContributionYear(raw)).withContext(JSON.stringify(raw).slice(0, 80)).toBeNull();
  });

  it("reads a year of 54 weeks and refuses one of 55, each right in every other way", () => {
    // Whole weeks of one a day from Sunday the 5th of January 2025
    const weeksOfOnes = (count: number) => ({
      from: "2025-01-05",
      to: new Date(Date.UTC(2025, 0, 5 + count * 7 - 1)).toISOString().slice(0, 10),
      total: count * 7,
      weeks: Array.from({ length: count }, () => [1, 1, 1, 1, 1, 1, 1]),
    });

    expect(readContributionYear(weeksOfOnes(54))).not.toBeNull();
    expect(readContributionYear(weeksOfOnes(55))).toBeNull();
  });

  it("refuses a week that is not seven counts, though its days, dates and total agree", () => {
    const lastWeek = (week: unknown[]) => ({ ...fortnight(), weeks: [fortnight().weeks[0], week] });
    const firstWeek = (week: unknown[], total = 9) => ({ ...fortnight(), total, weeks: [week, fortnight().weeks[1]] });

    expect(readContributionYear(lastWeek([0, 5, 1, null, null, null]))).withContext("six").toBeNull();
    expect(readContributionYear(lastWeek([0, 5, 1, null, null, null, null, null]))).withContext("eight").toBeNull();
    expect(readContributionYear(firstWeek([null, null, null, 2, 0, -1, 1], 8))).withContext("a count below nothing").toBeNull();
    expect(readContributionYear(firstWeek([null, null, null, 2, 0.5, 0.5, 0], 9))).withContext("half a contribution").toBeNull();
    expect(readContributionYear(firstWeek([null, null, null, 2, 0, 0, "1"]))).toBeNull();
    expect(readContributionYear(firstWeek([null, null, null, 2, 0, 0, Number.NaN]))).toBeNull();
  });

  it("refuses a day missing from the middle of the year", () => {
    const raw = fortnight();
    raw.weeks[0][5] = null;

    expect(readContributionYear(raw)).toBeNull();
  });

  it("refuses a year that begins or ends somewhere other than its first and last week", () => {
    const empty = [null, null, null, null, null, null, null];

    expect(readContributionYear({ ...fortnight(), weeks: [empty, ...fortnight().weeks] })).toBeNull();
    expect(readContributionYear({ ...fortnight(), weeks: [...fortnight().weeks, empty] })).toBeNull();
  });

  it("refuses a total that is not what its days add up to", () => {
    expect(readContributionYear({ ...fortnight(), total: 10 })).toBeNull();
  });

  it("refuses dates that do not match the days", () => {
    expect(readContributionYear({ ...fortnight(), from: "2026-01-06" })).toBeNull();
    expect(readContributionYear({ ...fortnight(), to: "2026-01-14" })).toBeNull();
    expect(readContributionYear({ ...fortnight(), from: "2026-02-30" })).toBeNull();
    expect(readContributionYear({ ...fortnight(), from: "7 January 2026" })).toBeNull();
  });

  it("takes a year with nothing in it for no year: there is nothing to glaze a window with", () => {
    const quiet: ContributionYear = { from: "2026-01-04", to: "2026-01-10", total: 0, weeks: [[0, 0, 0, 0, 0, 0, 0]] };

    expect(readContributionYear(quiet)).toBeNull();
    expect(readContributionYear({ ...quiet, total: 1, weeks: [[0, 0, 0, 1, 0, 0, 0]] })).not.toBeNull();
  });
});
