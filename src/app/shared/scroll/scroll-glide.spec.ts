import { TestBed } from "@angular/core/testing";
import { glideDuration, glideEase, GlideOutcome, ScrollGlide } from "./scroll-glide";

const LISTENED_EVENTS = ["wheel", "touchstart", "touchmove", "pointerdown", "keydown"];

describe("ScrollGlide", () => {
  const root = document.documentElement;
  let glide: ScrollGlide;
  /** Faked scroll position; only `window.scrollTo` changes it. */
  let position: number;
  let scrollTo: jasmine.Spy;
  let pending: Map<number, FrameRequestCallback>;
  /**
   * True while glide code runs. Frames requested at any other time are leftovers from other
   * specs and go to the browser.
   */
  let isInsideGlide: boolean;
  let listen: jasmine.Spy;
  let unlisten: jasmine.Spy;

  beforeEach(() => {
    position = 0;
    pending = new Map();
    isInsideGlide = false;
    // Negative handles cannot collide with the browser's own, which are positive.
    let handle = 0;
    const browserFrame = window.requestAnimationFrame.bind(window);
    const browserCancel = window.cancelAnimationFrame.bind(window);
    spyOnProperty(window, "scrollY").and.callFake(() => position);
    spyOnProperty(root, "scrollHeight").and.returnValue(100_000);
    scrollTo = spyOn(window, "scrollTo").and.callFake(((options: ScrollToOptions) => {
      position = options.top ?? position;
    }) as typeof window.scrollTo);
    spyOn(window, "requestAnimationFrame").and.callFake((callback) => {
      if (!isInsideGlide) return browserFrame(callback);
      pending.set(--handle, callback);
      return handle;
    });
    spyOn(window, "cancelAnimationFrame").and.callFake((id) =>
      id < 0 ? void pending.delete(id) : browserCancel(id)
    );
    listen = spyOn(window, "addEventListener").and.callThrough();
    unlisten = spyOn(window, "removeEventListener").and.callThrough();
    glide = TestBed.inject(ScrollGlide);
    const to = glide.to.bind(glide);
    spyOn(glide, "to").and.callFake((...args) => runInsideGlide(() => to(...args)));
  });

  afterEach(() => {
    glide.cancel();
    root.style.removeProperty("scroll-snap-type");
  });

  function runInsideGlide<T>(run: () => T): T {
    const wasInsideGlide = isInsideGlide;
    isInsideGlide = true;
    try {
      return run();
    } finally {
      isInsideGlide = wasInsideGlide;
    }
  }

  /** Runs the single pending frame at `at` milliseconds on the frame clock. */
  function runFrame(at: number): void {
    expect(pending.size).withContext("pending frames").toBe(1);
    const [[id, callback]] = pending;
    pending.delete(id);
    runInsideGlide(() => callback(at));
  }

  const scrollTops = () =>
    scrollTo.calls.allArgs().map(([options]) => (options as ScrollToOptions).top!);
  const dispatch = (type: string, init: object = {}, target: EventTarget = document.body) =>
    target.dispatchEvent(Object.assign(new Event(type, { bubbles: true }), init));
  const pressKey = (init: KeyboardEventInit = {}) =>
    document.body.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true, cancelable: true, ...init })
    );
  const isCapture = (options: unknown) =>
    options === true || (options as AddEventListenerOptions | undefined)?.capture === true;
  /** Interrupt event types with a window listener that was not removed again in the same phase. */
  const activeListeners = () =>
    listen.calls
      .allArgs()
      .filter(([type]) => LISTENED_EVENTS.includes(type))
      .filter(
        ([type, listener, options]) =>
          !unlisten.calls
            .allArgs()
            .some(
              ([removedType, removedListener, removedOptions]) =>
                removedType === type &&
                removedListener === listener &&
                isCapture(removedOptions) === isCapture(options)
            )
      )
      .map(([type]) => type as string);

  describe("duration", () => {
    const measured: [pixels: number, chrome: number][] = [
      [1289, 605],
      [6292, 1322],
      [8706, 1487],
    ];

    for (const [pixels, chrome] of measured) {
      it(`is within 2% of desktop Chrome's ${chrome} ms for ${pixels} px`, () => {
        expect(Math.abs(glideDuration(pixels) - chrome) / chrome).toBeLessThan(0.02);
      });
    }

    it("scales with the square root of the distance in either direction", () => {
      expect(glideDuration(400)).toBeCloseTo(16.7 * 20, 6);
      expect(glideDuration(1600)).toBeCloseTo(2 * glideDuration(400), 6);
      expect(glideDuration(-1600)).toBe(glideDuration(1600));
    });

    it("is at least 250 ms, so short scrolls stay visible", () => {
      expect(glideDuration(0)).toBe(250);
      expect(glideDuration(100)).toBe(250);
      expect(glideDuration(224)).toBe(250);
      expect(glideDuration(226)).toBeGreaterThan(250);
    });

    it("is at most 1500 ms however far the scroll", () => {
      expect(glideDuration(8067)).toBeLessThan(1500);
      expect(glideDuration(8069)).toBe(1500);
      expect(glideDuration(1_000_000)).toBe(1500);
    });

    it("is measured on the frame clock from the first frame, not in frame counts", async () => {
      const outcome = glide.to(() => 1600);

      runFrame(5000);
      runFrame(5000 + 667);
      expect(position).toBeLessThan(1600);
      expect(glide.active).toBeTrue();

      runFrame(5000 + 668);
      expect(position).toBe(1600);
      expect(glide.active).toBeFalse();
      expect(pending.size).toBe(0);
      expect(await outcome).toBe("arrived");
    });

    it("takes the same time over three frames as over three hundred", async () => {
      const few = glide.to(() => 1600);
      for (const at of [0, 334, 668]) runFrame(at);
      expect(await few).toBe("arrived");
      expect(scrollTo).toHaveBeenCalledTimes(3);

      position = 0;
      scrollTo.calls.reset();
      const many = glide.to(() => 1600);
      for (let at = 0; at < 668; at += 2.5) runFrame(at);
      expect(glide.active).toBeTrue();
      runFrame(668);
      expect(await many).toBe("arrived");
    });
  });

  describe("easing", () => {
    const progresses = Array.from({ length: 201 }, (_, index) => index / 200);

    it("starts at 0, ends at 1 and never decreases", () => {
      const eased = progresses.map(glideEase);

      expect(eased[0]).toBeCloseTo(0, 5);
      expect(eased[200]).toBeCloseTo(1, 5);
      for (let index = 1; index < eased.length; index++) {
        expect(eased[index])
          .withContext(`at ${progresses[index]}`)
          .toBeGreaterThanOrEqual(eased[index - 1]);
      }
    });

    it("is slower than linear at both ends and faster in the middle", () => {
      expect(glideEase(0.05)).toBeLessThan(0.05 / 2);
      expect(1 - glideEase(0.95)).toBeLessThan(0.05 / 2);
      expect(glideEase(0.3) - glideEase(0.2)).toBeGreaterThan(0.1 * 2);
    });

    it("matches desktop Chrome's smooth scroll over 6292 px to within 2%", () => {
      const chrome: [time: number, progress: number][] = [
        [0.11, 0.04],
        [0.19, 0.17],
        [0.26, 0.464],
        [0.34, 0.666],
        [0.49, 0.855],
        [0.65, 0.942],
        [0.8, 0.983],
        [0.95, 0.999],
      ];

      for (const [time, progress] of chrome) {
        expect(Math.abs(glideEase(time) - progress))
          .withContext(`at ${time}`)
          .toBeLessThan(0.02);
      }
    });

    it("moves monotonically, both down and up", async () => {
      const down = glide.to(() => 3000);
      for (let at = 0; at <= 920; at += 20) runFrame(at);
      expect(await down).toBe("arrived");
      const downward = scrollTops();
      expect(downward.every((top, index) => index === 0 || top >= downward[index - 1])).toBeTrue();
      expect(new Set(downward).size)
        .withContext("a new position nearly every frame")
        .toBeGreaterThan(downward.length - 3);

      scrollTo.calls.reset();
      const up = glide.to(() => 0);
      for (let at = 0; at <= 920; at += 20) runFrame(at);
      expect(await up).toBe("arrived");
      const upward = scrollTops();
      expect(upward.every((top, index) => index === 0 || top <= upward[index - 1])).toBeTrue();
      expect(upward[upward.length - 1]).toBe(0);
    });
  });

  describe("each step", () => {
    it("scrolls with behavior instant regardless of CSS scroll-behavior", () => {
      void glide.to(() => 900);
      for (const at of [0, 100, 200, 600]) runFrame(at);

      expect(scrollTo).toHaveBeenCalledTimes(4);
      for (const [options] of scrollTo.calls.allArgs()) {
        expect((options as ScrollToOptions).behavior).toBe("instant");
      }
    });

    it("ends exactly on a fractional target", async () => {
      position = 0.1;
      const outcome = glide.to(() => 1289.37);

      for (const at of [0, 300, 700]) runFrame(at);

      expect(await outcome).toBe("arrived");
      expect(scrollTo.calls.mostRecent().args[0]).toEqual({ top: 1289.37, behavior: "instant" });
    });

    it("uses whole pixels in between and never passes either end", async () => {
      for (const [from, to] of [
        [0.4, 1289.37],
        [1289.37, 0.4],
      ]) {
        position = from;
        scrollTo.calls.reset();
        const outcome = glide.to(() => to);
        for (let at = 0; glide.active && at <= 2000; at += 8) runFrame(at);
        expect(await outcome).toBe("arrived");

        const [low, high] = [Math.min(from, to), Math.max(from, to)];
        const intermediate = scrollTops().slice(0, -1);
        expect(intermediate.every((top) => top === from || Number.isInteger(top)))
          .withContext(`from ${from}`)
          .toBeTrue();
        expect(intermediate.every((top) => top >= low && top <= high))
          .withContext(`from ${from}`)
          .toBeTrue();
        expect(
          scrollTops().every(
            (top, index, all) =>
              index === 0 || (to > from ? top >= all[index - 1] : top <= all[index - 1])
          )
        ).toBeTrue();
        expect(position).toBe(to);
      }
    });

    it("reports each position to onStep in the same frame", () => {
      const seen: [reported: number, actual: number][] = [];
      void glide.to(
        () => 900,
        (top) => seen.push([top, position])
      );

      for (const at of [0, 150, 300, 600]) runFrame(at);

      expect(seen.length).toBe(4);
      expect(seen.map(([reported]) => reported)).toEqual(scrollTops());
      expect(seen.every(([reported, actual]) => reported === actual)).toBeTrue();
      expect(seen[3][0]).toBe(900);
    });

    it("re-reads the target every frame and lands on its latest value", async () => {
      let target = 1000;
      const outcome = glide.to(() => target);
      const duration = glideDuration(1000);

      runFrame(0);
      runFrame(duration / 2);
      expect(position).toBe(Math.floor(1000 * glideEase(0.5)));

      target = 1400;
      runFrame(duration / 2);
      expect(position).toBe(Math.floor(1400 * glideEase(0.5)));

      runFrame(duration);
      expect(position).toBe(1400);
      expect(await outcome)
        .withContext("within the original duration")
        .toBe("arrived");
    });

    it("clamps a target beyond the document end and eases into it", async () => {
      spyOnProperty(window, "innerHeight").and.returnValue(600);
      spyOnProperty(root, "clientHeight").and.returnValue(600);
      const outcome = glide.to(() => 200_000);

      runFrame(0);
      runFrame(750);
      expect(position).toBe(Math.floor(99_400 * glideEase(0.5)));
      runFrame(1500);

      expect(position).toBe(99_400);
      expect(await outcome).toBe("arrived");
    });

    it("clamps a negative target to 0", async () => {
      position = 300;
      const outcome = glide.to(() => -50);

      runFrame(0);
      runFrame(300);

      expect(position).toBe(0);
      expect(await outcome).toBe("arrived");
    });

    it("stops when onStep cancels the glide", async () => {
      const outcome = glide.to(
        () => 900,
        () => glide.cancel()
      );

      runFrame(0);

      expect(await outcome).toBe("interrupted");
      expect(pending.size).toBe(0);
      expect(scrollTo).toHaveBeenCalledTimes(1);
    });

    it("replaces the glide cleanly when onStep starts another", async () => {
      let second: Promise<GlideOutcome> | undefined;
      const first = glide.to(
        () => 900,
        () => {
          second ??= glide.to(() => 300);
        }
      );

      runFrame(0);

      expect(await first).toBe("interrupted");
      expect(pending.size).withContext("one pending frame").toBe(1);
      expect(activeListeners()).toEqual(LISTENED_EVENTS);
      runFrame(100);
      runFrame(500);
      expect(position).toBe(300);
      expect(await second).toBe("arrived");
      expect(activeListeners()).toEqual([]);
    });

    for (const [callback, startFailingGlide] of [
      [
        "step",
        () =>
          glide.to(
            () => 900,
            () => {
              throw new Error("the scene broke");
            }
          ),
      ],
      [
        "target",
        () =>
          glide.to(() => {
            throw new Error("the scene broke");
          }),
      ],
    ] as const) {
      it(`cleans up and interrupts when the ${callback} callback throws`, async () => {
        const outcome = startFailingGlide();
        expect(glide.active).toBeTrue();

        expect(() => runFrame(0)).toThrowError("the scene broke");

        expect(await outcome).toBe("interrupted");
        expect(glide.active).toBeFalse();
        expect(pending.size).toBe(0);
        expect(activeListeners()).toEqual([]);
        expect(root.style.scrollSnapType).toBe("");
      });
    }
  });

  describe("user interruption", () => {
    for (const type of LISTENED_EVENTS) {
      it(`stops immediately on ${type}`, async () => {
        const outcome = glide.to(() => 2000);
        runFrame(0);
        runFrame(200);
        const positionBefore = position;

        dispatch(type);

        expect(glide.active).toBeFalse();
        expect(await outcome).toBe("interrupted");
        expect(pending.size).withContext("pending frames").toBe(0);
        expect(position).toBe(positionBefore);
        expect(activeListeners()).toEqual([]);
      });
    }

    it("listens for all five event types only while running", async () => {
      expect(activeListeners()).toEqual([]);

      const outcome = glide.to(() => 500);
      expect(activeListeners()).toEqual(LISTENED_EVENTS);

      runFrame(0);
      runFrame(400);
      expect(await outcome).toBe("arrived");
      expect(activeListeners()).toEqual([]);
    });

    describe("keydown", () => {
      /** Mirrors the gallery: a bubble-phase window listener, added before any glide. */
      let appKeyHandler: (event: Event) => void;
      const appKeydownListener = (event: Event) => appKeyHandler(event);

      beforeEach(() => {
        appKeyHandler = () => undefined;
        window.addEventListener("keydown", appKeydownListener);
      });

      afterEach(() => window.removeEventListener("keydown", appKeydownListener));

      it("continues when an app handler prevented the key's default, including repeats", () => {
        appKeyHandler = (event) => event.preventDefault();
        const outcome = jasmine.createSpy("outcome");
        void glide.to(() => 2000).then(outcome);
        runFrame(0);
        runFrame(200);
        const positionBefore = position;

        pressKey();
        pressKey({ repeat: true });
        pressKey({ repeat: true });

        expect(glide.active).toBeTrue();
        runFrame(400);
        expect(position).toBeGreaterThan(positionBefore);
        expect(outcome).not.toHaveBeenCalled();
      });

      it("stops when the key's default was not prevented", async () => {
        const outcome = glide.to(() => 2000);
        runFrame(0);

        pressKey({ key: "Tab" });

        expect(await outcome).toBe("interrupted");
        expect(pending.size).toBe(0);
      });

      it("lets a key handler replace the glide without the key interrupting it", async () => {
        const outcomes: Promise<GlideOutcome>[] = [glide.to(() => 2000)];
        runFrame(0);
        runFrame(200);
        const positionBefore = position;
        appKeyHandler = (event) => {
          event.preventDefault();
          outcomes.push(glide.to(() => 4000));
        };

        pressKey();

        expect(await outcomes[0]).toBe("interrupted");
        expect(outcomes.length).toBe(2);
        expect(glide.active).withContext("the glide started by the key").toBeTrue();
        runFrame(1000);
        expect(position).toBeCloseTo(positionBefore, 6);
        runFrame(2500);
        expect(position).toBe(4000);
        expect(await outcomes[1]).toBe("arrived");
      });

      it("keeps a glide started in an element's key handler only if it prevented default", () => {
        const control = document.createElement("div");
        document.body.append(control);
        let shouldPrevent = false;
        control.addEventListener("keydown", (event) => {
          if (shouldPrevent) event.preventDefault();
          void glide.to(() => 2000);
        });
        const pressEnter = () =>
          control.dispatchEvent(
            new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true })
          );

        pressEnter();
        expect(glide.active).withContext("the key interrupts").toBeFalse();

        shouldPrevent = true;
        pressEnter();
        expect(glide.active).toBeTrue();
        control.remove();
      });

      it("lets a keydown listener added during a glide start the next glide", async () => {
        const first = glide.to(() => 2000);
        runFrame(0);
        let second: Promise<GlideOutcome> | undefined;
        const lateListener = () => {
          second = glide.to(() => 4000);
        };
        window.addEventListener("keydown", lateListener);

        pressKey();
        window.removeEventListener("keydown", lateListener);

        expect(await first).toBe("interrupted");
        expect(glide.active).toBeTrue();
        runFrame(1000);
        runFrame(2500);
        expect(await second).toBe("arrived");
      });
    });

    describe("with a GlideInterruptFilter callback", () => {
      let bar: HTMLElement;
      const isOnBar = (event: Event) => event.target instanceof Node && bar.contains(event.target);

      beforeEach(() => {
        bar = document.createElement("div");
        bar.append(document.createElement("span"));
        document.body.append(bar);
      });

      afterEach(() => bar.remove());

      it("continues through wheel, touch, pointer and key events on the exempt element", () => {
        void glide.to(() => 2000, undefined, isOnBar);
        runFrame(0);

        for (const type of ["wheel", "touchstart", "touchmove"]) dispatch(type, {}, bar);
        bar.firstElementChild!.dispatchEvent(
          new PointerEvent("pointerdown", { pointerType: "touch", bubbles: true })
        );
        bar.dispatchEvent(new PointerEvent("pointerdown", { pointerType: "mouse", bubbles: true }));
        bar.dispatchEvent(
          new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true })
        );

        expect(glide.active).toBeTrue();
        runFrame(200);
        expect(position).toBeGreaterThan(0);
      });

      for (const type of LISTENED_EVENTS) {
        it(`still stops on ${type} elsewhere`, async () => {
          const outcome = glide.to(() => 2000, undefined, isOnBar);
          runFrame(0);

          dispatch(type);

          expect(glide.active).toBeFalse();
          expect(await outcome).toBe("interrupted");
          expect(activeListeners()).toEqual([]);
        });
      }

      it("evaluates the callback per event, sparing one key but not another", async () => {
        const outcome = glide.to(
          () => 2000,
          undefined,
          (event) => isOnBar(event) && (event as KeyboardEvent).key === "Tab"
        );
        runFrame(0);

        bar.dispatchEvent(
          new KeyboardEvent("keydown", { key: "Tab", bubbles: true, cancelable: true })
        );
        expect(glide.active).toBeTrue();

        bar.dispatchEvent(
          new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true, cancelable: true })
        );
        expect(glide.active).toBeFalse();
        expect(await outcome).toBe("interrupted");
      });

      it("arrives normally when only exempt input occurs", async () => {
        const outcome = glide.to(() => 500, undefined, isOnBar);
        runFrame(0);
        dispatch("touchstart", {}, bar);

        runFrame(5000);

        expect(await outcome).toBe("arrived");
        expect(position).toBe(500);
        expect(activeListeners()).toEqual([]);
      });

      it("does not carry the callback over to the next glide", async () => {
        void glide.to(() => 2000, undefined, isOnBar);
        const next = glide.to(() => 1000);
        runFrame(0);

        dispatch("wheel", {}, bar);

        expect(await next).toBe("interrupted");
      });
    });

    it("continues on a mouse press on a button or link, but not elsewhere or on touch", () => {
      const button = document.createElement("button");
      const link = document.createElement("a");
      link.append(document.createElement("span"));
      document.body.append(button, link);
      const press = (target: Element, pointerType: string) =>
        target.dispatchEvent(new PointerEvent("pointerdown", { pointerType, bubbles: true }));
      void glide.to(() => 2000);
      runFrame(0);

      press(button, "mouse");
      press(link.firstElementChild!, "mouse");
      expect(glide.active).toBeTrue();

      press(document.body, "mouse");
      expect(glide.active).withContext("mouse press on the body").toBeFalse();

      void glide.to(() => 2000);
      press(button, "touch");
      expect(glide.active).withContext("touch press on a button").toBeFalse();
      button.remove();
      link.remove();
    });

    it("lets a click start a new glide after its pointerdown ended the previous one", async () => {
      const first = glide.to(() => 2000);
      runFrame(0);

      dispatch("pointerdown");
      const second = glide.to(() => 4000);
      dispatch("click");

      expect(await first).toBe("interrupted");
      expect(glide.active).toBeTrue();
      runFrame(0);
      runFrame(1500);
      expect(await second).toBe("arrived");
    });
  });

  describe("replacement and cancellation", () => {
    it("interrupts the running glide and starts from the current position", async () => {
      const first = glide.to(() => 2000);
      runFrame(0);
      runFrame(300);
      const positionBefore = position;
      expect(positionBefore).toBeGreaterThan(0);

      const second = glide.to(() => 100);

      expect(await first).toBe("interrupted");
      expect(pending.size).withContext("one pending frame").toBe(1);
      expect(activeListeners()).toEqual(LISTENED_EVENTS);
      runFrame(1000);
      expect(position).toBeCloseTo(positionBefore, 6);
      runFrame(2500);
      expect(position).toBe(100);
      expect(await second).toBe("arrived");
    });

    it("can be cancelled", async () => {
      const outcome = glide.to(() => 2000);
      runFrame(0);

      glide.cancel();

      expect(await outcome).toBe("interrupted");
      expect(pending.size).toBe(0);
      expect(activeListeners()).toEqual([]);
      expect(glide.active).toBeFalse();
    });
  });

  describe("scroll snapping", () => {
    it("is disabled while the glide runs", async () => {
      const outcome = glide.to(() => 500);
      expect(root.style.scrollSnapType).toBe("none");

      runFrame(0);
      expect(root.style.scrollSnapType).toBe("none");
      runFrame(400);

      expect(await outcome).toBe("arrived");
      expect(root.style.scrollSnapType).toBe("");
    });

    it("is restored when the glide is interrupted or replaced", () => {
      root.style.scrollSnapType = "y mandatory";

      void glide.to(() => 500);
      void glide.to(() => 900);
      expect(root.style.scrollSnapType).toBe("none");

      dispatch("wheel");
      expect(root.style.scrollSnapType).toBe("y mandatory");
    });

    it("is restored before the outcome resolves", async () => {
      const outcome = glide.to(() => 500).then(() => root.style.scrollSnapType);

      runFrame(0);
      runFrame(400);

      expect(await outcome).toBe("");
    });
  });

  it("interrupts and cleans up when the injector is destroyed", async () => {
    const outcome = glide.to(() => 2000);
    runFrame(0);

    TestBed.resetTestingModule();

    expect(await outcome).toBe("interrupted");
    expect(pending.size).toBe(0);
    expect(activeListeners()).toEqual([]);
    expect(root.style.scrollSnapType).toBe("");
  });
});
