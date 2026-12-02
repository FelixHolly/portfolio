import { ContributionYear } from "../contributions/contribution-year";

/** How a day is glazed: 0 is a day with nothing on it, then four ambers from pale to deep. */
export type PaneLevel = 0 | 1 | 2 | 3 | 4;

/** The glass of each level as it is painted, the quiet day's pale grey first. The page shows the same five beside its sentence. */
export const GLASS = ["#5f6268", "#948c78", "#a8986a", "#bca058", "#d2a842"] as const satisfies Record<PaneLevel, string>;
/** A day outside the year: before its first day in the first week, or still to come in the last. */
export const UNGLAZED = "#34373d";

/** The shares of the busy days that part them into four. */
const QUANTILES = [0.25, 0.5, 0.75] as const;
const DEEPEST: PaneLevel = 4;

/**
 * The counts that part the days with anything on them into four, taken from those days' own quantiles, so that
 * one extreme day moves no bound. A day whose count passes `n` of them is glazed in level n + 1.
 */
export function levelBounds(year: ContributionYear): number[] {
  const busy = year.weeks
    .flat()
    .filter((count): count is number => count !== null && count > 0)
    .sort((a, b) => a - b);
  return QUANTILES.map((share) => busy[Math.max(Math.ceil(share * busy.length) - 1, 0)] ?? 0);
}

export function levelOf(count: number, bounds: readonly number[]): PaneLevel {
  if (count <= 0) return 0;
  const passed = bounds.filter((bound) => count > bound).length;
  return ([1, 2, 3, DEEPEST] as const)[Math.min(passed, DEEPEST - 1)];
}

/** The window's panes: a row for each week with the oldest first, seven across from Sunday, null where the year has no day. */
export function panes(year: ContributionYear): (PaneLevel | null)[][] {
  const bounds = levelBounds(year);
  return year.weeks.map((week) => week.map((count) => (count === null ? null : levelOf(count, bounds))));
}
