import { FIRST_WORK_STOP } from "./film";
import { exitStop, hallProgress, vistaLevel } from "./vista";

describe("the closing view", () => {
  describe("exitStop", () => {
    it("is the stop after the letter, which follows the visitors' book, which follows the works", () => {
      expect(exitStop(4)).toBe(FIRST_WORK_STOP + 4 + 2);
      expect(exitStop(4)).toBe(10);
    });

    it("is there for an empty collection too", () => {
      expect(exitStop(0)).toBe(6);
    });
  });

  describe("vistaLevel", () => {
    it("is nothing at every stop up to the letter, so no earlier view is touched", () => {
      for (let progress = 0; progress <= 9; progress += 0.05) expect(vistaLevel(progress, 10)).withContext(progress.toFixed(2)).toBe(0);
    });

    it("opens over the last stride and is whole at the exit", () => {
      expect(vistaLevel(9.5, 10)).toBeCloseTo(0.5, 6);
      expect(vistaLevel(10, 10)).toBe(1);
    });

    it("only ever opens on the way to the exit, and eases in and out of it", () => {
      let before = 0;
      for (let progress = 9; progress <= 10.0001; progress += 0.01) {
        const level = vistaLevel(progress, 10);
        expect(level).withContext(progress.toFixed(2)).toBeGreaterThanOrEqual(before);
        before = level;
      }
      expect(vistaLevel(9.1, 10)).toBeLessThan(0.1);
      expect(vistaLevel(9.9, 10)).toBeGreaterThan(0.9);
    });

    it("stays whole past the end of the route", () => {
      expect(vistaLevel(12, 10)).toBe(1);
    });
  });

  describe("hallProgress", () => {
    /** Every light in the hall has gone by this many stops from it: the statue's own lights reach furthest. */
    const HALL_LIGHTS_REACH = 1.6;

    for (const exit of [6, 7, 10, 14]) {
      it(`leaves the hall's lights as they were at every stop up to the one before the exit, on a route of ${exit + 1} stops`, () => {
        for (let progress = 0; progress <= exit - 1 + 1e-9; progress += 0.01) {
          const hall = hallProgress(progress, exit);
          const untouched = hall === progress || (hall >= HALL_LIGHTS_REACH && progress >= HALL_LIGHTS_REACH);
          expect(untouched).withContext(`progress ${progress.toFixed(2)} read as ${hall.toFixed(2)}`).toBeTrue();
        }
      });
    }

    it("is the visitor's own place for as long as the hall is in reach", () => {
      for (const progress of [0, 0.2, 0.45, 0.6, 1, 1.6]) expect(hallProgress(progress, 10)).toBe(progress);
    });

    it("lights the hall from the exit as from the entrance", () => {
      expect(hallProgress(10, 10)).toBe(0);
      expect(hallProgress(10, 10)).toBe(hallProgress(0, 10));
    });

    it("brings the hall's lights up only over the last stride, more the nearer the exit", () => {
      expect(hallProgress(9, 10)).toBeGreaterThanOrEqual(HALL_LIGHTS_REACH);
      let before = hallProgress(9, 10);
      for (let progress = 9.05; progress <= 10.0001; progress += 0.05) {
        const hall = hallProgress(progress, 10);
        expect(hall).withContext(progress.toFixed(2)).toBeLessThan(before);
        before = hall;
      }
    });

    it("never runs below nothing past the end of the route", () => {
      expect(hallProgress(11, 10)).toBe(0);
    });
  });
});
