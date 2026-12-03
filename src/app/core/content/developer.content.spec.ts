import { DEVELOPER } from "./developer.content";

describe("DEVELOPER", () => {
  it("groups the skills into four areas, backend first", () => {
    expect(DEVELOPER.skills.map((group) => group.area)).toEqual([
      "Backend",
      "Frontend",
      "Data and operations",
      "Quality",
    ]);
  });

  it("lists the tools of each area in display order", () => {
    expect(DEVELOPER.skills.map((group) => [...group.tools])).toEqual([
      ["Java", "Spring Boot", "Spring Security", "Keycloak", "JPA and Hibernate", "REST APIs"],
      ["Angular", "TypeScript", "RxJS", "NgRx Signals", "SCSS and Tailwind", "Three.js"],
      ["PostgreSQL", "Flyway", "Docker", "GitHub Actions", "Linux servers", "AWS"],
      [
        "Vitest and Jest",
        "Playwright and Cypress",
        "JUnit",
        "Accessibility testing",
        "Nx monorepos",
      ],
    ]);
  });

  it("has no empty area and no duplicate tool", () => {
    const tools = DEVELOPER.skills.flatMap((group) => [...group.tools]);

    expect(DEVELOPER.skills.every((group) => group.tools.length > 0)).toBeTrue();
    expect(new Set(tools).size).toBe(tools.length);
  });

  it("has five or six tools per area, each short enough for its plaque", () => {
    for (const group of DEVELOPER.skills) {
      expect(group.tools.length).withContext(group.area).toBeGreaterThanOrEqual(5);
      expect(group.tools.length).withContext(group.area).toBeLessThanOrEqual(6);
      for (const tool of group.tools) expect(tool.length).withContext(tool).toBeLessThanOrEqual(22);
    }
  });

  it("joins no two tools with a dash, ampersand or slash", () => {
    for (const tool of DEVELOPER.skills.flatMap((group) => [...group.tools])) {
      expect(tool).not.toMatch(/[\u2013\u2014&/]/);
    }
  });

  it("has a local portrait image with alt text", () => {
    expect(DEVELOPER.portrait.src).toBe("assets/portrait.webp");
    expect(DEVELOPER.portrait.alt).toBe("Portrait of Felix Hollndonner");
  });

  it("has a greeting, two bio paragraphs, a location and the Vienna line", () => {
    expect(DEVELOPER.greeting).toBe("Hi, I'm Felix");
    expect(DEVELOPER.bio.length).toBe(2);
    expect(DEVELOPER.location.length).toBeGreaterThan(0);
    expect(DEVELOPER.viennaLine.length).toBeGreaterThan(0);
  });
});
