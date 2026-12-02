import { ACOUSTICS, LEVEL, SILENT_AFTER, SoundEngine } from "./sound-engine";

const RATE = 44100;

function seeded(): () => number {
  let seed = 7;
  return () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
}

function peak(buffer: AudioBuffer, from = 0, to = buffer.duration): number {
  let highest = 0;
  for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
    const samples = buffer.getChannelData(channel).subarray(Math.round(from * RATE), Math.round(to * RATE));
    for (const sample of samples) highest = Math.max(highest, Math.abs(sample));
  }
  return highest;
}

describe("SoundEngine", () => {
  let context: OfflineAudioContext;
  let engine: SoundEngine;

  /** Runs `act` at a moment of the render, as the page would at that moment of the visit. */
  function at(seconds: number, act: () => void): void {
    void context.suspend(seconds).then(() => {
      act();
      void context.resume();
    });
  }

  function build(seconds: number): void {
    context = new OfflineAudioContext(2, seconds * RATE, RATE);
    engine = new SoundEngine(context, seeded());
  }

  it("ends in one ceiling, which is all that reaches the output, and holds one hall", () => {
    const connect = spyOn(AudioNode.prototype, "connect").and.callThrough();
    context = new OfflineAudioContext(2, RATE, RATE);
    const shaper = spyOn(context, "createWaveShaper").and.callThrough();
    const convolver = spyOn(context, "createConvolver").and.callThrough();
    engine = new SoundEngine(context, seeded());

    const toOutput = connect.calls.all().filter((call) => (call.args[0] as AudioNode | AudioParam) === context.destination);
    expect(shaper).toHaveBeenCalledTimes(1);
    expect(convolver).toHaveBeenCalledTimes(1);
    expect(toOutput.length).toBe(1);
    expect(toOutput[0].object).toBe(shaper.calls.first().returnValue);
    const curve = Array.from(shaper.calls.first().returnValue.curve ?? []);
    expect(curve.length).toBeGreaterThan(1000);
    expect(Math.max(...curve.map(Math.abs))).toBeLessThan(LEVEL.ceiling);
  });

  it("is silent until it is faded up, though its tone already runs", async () => {
    build(1);

    expect(peak(await context.startRendering())).toBe(0);
  });

  it("plays a tone that is quiet, and comes and goes without a click", async () => {
    build(3);
    engine.fade(true);
    at(2, () => engine.fade(false));
    const buffer = await context.startRendering();

    expect(peak(buffer, 1, 2)).toBeGreaterThan(0.005);
    expect(peak(buffer, 0, 2)).toBeLessThan(0.1);
    expect(Math.abs(buffer.getChannelData(0)[0])).toBeLessThan(1e-4);
    expect(peak(buffer, 2 + SILENT_AFTER)).toBeLessThan(peak(buffer, 1, 2) / 500);
  });

  it("lets a step be heard over the tone without it standing out", async () => {
    build(2);
    engine.fade(true);
    at(1, () => engine.step());
    const buffer = await context.startRendering();

    expect(peak(buffer, 1, 1.3)).toBeGreaterThan(peak(buffer, 0.5, 1) * 1.2);
    expect(peak(buffer)).toBeLessThan(0.2);
  });

  it("strikes one switch for each lamp, the stagger apart", () => {
    build(1);
    const strike = spyOn(context, "createBufferSource").and.callThrough();
    const start = spyOn(AudioBufferSourceNode.prototype, "start").and.callThrough();

    engine.lamps(4, 0.22);

    const times = start.calls.allArgs().map(([when]) => when ?? 0);
    expect(strike).toHaveBeenCalledTimes(4);
    expect(times[0]).toBeLessThan(0.05);
    for (let lamp = 1; lamp < 4; lamp++) expect(Math.abs(times[lamp] - times[lamp - 1] - 0.22)).toBeLessThanOrEqual(0.012);
  });

  it("sets one foot down after the other, no two steps alike", () => {
    build(1);
    const feet = spyOn(context, "createStereoPanner").and.callThrough();

    for (let step = 0; step < 4; step++) engine.step();

    const sides = feet.calls.all().map((call) => call.returnValue.pan.value);
    expect(sides.map(Math.sign)).toEqual([-1, 1, -1, 1]);
    expect(new Set(sides.map(Math.abs)).size).toBe(4);
    sides.forEach((side) => expect(Math.abs(side)).toBeLessThanOrEqual(0.2));
  });

  it("cannot be driven past its ceiling, whatever piles up", async () => {
    build(2);
    engine.fade(true);
    at(1, () => {
      for (let pile = 0; pile < 80; pile++) engine.step();
      for (let pile = 0; pile < 10; pile++) engine.post(0);
    });
    const buffer = await context.startRendering();

    expect(peak(buffer)).toBeGreaterThan(0.3);
    expect(peak(buffer)).toBeLessThanOrEqual(LEVEL.ceiling);
  });

  it("gives the hall more of an echo than any room, and every room one of its own", () => {
    const { entrance, ...rooms } = ACOUSTICS;
    const echoes = Object.values(rooms).map((room) => room.echo);

    expect(Math.max(...echoes)).toBeLessThan(entrance.echo);
    expect(new Set(echoes).size).toBe(echoes.length);
  });

  it("stops everything and takes itself apart when it is disposed of", async () => {
    build(1);
    engine.fade(true);
    engine.lamps(2, 0.22);
    const stop = spyOn(AudioScheduledSourceNode.prototype, "stop").and.callThrough();
    engine.dispose();

    // Two loops of noise and the air's slow sway, and a burst and a note for each lamp
    expect(stop).toHaveBeenCalledTimes(7);
    expect(peak(await context.startRendering())).toBe(0);
  });
});
