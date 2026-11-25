import { GlideOutcome } from "../../../shared/scroll/scroll-glide";
import { GalleryTour, TOUR_REST_MS, TourEnding } from "./gallery-tour";

describe("GalleryTour", () => {
  const LAST = 4;
  let tour: GalleryTour;
  /** The stops the tour has set off for, in order. */
  let asked: number[];
  /** The walks it has not yet heard the end of, oldest first. */
  let walks: ((outcome: GlideOutcome) => void)[];
  let endings: TourEnding[];
  /** How long a room's title keeps the label back at the stop the next walk reaches. */
  let labelWait: number;

  const arrive = () => walks.shift()!("arrived");
  const wait = (ms: number) => jasmine.clock().tick(ms);

  beforeEach(() => {
    jasmine.clock().install();
    asked = [];
    walks = [];
    endings = [];
    labelWait = 0;
    tour = new GalleryTour(
      LAST,
      {
        walkTo: (stop, done) => {
          asked.push(stop);
          walks.push(done);
        },
        labelWait: () => labelWait,
      },
      (ending) => endings.push(ending),
    );
  });

  afterEach(() => {
    tour.dispose();
    jasmine.clock().uninstall();
  });

  describe("before it is started", () => {
    it("is off and walks nowhere, however long the visitor stands", () => {
      wait(TOUR_REST_MS * 10);

      expect(tour.running()).toBeFalse();
      expect(tour.paused()).toBeFalse();
      expect(asked).toEqual([]);
    });

    it("takes pause, resume, stop and a hand-back for nothing", () => {
      tour.pause();
      tour.resume();
      tour.stop();
      tour.handBack();

      expect(tour.running()).toBeFalse();
      expect(asked).toEqual([]);
      expect(endings).toEqual([]);
    });
  });

  describe("starting", () => {
    it("sets off at once for the stop after the one the visitor stands at", () => {
      tour.start(0);

      expect(tour.running()).toBeTrue();
      expect(tour.paused()).toBeFalse();
      expect(asked).toEqual([1]);
    });

    it("sets off from wherever the visitor is, not only from the entrance", () => {
      tour.start(2);

      expect(asked).toEqual([3]);
    });

    it("is ignored while a tour is under way", () => {
      tour.start(0);
      tour.start(2);

      expect(asked).toEqual([1]);
    });

    it("is ignored at the last stop, where there is nowhere left to walk", () => {
      tour.start(LAST);

      expect(tour.running()).toBeFalse();
      expect(asked).toEqual([]);
    });
  });

  describe("walking and resting", () => {
    beforeEach(() => tour.start(0));

    it("does not rest until the walk has arrived", () => {
      wait(TOUR_REST_MS * 3);

      expect(asked).toEqual([1]);
    });

    it("rests at a stop for its full time: no walk a moment sooner, the next one the moment it is up", () => {
      arrive();

      wait(TOUR_REST_MS - 1);
      expect(asked).toEqual([1]);

      wait(1);
      expect(asked).toEqual([1, 2]);
    });

    it("rests long enough to take a piece in, and short enough that ten stops fit into fifty seconds", () => {
      expect(TOUR_REST_MS).toBeGreaterThanOrEqual(3000);
      expect(TOUR_REST_MS).toBeLessThanOrEqual(4000);
    });

    it("waits out a room's title before the rest begins: the label is not up until the title has gone", () => {
      labelWait = 1500;
      arrive();

      wait(TOUR_REST_MS + 1499);
      expect(asked).toEqual([1]);

      wait(1);
      expect(asked).toEqual([1, 2]);
    });

    it("asks how long the label waits afresh at every stop", () => {
      labelWait = 1500;
      arrive();
      wait(TOUR_REST_MS + 1500);
      labelWait = 0;
      arrive();

      wait(TOUR_REST_MS);

      expect(asked).toEqual([1, 2, 3]);
    });

    it("walks through every stop in order and ends at the last, without resting there", () => {
      for (let stop = 1; stop < LAST; stop++) {
        arrive();
        wait(TOUR_REST_MS);
      }
      expect(asked).toEqual([1, 2, 3, 4]);
      expect(tour.running()).toBeTrue();

      arrive();

      expect(tour.running()).toBeFalse();
      expect(endings).toEqual(["finished"]);
      wait(TOUR_REST_MS * 10);
      expect(asked).toEqual([1, 2, 3, 4]);
    });

    it("can be taken again once it has ended", () => {
      tour.stop();

      tour.start(1);

      expect(tour.running()).toBeTrue();
      expect(asked).toEqual([1, 2]);
    });
  });

  describe("paused", () => {
    beforeEach(() => tour.start(0));

    it("lets a walk under way finish, then stays at that stop for as long as the visitor likes", () => {
      tour.pause();
      expect(tour.paused()).toBeTrue();
      expect(tour.running()).toBeTrue();

      arrive();
      wait(TOUR_REST_MS * 20);

      expect(asked).toEqual([1]);
      expect(endings).toEqual([]);
    });

    it("stops the clock of a rest under way", () => {
      arrive();
      wait(TOUR_REST_MS - 100);

      tour.pause();
      wait(TOUR_REST_MS * 20);

      expect(asked).toEqual([1]);
    });

    it("walks on at once when resumed: whoever paused has stood there as long as they wished", () => {
      arrive();
      tour.pause();
      wait(60_000);

      tour.resume();

      expect(tour.paused()).toBeFalse();
      expect(asked).toEqual([1, 2]);
    });

    it("resumed while still walking, carries on as if never paused: it rests on arrival, then walks on", () => {
      tour.pause();
      tour.resume();
      expect(asked).toEqual([1]);

      arrive();
      wait(TOUR_REST_MS - 1);
      expect(asked).toEqual([1]);
      wait(1);
      expect(asked).toEqual([1, 2]);
    });

    it("ignores a second pause and a resume that follows none", () => {
      arrive();
      tour.resume();
      expect(asked).withContext("resumed without a pause").toEqual([1]);

      tour.pause();
      tour.pause();
      tour.resume();
      expect(asked).toEqual([1, 2]);
    });
  });

  describe("stopped by its own button", () => {
    beforeEach(() => tour.start(0));

    it("ends at once, says so, and walks no further from a rest", () => {
      arrive();

      tour.stop();
      wait(TOUR_REST_MS * 10);

      expect(tour.running()).toBeFalse();
      expect(endings).toEqual(["stopped"]);
      expect(asked).toEqual([1]);
    });

    it("leaves a walk under way alone and takes no notice of where it ends", () => {
      tour.stop();

      arrive();
      wait(TOUR_REST_MS * 10);

      expect(asked).toEqual([1]);
      expect(endings).toEqual(["stopped"]);
    });

    it("ends a paused tour too", () => {
      arrive();
      tour.pause();

      tour.stop();

      expect(tour.running()).toBeFalse();
      expect(tour.paused()).toBeFalse();
    });
  });

  describe("handed back to the visitor", () => {
    beforeEach(() => tour.start(0));

    it("ends at once from a rest and never resumes by itself", () => {
      arrive();
      wait(1000);

      tour.handBack();
      wait(TOUR_REST_MS * 50);

      expect(tour.running()).toBeFalse();
      expect(endings).toEqual(["handed-back"]);
      expect(asked).toEqual([1]);
    });

    it("ends at once from a walk, whose arrival is then the visitor's own", () => {
      tour.handBack();

      arrive();
      wait(TOUR_REST_MS * 50);

      expect(asked).toEqual([1]);
      expect(endings).toEqual(["handed-back"]);
    });

    it("is what a walk the visitor interrupted comes to", () => {
      arrive();
      wait(TOUR_REST_MS);

      walks.shift()!("interrupted");
      wait(TOUR_REST_MS * 50);

      expect(tour.running()).toBeFalse();
      expect(endings).toEqual(["handed-back"]);
      expect(asked).toEqual([1, 2]);
    });

    it("is reported once, however many inputs follow one another", () => {
      tour.handBack();
      tour.handBack();
      tour.stop();

      expect(endings).toEqual(["handed-back"]);
    });

    it("does not take a walk that outlived the tour for the next tour's own", () => {
      const stale = walks[0];
      tour.handBack();
      tour.start(2);
      expect(asked).toEqual([1, 3]);

      stale("arrived");
      wait(TOUR_REST_MS * 5);
      expect(asked).withContext("the old walk's arrival").toEqual([1, 3]);

      walks[1]("arrived");
      wait(TOUR_REST_MS);
      expect(asked).toEqual([1, 3, 4]);
    });
  });

  describe("held, with the tab hidden or the closer look open", () => {
    beforeEach(() => tour.start(0));

    it("does not walk on from a rest while it is held", () => {
      arrive();
      wait(1000);

      tour.hold("hidden", true);
      wait(TOUR_REST_MS * 20);

      expect(asked).toEqual([1]);
      expect(tour.running()).toBeTrue();
      expect(tour.paused()).withContext("held is not paused: the bar still shows the tour running").toBeFalse();
    });

    it("rests in full once let go: the visitor has only just come back", () => {
      arrive();
      wait(TOUR_REST_MS - 100);
      tour.hold("hidden", true);
      wait(30_000);

      tour.hold("hidden", false);
      wait(TOUR_REST_MS - 1);
      expect(asked).toEqual([1]);

      wait(1);
      expect(asked).toEqual([1, 2]);
    });

    it("stays at the stop a walk reaches while it is held", () => {
      tour.hold("lightbox", true);

      arrive();
      wait(TOUR_REST_MS * 20);
      expect(asked).toEqual([1]);

      tour.hold("lightbox", false);
      wait(TOUR_REST_MS);
      expect(asked).toEqual([1, 2]);
    });

    it("waits for everything that holds it to let go", () => {
      arrive();
      tour.hold("hidden", true);
      tour.hold("lightbox", true);

      tour.hold("hidden", false);
      wait(TOUR_REST_MS * 5);
      expect(asked).toEqual([1]);

      tour.hold("lightbox", false);
      wait(TOUR_REST_MS);
      expect(asked).toEqual([1, 2]);
    });

    it("does not start its rest over when told again what it already knows", () => {
      arrive();
      wait(TOUR_REST_MS - 100);

      tour.hold("lightbox", false);
      wait(100);

      expect(asked).toEqual([1, 2]);
    });

    it("leaves a walk under way to finish when it is let go mid-walk", () => {
      tour.hold("hidden", true);
      tour.hold("hidden", false);
      wait(TOUR_REST_MS * 5);
      expect(asked).withContext("no rest begins while the walk is still under way").toEqual([1]);

      arrive();
      wait(TOUR_REST_MS);
      expect(asked).toEqual([1, 2]);
    });

    it("stays paused when let go while paused, and walks on at once when resumed", () => {
      arrive();
      tour.pause();
      tour.hold("hidden", true);

      tour.hold("hidden", false);
      wait(TOUR_REST_MS * 5);
      expect(asked).toEqual([1]);

      tour.resume();
      expect(asked).toEqual([1, 2]);
    });

    it("resumed while still held, waits for the hold before it rests and walks on", () => {
      arrive();
      tour.pause();
      tour.hold("lightbox", true);

      tour.resume();
      wait(TOUR_REST_MS * 5);
      expect(asked).toEqual([1]);

      tour.hold("lightbox", false);
      wait(TOUR_REST_MS);
      expect(asked).toEqual([1, 2]);
    });

    it("can still be handed back", () => {
      arrive();
      tour.hold("hidden", true);

      tour.handBack();
      tour.hold("hidden", false);
      wait(TOUR_REST_MS * 5);

      expect(endings).toEqual(["handed-back"]);
      expect(asked).toEqual([1]);
    });
  });

  describe("disposed with the page", () => {
    it("drops its rest and reports no ending to a page that is gone", () => {
      tour.start(0);
      arrive();

      tour.dispose();
      wait(TOUR_REST_MS * 5);

      expect(tour.running()).toBeFalse();
      expect(asked).toEqual([1]);
      expect(endings).toEqual([]);
    });

    it("takes no notice of a walk that ends after it", () => {
      tour.start(0);

      tour.dispose();
      arrive();
      wait(TOUR_REST_MS * 5);

      expect(asked).toEqual([1]);
      expect(endings).toEqual([]);
    });
  });
});
