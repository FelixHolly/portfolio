import { Work, WorkKind } from "../../core/content/work.model";
import { ROOMS } from "../../core/place/places";
import { nextStopLabel, summariseWorks } from "./label-text";
import { buildStops, GalleryStop } from "./stops";

const work = (kind: WorkKind, title = "Untitled"): Work => ({
  slug: title.toLowerCase(),
  title,
  kind,
  year: "2026",
  materials: [],
  role: "",
  problem: "",
  built: "",
  images: [{ src: "a.webp", alt: "", caption: "", orientation: "landscape" }],
});

describe("nextStopLabel", () => {
  // entrance, developer, skills, works, Pasque, visitors' book, correspondence, exit
  const stops = buildStops([work("commission", "Pasque")]);

  it("returns an empty string at the entrance", () => {
    expect(nextStopLabel(stops, 0)).toBe("");
  });

  it("returns an empty string at the last stop", () => {
    expect(nextStopLabel(stops, stops.length - 1)).toBe("");
  });

  it("names the following work by its title", () => {
    expect(nextStopLabel(stops, 3)).toBe("Next: Pasque");
  });

  it("names a following stop in the same room by its own title", () => {
    expect(nextStopLabel(stops, 1)).toBe("Continue to Skills");
    expect(nextStopLabel(stops, 6)).toBe("Continue to The Exit");
  });

  it("names a following room by its numeral and name", () => {
    expect(nextStopLabel(stops, 2)).toBe("Continue to Room II, The Works");
    expect(nextStopLabel(stops, 4)).toBe("Continue to Room III, Visitors' Book");
    expect(nextStopLabel(stops, 5)).toBe("Continue to Room IV, Correspondence");
  });

  it("names the room of a titled stop that lies in another room", () => {
    const [entrance, developer, , , correspondence] = ROOMS;
    const route: GalleryStop[] = [
      { place: entrance.id, room: entrance, kind: "entrance" },
      { place: developer.id, room: developer, kind: "developer" },
      { place: "correspondence/exit", room: correspondence, kind: "exit", title: "The Exit" },
    ];

    expect(nextStopLabel(route, 1)).toBe("Continue to Room IV, Correspondence");
  });
});

describe("summariseWorks", () => {
  it("returns an empty string for no works", () => {
    expect(summariseWorks([])).toBe("");
  });

  it("uses the singular noun and 'hangs' for one work", () => {
    expect(summariseWorks([work("study")])).toBe("One study hangs on this wall.");
  });

  it("uses the plural noun and 'hang' for several works of one kind", () => {
    expect(summariseWorks([work("study"), work("study")])).toBe("Two studies hang on this wall.");
    expect(summariseWorks([work("self-portrait"), work("self-portrait")])).toBe(
      "Two self-portraits hang on this wall."
    );
  });

  it("joins two kinds with 'and'", () => {
    expect(summariseWorks([work("study"), work("commission")])).toBe(
      "One commission and one study hang on this wall."
    );
  });

  it("lists commissions, studies and self-portraits in that order", () => {
    const works = [work("self-portrait"), work("study"), work("commission"), work("study")];

    expect(summariseWorks(works)).toBe(
      "One commission, two studies and one self-portrait hang on this wall."
    );
  });

  it("writes counts above six as digits", () => {
    const works = Array.from({ length: 7 }, () => work("commission"));

    expect(summariseWorks([...works, work("study")])).toBe(
      "7 commissions and one study hang on this wall."
    );
    expect(summariseWorks(works.slice(0, 6))).toBe("Six commissions hang on this wall.");
  });
});
