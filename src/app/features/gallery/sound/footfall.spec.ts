import { Footfall, STRIDE } from "./footfall";

describe("Footfall", () => {
  let footfall: Footfall;
  /** Moves progress linearly in 60 Hz updates; returns step times relative to `startS`. */
  function collectSteps(from: number, to: number, seconds: number, startS: number): number[] {
    const frames = Math.round(seconds * 60);
    const steps: number[] = [];
    for (let frame = 0; frame <= frames; frame++) {
      const now = startS + frame / 60;
      if (footfall.shouldStep(from + ((to - from) * frame) / frames, now)) steps.push(now - startS);
    }
    return steps;
  }

  beforeEach(() => {
    footfall = new Footfall();
  });

  it("plays no step while progress is unchanged", () => {
    for (let frame = 0; frame < 600; frame++)
      expect(footfall.shouldStep(2, frame / 60)).toBeFalse();
  });

  it("plays the first step soon after movement starts and one more before the next stop", () => {
    const steps = collectSteps(1, 2, 0.6, 10);

    expect(steps.length).toBe(2);
    expect(steps[0]).toBeLessThan(0.1);
    expect(steps[1] - steps[0]).toBeGreaterThanOrEqual(STRIDE.minIntervalS);
  });

  it("plays steps for backward movement too", () => {
    expect(collectSteps(3, 2, 0.6, 10).length).toBe(2);
  });

  it("keeps at least minIntervalS between steps during fast movement", () => {
    const steps = collectSteps(0, 9, 1.5, 10);

    expect(steps.length).toBeGreaterThan(2);
    steps
      .slice(1)
      .forEach((time, index) =>
        expect(time - steps[index]).toBeGreaterThanOrEqual(STRIDE.minIntervalS - 1e-9)
      );
  });

  it("starts a new stride after a pause, discarding the partial distance", () => {
    collectSteps(1, 1.45, 0.3, 10);

    expect(footfall.shouldStep(1.5, 20)).toBeFalse();
    expect(footfall.shouldStep(1.5 + STRIDE.first, 20.05)).toBeTrue();
  });

  it("treats a move larger than maxMove as a jump without a step", () => {
    footfall.shouldStep(1, 10);

    expect(footfall.shouldStep(6, 10.02)).toBeFalse();
    expect(footfall.shouldStep(6.01, 10.04)).toBeFalse();
  });

  it("ignores movement from before a reset", () => {
    footfall.shouldStep(1, 10);
    footfall.reset();

    expect(footfall.shouldStep(1.4, 10.02)).toBeFalse();
  });
});
