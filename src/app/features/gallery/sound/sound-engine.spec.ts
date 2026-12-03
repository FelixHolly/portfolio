import { ACOUSTICS, LEVEL, SILENT_AFTER_S, SoundEngine } from "./sound-engine";

const SAMPLE_RATE = 44100;

function seededRandom(): () => number {
  let seed = 7;
  return () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
}

function peakLevel(buffer: AudioBuffer, fromS = 0, toS = buffer.duration): number {
  let highest = 0;
  for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
    const samples = buffer
      .getChannelData(channel)
      .subarray(Math.round(fromS * SAMPLE_RATE), Math.round(toS * SAMPLE_RATE));
    for (const sample of samples) highest = Math.max(highest, Math.abs(sample));
  }
  return highest;
}

describe("SoundEngine", () => {
  let context: OfflineAudioContext;
  let engine: SoundEngine;

  /** Runs `action` when the offline render reaches `seconds`. */
  function runAt(seconds: number, action: () => void): void {
    void context.suspend(seconds).then(() => {
      action();
      void context.resume();
    });
  }

  function createEngine(seconds: number): void {
    context = new OfflineAudioContext(2, seconds * SAMPLE_RATE, SAMPLE_RATE);
    engine = new SoundEngine(context, seededRandom());
  }

  it("routes all output through one limiter below the ceiling and uses one convolver", () => {
    const connect = spyOn(AudioNode.prototype, "connect").and.callThrough();
    context = new OfflineAudioContext(2, SAMPLE_RATE, SAMPLE_RATE);
    const shaper = spyOn(context, "createWaveShaper").and.callThrough();
    const convolver = spyOn(context, "createConvolver").and.callThrough();
    engine = new SoundEngine(context, seededRandom());

    const toOutput = connect.calls
      .all()
      .filter((call) => (call.args[0] as AudioNode | AudioParam) === context.destination);
    expect(shaper).toHaveBeenCalledTimes(1);
    expect(convolver).toHaveBeenCalledTimes(1);
    expect(toOutput.length).toBe(1);
    expect(toOutput[0].object).toBe(shaper.calls.first().returnValue);
    const curve = Array.from(shaper.calls.first().returnValue.curve ?? []);
    expect(curve.length).toBeGreaterThan(1000);
    expect(Math.max(...curve.map(Math.abs))).toBeLessThan(LEVEL.ceiling);
  });

  it("is silent until faded in, although the room tone already runs", async () => {
    createEngine(1);

    expect(peakLevel(await context.startRendering())).toBe(0);
  });

  it("plays a quiet room tone that fades in and out without clicks", async () => {
    createEngine(3);
    engine.setAudible(true);
    runAt(2, () => engine.setAudible(false));
    const buffer = await context.startRendering();

    expect(peakLevel(buffer, 1, 2)).toBeGreaterThan(0.005);
    expect(peakLevel(buffer, 0, 2)).toBeLessThan(0.1);
    expect(Math.abs(buffer.getChannelData(0)[0])).toBeLessThan(1e-4);
    expect(peakLevel(buffer, 2 + SILENT_AFTER_S)).toBeLessThan(peakLevel(buffer, 1, 2) / 500);
  });

  it("plays a step audibly above the room tone and below 0.2", async () => {
    createEngine(2);
    engine.setAudible(true);
    runAt(1, () => engine.playStep());
    const buffer = await context.startRendering();

    expect(peakLevel(buffer, 1, 1.3)).toBeGreaterThan(peakLevel(buffer, 0.5, 1) * 1.2);
    expect(peakLevel(buffer)).toBeLessThan(0.2);
  });

  it("schedules one switch per lamp, staggerS apart", () => {
    createEngine(1);
    const createBufferSource = spyOn(context, "createBufferSource").and.callThrough();
    const start = spyOn(AudioBufferSourceNode.prototype, "start").and.callThrough();

    engine.playLampSwitches(4, 0.22);

    const times = start.calls.allArgs().map(([when]) => when ?? 0);
    expect(createBufferSource).toHaveBeenCalledTimes(4);
    expect(times[0]).toBeLessThan(0.05);
    for (let lamp = 1; lamp < 4; lamp++)
      expect(Math.abs(times[lamp] - times[lamp - 1] - 0.22)).toBeLessThanOrEqual(0.012);
  });

  it("pans steps to alternating sides by varying amounts", () => {
    createEngine(1);
    const createPanner = spyOn(context, "createStereoPanner").and.callThrough();

    for (let step = 0; step < 4; step++) engine.playStep();

    const pans = createPanner.calls.all().map((call) => call.returnValue.pan.value);
    expect(pans.map(Math.sign)).toEqual([-1, 1, -1, 1]);
    expect(new Set(pans.map(Math.abs)).size).toBe(4);
    pans.forEach((pan) => expect(Math.abs(pan)).toBeLessThanOrEqual(0.2));
  });

  it("never exceeds the ceiling when many sounds overlap", async () => {
    createEngine(2);
    engine.setAudible(true);
    runAt(1, () => {
      for (let index = 0; index < 80; index++) engine.playStep();
      for (let index = 0; index < 10; index++) engine.playLetter(0);
    });
    const buffer = await context.startRendering();

    expect(peakLevel(buffer)).toBeGreaterThan(0.3);
    expect(peakLevel(buffer)).toBeLessThanOrEqual(LEVEL.ceiling);
  });

  it("gives the entrance the most reverb and every room a distinct amount", () => {
    const { entrance, ...rooms } = ACOUSTICS;
    const echoes = Object.values(rooms).map((room) => room.reverb);

    expect(Math.max(...echoes)).toBeLessThan(entrance.reverb);
    expect(new Set(echoes).size).toBe(echoes.length);
  });

  it("stops all sources and falls silent on dispose", async () => {
    createEngine(1);
    engine.setAudible(true);
    engine.playLampSwitches(2, 0.22);
    const stop = spyOn(AudioScheduledSourceNode.prototype, "stop").and.callThrough();
    engine.dispose();

    // Two noise loops, the air modulator, and a burst and a thud for each of two lamps.
    expect(stop).toHaveBeenCalledTimes(7);
    expect(peakLevel(await context.startRendering())).toBe(0);
  });
});
