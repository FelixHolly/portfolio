import { TestBed } from "@angular/core/testing";
import { AUDIO_CONTEXT, GallerySound } from "./gallery-sound";
import { SILENT_AFTER, SoundEngine } from "./sound-engine";

const QUIET_MS = SILENT_AFTER * 1000;

describe("GallerySound", () => {
  let sound: GallerySound;
  let open: jasmine.Spy<() => AudioContext>;
  let contexts: AudioContext[];
  let hidden: jasmine.Spy;
  let now: number;

  function context(): AudioContext {
    return contexts[contexts.length - 1];
  }

  function setHidden(value: boolean): void {
    hidden.and.returnValue(value);
    document.dispatchEvent(new Event("visibilitychange"));
  }

  /** Walks a stop on, in moves a sixtieth of a second apart on the audio clock. */
  function walkOn(from: number): void {
    for (let frame = 1; frame <= 36; frame++) {
      now += 1 / 60;
      sound.walked(from + frame / 36);
    }
  }

  beforeEach(() => {
    jasmine.clock().install();
    contexts = [];
    now = 5;
    hidden = spyOnProperty(document, "hidden").and.returnValue(false);
    open = jasmine.createSpy("open").and.callFake(() => {
      const made = new AudioContext();
      spyOn(made, "suspend").and.callThrough();
      spyOn(made, "resume").and.callThrough();
      spyOn(made, "close").and.callThrough();
      spyOnProperty(made, "currentTime").and.callFake(() => now);
      contexts.push(made);
      return made;
    });
    TestBed.configureTestingModule({ providers: [GallerySound, { provide: AUDIO_CONTEXT, useValue: open }] });
    sound = TestBed.inject(GallerySound);
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    jasmine.clock().tick(QUIET_MS);
    jasmine.clock().uninstall();
  });

  it("is off, and has opened nothing, until the switch is pressed: not for a room, a walk, a lamp or a letter", () => {
    const built = spyOn(window, "AudioContext").and.callThrough();
    sound.enter("works");
    walkOn(1);
    sound.lampsLit(4, 0.22);
    sound.posted(0);
    sound.hush(true);
    sound.hush(false);
    setHidden(true);
    setHidden(false);
    jasmine.clock().tick(5000);

    expect(sound.on()).toBeFalse();
    expect(open).not.toHaveBeenCalled();
    expect(built).not.toHaveBeenCalled();
  });

  it("opens one context on the first press and fades up in the room the visitor stands in", () => {
    const enter = spyOn(SoundEngine.prototype, "enter").and.callThrough();
    const fade = spyOn(SoundEngine.prototype, "fade").and.callThrough();
    sound.enter("works");

    sound.toggle();

    expect(sound.on()).toBeTrue();
    expect(open).toHaveBeenCalledTimes(1);
    expect(enter.calls.mostRecent().args[0].bed).toBe(270);
    expect(fade.calls.allArgs()).toEqual([[true]]);
  });

  it("fades out and closes the context when switched off, and opens a new one the next time", () => {
    const fade = spyOn(SoundEngine.prototype, "fade").and.callThrough();
    const dispose = spyOn(SoundEngine.prototype, "dispose").and.callThrough();
    sound.toggle();
    const first = context();

    sound.toggle();
    expect(sound.on()).toBeFalse();
    expect(fade.calls.mostRecent().args).toEqual([false]);
    expect(first.close).not.toHaveBeenCalled();

    jasmine.clock().tick(QUIET_MS);
    expect(dispose).toHaveBeenCalledTimes(1);
    expect(first.close).toHaveBeenCalledTimes(1);

    sound.toggle();
    expect(open).toHaveBeenCalledTimes(2);
    expect(context()).not.toBe(first);
  });

  it("keeps the context when it is switched on again before the fade is over", () => {
    sound.toggle();
    sound.toggle();
    jasmine.clock().tick(QUIET_MS / 2);
    sound.toggle();
    jasmine.clock().tick(QUIET_MS * 2);

    expect(open).toHaveBeenCalledTimes(1);
    expect(context().close).not.toHaveBeenCalled();
    expect(context().suspend).not.toHaveBeenCalled();
  });

  it("puts the context to sleep in a hidden tab and wakes it when the tab is shown again", () => {
    const fade = spyOn(SoundEngine.prototype, "fade").and.callThrough();
    sound.toggle();

    setHidden(true);
    expect(fade.calls.mostRecent().args).toEqual([false]);
    jasmine.clock().tick(QUIET_MS);
    expect(context().suspend).toHaveBeenCalledTimes(1);
    expect(context().close).not.toHaveBeenCalled();

    const woken = (context().resume as jasmine.Spy).calls.count();
    setHidden(false);
    expect(context().resume).toHaveBeenCalledTimes(woken + 1);
    expect(fade.calls.mostRecent().args).toEqual([true]);
  });

  it("stops listening for the tab once it is off", () => {
    const fade = spyOn(SoundEngine.prototype, "fade");
    const unlisten = spyOn(document, "removeEventListener").and.callThrough();
    sound.toggle();
    sound.toggle();
    jasmine.clock().tick(QUIET_MS);
    fade.calls.reset();

    setHidden(true);

    expect(unlisten.calls.allArgs()).toEqual([["visibilitychange", jasmine.any(Function)]]);
    expect(fade).not.toHaveBeenCalled();
  });

  it("makes way for a closer look, and strikes nothing while it does", () => {
    const step = spyOn(SoundEngine.prototype, "step");
    const lamps = spyOn(SoundEngine.prototype, "lamps");
    const post = spyOn(SoundEngine.prototype, "post");
    sound.toggle();

    sound.hush(true);
    jasmine.clock().tick(QUIET_MS);
    walkOn(1);
    sound.lampsLit(2, 0.22);
    sound.posted(0);
    expect(context().suspend).toHaveBeenCalledTimes(1);
    expect(step).not.toHaveBeenCalled();
    expect(lamps).not.toHaveBeenCalled();
    expect(post).not.toHaveBeenCalled();

    sound.hush(false);
    walkOn(2);
    expect(step).toHaveBeenCalled();
  });

  it("drops the lamps and the letter still to come when it goes to sleep, so none plays late", () => {
    const silence = spyOn(SoundEngine.prototype, "silence").and.callThrough();
    sound.toggle();
    sound.lampsLit(5, 0.22);
    sound.posted(1.2);
    const stop = spyOn(AudioScheduledSourceNode.prototype, "stop").and.callThrough();

    sound.hush(true);
    expect(silence).not.toHaveBeenCalled();
    jasmine.clock().tick(QUIET_MS);

    // A burst and a note for each of five lamps, two bursts and a note for the letter
    expect(stop).toHaveBeenCalledTimes(13);
    expect(context().suspend).toHaveBeenCalledTimes(1);
  });

  it("opens asleep when first pressed with the closer look open, and wakes when it closes", () => {
    sound.hush(true);
    sound.toggle();
    jasmine.clock().tick(QUIET_MS);
    expect(context().suspend).toHaveBeenCalledTimes(1);

    const woken = (context().resume as jasmine.Spy).calls.count();
    setHidden(true);
    sound.hush(false);
    expect(context().resume).toHaveBeenCalledTimes(woken);

    setHidden(false);
    expect(context().resume).toHaveBeenCalledTimes(woken + 1);
  });

  it("steps only while the walk moves: one or two steps to the next stop, and none at rest", () => {
    const step = spyOn(SoundEngine.prototype, "step");
    sound.toggle();

    walkOn(1);
    expect(step.calls.count()).toBeGreaterThanOrEqual(1);
    expect(step.calls.count()).toBeLessThanOrEqual(2);

    step.calls.reset();
    for (let frame = 0; frame < 300; frame++) {
      now += 1 / 60;
      sound.walked(2);
    }
    jasmine.clock().tick(5000);
    expect(step).not.toHaveBeenCalled();
  });

  it("passes on each room's lamps once, and the letter with the time its envelope takes", () => {
    const lamps = spyOn(SoundEngine.prototype, "lamps");
    const post = spyOn(SoundEngine.prototype, "post");
    sound.toggle();

    sound.lampsLit(5, 0.22);
    sound.posted(1.2);

    expect(lamps.calls.allArgs()).toEqual([[5, 0.22]]);
    expect(post.calls.allArgs()).toEqual([[1.2]]);
  });

  it("fades out and closes when the gallery is left with the sound on", () => {
    sound.toggle();
    const left = context();

    TestBed.resetTestingModule();
    jasmine.clock().tick(QUIET_MS);

    expect(left.close).toHaveBeenCalledTimes(1);
  });

  it("is not offered, and does nothing, in a browser without audio", () => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [GallerySound, { provide: AUDIO_CONTEXT, useValue: null }] });
    const mute = TestBed.inject(GallerySound);

    mute.toggle();

    expect(mute.offered).toBeFalse();
    expect(mute.on()).toBeFalse();
  });
});
