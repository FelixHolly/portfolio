import { isLogin, loginFrom, QUERY, reasonOf, serialise, snapshotFrom } from "../../../../../scripts/contribution-calendar.mjs";
import { CORRESPONDENCE } from "../../../core/content/correspondence.content";
import { readContributionYear } from "./contribution-year";

// The pure half of scripts/contributions.mjs, which refreshes the snapshot when the site is deployed.

interface Day {
  date: string;
  contributionCount: number;
}

/** GitHub's answer for a run of days from `from`, a week to each Sunday as GitHub cuts them. */
function answerFor(from: string, counts: readonly number[], total = counts.reduce((sum, count) => sum + count, 0)): unknown {
  const weeks: { contributionDays: Day[] }[] = [];
  counts.forEach((contributionCount, index) => {
    const day = new Date(Date.parse(`${from}T00:00:00Z`) + index * 86_400_000);
    if (day.getUTCDay() === 0 || weeks.length === 0) weeks.push({ contributionDays: [] });
    weeks[weeks.length - 1].contributionDays.push({ date: day.toISOString().slice(0, 10), contributionCount });
  });
  return { data: { user: { contributionsCollection: { contributionCalendar: { totalContributions: total, weeks } } } } };
}

/** The weeks of an answer, to break in a spec. */
function weeksOf(answer: unknown): { contributionDays: Day[] }[] {
  return (answer as { data: { user: { contributionsCollection: { contributionCalendar: { weeks: { contributionDays: Day[] }[] } } } } }).data.user
    .contributionsCollection.contributionCalendar.weeks;
}

/** A year of 365 days from a Wednesday: its first week begins late, its last ends early, 53 weeks in all. */
const FROM = "2025-11-26";
const COUNTS = Array.from({ length: 365 }, (_, day) => day % 4);
const TOTAL = COUNTS.reduce((sum, count) => sum + count, 0);
const year = () => answerFor(FROM, COUNTS);

