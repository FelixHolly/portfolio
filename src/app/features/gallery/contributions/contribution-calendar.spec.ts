import {
  extractGitHubLogin,
  formatFailureReason,
  isLogin,
  parseSnapshot,
  QUERY,
  serialise,
} from "../../../../../scripts/contribution-calendar.mjs";
import { CORRESPONDENCE } from "../../../core/content/correspondence.content";
import { readContributionYear } from "./contribution-year";

// Pure functions behind scripts/contributions.mjs, which refreshes the snapshot on deploy.

interface Day {
  date: string;
  contributionCount: number;
}

/** A GitHub GraphQL response for consecutive days from `from`, with weeks starting on Sunday. */
function answerFor(
  from: string,
  counts: readonly number[],
  total = counts.reduce((sum, count) => sum + count, 0)
): unknown {
  const weeks: { contributionDays: Day[] }[] = [];
  counts.forEach((contributionCount, index) => {
    const day = new Date(Date.parse(`${from}T00:00:00Z`) + index * 86_400_000);
    if (day.getUTCDay() === 0 || weeks.length === 0) weeks.push({ contributionDays: [] });
    weeks[weeks.length - 1].contributionDays.push({
      date: day.toISOString().slice(0, 10),
      contributionCount,
    });
  });
  return {
    data: {
      user: {
        contributionsCollection: { contributionCalendar: { totalContributions: total, weeks } },
      },
    },
  };
}

/** Returns the weeks of a response, for specs that corrupt them. */
function weeksOf(answer: unknown): { contributionDays: Day[] }[] {
  return (
    answer as {
      data: {
        user: {
          contributionsCollection: {
            contributionCalendar: { weeks: { contributionDays: Day[] }[] };
          };
        };
      };
    }
  ).data.user.contributionsCollection.contributionCalendar.weeks;
}

/** 365 days from a Wednesday: 53 weeks, the first starting late and the last ending early. */
const FROM = "2025-11-26";
const COUNTS = Array.from({ length: 365 }, (_, day) => day % 4);
const TOTAL = COUNTS.reduce((sum, count) => sum + count, 0);
const year = () => answerFor(FROM, COUNTS);

