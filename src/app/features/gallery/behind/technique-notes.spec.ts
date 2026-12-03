import { ROOMS } from "../../../core/place/places";
import { DUST } from "../scene/dust";
import { MIRROR_STRENGTH } from "../scene/floor";
import { mirrorImageSize } from "../scene/floor-mirror";
import { QUALITY_LADDER } from "../../../shared/scene/quality";
import { notesFor, TECHNIQUE_NOTES } from "./technique-notes";

describe("TECHNIQUE_NOTES", () => {
  const all = Object.values(TECHNIQUE_NOTES).flat();

  it("has two or three notes for every room", () => {
    for (const room of ROOMS) {
      expect(notesFor(room.id).length).withContext(room.id).toBeGreaterThanOrEqual(2);
      expect(notesFor(room.id).length).withContext(room.id).toBeLessThanOrEqual(3);
    }
  });

  it("returns no notes for an unknown room id", () => {
    expect(notesFor("cellar")).toEqual([]);
    expect(notesFor("toString")).toEqual([]);
  });

  it("keeps each note a full sentence of at most 190 characters", () => {
    for (const note of all) {
      expect(note.length).withContext(note).toBeLessThanOrEqual(190);
      expect(note)
        .withContext(note)
        .toMatch(/^[A-Z].*\.$/);
    }
  });

  it("uses plain letters, digits and punctuation, and no dashes as pauses", () => {
    for (const note of all)
      expect(note)
        .withContext(note)
        .toMatch(/^[A-Za-z0-9 .,:'-]+$/);
    for (const note of all)
      expect(note)
        .withContext(note)
        .not.toMatch(/ - |--/);
  });

  it("contains no duplicate notes", () => {
    expect(new Set(all).size).toBe(all.length);
  });

  // Facts stated in the notes are checked against the scene code, so a change there fails here.
  describe("consistency with the scene code", () => {
    it("matches the dust idle time of one minute", () => {
      expect(DUST.idleAfter).toBe(60);
      expect(notesFor("entrance").join(" ")).toContain("still for a minute");
    });

    it("matches the order of quality steps: mirror, pixel ratio, statue shadow", () => {
      const [best, second] = QUALITY_LADDER;
      const last = QUALITY_LADDER[QUALITY_LADDER.length - 1];
      const beforeLast = QUALITY_LADDER[QUALITY_LADDER.length - 2];

      expect(
        best.reflections && !second.reflections && second.pixelRatio === best.pixelRatio
      ).toBeTrue();
      expect(
        beforeLast.statueShadow && !last.statueShadow && beforeLast.pixelRatio === last.pixelRatio
      ).toBeTrue();
      expect(notesFor("works").join(" ")).toContain(
        "first the floor mirror, then the pixel ratio, last the statue's shadow"
      );
    });

    it("matches the half-height, faint floor mirror", () => {
      expect(mirrorImageSize(1200, 800)[1]).toBe(400);
      expect(MIRROR_STRENGTH).toBeLessThan(0.25);
      expect(notesFor("visitors-book").join(" ")).toContain("at half height, and mixed faintly");
    });
  });
});
