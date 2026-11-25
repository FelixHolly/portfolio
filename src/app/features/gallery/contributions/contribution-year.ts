/** A year of days as GitHub counts them. A week is seven counts from Sunday; null is a day outside the year. */
export interface ContributionYear {
  /** The first day and the last, as YYYY-MM-DD. */
  from: string;
  to: string;
  total: number;
  weeks: readonly (readonly (number | null)[])[];
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 86_400_000;
const WEEKDAYS = 7;
/** A year is 53 weeks, or 54 when it begins and ends in the middle of one. */
const MOST_WEEKS = 54;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function dayOf(date: string): number | null {
  if (!DATE.test(date)) return null;
  const time = Date.parse(`${date}T00:00:00Z`);
  // A date the calendar does not have, such as the 30th of February, is read as some other day
  return !Number.isNaN(time) && new Date(time).toISOString().slice(0, 10) === date ? time : null;
}

function isCount(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

function isWeek(value: unknown): value is (number | null)[] {
  return Array.isArray(value) && value.length === WEEKDAYS && value.every((day) => day === null || isCount(day));
}

/**
 * Reads the snapshot that scripts/contributions.mjs writes. Null for anything but a whole year with something in it:
 * the window then stays in plain glass and nothing is said about it.
 */
export function readContributionYear(raw: unknown): ContributionYear | null {
  if (!isRecord(raw)) return null;
  const { from, to, total, weeks } = raw;
  if (typeof from !== "string" || typeof to !== "string" || !isCount(total) || total === 0) return null;
  if (!Array.isArray(weeks) || weeks.length < 1 || weeks.length > MOST_WEEKS || !weeks.every(isWeek)) return null;

  const [first, last] = [dayOf(from), dayOf(to)];
  const days = weeks.flat();
  const begins = days.findIndex((day) => day !== null);
  const ends = days.length - 1 - [...days].reverse().findIndex((day) => day !== null);
  if (first === null || last === null || begins < 0) return null;
  // Only the first week may begin late and only the last may end early, with every day between them counted
  if (begins >= WEEKDAYS || ends < days.length - WEEKDAYS || days.slice(begins, ends + 1).includes(null)) return null;
  if (begins !== new Date(first).getUTCDay() || ends - begins !== Math.round((last - first) / DAY_MS)) return null;
  if (days.reduce<number>((sum, day) => sum + (day ?? 0), 0) !== total) return null;

  return { from, to, total, weeks };
}
