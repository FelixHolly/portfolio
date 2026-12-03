export interface Room {
  /** Place id of the room; also the id of its stop in the gallery. */
  id: string;
  numeral: "" | "I" | "II" | "III" | "IV";
  name: string;
  /** Plain navigation label, e.g. "About" for "The Developer". */
  navLabel: string;
  /** Section id of the room in the catalogue view. */
  catalogueId: string;
}

export const ROOMS = [
  { id: "entrance", numeral: "", name: "Entrance", navLabel: "Home", catalogueId: "home" },
  { id: "developer", numeral: "I", name: "The Developer", navLabel: "About", catalogueId: "about" },
  { id: "works", numeral: "II", name: "The Works", navLabel: "Work", catalogueId: "projects" },
  {
    id: "visitors-book",
    numeral: "III",
    name: "Visitors' Book",
    navLabel: "References",
    catalogueId: "visitors-book",
  },
  {
    id: "correspondence",
    numeral: "IV",
    name: "Correspondence",
    navLabel: "Contact",
    catalogueId: "contact",
  },
] as const satisfies readonly Room[];

const ENTRANCE = ROOMS[0];
const WORKS_ROOM = ROOMS[2];

/** Place inside Room I with its own URL hash and document title. */
export const SKILLS = { id: "developer/skills", room: "developer", name: "Skills" } as const;
/** Last stop of the gallery, inside Room IV, with its own URL hash and document title. */
export const EXIT = {
  id: "correspondence/exit",
  room: "correspondence",
  name: "The Exit",
} as const;
const NESTED_PLACES = [SKILLS, EXIT] as const;

/** Document title for places without their own; must match the <title> in index.html. */
export const BASE_TITLE = "Felix Hollndonner, Technical Lead and Full-Stack Developer";

const WORK_PLACE_PATTERN = /^works[/-](.+)$/;

/** Place id of a work, e.g. "works/reloo". */
export function workPlace(slug: string): string {
  return `works/${slug}`;
}

/**
 * Resolves a URL hash from either view (stop id, catalogue section id or legacy link) to a place
 * id. Returns null for unknown or malformed hashes.
 */
export function placeFromHash(hash: string, workSlugs: readonly string[]): string | null {
  let id: string;
  try {
    id = decodeURIComponent(hash.replace(/^#/, ""));
  } catch {
    return null;
  }

  const room = ROOMS.find((candidate) => candidate.id === id || candidate.catalogueId === id);
  if (room) return room.id;
  if (NESTED_PLACES.some((nested) => nested.id === id)) return id;

  const slug = WORK_PLACE_PATTERN.exec(id)?.[1];
  return slug && workSlugs.includes(slug) ? workPlace(slug) : null;
}

/** Returns the room that contains a place; unknown places resolve to the entrance. */
export function roomOf(place: string): Room {
  if (WORK_PLACE_PATTERN.test(place)) return WORKS_ROOM;
  const id = NESTED_PLACES.find((nested) => nested.id === place)?.room ?? place;
  return ROOMS.find((room) => room.id === id) ?? ENTRANCE;
}

/** Document title for a place. `workTitles` is keyed by slug; unknown places get BASE_TITLE. */
export function titleFor(place: string, workTitles: Readonly<Record<string, string>>): string {
  const slug = WORK_PLACE_PATTERN.exec(place)?.[1];
  // The entrance has no numeral and uses the site title.
  const room = ROOMS.find((candidate) => candidate.numeral && candidate.id === place);
  const nested = NESTED_PLACES.find((candidate) => candidate.id === place);
  const name =
    slug && Object.hasOwn(workTitles, slug) ? workTitles[slug] : (nested?.name ?? room?.name);
  return name ? `${name} - Felix Hollndonner` : BASE_TITLE;
}

/** Catalogue section id (URL fragment) that shows the given place. */
export function catalogueAnchor(place: string): string {
  const slug = WORK_PLACE_PATTERN.exec(place)?.[1];
  return slug ? `works-${slug}` : roomOf(place).catalogueId;
}
