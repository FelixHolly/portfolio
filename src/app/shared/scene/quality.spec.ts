import { QUALITY_LADDER, QualityController, QualityTier } from "./quality";

const FAST_FRAME_S = 1 / 60;
const [REFLECTIVE, ...NON_REFLECTIVE] = QUALITY_LADDER;
const [SHARPEST, , , LOWEST_RATIO, SHADOWLESS] = NON_REFLECTIVE;
const LAST_INDEX = NON_REFLECTIVE.length - 1;

/**
 * Creates a controller over the non-reflective tiers, where every step depends on frame time
 * alone, unless another `ladder` is given.
 */
function createController(startAt = 0, ladder: readonly QualityTier[] = NON_REFLECTIVE) {
  const steps: QualityTier[] = [];
  const tooSlow = jasmine.createSpy("tooSlow");
  const controller = new QualityController(ladder, startAt, (tier) => steps.push(tier), tooSlow);

  /** Records one frame, rendered at the tier's ratio or the display's, whichever is lower. */
  const frame = (seconds: number, displayRatio = 2) =>
    controller.recordFrame(seconds, Math.min(displayRatio, controller.tier.pixelRatio));
  const frames = (count: number, seconds: number, displayRatio = 2) => {
    for (let index = 0; index < count; index++) frame(seconds, displayRatio);
  };
  /** Records frames of `seconds` each for `duration` seconds of scene time. */
  const run = (seconds: number, duration: number, displayRatio = 2) =>
    frames(Math.ceil(duration / seconds), seconds, displayRatio);
  const recordDisplayIntervals = (...intervals: number[]) => {
    for (const interval of intervals) controller.recordDisplayInterval(interval);
  };

  return { controller, steps, tooSlow, frame, frames, run, recordDisplayIntervals };
}

describe("QUALITY_LADDER", () => {
  it("lowers the pixel ratio first and drops the statue shadow last", () => {
    expect(NON_REFLECTIVE.map((tier) => tier.pixelRatio)).toEqual([2, 1.5, 1.25, 1, 1]);
    expect(NON_REFLECTIVE.map((tier) => tier.statueShadow)).toEqual([
      true,
      true,
      true,
      true,
      false,
    ]);
  });

  it("has reflections only on the top tier, which otherwise matches the next", () => {
    expect(QUALITY_LADDER.map((tier) => tier.reflections)).toEqual([
      true,
      false,
      false,
      false,
      false,
      false,
    ]);
    expect({ ...REFLECTIVE, reflections: false }).toEqual(SHARPEST);
  });
});

