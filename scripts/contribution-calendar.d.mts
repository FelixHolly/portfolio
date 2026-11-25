/** The snapshot as it is written to public/assets/data/contributions.json. */
export interface Snapshot {
  from: string;
  to: string;
  total: number;
  weeks: (number | null)[][];
}

export const QUERY: string;
export function isLogin(value: unknown): value is string;
export function loginFrom(source: string): string | null;
export function reasonOf(error: unknown, token?: string): string;
export function snapshotFrom(answer: unknown): Snapshot;
export function serialise(snapshot: Snapshot): string;
