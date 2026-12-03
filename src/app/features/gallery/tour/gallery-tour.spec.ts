import { GlideOutcome } from "../../../shared/scroll/scroll-glide";
import { GalleryTour, TOUR_REST_MS, TourEnding } from "./gallery-tour";

describe("GalleryTour", () => {
  const LAST = 4;
  let tour: GalleryTour;
  /** Target stops of every glide requested, in order. */
  let glideTargets: number[];
  /** Completion callbacks of glides still in progress, oldest first. */
  let pendingGlides: ((outcome: GlideOutcome) => void)[];
  let endings: TourEnding[];
  let labelDelayMs: number;

  const completeGlide = () => pendingGlides.shift()!("arrived");
  const tick = (ms: number) => jasmine.clock().tick(ms);

  beforeEach(() => {
    jasmine.clock().install();
    glideTargets = [];
    pendingGlides = [];
    endings = [];
    labelDelayMs = 0;
    tour = new GalleryTour(
      LAST,
      {
        glideTo: (stop, done) => {
          glideTargets.push(stop);
          pendingGlides.push(done);
        },
        labelDelayMs: () => labelDelayMs,
      },
      (ending) => endings.push(ending)
    );
  });

  afterEach(() => {
    tour.dispose();
    jasmine.clock().uninstall();
  });

  describe("before start", () => {
    it("is off and requests no glide", () => {
      tick(TOUR_REST_MS * 10);

      expect(tour.running()).toBeFalse();
      expect(tour.paused()).toBeFalse();
      expect(glideTargets).toEqual([]);
    });

    it("ignores pause, resume, stop and interrupt", () => {
      tour.pause();
      tour.resume();
      tour.stop();
      tour.interrupt();

      expect(tour.running()).toBeFalse();
      expect(glideTargets).toEqual([]);
      expect(endings).toEqual([]);
    });
  });

  describe("start", () => {
    it("glides to the next stop immediately", () => {
      tour.start(0);

      expect(tour.running()).toBeTrue();
      expect(tour.paused()).toBeFalse();
      expect(glideTargets).toEqual([1]);
    });

    it("starts from any stop, not only the entrance", () => {
      tour.start(2);

      expect(glideTargets).toEqual([3]);
    });

    it("is ignored while a tour is running", () => {
      tour.start(0);
      tour.start(2);

      expect(glideTargets).toEqual([1]);
    });

    it("is ignored at the last stop", () => {
      tour.start(LAST);

      expect(tour.running()).toBeFalse();
      expect(glideTargets).toEqual([]);
    });
  });

  describe("gliding and resting", () => {
    beforeEach(() => tour.start(0));

    it("does not start the rest before the glide has arrived", () => {
      tick(TOUR_REST_MS * 3);

      expect(glideTargets).toEqual([1]);
    });

    it("rests at a stop for exactly TOUR_REST_MS before the next glide", () => {
      completeGlide();

      tick(TOUR_REST_MS - 1);
      expect(glideTargets).toEqual([1]);

      tick(1);
      expect(glideTargets).toEqual([1, 2]);
    });

    it("keeps TOUR_REST_MS between 3 and 4 seconds", () => {
      expect(TOUR_REST_MS).toBeGreaterThanOrEqual(3000);
      expect(TOUR_REST_MS).toBeLessThanOrEqual(4000);
    });

    it("adds the label delay of the room title to the rest", () => {
      labelDelayMs = 1500;
      completeGlide();

      tick(TOUR_REST_MS + 1499);
      expect(glideTargets).toEqual([1]);

      tick(1);
      expect(glideTargets).toEqual([1, 2]);
    });

    it("reads the label delay again at every stop", () => {
      labelDelayMs = 1500;
      completeGlide();
      tick(TOUR_REST_MS + 1500);
      labelDelayMs = 0;
      completeGlide();

      tick(TOUR_REST_MS);

      expect(glideTargets).toEqual([1, 2, 3]);
    });

    it("visits every stop in order and finishes on arrival at the last one", () => {
      for (let stop = 1; stop < LAST; stop++) {
        completeGlide();
        tick(TOUR_REST_MS);
      }
      expect(glideTargets).toEqual([1, 2, 3, 4]);
      expect(tour.running()).toBeTrue();

      completeGlide();

      expect(tour.running()).toBeFalse();
      expect(endings).toEqual(["finished"]);
      tick(TOUR_REST_MS * 10);
      expect(glideTargets).toEqual([1, 2, 3, 4]);
    });

    it("can be started again after it has ended", () => {
      tour.stop();

      tour.start(1);

      expect(tour.running()).toBeTrue();
      expect(glideTargets).toEqual([1, 2]);
    });
  });

  describe("pause", () => {
    beforeEach(() => tour.start(0));

    it("lets the current glide finish, then stays at that stop indefinitely", () => {
      tour.pause();
      expect(tour.paused()).toBeTrue();
      expect(tour.running()).toBeTrue();

      completeGlide();
      tick(TOUR_REST_MS * 20);

      expect(glideTargets).toEqual([1]);
      expect(endings).toEqual([]);
    });

    it("cancels a rest in progress", () => {
      completeGlide();
      tick(TOUR_REST_MS - 100);

      tour.pause();
      tick(TOUR_REST_MS * 20);

      expect(glideTargets).toEqual([1]);
    });

    it("glides to the next stop immediately on resume", () => {
      completeGlide();
      tour.pause();
      tick(60_000);

      tour.resume();

      expect(tour.paused()).toBeFalse();
      expect(glideTargets).toEqual([1, 2]);
    });

    it("rests in full after a glide that was paused and resumed while in progress", () => {
      tour.pause();
      tour.resume();
      expect(glideTargets).toEqual([1]);

      completeGlide();
      tick(TOUR_REST_MS - 1);
      expect(glideTargets).toEqual([1]);
      tick(1);
      expect(glideTargets).toEqual([1, 2]);
    });

    it("ignores a second pause and a resume without a pause", () => {
      completeGlide();
      tour.resume();
      expect(glideTargets).withContext("resume without pause").toEqual([1]);

      tour.pause();
      tour.pause();
      tour.resume();
      expect(glideTargets).toEqual([1, 2]);
    });
  });

  describe("stop", () => {
    beforeEach(() => tour.start(0));

    it("ends the tour during a rest and reports 'stopped'", () => {
      completeGlide();

      tour.stop();
      tick(TOUR_REST_MS * 10);

      expect(tour.running()).toBeFalse();
      expect(endings).toEqual(["stopped"]);
      expect(glideTargets).toEqual([1]);
    });

    it("ignores the outcome of a glide still in progress", () => {
      tour.stop();

      completeGlide();
      tick(TOUR_REST_MS * 10);

      expect(glideTargets).toEqual([1]);
      expect(endings).toEqual(["stopped"]);
    });

    it("ends a paused tour", () => {
      completeGlide();
      tour.pause();

      tour.stop();

      expect(tour.running()).toBeFalse();
      expect(tour.paused()).toBeFalse();
    });
  });

  describe("interrupt", () => {
    beforeEach(() => tour.start(0));

    it("ends the tour during a rest and never restarts it", () => {
      completeGlide();
      tick(1000);

      tour.interrupt();
      tick(TOUR_REST_MS * 50);

      expect(tour.running()).toBeFalse();
      expect(endings).toEqual(["interrupted"]);
      expect(glideTargets).toEqual([1]);
    });

    it("ends the tour during a glide and ignores its arrival", () => {
      tour.interrupt();

      completeGlide();
      tick(TOUR_REST_MS * 50);

      expect(glideTargets).toEqual([1]);
      expect(endings).toEqual(["interrupted"]);
    });

    it("ends the tour when a glide reports 'interrupted'", () => {
      completeGlide();
      tick(TOUR_REST_MS);

      pendingGlides.shift()!("interrupted");
      tick(TOUR_REST_MS * 50);

      expect(tour.running()).toBeFalse();
      expect(endings).toEqual(["interrupted"]);
      expect(glideTargets).toEqual([1, 2]);
    });

    it("reports the ending once for repeated calls", () => {
      tour.interrupt();
      tour.interrupt();
      tour.stop();

      expect(endings).toEqual(["interrupted"]);
    });

    it("ignores a glide from a previous run after a restart", () => {
      const staleGlide = pendingGlides[0];
      tour.interrupt();
      tour.start(2);
      expect(glideTargets).toEqual([1, 3]);

      staleGlide("arrived");
      tick(TOUR_REST_MS * 5);
      expect(glideTargets).withContext("after the stale arrival").toEqual([1, 3]);

      pendingGlides[1]("arrived");
      tick(TOUR_REST_MS);
      expect(glideTargets).toEqual([1, 3, 4]);
    });
  });

  describe("holds (hidden tab, open lightbox)", () => {
    beforeEach(() => tour.start(0));

    it("stays at the stop while a hold is set", () => {
      completeGlide();
      tick(1000);

      tour.setHold("hidden", true);
      tick(TOUR_REST_MS * 20);

      expect(glideTargets).toEqual([1]);
      expect(tour.running()).toBeTrue();
      expect(tour.paused()).withContext("a held tour is not paused").toBeFalse();
    });

    it("restarts the full rest when the hold is released", () => {
      completeGlide();
      tick(TOUR_REST_MS - 100);
      tour.setHold("hidden", true);
      tick(30_000);

      tour.setHold("hidden", false);
      tick(TOUR_REST_MS - 1);
      expect(glideTargets).toEqual([1]);

      tick(1);
      expect(glideTargets).toEqual([1, 2]);
    });

    it("stays at the stop a glide reaches while held", () => {
      tour.setHold("lightbox", true);

      completeGlide();
      tick(TOUR_REST_MS * 20);
      expect(glideTargets).toEqual([1]);

      tour.setHold("lightbox", false);
      tick(TOUR_REST_MS);
      expect(glideTargets).toEqual([1, 2]);
    });

    it("waits until every hold is released", () => {
      completeGlide();
      tour.setHold("hidden", true);
      tour.setHold("lightbox", true);

      tour.setHold("hidden", false);
      tick(TOUR_REST_MS * 5);
      expect(glideTargets).toEqual([1]);

      tour.setHold("lightbox", false);
      tick(TOUR_REST_MS);
      expect(glideTargets).toEqual([1, 2]);
    });

    it("does not restart the rest when a hold is set to its current value", () => {
      completeGlide();
      tick(TOUR_REST_MS - 100);

      tour.setHold("lightbox", false);
      tick(100);

      expect(glideTargets).toEqual([1, 2]);
    });

    it("lets a glide finish when a hold is set and released during it", () => {
      tour.setHold("hidden", true);
      tour.setHold("hidden", false);
      tick(TOUR_REST_MS * 5);
      expect(glideTargets).withContext("no rest starts during a glide").toEqual([1]);

      completeGlide();
      tick(TOUR_REST_MS);
      expect(glideTargets).toEqual([1, 2]);
    });

    it("stays paused when a hold is released, and moves on immediately on resume", () => {
      completeGlide();
      tour.pause();
      tour.setHold("hidden", true);

      tour.setHold("hidden", false);
      tick(TOUR_REST_MS * 5);
      expect(glideTargets).toEqual([1]);

      tour.resume();
      expect(glideTargets).toEqual([1, 2]);
    });

    it("waits for the hold after a resume, then rests in full", () => {
      completeGlide();
      tour.pause();
      tour.setHold("lightbox", true);

      tour.resume();
      tick(TOUR_REST_MS * 5);
      expect(glideTargets).toEqual([1]);

      tour.setHold("lightbox", false);
      tick(TOUR_REST_MS);
      expect(glideTargets).toEqual([1, 2]);
    });

    it("can be interrupted while held", () => {
      completeGlide();
      tour.setHold("hidden", true);

      tour.interrupt();
      tour.setHold("hidden", false);
      tick(TOUR_REST_MS * 5);

      expect(endings).toEqual(["interrupted"]);
      expect(glideTargets).toEqual([1]);
    });
  });

  describe("dispose", () => {
    it("cancels the rest and reports no ending", () => {
      tour.start(0);
      completeGlide();

      tour.dispose();
      tick(TOUR_REST_MS * 5);

      expect(tour.running()).toBeFalse();
      expect(glideTargets).toEqual([1]);
      expect(endings).toEqual([]);
    });

    it("ignores a glide that completes afterwards", () => {
      tour.start(0);

      tour.dispose();
      completeGlide();
      tick(TOUR_REST_MS * 5);

      expect(glideTargets).toEqual([1]);
      expect(endings).toEqual([]);
    });
  });
});
