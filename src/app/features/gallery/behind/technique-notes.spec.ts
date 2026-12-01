import { ROOMS } from "../../../core/place/places";
import { DUST } from "../scene/dust";
import { MIRROR_STRENGTH } from "../scene/floor";
import { mirrorImageSize } from "../scene/floor-mirror";
import { QUALITY_LADDER } from "../../../shared/scene/quality";
import { notesFor, TECHNIQUE_NOTES } from "./technique-notes";

describe("the technique notes", () => {
  const all = Object.values(TECHNIQUE_NOTES).flat();

  it("has two or three for every room of the gallery", () => {
    for (const room of ROOMS) {
      expect(notesFor(room.id).length).withContext(room.id).toBeGreaterThanOrEqual(2);
      expect(notesFor(room.id).length).withContext(room.id).toBeLessThanOrEqual(3);
    }
  });

  it("has none for a place that is no room", () => {
    expect(notesFor("cellar")).toEqual([]);
    expect(notesFor("toString")).toEqual([]);
  });

  it("keeps each note short enough for the panel, and a full sentence", () => {
    for (const note of all) {
      expect(note.length).withContext(note).toBeLessThanOrEqual(190);
      expect(note).withContext(note).toMatch(/^[A-Z].*\.$/);
    }
  });

  it("uses no dash for a pause and no symbol the page would have to draw", () => {
    for (const note of all) expect(note).withContext(note).toMatch(/^[A-Za-z0-9 .,:'-]+$/);
    for (const note of all) expect(note).withContext(note).not.toMatch(/ - |--/);
  });

  it("says the same thing twice nowhere", () => {
    expect(new Set(all).size).toBe(all.length);
  });

  // What a note states in numbers or in order is read from the scene's own code, so a change there fails here
  describe("against the scene they describe", () => {
    it("the dust settles after a minute", () => {
      expect(DUST.idleAfter).toBe(60);
      expect(notesFor("entrance").join(" ")).toContain("still for a minute");
    });

    it("quality goes in the order the note gives: the mirror, the pixel ratio, the statue's shadow", () => {
      const [best, second] = QUALITY_LADDER;
      const last = QUALITY_LADDER[QUALITY_LADDER.length - 1];
      const beforeLast = QUALITY_LADDER[QUALITY_LADDER.length - 2];

      expect(best.reflections && !second.reflections && second.pixelRatio === best.pixelRatio).toBeTrue();
      expect(beforeLast.statueShadow && !last.statueShadow && beforeLast.pixelRatio === last.pixelRatio).toBeTrue();
      expect(notesFor("works").join(" ")).toContain("first the floor mirror, then the pixel ratio, last the statue's shadow");
    });

    it("the mirror image is half the picture's height and faint", () => {
      expect(mirrorImageSize(1200, 800)[1]).toBe(400);
      expect(MIRROR_STRENGTH).toBeLessThan(0.25);
      expect(notesFor("visitors-book").join(" ")).toContain("at half height, and mixed faintly");
    });
  });
});
