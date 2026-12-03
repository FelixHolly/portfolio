import { ContributionYear } from "../contributions/contribution-year";

/** Contribution level of a day: 0 for none, then 1 to 4 from the lowest quartile to the highest. */
export type PaneLevel = 0 | 1 | 2 | 3 | 4;

/** Pane color per level, from grey to deep amber; the gallery component reuses it as a legend. */
export const PANE_COLORS = [
  "#5f6268",
  "#948c78",
  "#a8986a",
  "#bca058",
  "#d2a842",
] as const satisfies Record<PaneLevel, string>;
/** Pane color for grid cells outside the year (before its first day or after its last). */
export const UNGLAZED = "#34373d";

const QUANTILES = [0.25, 0.5, 0.75] as const;
const MAX_LEVEL: PaneLevel = 4;

/**
 * Quartile bounds of the non-zero daily counts. Quantiles keep a single outlier day from shifting
 * the bounds. A count above `n` bounds gets level n + 1.
 */
export function levelBounds(year: ContributionYear): number[] {
  const activeCounts = year.weeks
    .flat()
    .filter((count): count is number => count !== null && count > 0)
    .sort((a, b) => a - b);
  return QUANTILES.map(
    (quantile) => activeCounts[Math.max(Math.ceil(quantile * activeCounts.length) - 1, 0)] ?? 0
  );
}

export function levelOf(count: number, bounds: readonly number[]): PaneLevel {
  if (count <= 0) return 0;
  const boundsExceeded = bounds.filter((bound) => count > bound).length;
  return ([1, 2, 3, MAX_LEVEL] as const)[Math.min(boundsExceeded, MAX_LEVEL - 1)];
}

/** One row per week (oldest first), seven days from Sunday; null for days outside the year. */
export function panes(year: ContributionYear): (PaneLevel | null)[][] {
  const bounds = levelBounds(year);
  return year.weeks.map((week) =>
    week.map((count) => (count === null ? null : levelOf(count, bounds)))
  );
}
