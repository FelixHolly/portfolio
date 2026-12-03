/**
 * One year of GitHub contribution counts. Each week holds seven daily counts starting on Sunday;
 * null marks a day outside the year.
 */
export interface ContributionYear {
  /** First day of the year, as YYYY-MM-DD. */
  from: string;
  /** Last day of the year, as YYYY-MM-DD. */
  to: string;
  total: number;
  weeks: readonly (readonly (number | null)[])[];
}

const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 86_400_000;
const WEEKDAYS = 7;
/** A year spans 53 calendar weeks, or 54 when both its first and last week are partial. */
const MAX_WEEKS = 54;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Parses a YYYY-MM-DD date to a UTC timestamp; null for anything else. */
function parseDate(date: string): number | null {
  if (!ISO_DATE_PATTERN.test(date)) return null;
  const time = Date.parse(`${date}T00:00:00Z`);
  if (Number.isNaN(time)) return null;
  // Date.parse rolls an invalid date such as 2026-02-30 over to another day.
  return new Date(time).toISOString().slice(0, 10) === date ? time : null;
}

function isCount(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

function isWeek(value: unknown): value is (number | null)[] {
  return (
    Array.isArray(value) &&
    value.length === WEEKDAYS &&
    value.every((day) => day === null || isCount(day))
  );
}

/**
 * Validates the snapshot written by scripts/contributions.mjs. Returns null unless it is a
 * complete, consistent year with at least one contribution.
 */
export function readContributionYear(raw: unknown): ContributionYear | null {
  if (!isRecord(raw)) return null;
  const { from, to, total, weeks } = raw;
  if (typeof from !== "string" || typeof to !== "string") return null;
  if (!isCount(total) || total === 0) return null;
  if (!Array.isArray(weeks) || weeks.length < 1 || weeks.length > MAX_WEEKS) return null;
  if (!weeks.every(isWeek)) return null;

  const firstDay = parseDate(from);
  const lastDay = parseDate(to);
  const days = weeks.flat();
  const firstIndex = days.findIndex((day) => day !== null);
  const lastIndex = days.length - 1 - [...days].reverse().findIndex((day) => day !== null);
  if (firstDay === null || lastDay === null || firstIndex < 0) return null;

  // Only the first week may start late and only the last may end early; no day between is missing.
  const isContiguous =
    firstIndex < WEEKDAYS &&
    lastIndex >= days.length - WEEKDAYS &&
    !days.slice(firstIndex, lastIndex + 1).includes(null);
  if (!isContiguous) return null;

  const daySpan = Math.round((lastDay - firstDay) / DAY_MS);
  const matchesDates =
    firstIndex === new Date(firstDay).getUTCDay() && lastIndex - firstIndex === daySpan;
  if (!matchesDates) return null;

  const sum = days.reduce<number>((subtotal, day) => subtotal + (day ?? 0), 0);
  if (sum !== total) return null;

  return { from, to, total, weeks };
}
