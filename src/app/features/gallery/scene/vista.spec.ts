import { FIRST_WORK_STOP } from "./layout";
import { exitStop, hallProgress, vistaLevel } from "./vista";

describe("closing view", () => {
  describe("exitStop", () => {
    it("is the third stop after the last work: visitors' book, desk, then exit", () => {
      expect(exitStop(4)).toBe(FIRST_WORK_STOP + 4 + 2);
      expect(exitStop(4)).toBe(10);
    });

    it("exists for an empty collection", () => {
      expect(exitStop(0)).toBe(6);
    });
  });

  describe("vistaLevel", () => {
    it("is 0 at every stop up to the one before the exit", () => {
      for (let progress = 0; progress <= 9; progress += 0.05) {
        expect(vistaLevel(progress, 10)).withContext(progress.toFixed(2)).toBe(0);
      }
    });

    it("rises over the last segment and reaches 1 at the exit", () => {
      expect(vistaLevel(9.5, 10)).toBeCloseTo(0.5, 6);
      expect(vistaLevel(10, 10)).toBe(1);
    });

    it("increases monotonically towards the exit with eased ends", () => {
      let before = 0;
      for (let progress = 9; progress <= 10.0001; progress += 0.01) {
        const level = vistaLevel(progress, 10);
        expect(level).withContext(progress.toFixed(2)).toBeGreaterThanOrEqual(before);
        before = level;
      }
      expect(vistaLevel(9.1, 10)).toBeLessThan(0.1);
      expect(vistaLevel(9.9, 10)).toBeGreaterThan(0.9);
    });

    it("stays at 1 past the end of the route", () => {
      expect(vistaLevel(12, 10)).toBe(1);
    });
  });

  describe("hallProgress", () => {
    /** Distance in stops beyond which no hall light changes; the statue lights reach furthest. */
    const HALL_LIGHTS_REACH = 1.6;

    for (const exit of [6, 7, 10, 14]) {
      it(`keeps hall lighting unchanged until the last segment of a ${exit + 1}-stop route`, () => {
        for (let progress = 0; progress <= exit - 1 + 1e-9; progress += 0.01) {
          const hall = hallProgress(progress, exit);
          const untouched =
            hall === progress || (hall >= HALL_LIGHTS_REACH && progress >= HALL_LIGHTS_REACH);
          expect(untouched)
            .withContext(`progress ${progress.toFixed(2)} read as ${hall.toFixed(2)}`)
            .toBeTrue();
        }
      });
    }

    it("equals progress while the hall is within reach", () => {
      for (const progress of [0, 0.2, 0.45, 0.6, 1, 1.6]) {
        expect(hallProgress(progress, 10)).toBe(progress);
      }
    });

    it("maps the exit to the entrance", () => {
      expect(hallProgress(10, 10)).toBe(0);
      expect(hallProgress(10, 10)).toBe(hallProgress(0, 10));
    });

    it("decreases over the last segment, reaching the hall's own value at the exit", () => {
      expect(hallProgress(9, 10)).toBeGreaterThanOrEqual(HALL_LIGHTS_REACH);
      let before = hallProgress(9, 10);
      for (let progress = 9.05; progress <= 10.0001; progress += 0.05) {
        const hall = hallProgress(progress, 10);
        expect(hall).withContext(progress.toFixed(2)).toBeLessThan(before);
        before = hall;
      }
    });

    it("does not go below 0 past the end of the route", () => {
      expect(hallProgress(11, 10)).toBe(0);
    });
  });
});