describe("the contributions script", () => {
  describe("finding whom to ask about", () => {
    const entry = (label: string, href: string) => `    { label: "${label}", href: "${href}" },`;

    it("reads the login from the link the site labels GitHub", () => {
      const source = ["  links: [", ...CORRESPONDENCE.links.map((link) => entry(link.label, link.href)), "  ],"].join("\n");
      const href = CORRESPONDENCE.links.find((link) => link.label === "GitHub")?.href ?? "";

      expect(href).toContain("https://github.com/");
      expect(loginFrom(source)).toBe(href.split("/").pop() ?? "");
    });

    it("is not misled by another address at GitHub, wherever it stands in the file", () => {
      const source = ['  cvHref: "https://github.com/someone-else/a-repository",', entry("Source", "https://github.com/an-organisation"), entry("GitHub", "https://github.com/octo-cat/")].join("\n");

      expect(loginFrom(source)).toBe("octo-cat");
    });

    it("finds nobody where the labelled link is not a link to a profile", () => {
      expect(loginFrom("")).toBeNull();
      expect(loginFrom(entry("LinkedIn", "https://www.linkedin.com/in/someone"))).toBeNull();
      expect(loginFrom(entry("GitHub", "https://github.com/octo-cat/a-repository"))).toBeNull();
      expect(loginFrom(entry("GitHub", "https://github.com/"))).toBeNull();
      expect(loginFrom(entry("GitHub", "https://github.com/-not-a-login"))).toBeNull();
      expect(loginFrom(`${entry("GitHub", "https://example.com/octocat")}\n${entry("Other", "https://github.com/someone")}`)).toBeNull();
    });

    it("takes only what GitHub would take for a login", () => {
      for (const login of ["a", "octocat", "octo-cat", "A1-b2", "a".repeat(39)]) expect(isLogin(login)).withContext(login).toBeTrue();
      for (const login of ["", "-a", "a-", "a--b", "a b", "a/b", 'a"b', "a\n", "a".repeat(40), 7, null, undefined]) {
        expect(isLogin(login)).withContext(String(login)).toBeFalse();
      }
    });

    it("asks with the login as a variable, never written into the query", () => {
      expect(QUERY).toContain("query ($login: String!)");
      expect(QUERY).toContain("user(login: $login)");
      expect(QUERY).toContain("contributionCalendar");
      expect(QUERY).not.toContain('"');
    });
  });

  describe("reading GitHub's answer", () => {
    it("lays the days out a week to a row from Sunday, with nothing where the year has no day", () => {
      const snapshot = snapshotFrom(year());

      expect(snapshot.from).toBe("2025-11-26");
      expect(snapshot.to).toBe("2026-11-25");
      expect(snapshot.total).toBe(TOTAL);
      expect(snapshot.weeks.length).toBe(53);
      expect(snapshot.weeks[0]).toEqual([null, null, null, 0, 1, 2, 3]);
      expect(snapshot.weeks[1]).toEqual([0, 1, 2, 3, 0, 1, 2]);
      expect(snapshot.weeks[52]).toEqual([1, 2, 3, 0, null, null, null]);
      expect(snapshot.weeks.flat().filter((day) => day !== null).length).toBe(365);
    });

    it("reads a year of 54 weeks, which is what a year from a Saturday to a Tuesday is cut into", () => {
      const snapshot = snapshotFrom(answerFor("2025-11-22", Array.from({ length: 368 }, () => 1)));

      expect(snapshot.weeks.length).toBe(54);
      expect(snapshot.weeks[0]).toEqual([null, null, null, null, null, null, 1]);
      expect(snapshot.weeks[53]).toEqual([1, 1, 1, null, null, null, null]);
      expect(readContributionYear(JSON.parse(serialise(snapshot)))).toEqual(snapshot);
    });

    it("counts the 29th of February where the year has one", () => {
      const snapshot = snapshotFrom(answerFor("2027-11-24", Array.from({ length: 366 }, () => 2)));

      expect(snapshot.to).toBe("2028-11-23");
      expect(snapshot.total).toBe(732);
    });

    it("writes what the page reads back as the same year", () => {
      const snapshot = snapshotFrom(year());
      const written = serialise(snapshot);

      expect(JSON.parse(written)).toEqual(snapshot);
      expect(readContributionYear(JSON.parse(written))).toEqual(snapshot);
      expect(written.endsWith("\n")).toBeTrue();
      expect(written.split("\n").filter((line) => line.trim().startsWith("[")).length).withContext("a week to a line").toBe(53);
    });

    it("refuses an answer that is not a calendar", () => {
      for (const answer of [null, undefined, "", "<html>", 42, {}, { data: null }, { data: { user: {} } }, { data: { user: { contributionsCollection: { contributionCalendar: { weeks: "none" } } } } }]) {
        expect(() => snapshotFrom(answer)).withContext(JSON.stringify(answer)).toThrowError(/no calendar/);
      }
    });

    it("says so when GitHub refuses the query or knows no such user", () => {
      expect(() => snapshotFrom({ errors: [{ message: "Bad credentials" }] })).toThrowError(/refused the query: Bad credentials/);
      expect(() => snapshotFrom({ data: { user: null } })).toThrowError(/no such user/);
    });

    it("refuses a calendar that is not a year long: none of it, a few weeks of it, or more than a year", () => {
      expect(() => snapshotFrom(answerFor(FROM, []))).toThrowError(/0 weeks are not a year/);
      expect(() => snapshotFrom(answerFor(FROM, COUNTS.slice(0, 14)))).toThrowError(/3 weeks are not a year/);
      expect(() => snapshotFrom(answerFor("2025-01-05", Array.from({ length: 55 * 7 }, () => 1)))).toThrowError(/55 weeks are not a year/);
    });

    it("refuses a year with nothing in it, which the page would show as plain glass", () => {
      expect(() => snapshotFrom(answerFor(FROM, COUNTS.map(() => 0)))).toThrowError(/nothing in it/);
    });

    it("refuses a week that is not a week", () => {
      const tooLong = year();
      weeksOf(tooLong)[1].contributionDays.push(weeksOf(tooLong)[2].contributionDays.shift()!);
      const empty = year();
      weeksOf(empty).push({ contributionDays: [] });

      expect(() => snapshotFrom(tooLong)).toThrowError(/week 1 is not a week/);
      expect(() => snapshotFrom(empty)).toThrowError(/week 53 is not a week/);
    });

    it("refuses a day without a date the calendar has", () => {
      const undated = year();
      weeksOf(undated)[0].contributionDays[1].date = "tomorrow";
      const impossible = year();
      weeksOf(impossible)[0].contributionDays[1].date = "2026-02-30";

      expect(() => snapshotFrom(undated)).toThrowError(/no date/);
      expect(() => snapshotFrom(impossible)).toThrowError(/2026-02-30 is not a date/);
    });

    it("refuses days that do not follow one another", () => {
      const gap = year();
      weeksOf(gap)[1].contributionDays.splice(2, 1);
      const twice = year();
      weeksOf(twice)[1].contributionDays[2].date = weeksOf(twice)[1].contributionDays[1].date;

      expect(() => snapshotFrom(gap)).toThrowError(/does not follow the day before it/);
      expect(() => snapshotFrom(twice)).toThrowError(/does not follow the day before it/);
    });

    it("refuses weeks that are cut anywhere but at a Sunday", () => {
      const lateCut = year();
      weeksOf(lateCut)[0].contributionDays.push(weeksOf(lateCut)[1].contributionDays.shift()!);
      const earlyCut = year();
      // Into the last week, which is short enough to take another day and still be a week
      weeksOf(earlyCut)[52].contributionDays.unshift(weeksOf(earlyCut)[51].contributionDays.pop()!);

      expect(() => snapshotFrom(lateCut)).toThrowError(/week 0 runs past its Saturday/);
      expect(() => snapshotFrom(earlyCut)).toThrowError(/week 52 does not begin on a Sunday/);
    });

    it("refuses a count that is not a whole number of contributions", () => {
      for (const count of [-1, 1.5, Number.NaN, "3", null]) {
        const answer = year();
        (weeksOf(answer)[0].contributionDays[0] as { contributionCount: unknown }).contributionCount = count;

        expect(() => snapshotFrom(answer)).withContext(String(count)).toThrowError(/has no count/);
      }
    });

    it("refuses a total that is not what the days add up to", () => {
      expect(() => snapshotFrom(answerFor(FROM, COUNTS, TOTAL - 1))).toThrowError(new RegExp(`total of ${TOTAL - 1} is not the ${TOTAL}`));
    });
  });

  describe("saying why a refresh failed", () => {
    it("keeps to one line, so the reason cannot break out of the warning", () => {
      expect(reasonOf(new Error("first\nsecond\r\n\tthird"))).toBe("first second third");
    });

    it("leaves nothing that the workflow's log would take for a command", () => {
      expect(reasonOf(new Error("refused\n::error::deploy failed"))).not.toContain("::");
      expect(reasonOf("::add-mask::x")).not.toContain("::");
    });

    it("never repeats the token, should an error quote it", () => {
      const reason = reasonOf(new Error("invalid header value: Bearer s3cret-token"), "s3cret-token");

      expect(reason).not.toContain("s3cret-token");
      expect(reason).toContain("[token]");
    });

    it("cuts a long reason short, and says something for anything thrown", () => {
      expect(reasonOf(new Error("x".repeat(5000))).length).toBe(200);
      expect(reasonOf("just a string")).toBe("just a string");
      expect(reasonOf(undefined)).toBe("undefined");
    });
  });
});
