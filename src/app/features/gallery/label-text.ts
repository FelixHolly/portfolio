import { Work } from "../../core/content/work.model";
import { GalleryStop } from "./stops";

const COUNT_WORDS = ["no", "one", "two", "three", "four", "five", "six"];

const KIND_NOUNS: Record<Work["kind"], readonly [singular: string, plural: string]> = {
  commission: ["commission", "commissions"],
  study: ["study", "studies"],
  "self-portrait": ["self-portrait", "self-portraits"],
};

/** Text of the link to the following stop; empty at the entrance and at the last stop. */
export function nextStopLabel(stops: readonly GalleryStop[], index: number): string {
  const next = stops[index + 1];
  if (index === 0 || !next) return "";
  if (next.work) return `Next: ${next.work.title}`;

  // A further stop in the same room is named by its own title instead of the room's.
  const isSameRoom = next.room === stops[index].room;
  return next.title && isSameRoom
    ? `Continue to ${next.title}`
    : `Continue to Room ${next.room.numeral}, ${next.room.name}`;
}

/** Counts the works by kind, e.g. "Two studies and one self-portrait hang on this wall." */
export function summariseWorks(works: readonly Work[]): string {
  const counts = Object.entries(KIND_NOUNS).flatMap(([kind, [singular, plural]]) => {
    const total = works.filter((work) => work.kind === kind).length;
    if (total === 0) return [];
    return [`${COUNT_WORDS[total] ?? total} ${total === 1 ? singular : plural}`];
  });
  if (counts.length === 0) return "";

  const last = counts[counts.length - 1];
  const list = counts.length > 1 ? `${counts.slice(0, -1).join(", ")} and ${last}` : last;
  const verb = works.length === 1 ? "hangs" : "hang";
  return `${list[0].toUpperCase()}${list.slice(1)} ${verb} on this wall.`;
}