describe("contribution-calendar script", () => {
  describe("finding the GitHub login", () => {
    const entry = (label: string, href: string) => `    { label: "${label}", href: "${href}" },`;

    it("reads the login from the link labelled GitHub", () => {
      const source = [
        "  links: [",
        ...CORRESPONDENCE.links.map((link) => entry(link.label, link.href)),
        "  ],",
      ].join("\n");
      const href = CORRESPONDENCE.links.find((link) => link.label === "GitHub")?.href ?? "";

      expect(href).toContain("https://github.com/");
      expect(extractGitHubLogin(source)).toBe(href.split("/").pop() ?? "");
    });

    it("ignores other GitHub URLs anywhere in the file", () => {
      const source = [
        '  cvHref: "https://github.com/someone-else/a-repository",',
        entry("Source", "https://github.com/an-organisation"),
        entry("GitHub", "https://github.com/octo-cat/"),
      ].join("\n");

      expect(extractGitHubLogin(source)).toBe("octo-cat");
    });

    it("returns null when the GitHub link is not a profile URL", () => {
      expect(extractGitHubLogin("")).toBeNull();
      expect(
        extractGitHubLogin(entry("LinkedIn", "https://www.linkedin.com/in/someone"))
      ).toBeNull();
      expect(
        extractGitHubLogin(entry("GitHub", "https://github.com/octo-cat/a-repository"))
      ).toBeNull();
      expect(extractGitHubLogin(entry("GitHub", "https://github.com/"))).toBeNull();
      expect(extractGitHubLogin(entry("GitHub", "https://github.com/-not-a-login"))).toBeNull();
      expect(
        extractGitHubLogin(
          `${entry("GitHub", "https://example.com/octocat")}\n${entry("Other", "https://github.com/someone")}`
        )
      ).toBeNull();
    });

    it("accepts only valid GitHub logins", () => {
      for (const login of ["a", "octocat", "octo-cat", "A1-b2", "a".repeat(39)])
        expect(isLogin(login)).withContext(login).toBeTrue();
      for (const login of [
        "",
        "-a",
        "a-",
        "a--b",
        "a b",
        "a/b",
        'a"b',
        "a\n",
        "a".repeat(40),
        7,
        null,
        undefined,
      ]) {
        expect(isLogin(login)).withContext(String(login)).toBeFalse();
      }
    });

    it("passes the login as a GraphQL variable, not inside the query", () => {
      expect(QUERY).toContain("query ($login: String!)");
      expect(QUERY).toContain("user(login: $login)");
      expect(QUERY).toContain("contributionCalendar");
      expect(QUERY).not.toContain('"');
    });
  });

  describe("parsing the GitHub response", () => {
    it("lays out one week per row from Sunday, with null outside the year", () => {
      const snapshot = parseSnapshot(year());

      expect(snapshot.from).toBe("2025-11-26");
      expect(snapshot.to).toBe("2026-11-25");
      expect(snapshot.total).toBe(TOTAL);
      expect(snapshot.weeks.length).toBe(53);
      expect(snapshot.weeks[0]).toEqual([null, null, null, 0, 1, 2, 3]);
      expect(snapshot.weeks[1]).toEqual([0, 1, 2, 3, 0, 1, 2]);
      expect(snapshot.weeks[52]).toEqual([1, 2, 3, 0, null, null, null]);
      expect(snapshot.weeks.flat().filter((day) => day !== null).length).toBe(365);
    });

    it("accepts a 54-week year, as from a Saturday to a Tuesday", () => {
      const snapshot = parseSnapshot(
        answerFor(
          "2025-11-22",
          Array.from({ length: 368 }, () => 1)
        )
      );

      expect(snapshot.weeks.length).toBe(54);
      expect(snapshot.weeks[0]).toEqual([null, null, null, null, null, null, 1]);
      expect(snapshot.weeks[53]).toEqual([1, 1, 1, null, null, null, null]);
      expect(readContributionYear(JSON.parse(serialise(snapshot)))).toEqual(snapshot);
    });

    it("includes 29 February in a leap year", () => {
      const snapshot = parseSnapshot(
        answerFor(
          "2027-11-24",
          Array.from({ length: 366 }, () => 2)
        )
      );

      expect(snapshot.to).toBe("2028-11-23");
      expect(snapshot.total).toBe(732);
    });

    it("serialises a snapshot that readContributionYear reads back unchanged", () => {
      const snapshot = parseSnapshot(year());
      const written = serialise(snapshot);

      expect(JSON.parse(written)).toEqual(snapshot);
      expect(readContributionYear(JSON.parse(written))).toEqual(snapshot);
      expect(written.endsWith("\n")).toBeTrue();
      expect(written.split("\n").filter((line) => line.trim().startsWith("[")).length)
        .withContext("one week per line")
        .toBe(53);
    });

    it("rejects a response without a calendar", () => {
      for (const answer of [
        null,
        undefined,
        "",
        "<html>",
        42,
        {},
        { data: null },
        { data: { user: {} } },
        {
          data: { user: { contributionsCollection: { contributionCalendar: { weeks: "none" } } } },
        },
      ]) {
        expect(() => parseSnapshot(answer))
          .withContext(JSON.stringify(answer))
          .toThrowError(/no calendar/);
      }
    });

    it("reports GraphQL errors and unknown users", () => {
      expect(() => parseSnapshot({ errors: [{ message: "Bad credentials" }] })).toThrowError(
        /refused the query: Bad credentials/
      );
      expect(() => parseSnapshot({ data: { user: null } })).toThrowError(/no such user/);
    });

    it("rejects a calendar shorter or longer than a year", () => {
      expect(() => parseSnapshot(answerFor(FROM, []))).toThrowError(/0 weeks are not a year/);
      expect(() => parseSnapshot(answerFor(FROM, COUNTS.slice(0, 14)))).toThrowError(
        /3 weeks are not a year/
      );
      expect(() =>
        parseSnapshot(
          answerFor(
            "2025-01-05",
            Array.from({ length: 55 * 7 }, () => 1)
          )
        )
      ).toThrowError(/55 weeks are not a year/);
    });

    it("rejects a year without contributions", () => {
      expect(() =>
        parseSnapshot(
          answerFor(
            FROM,
            COUNTS.map(() => 0)
          )
        )
      ).toThrowError(/nothing in it/);
    });

    it("rejects a week with the wrong number of days", () => {
      const tooLong = year();
      weeksOf(tooLong)[1].contributionDays.push(weeksOf(tooLong)[2].contributionDays.shift()!);
      const empty = year();
      weeksOf(empty).push({ contributionDays: [] });

      expect(() => parseSnapshot(tooLong)).toThrowError(/week 1 is not a week/);
      expect(() => parseSnapshot(empty)).toThrowError(/week 53 is not a week/);
    });

    it("rejects a missing or invalid date", () => {
      const undated = year();
      weeksOf(undated)[0].contributionDays[1].date = "tomorrow";
      const impossible = year();
      weeksOf(impossible)[0].contributionDays[1].date = "2026-02-30";

      expect(() => parseSnapshot(undated)).toThrowError(/no date/);
      expect(() => parseSnapshot(impossible)).toThrowError(/2026-02-30 is not a date/);
    });

    it("rejects gaps and repeated days", () => {
      const gap = year();
      weeksOf(gap)[1].contributionDays.splice(2, 1);
      const twice = year();
      weeksOf(twice)[1].contributionDays[2].date = weeksOf(twice)[1].contributionDays[1].date;

      expect(() => parseSnapshot(gap)).toThrowError(/does not follow the day before it/);
      expect(() => parseSnapshot(twice)).toThrowError(/does not follow the day before it/);
    });

    it("rejects weeks that do not start on Sunday", () => {
      const lateCut = year();
      weeksOf(lateCut)[0].contributionDays.push(weeksOf(lateCut)[1].contributionDays.shift()!);
      const earlyCut = year();
      // The last week is short enough to take one more day and still have at most seven.
      weeksOf(earlyCut)[52].contributionDays.unshift(weeksOf(earlyCut)[51].contributionDays.pop()!);

      expect(() => parseSnapshot(lateCut)).toThrowError(/week 0 runs past its Saturday/);
      expect(() => parseSnapshot(earlyCut)).toThrowError(/week 52 does not begin on a Sunday/);
    });

    it("rejects a count that is not a non-negative integer", () => {
      for (const count of [-1, 1.5, Number.NaN, "3", null]) {
        const answer = year();
        (
          weeksOf(answer)[0].contributionDays[0] as { contributionCount: unknown }
        ).contributionCount = count;

        expect(() => parseSnapshot(answer))
          .withContext(String(count))
          .toThrowError(/has no count/);
      }
    });

    it("rejects a total that differs from the sum of the days", () => {
      expect(() => parseSnapshot(answerFor(FROM, COUNTS, TOTAL - 1))).toThrowError(
        new RegExp(`total of ${TOTAL - 1} is not the ${TOTAL}`)
      );
    });
  });

  describe("formatFailureReason", () => {
    it("collapses the reason to one line", () => {
      expect(formatFailureReason(new Error("first\nsecond\r\n\tthird"))).toBe("first second third");
    });

    it("strips '::' so the reason cannot inject workflow commands", () => {
      expect(formatFailureReason(new Error("refused\n::error::deploy failed"))).not.toContain("::");
      expect(formatFailureReason("::add-mask::x")).not.toContain("::");
    });

    it("masks the token if the error contains it", () => {
      const reason = formatFailureReason(
        new Error("invalid header value: Bearer s3cret-token"),
        "s3cret-token"
      );

      expect(reason).not.toContain("s3cret-token");
      expect(reason).toContain("[token]");
    });

    it("truncates to 200 characters and stringifies any thrown value", () => {
      expect(formatFailureReason(new Error("x".repeat(5000))).length).toBe(200);
      expect(formatFailureReason("just a string")).toBe("just a string");
      expect(formatFailureReason(undefined)).toBe("undefined");
    });
  });
});
