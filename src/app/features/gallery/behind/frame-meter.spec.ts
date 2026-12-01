import { SceneReading } from "../scene/gallery-view";
import { FrameMeter, METER } from "./frame-meter";

function reading(interval?: number, calls = 100): SceneReading {
  return { interval, calls, triangles: 12000, wired: true, textures: 19, programs: 45, tier: 1, tiers: 6, width: 2576, height: 1308, pixelRatio: 2 };
}

describe("FrameMeter", () => {
  let now: number;
  let meter: FrameMeter;

  /** Lets the meter's own timer run, with the clock it reads moved on as far. */
  const pass = (ms: number) => {
    now += ms;
    jasmine.clock().tick(ms);
  };
  /** Frames one after another at `interval`, as a walking scene reports them. */
  const run = (frames: number, interval: number) => {
    for (let frame = 0; frame < frames; frame++) {
      pass(interval);
      meter.frame(reading(interval));
    }
  };

  beforeEach(() => {
    jasmine.clock().install();
    now = 5000;
    meter = new FrameMeter(window, () => now);
  });

  afterEach(() => {
    meter.stop();
    jasmine.clock().uninstall();
  });

  it("shows nothing until it is started and the scene has drawn", () => {
    expect(meter.shown()).toBeNull();
    expect(meter.running).toBeFalse();

    meter.start();
    pass(METER.every * 3);

    expect(meter.running).toBeTrue();
    expect(meter.shown()).toBeNull();
  });

  it("takes no frame while it is stopped", () => {
    meter.frame(reading());
    pass(METER.every);

    expect(meter.shown()).toBeNull();
  });

  it("shows the first frame as it comes, so the panel does not open empty", () => {
    meter.start();
    const first = reading(undefined, 182);

    meter.frame(first);

    expect(meter.shown()).toEqual({ reading: first, frames: 1, pace: undefined });
  });

  it("does not publish every frame of a walk, only twice a second", () => {
    meter.start();
    meter.frame(reading());
    const published: unknown[] = [];
    const seen = () => {
      if (published[published.length - 1] !== meter.shown()) published.push(meter.shown());
    };
    seen();

    for (let frame = 0; frame < 200; frame++) {
      pass(10);
      meter.frame(reading(10));
      seen();
    }

    // The first frame, and then one for each half second of the two seconds walked
    expect(published.length).toBe(1 + 2000 / METER.every);
  });

  it("counts the frames of the last second and the average time between them", () => {
    meter.start();
    run(90, 20);
    pass(METER.every - ((90 * 20) % METER.every));

    const shown = meter.shown()!;
    // The timer fired 200 ms after the last frame: the second before it holds the frames of its first 800 ms
    expect(shown.frames).toBe(40);
    expect(shown.pace).toBeCloseTo(20, 6);
  });

  it("shows the last frame's reading, not an older one", () => {
    meter.start();
    meter.frame(reading(undefined, 10));
    pass(100);
    const last = reading(100, 77);
    meter.frame(last);

    pass(METER.every);

    expect(meter.shown()?.reading).toBe(last);
  });

  it("goes quiet with the scene: a second after the last frame it shows none, and still what that frame read", () => {
    meter.start();
    run(30, 16);
    const last = meter.shown();

    pass(METER.span + METER.every);

    expect(meter.shown()?.frames).toBe(0);
    expect(meter.shown()?.pace).toBeUndefined();
    expect(meter.shown()?.reading.calls).toBe(last?.reading.calls);
  });

  it("leaves the panel alone while nothing changes, so a still gallery costs no change detection either", () => {
    meter.start();
    run(5, 16);
    pass(METER.span + METER.every);
    const quiet = meter.shown();

    pass(METER.every * 20);

    expect(meter.shown()).toBe(quiet);
  });

  it("has no pace to show for a frame that followed a rest", () => {
    meter.start();
    meter.frame(reading(undefined));
    pass(METER.every);

    expect(meter.shown()?.frames).toBe(1);
    expect(meter.shown()?.pace).toBeUndefined();
  });

  it("leaves a frame that followed a rest out of the pace of those that followed it", () => {
    meter.start();
    meter.frame(reading(undefined));
    run(10, 25);

    pass(METER.every - 250);

    expect(meter.shown()?.frames).toBe(11);
    expect(meter.shown()?.pace).toBeCloseTo(25, 6);
  });

  it("forgets everything when stopped, and stops its timer", () => {
    meter.start();
    run(10, 16);

    meter.stop();

    expect(meter.shown()).toBeNull();
    expect(meter.running).toBeFalse();
    pass(METER.every * 4);
    expect(meter.shown()).toBeNull();
  });

  it("starts from nothing again after a stop", () => {
    meter.start();
    run(10, 16);
    meter.stop();

    meter.start();
    pass(METER.every);
    expect(meter.shown()).toBeNull();
    meter.frame(reading(undefined, 5));

    expect(meter.shown()?.frames).toBe(1);
    expect(meter.shown()?.reading.calls).toBe(5);
  });

  it("does nothing where there is no window", () => {
    const nowhere = new FrameMeter(null, () => now);

    nowhere.start();
    nowhere.frame(reading());
    nowhere.stop();

    expect(nowhere.running).toBeFalse();
    expect(nowhere.shown()).toBeNull();
  });
});
