// Refreshes the GitHub contribution snapshot shown in Room IV:
// GITHUB_TOKEN=... node scripts/contributions.mjs [login]
// On any failure the snapshot is left unchanged and the exit code is 0, so a deploy never fails.
import { readFile, rename, rm, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const CONTENT_FILE = resolve(ROOT, "src/app/core/content/correspondence.content.ts");
const SNAPSHOT_FILE = resolve(ROOT, "public/assets/data/contributions.json");
const GRAPHQL_URL = "https://api.github.com/graphql";
const TIMEOUT_MS = 20_000;

async function refresh({ isLogin, loginFrom, QUERY, serialise, snapshotFrom }, token) {
  if (!token) throw new Error("GITHUB_TOKEN is not set");
  const login = process.argv[2] ?? loginFrom(await readFile(CONTENT_FILE, "utf8"));
  if (!isLogin(login)) throw new Error("no GitHub login to ask for");

  const response = await fetch(GRAPHQL_URL, {
    method: "POST",
    headers: {
      authorization: `Bearer ${token}`,
      "content-type": "application/json",
      "user-agent": "contribution-window",
    },
    // The login is passed as a GraphQL variable, never interpolated into the query.
    body: JSON.stringify({ query: QUERY, variables: { login } }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`GitHub answered ${response.status}`);
  const snapshot = snapshotFrom(await response.json());

  // Written to a draft and renamed, so an interrupted write leaves the old snapshot intact.
  const draft = `${SNAPSHOT_FILE}.draft`;
  try {
    await writeFile(draft, serialise(snapshot));
    await rename(draft, SNAPSHOT_FILE);
  } finally {
    // A leftover draft in public/ would be deployed with the site.
    await rm(draft, { force: true });
  }
  return snapshot;
}

function warnNotRefreshed(reason) {
  const prefix = process.env.GITHUB_ACTIONS ? "::warning::" : "warning: ";
  console.warn(`${prefix}contributions not refreshed, the snapshot stays as it is (${reason})`);
}

const token = process.env.GITHUB_TOKEN;
try {
  // Imported dynamically, so that a module that fails to load still ends in the warning below.
  const calendar = await import("./contribution-calendar.mjs");
  try {
    const { from, to, total, weeks } = await refresh(calendar, token);
    console.log(`contributions: ${total} from ${from} to ${to}, in ${weeks.length} weeks`);
  } catch (error) {
    warnNotRefreshed(calendar.reasonOf(error, token));
  }
} catch {
  warnNotRefreshed("the script could not be loaded");
}
