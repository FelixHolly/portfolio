import { WORKS } from "../../core/content/works.content";
import { buildStops } from "./stops";

describe("buildStops", () => {
  it("walks entrance, the portrait, the skills, works, each work, visitors' book, correspondence, and out", () => {
    expect(buildStops(WORKS).map((stop) => stop.place)).toEqual([
      "entrance",
      "developer",
      "developer/skills",
      "works",
      "works/kuechenschelle",
      "works/wheelwallet",
      "works/reloo",
      "works/this-gallery",
      "visitors-book",
      "correspondence",
      "correspondence/exit",
    ]);
  });

  it("keeps every work stop in Room II and hands it its work", () => {
    const works = buildStops(WORKS).filter((stop) => stop.kind === "work");

    expect(works.map((stop) => stop.room.numeral)).toEqual(["II", "II", "II", "II"]);
    expect(works.map((stop) => stop.work?.slug)).toEqual(["kuechenschelle", "wheelwallet", "reloo", "this-gallery"]);
  });

  it("makes Room I two stops, and names only the second, which is not the room itself", () => {
    const stops = buildStops(WORKS);

    expect(stops.slice(1, 3).map((stop) => stop.room.numeral)).toEqual(["I", "I"]);
    expect(stops[1].room).toBe(stops[2].room);
    expect(stops[1].place).toBe(stops[1].room.id);
    expect(stops.slice(0, -1).map((stop) => stop.title)).toEqual([undefined, undefined, "Skills", ...stops.slice(3, -1).map(() => undefined)]);
  });

  it("ends in Room IV with a stop of its own after the letter, named as the exit", () => {
    const stops = buildStops(WORKS);
    const [letter, exit] = stops.slice(-2);

    expect(exit.kind).toBe("exit");
    expect(exit.title).toBe("The Exit");
    expect(exit.room).toBe(letter.room);
    expect(exit.room.numeral).toBe("IV");
    expect(letter.place).toBe(letter.room.id);
  });

  it("gives every stop a place of its own", () => {
    const places = buildStops(WORKS).map((stop) => stop.place);

    expect(new Set(places).size).toBe(places.length);
  });

  it("still has its seven stops when nothing hangs", () => {
    const stops = buildStops([]);

    expect(stops.map((stop) => stop.kind)).toEqual(["entrance", "developer", "skills", "works", "visitors-book", "correspondence", "exit"]);
    expect(stops.every((stop) => stop.work === undefined)).toBeTrue();
  });
});
