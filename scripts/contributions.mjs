// Refreshes the year the window of Room IV is glazed with: GITHUB_TOKEN=... node scripts/contributions.mjs [login]
// Whatever goes wrong, the snapshot stays as it is and the exit code is 0: a deploy must never fail over this.
import { readFile, rename, rm, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const LINKS = resolve(ROOT, "src/app/core/content/correspondence.content.ts");
const SNAPSHOT = resolve(ROOT, "public/assets/data/contributions.json");
const API = "https://api.github.com/graphql";
const TIMEOUT_MS = 20_000;

async function refresh({ isLogin, loginFrom, QUERY, serialise, snapshotFrom }, token) {
  if (!token) throw new Error("GITHUB_TOKEN is not set");
  const login = process.argv[2] ?? loginFrom(await readFile(LINKS, "utf8"));
  if (!isLogin(login)) throw new Error("no GitHub login to ask for");

  const response = await fetch(API, {
    method: "POST",
    headers: {
      authorization: `Bearer ${token}`,
      "content-type": "application/json",
      "user-agent": "contribution-window",
    },
    // The login travels as a variable, never as part of the query's text
    body: JSON.stringify({ query: QUERY, variables: { login } }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`GitHub answered ${response.status}`);
  const snapshot = snapshotFrom(await response.json());

  // Written beside the snapshot and moved over it, so a write cut short leaves the old one whole
  const draft = `${SNAPSHOT}.draft`;
  try {
    await writeFile(draft, serialise(snapshot));
    await rename(draft, SNAPSHOT);
  } finally {
    // A draft left behind would be built into the site with everything else in public/
    await rm(draft, { force: true });
  }
  return snapshot;
}

const token = process.env.GITHUB_TOKEN;
const mark = process.env.GITHUB_ACTIONS ? "::warning::" : "warning: ";
try {
  // Loaded here and not at the top, so that even a broken half of this script ends in the warning below
  const calendar = await import("./contribution-calendar.mjs");
  try {
    const { from, to, total, weeks } = await refresh(calendar, token);
    console.log(`contributions: ${total} from ${from} to ${to}, in ${weeks.length} weeks`);
  } catch (error) {
    console.warn(
      `${mark}contributions not refreshed, the snapshot stays as it is (${calendar.reasonOf(error, token)})`
    );
  }
} catch {
  console.warn(
    `${mark}contributions not refreshed, the snapshot stays as it is (the script could not be loaded)`
  );
}
