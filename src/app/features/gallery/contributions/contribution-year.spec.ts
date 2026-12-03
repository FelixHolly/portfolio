import { ContributionYear, readContributionYear } from "./contribution-year";

/** Seven days across two weeks, from Wednesday 2026-01-07 to Tuesday 2026-01-13. */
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
  it("accepts a year whose first week starts late and last week ends early", () => {
    const year = readContributionYear(fortnight());

    expect(year).toEqual(fortnight());
  });

  it("accepts the snapshot shipped with the site", async () => {
    const response = await fetch("assets/data/contributions.json");
    expect(response.ok).toBeTrue();
    const year = readContributionYear(await response.json());

    expect(year).not.toBeNull();
    expect(year?.weeks.length).toBeGreaterThanOrEqual(52);
    expect(year?.weeks.every((week) => week.length === 7)).toBeTrue();
  });

  it("returns null for non-object input", () => {
    for (const raw of [undefined, null, "", 12, [], "[]", [fortnight()]]) {
      expect(readContributionYear(raw)).withContext(JSON.stringify(raw)).toBeNull();
    }
  });

  it("rejects missing or mistyped fields", () => {
    const broken: Record<string, unknown>[] = [
      { ...fortnight(), from: undefined },
      { ...fortnight(), to: 20260113 },
      { ...fortnight(), total: "9" },
      { ...fortnight(), weeks: "none" },
      { ...fortnight(), weeks: [] },
    ];

    for (const raw of broken)
      expect(readContributionYear(raw)).withContext(JSON.stringify(raw).slice(0, 80)).toBeNull();
  });

  it("accepts 54 weeks and rejects 55 weeks of otherwise valid data", () => {
    // Full weeks with one contribution a day, starting on Sunday 2025-01-05.
    const weeksOfOnes = (count: number) => ({
      from: "2025-01-05",
      to: new Date(Date.UTC(2025, 0, 5 + count * 7 - 1)).toISOString().slice(0, 10),
      total: count * 7,
      weeks: Array.from({ length: count }, () => [1, 1, 1, 1, 1, 1, 1]),
    });

    expect(readContributionYear(weeksOfOnes(54))).not.toBeNull();
    expect(readContributionYear(weeksOfOnes(55))).toBeNull();
  });

  it("rejects a week that is not seven non-negative integer counts", () => {
    const lastWeek = (week: unknown[]) => ({ ...fortnight(), weeks: [fortnight().weeks[0], week] });
    const firstWeek = (week: unknown[], total = 9) => ({
      ...fortnight(),
      total,
      weeks: [week, fortnight().weeks[1]],
    });

    expect(readContributionYear(lastWeek([0, 5, 1, null, null, null])))
      .withContext("six")
      .toBeNull();
    expect(readContributionYear(lastWeek([0, 5, 1, null, null, null, null, null])))
      .withContext("eight")
      .toBeNull();
    expect(readContributionYear(firstWeek([null, null, null, 2, 0, -1, 1], 8)))
      .withContext("negative count")
      .toBeNull();
    expect(readContributionYear(firstWeek([null, null, null, 2, 0.5, 0.5, 0], 9)))
      .withContext("fractional count")
      .toBeNull();
    expect(readContributionYear(firstWeek([null, null, null, 2, 0, 0, "1"]))).toBeNull();
    expect(readContributionYear(firstWeek([null, null, null, 2, 0, 0, Number.NaN]))).toBeNull();
  });

  it("rejects a missing day in the middle of the year", () => {
    const raw = fortnight();
    raw.weeks[0][5] = null;

    expect(readContributionYear(raw)).toBeNull();
  });

  it("rejects leading or trailing empty weeks", () => {
    const empty = [null, null, null, null, null, null, null];

    expect(
      readContributionYear({ ...fortnight(), weeks: [empty, ...fortnight().weeks] })
    ).toBeNull();
    expect(
      readContributionYear({ ...fortnight(), weeks: [...fortnight().weeks, empty] })
    ).toBeNull();
  });

  it("rejects a total that differs from the sum of the days", () => {
    expect(readContributionYear({ ...fortnight(), total: 10 })).toBeNull();
  });

  it("rejects dates that do not match the days", () => {
    expect(readContributionYear({ ...fortnight(), from: "2026-01-06" })).toBeNull();
    expect(readContributionYear({ ...fortnight(), to: "2026-01-14" })).toBeNull();
    expect(readContributionYear({ ...fortnight(), from: "2026-02-30" })).toBeNull();
    expect(readContributionYear({ ...fortnight(), from: "7 January 2026" })).toBeNull();
  });

  it("returns null for a year without contributions", () => {
    const quiet: ContributionYear = {
      from: "2026-01-04",
      to: "2026-01-10",
      total: 0,
      weeks: [[0, 0, 0, 0, 0, 0, 0]],
    };

    expect(readContributionYear(quiet)).toBeNull();
    expect(
      readContributionYear({ ...quiet, total: 1, weeks: [[0, 0, 0, 1, 0, 0, 0]] })
    ).not.toBeNull();
  });
});
