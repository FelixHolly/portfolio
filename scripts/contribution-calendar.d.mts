/** Contribution data as stored in public/assets/data/contributions.json. */
export interface Snapshot {
  from: string;
  to: string;
  total: number;
  weeks: (number | null)[][];
}

export const QUERY: string;
export function isLogin(value: unknown): value is string;
export function extractGitHubLogin(source: string): string | null;
export function formatFailureReason(error: unknown, token?: string): string;
export function parseSnapshot(answer: unknown): Snapshot;
export function serialise(snapshot: Snapshot): string;
