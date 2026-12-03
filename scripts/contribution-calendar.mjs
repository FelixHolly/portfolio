// What contributions.mjs knows without the network or the disk, so that the specs can run it in a browser.

const LOGIN = /^[A-Za-z\d](?:[A-Za-z\d]|-(?=[A-Za-z\d])){0,38}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 86_400_000;
const WEEKDAYS = 7;
/** A year is 53 weeks, or 54 when it begins and ends in the middle of one; anything under 52 is a calendar cut short. */
const WEEKS = { least: 52, most: 54 };
const REASON_LENGTH = 200;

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
  return typeof value === "string" && LOGIN.test(value);
}

/**
 * The login in the link the site labels "GitHub", or null. Only that entry and only a link to a profile:
 * another github.com address in the file, such as a repository's, must not be taken for the owner.
 */
export function loginFrom(source) {
  const found =
    /label:\s*["']GitHub["'][^{}]*?href:\s*["']https:\/\/github\.com\/([A-Za-z\d-]+)\/?["']/.exec(
      String(source)
    );
  return found && isLogin(found[1]) ? found[1] : null;
}

/** Why a refresh failed, fit for a workflow's log: one line, no "::" that could pass for a command, and never the token. */
export function reasonOf(error, token) {
  const said = String(error instanceof Error ? error.message : error);
  const kept = token ? said.replaceAll(token, "[token]") : said;
  return kept.replace(/\s+/g, " ").replaceAll("::", ": ").slice(0, REASON_LENGTH);
}

function refuse(reason) {
  throw new Error(reason);
}

function dayOf(date) {
  if (typeof date !== "string" || !DATE.test(date)) refuse("a day has no date");
  const time = Date.parse(`${date}T00:00:00Z`);
  // A date the calendar does not have, such as the 30th of February, is read as some other day
  if (Number.isNaN(time) || new Date(time).toISOString().slice(0, 10) !== date)
    refuse(`${date} is not a date`);
  return time;
}

/**
 * Turns GitHub's answer to QUERY into the snapshot: a row of seven counts per week from Sunday, null for a day
 * outside the year. Throws with the reason when the answer is anything but a whole calendar.
 */
export function snapshotFrom(answer) {
  if (Array.isArray(answer?.errors) && answer.errors.length)
    refuse(`GitHub refused the query: ${answer.errors[0]?.message}`);
  if (answer?.data?.user === null) refuse("GitHub knows no such user");
  const calendar = answer?.data?.user?.contributionsCollection?.contributionCalendar;
  if (!Array.isArray(calendar?.weeks)) refuse("the answer holds no calendar");
  if (calendar.weeks.length < WEEKS.least || calendar.weeks.length > WEEKS.most)
    refuse(`${calendar.weeks.length} weeks are not a year`);

  let sum = 0;
  let last;
  const dates = [];
  const weeks = calendar.weeks.map((week, index) => {
    const days = week?.contributionDays;
    if (!Array.isArray(days) || days.length < 1 || days.length > WEEKDAYS)
      refuse(`week ${index} is not a week`);
    const row = Array.from({ length: WEEKDAYS }, () => null);

    days.forEach((day, place) => {
      const time = dayOf(day?.date);
      const count = day.contributionCount;
      if (!Number.isSafeInteger(count) || count < 0) refuse(`${day.date} has no count`);
      if (last !== undefined && time !== last + DAY_MS)
        refuse(`${day.date} does not follow the day before it`);
      const weekday = new Date(time).getUTCDay();
      // Only the first week may begin after Sunday
      if (place === 0 && weekday !== 0 && index > 0)
        refuse(`week ${index} does not begin on a Sunday`);
      if (place > 0 && weekday === 0) refuse(`week ${index} runs past its Saturday`);
      row[weekday] = count;
      sum += count;
      last = time;
      dates.push(day.date);
    });
    return row;
  });

  if (calendar.totalContributions !== sum)
    refuse(`the total of ${calendar.totalContributions} is not the ${sum} its days add up to`);
  // The page takes an empty year for no year, so writing one would trade a good snapshot for plain glass
  if (sum === 0) refuse("the year has nothing in it");
  return { from: dates[0], to: dates[dates.length - 1], total: sum, weeks };
}

/** One week to a line, so that a refreshed snapshot reads as a calendar and changes line by line. */
export function serialise({ from, to, total, weeks }) {
  const rows = weeks.map((week) => `    ${JSON.stringify(week).replaceAll(",", ", ")}`);
  return `{\n  "from": "${from}",\n  "to": "${to}",\n  "total": ${total},\n  "weeks": [\n${rows.join(",\n")}\n  ]\n}\n`;
}
