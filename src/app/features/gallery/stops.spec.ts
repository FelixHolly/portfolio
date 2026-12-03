import { WORKS } from "../../core/content/works.content";
import { buildStops } from "./stops";

describe("buildStops", () => {
  it("builds the stops in route order, with one stop per work", () => {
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

  it("places every work stop in Room II with its work", () => {
    const works = buildStops(WORKS).filter((stop) => stop.kind === "work");

    expect(works.map((stop) => stop.room.numeral)).toEqual(["II", "II", "II", "II"]);
    expect(works.map((stop) => stop.work?.slug)).toEqual([
      "kuechenschelle",
      "wheelwallet",
      "reloo",
      "this-gallery",
    ]);
  });

  it("gives Room I two stops and a title only to the second", () => {
    const stops = buildStops(WORKS);

    expect(stops.slice(1, 3).map((stop) => stop.room.numeral)).toEqual(["I", "I"]);
    expect(stops[1].room).toBe(stops[2].room);
    expect(stops[1].place).toBe(stops[1].room.id);
    expect(stops.slice(0, -1).map((stop) => stop.title)).toEqual([
      undefined,
      undefined,
      "Skills",
      ...stops.slice(3, -1).map(() => undefined),
    ]);
  });

  it("ends with an exit stop in Room IV after the letter", () => {
    const stops = buildStops(WORKS);
    const [letter, exit] = stops.slice(-2);

    expect(exit.kind).toBe("exit");
    expect(exit.title).toBe("The Exit");
    expect(exit.room).toBe(letter.room);
    expect(exit.room.numeral).toBe("IV");
    expect(letter.place).toBe(letter.room.id);
  });

  it("gives every stop a unique place", () => {
    const places = buildStops(WORKS).map((stop) => stop.place);

    expect(new Set(places).size).toBe(places.length);
  });

  it("has seven stops when there are no works", () => {
    const stops = buildStops([]);

    expect(stops.map((stop) => stop.kind)).toEqual([
      "entrance",
      "developer",
      "skills",
      "works",
      "visitors-book",
      "correspondence",
      "exit",
    ]);
    expect(stops.every((stop) => stop.work === undefined)).toBeTrue();
  });
});
