import { TestBed } from "@angular/core/testing";
import { AUDIO_CONTEXT, GallerySound } from "./gallery-sound";
import { SILENT_AFTER_S, SoundEngine } from "./sound-engine";

const FADE_OUT_MS = SILENT_AFTER_S * 1000;

describe("GallerySound", () => {
  let sound: GallerySound;
  let createContext: jasmine.Spy<() => AudioContext>;
  let contexts: AudioContext[];
  let hidden: jasmine.Spy;
  let now: number;

  function latestContext(): AudioContext {
    return contexts[contexts.length - 1];
  }

  function setHidden(value: boolean): void {
    hidden.and.returnValue(value);
    document.dispatchEvent(new Event("visibilitychange"));
  }

  /** Advances progress by one stop in 36 updates, 1/60 s apart on the audio clock. */
  function moveOneStop(from: number): void {
    for (let frame = 1; frame <= 36; frame++) {
      now += 1 / 60;
      sound.updateProgress(from + frame / 36);
    }
  }

  beforeEach(() => {
    jasmine.clock().install();
    contexts = [];
    now = 5;
    hidden = spyOnProperty(document, "hidden").and.returnValue(false);
    createContext = jasmine.createSpy("createContext").and.callFake(() => {
      const created = new AudioContext();
      spyOn(created, "suspend").and.callThrough();
      spyOn(created, "resume").and.callThrough();
      spyOn(created, "close").and.callThrough();
      spyOnProperty(created, "currentTime").and.callFake(() => now);
      contexts.push(created);
      return created;
    });
    TestBed.configureTestingModule({
      providers: [GallerySound, { provide: AUDIO_CONTEXT, useValue: createContext }],
    });
    sound = TestBed.inject(GallerySound);
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    jasmine.clock().tick(FADE_OUT_MS);
    jasmine.clock().uninstall();
  });

  it("stays off and creates no AudioContext until toggled", () => {
    const audioContextConstructor = spyOn(window, "AudioContext").and.callThrough();
    sound.setRoom("works");
    moveOneStop(1);
    sound.playLampSwitches(4, 0.22);
    sound.playLetter(0);
    sound.setMuted(true);
    sound.setMuted(false);
    setHidden(true);
    setHidden(false);
    jasmine.clock().tick(5000);

    expect(sound.isOn()).toBeFalse();
    expect(createContext).not.toHaveBeenCalled();
    expect(audioContextConstructor).not.toHaveBeenCalled();
  });

  it("creates one context on the first toggle and fades in with the room's acoustics", () => {
    const setAcoustics = spyOn(SoundEngine.prototype, "setAcoustics").and.callThrough();
    const setAudible = spyOn(SoundEngine.prototype, "setAudible").and.callThrough();
    sound.setRoom("works");

    sound.toggle();

    expect(sound.isOn()).toBeTrue();
    expect(createContext).toHaveBeenCalledTimes(1);
    expect(setAcoustics.calls.mostRecent().args[0].toneCutoffHz).toBe(270);
    expect(setAudible.calls.allArgs()).toEqual([[true]]);
  });

  it("fades out and closes the context when toggled off, and creates a new one next time", () => {
    const setAudible = spyOn(SoundEngine.prototype, "setAudible").and.callThrough();
    const dispose = spyOn(SoundEngine.prototype, "dispose").and.callThrough();
    sound.toggle();
    const first = latestContext();

    sound.toggle();
    expect(sound.isOn()).toBeFalse();
    expect(setAudible.calls.mostRecent().args).toEqual([false]);
    expect(first.close).not.toHaveBeenCalled();

    jasmine.clock().tick(FADE_OUT_MS);
    expect(dispose).toHaveBeenCalledTimes(1);
    expect(first.close).toHaveBeenCalledTimes(1);

    sound.toggle();
    expect(createContext).toHaveBeenCalledTimes(2);
    expect(latestContext()).not.toBe(first);
  });

  it("keeps the context when toggled on again during the fade-out", () => {
    sound.toggle();
    sound.toggle();
    jasmine.clock().tick(FADE_OUT_MS / 2);
    sound.toggle();
    jasmine.clock().tick(FADE_OUT_MS * 2);

    expect(createContext).toHaveBeenCalledTimes(1);
    expect(latestContext().close).not.toHaveBeenCalled();
    expect(latestContext().suspend).not.toHaveBeenCalled();
  });

  it("suspends the context while the tab is hidden and resumes it when visible", () => {
    const setAudible = spyOn(SoundEngine.prototype, "setAudible").and.callThrough();
    sound.toggle();

    setHidden(true);
    expect(setAudible.calls.mostRecent().args).toEqual([false]);
    jasmine.clock().tick(FADE_OUT_MS);
    expect(latestContext().suspend).toHaveBeenCalledTimes(1);
    expect(latestContext().close).not.toHaveBeenCalled();

    const resumeCount = (latestContext().resume as jasmine.Spy).calls.count();
    setHidden(false);
    expect(latestContext().resume).toHaveBeenCalledTimes(resumeCount + 1);
    expect(setAudible.calls.mostRecent().args).toEqual([true]);
  });

  it("removes its visibilitychange listener once switched off", () => {
    const setAudible = spyOn(SoundEngine.prototype, "setAudible");
    const unlisten = spyOn(document, "removeEventListener").and.callThrough();
    sound.toggle();
    sound.toggle();
    jasmine.clock().tick(FADE_OUT_MS);
    setAudible.calls.reset();

    setHidden(true);

    expect(unlisten.calls.allArgs()).toEqual([["visibilitychange", jasmine.any(Function)]]);
    expect(setAudible).not.toHaveBeenCalled();
  });

  it("suspends while muted and plays no effects until unmuted", () => {
    const playStep = spyOn(SoundEngine.prototype, "playStep");
    const playLampSwitches = spyOn(SoundEngine.prototype, "playLampSwitches");
    const playLetter = spyOn(SoundEngine.prototype, "playLetter");
    sound.toggle();

    sound.setMuted(true);
    jasmine.clock().tick(FADE_OUT_MS);
    moveOneStop(1);
    sound.playLampSwitches(2, 0.22);
    sound.playLetter(0);
    expect(latestContext().suspend).toHaveBeenCalledTimes(1);
    expect(playStep).not.toHaveBeenCalled();
    expect(playLampSwitches).not.toHaveBeenCalled();
    expect(playLetter).not.toHaveBeenCalled();

    sound.setMuted(false);
    moveOneStop(2);
    expect(playStep).toHaveBeenCalled();
  });

  it("cancels scheduled effects before suspending, so none plays late", () => {
    const cancelScheduled = spyOn(SoundEngine.prototype, "cancelScheduled").and.callThrough();
    sound.toggle();
    sound.playLampSwitches(5, 0.22);
    sound.playLetter(1.2);
    const stop = spyOn(AudioScheduledSourceNode.prototype, "stop").and.callThrough();

    sound.setMuted(true);
    expect(cancelScheduled).not.toHaveBeenCalled();
    jasmine.clock().tick(FADE_OUT_MS);

    // A burst and a thud for each of five lamps, two bursts and a thud for the letter.
    expect(stop).toHaveBeenCalledTimes(13);
    expect(latestContext().suspend).toHaveBeenCalledTimes(1);
  });

  it("starts suspended when toggled on while muted, and resumes once audible", () => {
    sound.setMuted(true);
    sound.toggle();
    jasmine.clock().tick(FADE_OUT_MS);
    expect(latestContext().suspend).toHaveBeenCalledTimes(1);

    const resumeCount = (latestContext().resume as jasmine.Spy).calls.count();
    setHidden(true);
    sound.setMuted(false);
    expect(latestContext().resume).toHaveBeenCalledTimes(resumeCount);

    setHidden(false);
    expect(latestContext().resume).toHaveBeenCalledTimes(resumeCount + 1);
  });

  it("plays one or two steps per stop of movement and none while progress is unchanged", () => {
    const playStep = spyOn(SoundEngine.prototype, "playStep");
    sound.toggle();

    moveOneStop(1);
    expect(playStep.calls.count()).toBeGreaterThanOrEqual(1);
    expect(playStep.calls.count()).toBeLessThanOrEqual(2);

    playStep.calls.reset();
    for (let frame = 0; frame < 300; frame++) {
      now += 1 / 60;
      sound.updateProgress(2);
    }
    jasmine.clock().tick(5000);
    expect(playStep).not.toHaveBeenCalled();
  });

  it("forwards lamp switches and the letter delay to the engine", () => {
    const playLampSwitches = spyOn(SoundEngine.prototype, "playLampSwitches");
    const playLetter = spyOn(SoundEngine.prototype, "playLetter");
    sound.toggle();

    sound.playLampSwitches(5, 0.22);
    sound.playLetter(1.2);

    expect(playLampSwitches.calls.allArgs()).toEqual([[5, 0.22]]);
    expect(playLetter.calls.allArgs()).toEqual([[1.2]]);
  });

  it("fades out and closes the context when destroyed while on", () => {
    sound.toggle();
    const closedContext = latestContext();

    TestBed.resetTestingModule();
    jasmine.clock().tick(FADE_OUT_MS);

    expect(closedContext.close).toHaveBeenCalledTimes(1);
  });

  it("is unsupported and stays off without the Web Audio API", () => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [GallerySound, { provide: AUDIO_CONTEXT, useValue: null }],
    });
    const unsupported = TestBed.inject(GallerySound);

    unsupported.toggle();

    expect(unsupported.isSupported).toBeFalse();
    expect(unsupported.isOn()).toBeFalse();
  });
});
