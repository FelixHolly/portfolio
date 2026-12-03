// Pure helpers for contributions.mjs. They use no network or file access, so specs can run them
// in the browser.

const LOGIN_PATTERN = /^[A-Za-z\d](?:[A-Za-z\d]|-(?=[A-Za-z\d])){0,38}$/;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 86_400_000;
const DAYS_PER_WEEK = 7;
/** A year spans 53 or 54 calendar weeks; fewer than 52 means a truncated response. */
const MIN_WEEKS = 52;
const MAX_WEEKS = 54;
const MAX_REASON_LENGTH = 200;

export const QUERY = `query ($login: String!) {
  user(login: $login) {
    contributionsCollection {
      contributionCalendar {
        totalContributions
        weeks { contributionDays { date contributionCount } }
      }
    }
  }
}`;

export function isLogin(value) {
  return typeof value === "string" && LOGIN_PATTERN.test(value);
}

/**
 * Returns the login from the profile link labelled "GitHub" in the content file, or null. Other
 * github.com links, such as repository URLs, are ignored.
 */
export function extractGitHubLogin(source) {
  const found =
    /label:\s*["']GitHub["'][^{}]*?href:\s*["']https:\/\/github\.com\/([A-Za-z\d-]+)\/?["']/.exec(
      String(source)
    );
  return found && isLogin(found[1]) ? found[1] : null;
}

/** Formats an error for the Actions log: one line, token redacted, no "::" workflow commands. */
export function formatFailureReason(error, token) {
  const message = String(error instanceof Error ? error.message : error);
  const redacted = token ? message.replaceAll(token, "[token]") : message;
  return redacted.replace(/\s+/g, " ").replaceAll("::", ": ").slice(0, MAX_REASON_LENGTH);
}

function fail(reason) {
  throw new Error(reason);
}

/** Parses a YYYY-MM-DD date to UTC milliseconds, rejecting dates that do not exist. */
function parseDay(date) {
  if (typeof date !== "string" || !DATE_PATTERN.test(date)) fail("a day has no date");
  const time = Date.parse(`${date}T00:00:00Z`);
  // Some engines roll an invalid day such as 02-30 over into the next month instead of failing.
  if (Number.isNaN(time) || new Date(time).toISOString().slice(0, 10) !== date) {
    fail(`${date} is not a date`);
  }
  return time;
}

/**
 * Converts the GraphQL response to a snapshot: seven counts per week from Sunday, null for days
 * outside the range. Throws with a reason if the calendar is incomplete or inconsistent.
 */
export function parseSnapshot(answer) {
  if (Array.isArray(answer?.errors) && answer.errors.length) {
    fail(`GitHub refused the query: ${answer.errors[0]?.message}`);
  }
  if (answer?.data?.user === null) fail("GitHub knows no such user");
  const calendar = answer?.data?.user?.contributionsCollection?.contributionCalendar;
  if (!Array.isArray(calendar?.weeks)) fail("the answer holds no calendar");
  if (calendar.weeks.length < MIN_WEEKS || calendar.weeks.length > MAX_WEEKS) {
    fail(`${calendar.weeks.length} weeks are not a year`);
  }

  let sum = 0;
  let previousTime;
  const dates = [];
  const weeks = calendar.weeks.map((week, weekIndex) => {
    const days = week?.contributionDays;
    if (!Array.isArray(days) || days.length < 1 || days.length > DAYS_PER_WEEK) {
      fail(`week ${weekIndex} is not a week`);
    }
    const row = Array.from({ length: DAYS_PER_WEEK }, () => null);

    days.forEach((day, dayIndex) => {
      const time = parseDay(day?.date);
      const count = day.contributionCount;
      if (!Number.isSafeInteger(count) || count < 0) fail(`${day.date} has no count`);
      if (previousTime !== undefined && time !== previousTime + DAY_MS) {
        fail(`${day.date} does not follow the day before it`);
      }
      const weekday = new Date(time).getUTCDay();
      // Only the first week may start after Sunday.
      if (dayIndex === 0 && weekday !== 0 && weekIndex > 0) {
        fail(`week ${weekIndex} does not begin on a Sunday`);
      }
      if (dayIndex > 0 && weekday === 0) fail(`week ${weekIndex} runs past its Saturday`);
      row[weekday] = count;
      sum += count;
      previousTime = time;
      dates.push(day.date);
    });
    return row;
  });

  if (calendar.totalContributions !== sum) {
    fail(`the total of ${calendar.totalContributions} is not the ${sum} its days add up to`);
  }
  // The site treats an empty year as missing data, so it must not replace an existing snapshot.
  if (sum === 0) fail("the year has nothing in it");
  return { from: dates[0], to: dates[dates.length - 1], total: sum, weeks };
}

/** Serialises one week per line, so the file reads as a calendar and diffs line by line. */
export function serialise({ from, to, total, weeks }) {
  const rows = weeks.map((week) => `    ${JSON.stringify(week).replaceAll(",", ", ")}`);
  return `{\n  "from": "${from}",\n  "to": "${to}",\n  "total": ${total},\n  "weeks": [\n${rows.join(",\n")}\n  ]\n}\n`;
}
