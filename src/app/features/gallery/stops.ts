import { Work } from "../../core/content/work.model";
import { EXIT, Room, ROOMS, SKILLS, workPlace } from "../../core/place/places";

export type StopKind =
  | "entrance"
  | "developer"
  | "skills"
  | "works"
  | "work"
  | "visitors-book"
  | "correspondence"
  | "exit";

export interface GalleryStop {
  place: string;
  room: Room;
  kind: StopKind;
  /** Set for a stop that shares its room with other stops and therefore has its own name. */
  title?: string;
  work?: Work;
}

/** The stops in route order. The scene lays out its camera poses in the same order. */
export function buildStops(works: readonly Work[]): GalleryStop[] {
  const [entrance, developer, worksRoom, visitorsBook, correspondence] = ROOMS;

  return [
    { place: entrance.id, room: entrance, kind: "entrance" },
    { place: developer.id, room: developer, kind: "developer" },
    { place: SKILLS.id, room: developer, kind: "skills", title: SKILLS.name },
    { place: worksRoom.id, room: worksRoom, kind: "works" },
    ...works.map(
      (work): GalleryStop => ({ place: workPlace(work.slug), room: worksRoom, kind: "work", work })
    ),
    { place: visitorsBook.id, room: visitorsBook, kind: "visitors-book" },
    { place: correspondence.id, room: correspondence, kind: "correspondence" },
    { place: EXIT.id, room: correspondence, kind: "exit", title: EXIT.name },
  ];
}
