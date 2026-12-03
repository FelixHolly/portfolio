import { buildStops } from "../stops";
import {
  RoomTitleCue,
  TITLE_FADE_IN_MS,
  TITLE_FADE_OUT_MS,
  TITLE_HOLD_MS,
  GLIDE_IDLE_MS,
} from "./room-title-cue";

const work = (slug: string) => ({ slug }) as Parameters<typeof buildStops>[0][number];
/** Stops per room: entrance 0; Room I 1-2; Room II 3-5; Room III 6; Room IV 7. */
const ROOMS = buildStops([work("one"), work("two")]).map((stop) => stop.room);
const STEP = 0.02;

describe("RoomTitleCue", () => {
  let cue: RoomTitleCue;
  /** Numerals of the titles shown, in order, with "" whenever no title was shown. */
  let titleHistory: string[];

  function recordTitle(): void {
    const numeral = cue.shown() ? cue.room()!.numeral : "";
    if (numeral && titleHistory[titleHistory.length - 1] !== numeral) titleHistory.push(numeral);
    if (!numeral && titleHistory[titleHistory.length - 1] !== "") titleHistory.push("");
  }

  /** Moves progress from `from` to `to` in steps of STEP, `ms` apart. */
  function scroll(from: number, to: number, ms = 16): void {
    const steps = Math.round(Math.abs(to - from) / STEP);
    for (let step = 1; step <= steps; step++) {
      jasmine.clock().tick(ms);
      cue.setProgress(from + ((to - from) * step) / steps);
      recordTitle();
    }
  }

  function startAt(stop: number): void {
    cue = new RoomTitleCue(ROOMS);
    cue.setProgress(stop);
    titleHistory = [""];
  }

  function wait(ms = TITLE_HOLD_MS + GLIDE_IDLE_MS): void {
    jasmine.clock().tick(ms);
    recordTitle();
  }

  beforeEach(() => {
    jasmine.clock().install();
    jasmine.clock().mockDate(new Date(2026, 0, 1));
  });

  afterEach(() => {
    cue.dispose();
    jasmine.clock().uninstall();
  });

  describe("remainingHoldMs", () => {
    it("is 0 while no title is shown", () => {
      startAt(1);
      expect(cue.remainingHoldMs).toBe(0);

      scroll(1, 2);
      expect(cue.shown()).withContext("between the stops of one room").toBeFalse();
      expect(cue.remainingHoldMs).toBe(0);
    });

    it("starts at TITLE_HOLD_MS when the title appears and counts down", () => {
      startAt(2);
      scroll(2, 2.6, 0);
      expect(cue.shown()).toBeTrue();
      expect(cue.remainingHoldMs).toBe(TITLE_HOLD_MS);

      jasmine.clock().tick(700);
      expect(cue.remainingHoldMs).toBe(TITLE_HOLD_MS - 700);
    });

    it("is the rest of the hold when a glide arrives with its title shown", () => {
      startAt(2);
      cue.setGlideTarget(3);
      scroll(2, 3);
      cue.onScrollEnd();

      const left = cue.remainingHoldMs;
      expect(cue.shown()).toBeTrue();
      expect(left).toBeGreaterThan(0);
      expect(left).toBeLessThan(TITLE_HOLD_MS);

      jasmine.clock().tick(left - 1);
      expect(cue.shown()).toBeTrue();
      jasmine.clock().tick(1);
      expect(cue.shown()).withContext("the title goes when the time it gave is up").toBeFalse();
      expect(cue.remainingHoldMs).toBe(0);
    });

    it("never drops below 0 while the title stays shown", () => {
      startAt(2);
      scroll(2, 2.6, 0);

      jasmine.clock().tick(TITLE_HOLD_MS * 3);

      expect(cue.shown()).toBeTrue();
      expect(cue.remainingHoldMs).toBe(0);
    });
  });

  describe("user scrolling", () => {
    it("shows the Room II title once when scrolling from the skills stop into Room II", () => {
      startAt(2);
      scroll(2, 3, 40);

      expect(cue.room()?.name).toBe("The Works");
      wait();
      expect(titleHistory).toEqual(["", "II", ""]);
    });

    it("appears after the previous label has scrolled away and hides on arrival", () => {
      startAt(2);

      scroll(2, 2.4, 40);
      expect(cue.shown()).toBeFalse();
      scroll(2.4, 2.5, 40);
      expect(cue.shown()).toBeTrue();
      scroll(2.5, 2.98, 200);
      expect(cue.shown()).toBeTrue();
      scroll(2.98, 3, 200);
      expect(cue.shown()).toBeFalse();
    });

    it("shows no title after a jump straight into a room, e.g. a scrollbar drag", () => {
      startAt(2);
      cue.setProgress(6);
      recordTitle();
      wait();

      expect(titleHistory).toEqual([""]);
      expect(cue.shouldHideLabels()).toBeFalse();
    });

    for (const [from, to, numeral] of [
      [0, 1, "I"],
      [2, 3, "II"],
      [5, 6, "III"],
      [6, 7, "IV"],
    ] as const) {
      it(`shows the Room ${numeral} title when scrolling into it`, () => {
        startAt(from);
        scroll(from, to, 40);
        wait();

        expect(titleHistory).toEqual(["", numeral, ""]);
      });
    }

    it("shows the title of the room scrolled back into", () => {
      startAt(3);
      scroll(3, 2, 40);

      expect(cue.room()?.name).toBe("The Developer");
      wait();
      expect(titleHistory).toEqual(["", "I", ""]);
    });

    it("shows each room's title once when scrolling back through all rooms", () => {
      startAt(7);
      scroll(7, 0, 40);
      wait();

      expect(titleHistory).toEqual(["", "III", "", "II", "", "I", ""]);
    });

    it("shows no title when scrolling back to the entrance", () => {
      startAt(1);
      scroll(1, 0, 40);
      wait();

      expect(titleHistory).toEqual([""]);
    });

    it("shows no title between stops of the same room", () => {
      startAt(1);
      scroll(1, 2, 40);
      scroll(2, 1, 40);
      startAt(3);
      scroll(3, 5, 40);
      wait();

      expect(titleHistory).toEqual([""]);
      expect(cue.shouldHideLabels()).toBeFalse();
    });

    it("stays shown while scrolling stops between two rooms", () => {
      startAt(2);
      scroll(2, 2.6, 40);
      wait(60_000);

      expect(cue.shown()).toBeTrue();
    });

    it("hides when the user scrolls back towards the previous room", () => {
      startAt(2);
      scroll(2, 2.6, 100);
      scroll(2.6, 2.5, 100);
      wait();

      expect(cue.shown()).toBeFalse();
    });

    it("shows the previous room's title again when scrolling back into it", () => {
      startAt(2);
      scroll(2, 3, 40);
      wait();
      scroll(3, 2, 40);
      wait();

      expect(titleHistory).toEqual(["", "II", "", "I", ""]);
    });
  });

  describe("display duration", () => {
    /** Advances the clock 1 ms at a time until the title starts fading; returns the time taken. */
    function measureShownMs(): number {
      let ms = 0;
      while (cue.shown() && ms < 10_000) {
        jasmine.clock().tick(1);
        ms++;
      }
      return ms;
    }

    it("lasts the fade-in plus 1.5 s regardless of scroll speed", () => {
      expect(TITLE_FADE_IN_MS).toBe(300);
      expect(TITLE_HOLD_MS - TITLE_FADE_IN_MS).toBe(1500);

      for (const ms of [0, 1, 4, 16]) {
        startAt(2);
        let shownAt: number | undefined;
        for (let progress = 2 + STEP; progress < 3; progress += STEP) {
          jasmine.clock().tick(ms);
          cue.setProgress(progress);
          if (cue.shown()) shownAt ??= Date.now();
        }
        cue.setProgress(3);
        measureShownMs();

        expect(Date.now() - shownAt!)
          .withContext(`${ms} ms a step`)
          .toBe(TITLE_HOLD_MS);
      }
    });

    it("lasts until arrival when the scroll takes longer than the hold", () => {
      startAt(2);
      scroll(2, 2.98, 200);

      expect(cue.shown()).toBeTrue();
      cue.setProgress(3);
      expect(cue.shown()).toBeFalse();
    });

    it("hides labels until the fade-out begins", () => {
      startAt(2);
      scroll(2, 3, 2);

      wait(TITLE_HOLD_MS - 200);
      expect(cue.shouldHideLabels()).toBeTrue();
      wait(200);
      expect(cue.shouldHideLabels()).toBeFalse();
    });

    it("keeps the room during the fade-out and clears it afterwards", () => {
      startAt(2);
      scroll(2, 3, 2);
      measureShownMs();

      expect(cue.shown()).toBeFalse();
      expect(cue.room()?.numeral).toBe("II");
      wait(TITLE_FADE_OUT_MS - 1);
      expect(cue.room()?.numeral).toBe("II");
      wait(1);
      expect(cue.room()).toBeNull();
    });

    it("replaces a shown title at once with the next room's, which gets its full hold", () => {
      startAt(5);
      scroll(5, 6, 2);
      expect(cue.room()?.numeral).toBe("III");

      wait(400);
      scroll(6, 6.5, 2);
      expect(cue.shown()).toBeTrue();
      expect(cue.room()?.numeral).toBe("IV");

      scroll(6.5, 7, 2);
      wait(TITLE_HOLD_MS - 100);
      expect(cue.shown()).toBeTrue();
      wait(100);
      expect(cue.shown()).toBeFalse();
      expect(titleHistory).toEqual(["", "III", "IV", ""]);
    });

    it("does not queue titles when scrolling quickly through every room", () => {
      startAt(0);
      scroll(0, 7, 1);

      expect(cue.room()?.numeral).toBe("IV");
      wait();
      expect(titleHistory).toEqual(["", "I", "II", "III", "IV", ""]);
    });

    it("is not shown again for the current room", () => {
      startAt(2);
      scroll(2, 3, 2);
      wait(TITLE_HOLD_MS + 100);
      scroll(3, 2.9, 2);
      scroll(2.9, 3, 2);

      expect(cue.shown()).toBeFalse();
      expect(cue.room()?.numeral).toBe("II");
    });
  });

  describe("at a stop", () => {
    it("shows no title at the starting position, at or between stops", () => {
      for (const first of [0, 3, 6, 7, 2.5, 5.6]) {
        startAt(first);
        wait();

        expect(cue.shown()).withContext(`${first}`).toBeFalse();
        expect(cue.shouldHideLabels()).withContext(`${first}`).toBeFalse();
      }
    });

    it("hides the title and releases the labels at every stop after scrolling there", () => {
      for (let stop = 1; stop < ROOMS.length; stop++) {
        startAt(stop - 1);
        scroll(stop - 1, stop, 40);
        wait();

        expect(cue.shown()).withContext(`stop ${stop}`).toBeFalse();
        expect(cue.shouldHideLabels()).withContext(`stop ${stop}`).toBeFalse();
      }
    });
  });

  describe("glides", () => {
    it("shows only the target room's title, near the end of the glide", () => {
      startAt(0);
      cue.setGlideTarget(7);
      scroll(0, 6.4, 2);

      expect(titleHistory).toEqual([""]);
      scroll(6.4, 7, 2);
      wait();
      expect(titleHistory).toEqual(["", "IV", ""]);
    });

    it("hides labels from the start of the glide until the title has gone", () => {
      startAt(0);
      cue.setGlideTarget(7);

      expect(cue.shouldHideLabels()).toBeTrue();
      scroll(0, 7, 2);
      expect(cue.shouldHideLabels()).toBeTrue();
      wait(TITLE_HOLD_MS);
      expect(cue.shouldHideLabels()).toBeFalse();
    });

    it("shows the title on the last stretch, not at the room's first stop on the way", () => {
      startAt(0);
      cue.setGlideTarget(5);
      scroll(0, 4.4, 2);

      expect(titleHistory).toEqual([""]);
      scroll(4.4, 5, 2);
      expect(titleHistory).toEqual(["", "II"]);
    });

    it("shows no title and hides no labels when gliding to the entrance", () => {
      startAt(7);
      cue.setGlideTarget(0);

      expect(cue.shouldHideLabels()).toBeFalse();
      scroll(7, 0, 2);
      wait();
      expect(titleHistory).toEqual([""]);
    });

    it("shows no title for a glide within one room", () => {
      startAt(3);
      cue.setGlideTarget(5);
      scroll(3, 5, 2);
      wait();

      expect(titleHistory).toEqual([""]);
    });

    it("shows the title of the room glided back to", () => {
      startAt(7);
      cue.setGlideTarget(1);
      scroll(7, 1, 2);
      wait();

      expect(titleHistory).toEqual(["", "I", ""]);
    });

    it("shows the title on arrival when the last stretch falls between two frames", () => {
      startAt(0);
      cue.setGlideTarget(7);
      cue.setProgress(3.1);
      cue.setProgress(7);
      recordTitle();

      expect(titleHistory).toEqual(["", "IV"]);
      wait(TITLE_HOLD_MS - 1);
      expect(cue.shouldHideLabels()).toBeTrue();
      wait(1);
      expect(titleHistory).toEqual(["", "IV", ""]);
      expect(cue.shouldHideLabels()).toBeFalse();
    });

    it("releases the labels when the glide ends before reaching its target", () => {
      startAt(0);
      cue.setGlideTarget(7);
      scroll(0, 4, 2);

      expect(cue.shouldHideLabels()).toBeTrue();
      cue.onScrollEnd();
      expect(cue.shouldHideLabels()).toBeFalse();
      expect(titleHistory).toEqual([""]);
    });

    it("ends an unfinished glide after GLIDE_IDLE_MS without scrollend", () => {
      startAt(0);
      cue.setGlideTarget(7);
      scroll(0, 4, 2);

      wait(GLIDE_IDLE_MS - 1);
      expect(cue.shouldHideLabels()).toBeTrue();
      wait(1);
      expect(cue.shouldHideLabels()).toBeFalse();
    });

    it("is unaffected by a slow frame during the glide", () => {
      startAt(0);
      cue.setGlideTarget(7);
      scroll(0, 3, 2);
      wait(900);
      scroll(3, 7, 2);
      wait();

      expect(titleHistory).toEqual(["", "IV", ""]);
    });

    it("treats scrolling in the opposite direction as the user taking over", () => {
      startAt(3);
      cue.setGlideTarget(7);
      scroll(3, 3.2, 2);
      scroll(3.2, 2.5, 40);

      expect(titleHistory).toEqual(["", "I"]);
    });

    it("keeps the glide target while progress is unchanged, whatever the last direction", () => {
      startAt(3);
      scroll(3, 2, 40);
      wait();
      titleHistory = [""];
      cue.setGlideTarget(3);
      cue.setProgress(2);
      cue.setProgress(2);

      expect(cue.shouldHideLabels()).toBeTrue();
      scroll(2, 3, 2);
      expect(titleHistory).toEqual(["", "II"]);
    });

    it("ignores an unknown target stop and a glide before the first progress update", () => {
      cue = new RoomTitleCue(ROOMS);
      cue.setGlideTarget(7);
      expect(cue.shouldHideLabels()).toBeFalse();

      startAt(0);
      cue.setGlideTarget(40);
      expect(cue.shouldHideLabels()).toBeFalse();
    });
  });

  describe("glideTarget", () => {
    it("is undefined at rest and during user scrolling", () => {
      startAt(2);

      expect(cue.glideTarget).toBeUndefined();
      scroll(2, 3, 40);
      expect(cue.glideTarget).toBeUndefined();
    });

    it("is the target stop during the glide and undefined on arrival", () => {
      startAt(0);
      cue.setGlideTarget(7);

      expect(cue.glideTarget).toBe(7);
      scroll(0, 6.98, 2);
      expect(cue.glideTarget).toBe(7);
      scroll(6.98, 7, 2);
      expect(cue.glideTarget).toBeUndefined();
    });

    it("is undefined after the user reverses, onScrollEnd and the idle timeout", () => {
      startAt(3);
      cue.setGlideTarget(7);
      scroll(3, 3.2, 2);
      scroll(3.2, 3.1, 40);
      expect(cue.glideTarget).toBeUndefined();

      cue.setGlideTarget(7);
      cue.onScrollEnd();
      expect(cue.glideTarget).toBeUndefined();

      cue.setGlideTarget(7);
      wait(GLIDE_IDLE_MS);
      expect(cue.glideTarget).toBeUndefined();
    });
  });
});
