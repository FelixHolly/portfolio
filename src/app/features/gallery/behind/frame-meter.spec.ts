import { SceneReading } from "../scene/gallery-view";
import { FrameMeter, METER } from "./frame-meter";

function createReading(interval?: number, calls = 100): SceneReading {
  return {
    interval,
    calls,
    triangles: 12000,
    isWireframeShown: true,
    textures: 19,
    programs: 45,
    tier: 1,
    tiers: 6,
    width: 2576,
    height: 1308,
    pixelRatio: 2,
  };
}

describe("FrameMeter", () => {
  let now: number;
  let meter: FrameMeter;

  /** Advances both the fake timers and the meter's time source. */
  const advance = (ms: number) => {
    now += ms;
    jasmine.clock().tick(ms);
  };
  /** Records `count` frames `interval` ms apart. */
  const recordFrames = (count: number, interval: number) => {
    for (let frame = 0; frame < count; frame++) {
      advance(interval);
      meter.recordFrame(createReading(interval));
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

  it("publishes nothing until started and a frame is recorded", () => {
    expect(meter.readout()).toBeNull();
    expect(meter.running).toBeFalse();

    meter.start();
    advance(METER.intervalMs * 3);

    expect(meter.running).toBeTrue();
    expect(meter.readout()).toBeNull();
  });

  it("ignores frames while stopped", () => {
    meter.recordFrame(createReading());
    advance(METER.intervalMs);

    expect(meter.readout()).toBeNull();
  });

  it("publishes the first frame immediately", () => {
    meter.start();
    const first = createReading(undefined, 182);

    meter.recordFrame(first);

    expect(meter.readout()).toEqual({ reading: first, frames: 1, averageIntervalMs: undefined });
  });

  it("publishes twice a second rather than on every frame", () => {
    meter.start();
    meter.recordFrame(createReading());
    const published: unknown[] = [];
    const recordPublished = () => {
      if (published[published.length - 1] !== meter.readout()) published.push(meter.readout());
    };
    recordPublished();

    for (let frame = 0; frame < 200; frame++) {
      advance(10);
      meter.recordFrame(createReading(10));
      recordPublished();
    }

    // The first frame, then one per publish interval over 2 seconds.
    expect(published.length).toBe(1 + 2000 / METER.intervalMs);
  });

  it("counts the frames of the last second and averages their intervals", () => {
    meter.start();
    recordFrames(90, 20);
    advance(METER.intervalMs - ((90 * 20) % METER.intervalMs));

    const readout = meter.readout()!;
    // The timer fires 200 ms after the last frame, so the window holds 800 ms of frames.
    expect(readout.frames).toBe(40);
    expect(readout.averageIntervalMs).toBeCloseTo(20, 6);
  });

  it("publishes the latest frame's reading", () => {
    meter.start();
    meter.recordFrame(createReading(undefined, 10));
    advance(100);
    const last = createReading(100, 77);
    meter.recordFrame(last);

    advance(METER.intervalMs);

    expect(meter.readout()?.reading).toBe(last);
  });

  it("drops to zero frames a second after the last frame and keeps its reading", () => {
    meter.start();
    recordFrames(30, 16);
    const last = meter.readout();

    advance(METER.windowMs + METER.intervalMs);

    expect(meter.readout()?.frames).toBe(0);
    expect(meter.readout()?.averageIntervalMs).toBeUndefined();
    expect(meter.readout()?.reading.calls).toBe(last?.reading.calls);
  });

  it("does not republish an unchanged readout", () => {
    meter.start();
    recordFrames(5, 16);
    advance(METER.windowMs + METER.intervalMs);
    const idleReadout = meter.readout();

    advance(METER.intervalMs * 20);

    expect(meter.readout()).toBe(idleReadout);
  });

  it("has no average interval for a single frame after a pause", () => {
    meter.start();
    meter.recordFrame(createReading(undefined));
    advance(METER.intervalMs);

    expect(meter.readout()?.frames).toBe(1);
    expect(meter.readout()?.averageIntervalMs).toBeUndefined();
  });

  it("excludes a frame without an interval from the average", () => {
    meter.start();
    meter.recordFrame(createReading(undefined));
    recordFrames(10, 25);

    advance(METER.intervalMs - 250);

    expect(meter.readout()?.frames).toBe(11);
    expect(meter.readout()?.averageIntervalMs).toBeCloseTo(25, 6);
  });

  it("clears the readout and its timer on stop", () => {
    meter.start();
    recordFrames(10, 16);

    meter.stop();

    expect(meter.readout()).toBeNull();
    expect(meter.running).toBeFalse();
    advance(METER.intervalMs * 4);
    expect(meter.readout()).toBeNull();
  });

  it("starts from an empty readout after a restart", () => {
    meter.start();
    recordFrames(10, 16);
    meter.stop();

    meter.start();
    advance(METER.intervalMs);
    expect(meter.readout()).toBeNull();
    meter.recordFrame(createReading(undefined, 5));

    expect(meter.readout()?.frames).toBe(1);
    expect(meter.readout()?.reading.calls).toBe(5);
  });

  it("does nothing without a window", () => {
    const meterWithoutWindow = new FrameMeter(null, () => now);

    meterWithoutWindow.start();
    meterWithoutWindow.recordFrame(createReading());
    meterWithoutWindow.stop();

    expect(meterWithoutWindow.running).toBeFalse();
    expect(meterWithoutWindow.readout()).toBeNull();
  });
});