describe("QualityController", () => {
  describe("initial tier", () => {
    it("starts at the top tier with costly effects allowed", () => {
      const { controller } = createController(0, QUALITY_LADDER);

      expect(controller.tier).toBe(REFLECTIVE);
      expect(controller.allowsCostlyEffects).toBeTrue();
    });

    it("starts at a lower tier when asked, without costly effects", () => {
      const { controller } = createController(1, QUALITY_LADDER);

      expect(controller.tier).toBe(SHARPEST);
      expect(controller.allowsCostlyEffects).toBeFalse();
    });

    it("clamps the start index to the ladder", () => {
      expect(createController(99).controller.tier).toBe(SHADOWLESS);
      expect(createController(-1).controller.tier).toBe(SHARPEST);
    });
  });

  describe("stepping down", () => {
    it("keeps the tier while frames are fast", () => {
      const { steps, tooSlow, run } = createController();

      run(FAST_FRAME_S, 60);

      expect(steps).toEqual([]);
      expect(tooSlow).not.toHaveBeenCalled();
    });

    it("keeps the tier just under the limit and steps just over it", () => {
      const inside = createController();
      const beyond = createController();

      inside.run(0.021, 30);
      beyond.run(0.023, 30);

      expect(inside.steps).toEqual([]);
      expect(beyond.steps.length).toBeGreaterThan(0);
    });

    it("steps after one second of slow frames, excluding the first four", () => {
      const { steps, frames, frame } = createController();

      // 4 skipped, then 34 frames of 30 ms are the first to reach one second.
      frames(37, 0.03);
      expect(steps).toEqual([]);

      frame(0.03);
      expect(steps).toEqual([NON_REFLECTIVE[1]]);
    });

    it("waits for at least eight frames however slow they are", () => {
      const { steps, frames, frame } = createController();

      frames(4 + 7, 0.2);
      expect(steps).toEqual([]);

      frame(0.2);
      expect(steps.length).toBe(1);
    });

    it("measures a new tier from scratch, skipping its first four frames", () => {
      const { steps, frames, frame } = createController();

      // 125 ms frames: eight of them make one second.
      frames(4 + 8, 0.125);
      expect(steps.length).toBe(1);

      frames(4 + 7, 0.125);
      expect(steps.length).toBe(1);

      frame(0.125);
      expect(steps.length).toBe(2);
    });

    it("never steps back up", () => {
      const { controller, steps, frames, run } = createController();

      frames(4 + 34, 0.03);
      run(FAST_FRAME_S, 300);

      expect(steps).toEqual([NON_REFLECTIVE[1]]);
      expect(controller.tier).toBe(NON_REFLECTIVE[1]);
      expect(controller.allowsCostlyEffects).toBeFalse();
    });

    it("exposes the tier passed to onStep", () => {
      const { controller, steps, run } = createController();

      run(0.05, 3);

      expect(steps.length).toBeGreaterThan(0);
      expect(controller.tier).toBe(steps[steps.length - 1]);
    });
  });

  describe("step size", () => {
    it("steps one tier at a time when frames are slightly slow", () => {
      const { steps, tooSlow, run } = createController();

      run(0.025, 60);

      expect(steps).toEqual(NON_REFLECTIVE.slice(1));
      expect(tooSlow).not.toHaveBeenCalled();
    });

    it("jumps to the pixel ratio the frame time allows", () => {
      const { steps, run } = createController();

      // 50 ms against a 22 ms limit: 44% of the pixels, a ratio of 1.33.
      run(0.05, 1.5);

      expect(steps).toEqual([NON_REFLECTIVE[2]]);
    });

    it("jumps to the lowest ratio when very slow, then drops the shadow separately", () => {
      const { steps, run } = createController();

      run(0.25, 3.5);
      expect(steps).toEqual([LOWEST_RATIO]);

      run(0.25, 3.5);
      expect(steps).toEqual([LOWEST_RATIO, SHADOWLESS]);
    });

    it("skips tiers that would not lower the rendered ratio", () => {
      const { steps, run } = createController();

      run(0.025, 1.5, 1.25);

      expect(steps).toEqual([LOWEST_RATIO]);
    });

    it("drops the shadow directly when the ratio cannot go lower", () => {
      const { steps, run } = createController();

      run(0.025, 1.5, 1);

      expect(steps).toEqual([SHADOWLESS]);
    });

    it("skips a ratio that removes less than 15% of the pixels", () => {
      const { steps, run } = createController();

      // 1.5 after 1.6 removes 12% of the pixels.
      run(0.025, 1.5, 1.6);

      expect(steps).toEqual([NON_REFLECTIVE[2]]);
    });
  });

  describe("reflections", () => {
    it("are dropped first and alone, however slow the frames", () => {
      const { controller, steps, run } = createController(0, QUALITY_LADDER);

      run(0.25, 3.5);

      expect(steps).toEqual([SHARPEST]);
      expect(controller.allowsCostlyEffects).toBeFalse();
    });

    it("are dropped even when the pixel ratio cannot go lower", () => {
      const { steps, run } = createController(0, QUALITY_LADDER);

      run(0.025, 1.5, 1);

      expect(steps).toEqual([SHARPEST]);
    });

    it("cost nothing else when frames recover without them", () => {
      const { controller, steps, frames, run } = createController(0, QUALITY_LADDER);

      frames(4 + 34, 0.03);
      run(FAST_FRAME_S, 300);

      expect(steps).toEqual([SHARPEST]);
      expect(controller.tier.pixelRatio).toBe(REFLECTIVE.pixelRatio);
    });

    it("are followed by the ratio steps when frames stay slow", () => {
      const { steps, tooSlow, run } = createController(0, QUALITY_LADDER);

      run(0.025, 60);

      expect(steps).toEqual(NON_REFLECTIVE);
      expect(tooSlow).not.toHaveBeenCalled();
    });
  });

  describe("excluded frames", () => {
    it("skips the four frames after skipNextFrames()", () => {
      const { controller, steps, frames } = createController();

      for (let rest = 0; rest < 500; rest++) {
        controller.skipNextFrames();
        frames(4, 0.2);
      }

      expect(steps).toEqual([]);
    });

    it("keeps its sample across skipNextFrames(), so short bursts add up", () => {
      const { controller, steps, frames } = createController();

      // Each burst: 4 skipped, 6 counted.
      frames(10, 0.1);
      expect(steps).toEqual([]);

      controller.skipNextFrames();
      frames(10, 0.1);
      expect(steps.length).toBe(1);
    });

    it("ignores the single longest frame of a sample", () => {
      const { steps, frames, frame } = createController();

      // 20 ms is under the limit; counting the 250 ms frame would average 26 ms.
      for (let second = 0; second < 30; second++) {
        frames(38, 0.02);
        frame(0.25);
      }

      expect(steps).toEqual([]);
    });

    it("caps a single long frame so it cannot fill a sample", () => {
      const { steps, frames, frame, run } = createController();

      run(FAST_FRAME_S, 2);
      frame(1.2);
      frames(3, 0.033);
      run(FAST_FRAME_S, 2);

      expect(steps).toEqual([]);
    });

    it("still steps down when every frame stalls", () => {
      const { steps, tooSlow, run } = createController();

      run(3, 120);

      expect(steps).toEqual([LOWEST_RATIO, SHADOWLESS]);
      expect(tooSlow).toHaveBeenCalledTimes(1);
    });
  });

  describe("display refresh rate", () => {
    const intervals = (seconds: number) => Array.from({ length: 20 }, () => seconds);

    it("does not step on a 30 Hz display rendering at its full rate", () => {
      const { steps, tooSlow, run, recordDisplayIntervals } = createController();

      recordDisplayIntervals(...intervals(1 / 30));
      run(1 / 30, 60);

      expect(steps).toEqual([]);
      expect(tooSlow).not.toHaveBeenCalled();
    });

    it("steps on a 30 Hz display when frames are late for it", () => {
      const inside = createController();
      const beyond = createController();
      inside.recordDisplayIntervals(...intervals(1 / 30));
      beyond.recordDisplayIntervals(...intervals(1 / 30));

      inside.run(0.04, 30);
      beyond.run(0.05, 30);

      expect(inside.steps).toEqual([]);
      expect(beyond.steps.length).toBeGreaterThan(0);
    });

    it("reports too slow on a 30 Hz display only past its own limit", () => {
      const inside = createController(LAST_INDEX);
      const beyond = createController(LAST_INDEX);
      inside.recordDisplayIntervals(...intervals(1 / 30));
      beyond.recordDisplayIntervals(...intervals(1 / 30));

      inside.run(0.04, 30);
      beyond.run(0.05, 30);

      expect(inside.tooSlow).not.toHaveBeenCalled();
      expect(beyond.tooSlow).toHaveBeenCalledTimes(1);
    });

    it("ignores a single short display interval", () => {
      const { steps, run, recordDisplayIntervals } = createController();

      recordDisplayIntervals(...intervals(1 / 30), 1 / 60);
      run(1 / 30, 30);

      expect(steps).toEqual([]);
    });

    it("ignores long display intervals from a busy start", () => {
      const { steps, run, recordDisplayIntervals } = createController();

      recordDisplayIntervals(...intervals(0.1), 1 / 60, 1 / 60);
      run(1 / 30, 30);

      expect(steps.length).toBeGreaterThan(0);
    });

    it("applies the 60 Hz limit on faster displays", () => {
      const inside = createController();
      const beyond = createController();
      inside.recordDisplayIntervals(...intervals(1 / 120));
      beyond.recordDisplayIntervals(...intervals(1 / 120));

      inside.run(0.02, 30);
      beyond.run(0.025, 30);

      expect(inside.steps).toEqual([]);
      expect(beyond.steps.length).toBeGreaterThan(0);
    });

    it("applies the 60 Hz limit when no display intervals were recorded", () => {
      const { steps, run } = createController();

      run(1 / 30, 30);

      expect(steps.length).toBeGreaterThan(0);
    });
  });

  describe("too slow report", () => {
    it("reports once, only at the lowest tier after all steps", () => {
      const { controller, steps, tooSlow, run } = createController();
      const tiersWhenReported: QualityTier[] = [];
      tooSlow.and.callFake(() => tiersWhenReported.push(controller.tier));

      run(0.05, 120);

      expect(steps).toEqual([NON_REFLECTIVE[2], LOWEST_RATIO, SHADOWLESS]);
      expect(tiersWhenReported).toEqual([SHADOWLESS]);
    });

    it("does not report while the lowest tier stays at or under 35 ms", () => {
      const inside = createController(LAST_INDEX);
      const beyond = createController(LAST_INDEX);

      inside.run(0.034, 60);
      beyond.run(0.036, 60);

      expect(inside.tooSlow).not.toHaveBeenCalled();
      expect(beyond.tooSlow).toHaveBeenCalledTimes(1);
    });

    it("does not report a steady 30 fps", () => {
      const { tooSlow, run } = createController(LAST_INDEX);

      run(1 / 30, 120);

      expect(tooSlow).not.toHaveBeenCalled();
    });

    it("does not step below the lowest tier", () => {
      const { steps, run } = createController(LAST_INDEX);

      run(0.2, 60);

      expect(steps).toEqual([]);
    });

    it("needs a full sample at the lowest tier before reporting", () => {
      const { tooSlow, frames, frame } = createController(LAST_INDEX);

      frames(4 + 7, 0.125);
      expect(tooSlow).not.toHaveBeenCalled();

      frame(0.125);
      expect(tooSlow).toHaveBeenCalledTimes(1);
    });
  });
});
