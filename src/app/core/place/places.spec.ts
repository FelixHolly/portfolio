import {
  catalogueAnchor,
  EXIT,
  placeFromHash,
  roomOf,
  ROOMS,
  SKILLS,
  titleFor,
  workPlace,
} from "./places";

const SLUGS = ["kuechenschelle", "reloo"];
const TITLES = { kuechenschelle: "Küchenschelle", reloo: "ReLoo" };
const SITE_TITLE = "Felix Hollndonner, Technical Lead and Full-Stack Developer";

describe("places", () => {
  it("lists the five rooms in route order", () => {
    expect(ROOMS.map((room) => room.id)).toEqual([
      "entrance",
      "developer",
      "works",
      "visitors-book",
      "correspondence",
    ]);
    expect(ROOMS.map((room) => room.numeral)).toEqual(["", "I", "II", "III", "IV"]);
  });

  it("gives every room a plain navigation label next to its display name", () => {
    expect(ROOMS.map((room) => room.navLabel)).toEqual([
      "Home",
      "About",
      "Work",
      "References",
      "Contact",
    ]);
    expect(ROOMS.map((room) => room.name)).toEqual([
      "Entrance",
      "The Developer",
      "The Works",
      "Visitors' Book",
      "Correspondence",
    ]);
  });

  describe("placeFromHash", () => {
    const cases: [string, string | null][] = [
      ["#developer", "developer"],
      ["#developer/skills", "developer/skills"],
      ["developer/skills", "developer/skills"],
      ["#developer%2Fskills", "developer/skills"],
      ["#developer/", null],
      ["#developer/portrait", null],
      ["#works/skills", null],
      ["#skills", null],
      ["developer", "developer"],
      ["#about", "developer"],
      ["#home", "entrance"],
      ["#projects", "works"],
      ["#works", "works"],
      ["#contact", "correspondence"],
      ["#correspondence/exit", "correspondence/exit"],
      ["#correspondence%2Fexit", "correspondence/exit"],
      ["#exit", null],
      ["#developer/exit", null],
      ["#visitors-book", "visitors-book"],
      ["#works/kuechenschelle", "works/kuechenschelle"],
      ["#works-reloo", "works/reloo"],
      ["#works%2Freloo", "works/reloo"],
      ["#works/greenwave", null],
      ["#works/", null],
      ["#main", null],
      ["", null],
      ["#", null],
      ["#%E0%A4%A", null],
      ["#DEVELOPER", null],
    ];

    for (const [hash, place] of cases) {
      it(`resolves "${hash}" to ${place}`, () => {
        expect(placeFromHash(hash, SLUGS)).toBe(place);
      });
    }
  });

  it("maps every place to the catalogue section that shows it", () => {
    expect(catalogueAnchor("entrance")).toBe("home");
    expect(catalogueAnchor("developer")).toBe("about");
    expect(catalogueAnchor("developer/skills")).toBe("about");
    expect(catalogueAnchor("works")).toBe("projects");
    expect(catalogueAnchor("correspondence")).toBe("contact");
    expect(catalogueAnchor("correspondence/exit")).toBe("contact");
    expect(catalogueAnchor(workPlace("reloo"))).toBe("works-reloo");
    expect(catalogueAnchor("nowhere")).toBe("home");
  });

  it("assigns works to Room II and unknown places to the entrance", () => {
    expect(roomOf("works/kuechenschelle").numeral).toBe("II");
    expect(roomOf("developer/skills").id).toBe("developer");
    expect(roomOf("developer/portrait").id).toBe("entrance");
    expect(roomOf("visitors-book").numeral).toBe("III");
    expect(roomOf("nowhere").id).toBe("entrance");
  });

  it("treats skills as a place inside Room I, not as a room", () => {
    expect(SKILLS).toEqual({ id: "developer/skills", room: "developer", name: "Skills" });
    expect(ROOMS.some((room) => (room.id as string) === SKILLS.id)).toBeFalse();
    expect(placeFromHash("#" + SKILLS.id, SLUGS)).toBe(SKILLS.id);
    expect(placeFromHash("#" + catalogueAnchor(SKILLS.id), SLUGS)).toBe("developer");
  });

  it("treats the exit as a place inside Room IV with its own hash and title", () => {
    expect(EXIT).toEqual({ id: "correspondence/exit", room: "correspondence", name: "The Exit" });
    expect(ROOMS.some((room) => (room.id as string) === EXIT.id)).toBeFalse();
    expect(roomOf(EXIT.id).numeral).toBe("IV");
    expect(placeFromHash("#" + EXIT.id, SLUGS)).toBe(EXIT.id);
    expect(placeFromHash("#" + catalogueAnchor(EXIT.id), SLUGS)).toBe("correspondence");
    expect(titleFor(EXIT.id, TITLES)).toBe("The Exit - Felix Hollndonner");
  });

  it("round-trips a work place through both hash styles", () => {
    const place = workPlace("kuechenschelle");

    expect(placeFromHash("#" + place, SLUGS)).toBe(place);
    expect(placeFromHash("#" + catalogueAnchor(place), SLUGS)).toBe(place);
  });

  describe("titleFor", () => {
    it("uses the site title at the entrance, matching index.html", () => {
      expect(titleFor("entrance", TITLES)).toBe(SITE_TITLE);
    });

    const rooms: [string, string][] = [
      ["developer", "The Developer - Felix Hollndonner"],
      ["developer/skills", "Skills - Felix Hollndonner"],
      ["works", "The Works - Felix Hollndonner"],
      ["visitors-book", "Visitors' Book - Felix Hollndonner"],
      ["correspondence", "Correspondence - Felix Hollndonner"],
    ];

    for (const [place, title] of rooms) {
      it(`returns "${title}" for "${place}"`, () => {
        expect(titleFor(place, TITLES)).toBe(title);
      });
    }

    it("uses the work title for a work place in either hash style", () => {
      expect(titleFor(workPlace("kuechenschelle"), TITLES)).toBe(
        "Küchenschelle - Felix Hollndonner"
      );
      expect(titleFor("works-reloo", TITLES)).toBe("ReLoo - Felix Hollndonner");
    });

    for (const place of [
      "nowhere",
      "",
      "home",
      "DEVELOPER",
      "works/greenwave",
      "works/",
      "works/constructor",
      "developer/",
      "developer/portrait",
      "skills",
    ]) {
      it(`falls back to the site title for the unknown place "${place}"`, () => {
        expect(titleFor(place, TITLES)).toBe(SITE_TITLE);
      });
    }

    it("names rooms without any work titles", () => {
      expect(titleFor("works", {})).toBe("The Works - Felix Hollndonner");
      expect(titleFor(workPlace("reloo"), {})).toBe(SITE_TITLE);
    });
  });
});
