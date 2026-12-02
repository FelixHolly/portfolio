import { Footfall, STRIDE } from "./footfall";

describe("Footfall", () => {
  let footfall: Footfall;
  /** Walks from one place to another in even moves a sixtieth of a second apart, and says when the steps fell. */
  function walk(from: number, to: number, seconds: number, began: number): number[] {
    const frames = Math.round(seconds * 60);
    const steps: number[] = [];
    for (let frame = 0; frame <= frames; frame++) {
      const now = began + frame / 60;
      if (footfall.moved(from + ((to - from) * frame) / frames, now)) steps.push(now - began);
    }
    return steps;
  }

  beforeEach(() => {
    footfall = new Footfall();
  });

  it("takes no step while the walk stands where it is, however often it is asked", () => {
    for (let frame = 0; frame < 600; frame++) expect(footfall.moved(2, frame / 60)).toBeFalse();
  });

  it("puts a foot down soon after setting off, and one more on the way to the next stop", () => {
    const steps = walk(1, 2, 0.6, 10);

    expect(steps.length).toBe(2);
    expect(steps[0]).toBeLessThan(0.1);
    expect(steps[1] - steps[0]).toBeGreaterThanOrEqual(STRIDE.shortest);
  });

  it("walks back as it walks on", () => {
    expect(walk(3, 2, 0.6, 10).length).toBe(2);
  });

  it("never steps faster than a walker can, however far the walk goes in a breath", () => {
    const steps = walk(0, 9, 1.5, 10);

    expect(steps.length).toBeGreaterThan(2);
    steps.slice(1).forEach((at, index) => expect(at - steps[index]).toBeGreaterThanOrEqual(STRIDE.shortest - 1e-9));
  });

  it("starts each walk afresh after a rest: what was left of the last stride is not owed", () => {
    walk(1, 1.45, 0.3, 10);

    expect(footfall.moved(1.5, 20)).toBeFalse();
    expect(footfall.moved(1.5 + STRIDE.first, 20.05)).toBeTrue();
  });

  it("takes being set down somewhere else for no walk at all", () => {
    footfall.moved(1, 10);

    expect(footfall.moved(6, 10.02)).toBeFalse();
    expect(footfall.moved(6.01, 10.04)).toBeFalse();
  });

  it("does not walk again what it covered unheard", () => {
    footfall.moved(1, 10);
    footfall.reset();

    expect(footfall.moved(1.4, 10.02)).toBeFalse();
  });
});
