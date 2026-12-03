import { ChangeDetectionStrategy, Component } from "@angular/core";
import { ComponentFixture, TestBed } from "@angular/core/testing";
import { ViewEnvironment } from "../../../../core/view-mode/view-environment";
import { FakeViewEnvironment } from "../../../../core/view-mode/fake-view-environment";
import { HERO_SCENE_FACTORY } from "./hero-scene.factory";
import { HeroSceneFactory, HeroView, HeroViewOptions } from "./scene/hero-view";
import { StatueComponent } from "./statue.component";

/** Hosts the statue as the entrance does, below a spacer as tall as the heading. */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [StatueComponent],
  template: `
    <div style="height: 120px"></div>
    <app-entrance-statue style="display: block; height: 400px; --lion: 300px" />
  `,
})
class StatueHostComponent {}

describe("StatueComponent", () => {
  let fixture: ComponentFixture<StatueHostComponent>;
  let element: HTMLElement;
  let environment: FakeViewEnvironment;
  let scene: jasmine.SpyObj<HeroView>;
  let factory: jasmine.Spy<HeroSceneFactory>;
  let options: HeroViewOptions | undefined;
  /** Produces the factory's result; a spec may replace it to delay or fail the scene. */
  let createView: () => Promise<HeroView>;
  let intersectionCallback: IntersectionObserverCallback | undefined;
  let intersectionObserver: jasmine.SpyObj<IntersectionObserver>;
  let resizeCallback: ResizeObserverCallback | undefined;
  let resizeObserver: jasmine.SpyObj<ResizeObserver>;
  let idleCallback: IdleRequestCallback | undefined;
  let cancelIdle: jasmine.Spy;

  const canvas = () => element.querySelector("canvas");
  const picture = () => element.querySelector("picture");
  const host = () => element.querySelector<HTMLElement>("app-entrance-statue")!;
  /** Scroll offset at which the host leaves the viewport, given the current scroll offset. */
  const exitScrollY = (scrolled = 0) => host().getBoundingClientRect().bottom + scrolled;
  /** The host's top as a fraction of the canvas height: the ceiling the dust stays below. */
  const ceiling = () =>
    (host().getBoundingClientRect().top - canvas()!.getBoundingClientRect().top) /
    canvas()!.getBoundingClientRect().height;
  const flush = () => new Promise((resolve) => setTimeout(resolve));

  /** Reports the host entering or leaving the viewport. */
  function setOnScreen(isVisible: boolean): void {
    intersectionCallback!(
      [{ isIntersecting: isVisible } as IntersectionObserverEntry],
      intersectionObserver
    );
  }

  /** Runs the pending idle callback. */
  function becomeIdle(): void {
    idleCallback!({ didTimeout: false, timeRemaining: () => 40 });
  }

  function render(): void {
    TestBed.configureTestingModule({
      providers: [
        { provide: ViewEnvironment, useValue: environment },
        { provide: HERO_SCENE_FACTORY, useValue: factory },
      ],
    });
    fixture = TestBed.createComponent(StatueHostComponent);
    element = fixture.nativeElement;
    fixture.detectChanges();
  }

  async function startScene(): Promise<void> {
    render();
    await fixture.whenStable();
    setOnScreen(true);
    becomeIdle();
    await flush();
    fixture.detectChanges();
  }

  function scrollTo(y: number): void {
    scrollY.and.returnValue(y);
    window.dispatchEvent(new Event("scroll"));
  }

  function movePointer(clientX: number, clientY: number, pointerType = "mouse"): void {
    window.dispatchEvent(new PointerEvent("pointermove", { pointerType, clientX, clientY }));
  }

  let scrollY: jasmine.Spy;
  let hidden: jasmine.Spy;

  function setTabHidden(isHidden: boolean): void {
    hidden.and.returnValue(isHidden);
    document.dispatchEvent(new Event("visibilitychange"));
  }

  beforeEach(() => {
    environment = new FakeViewEnvironment();
    options = undefined;
    intersectionCallback = resizeCallback = idleCallback = undefined;
    scene = jasmine.createSpyObj<HeroView>("HeroView", [
      "setPointer",
      "setScroll",
      "resize",
      "setPaused",
      "dispose",
    ]);
    createView = () => Promise.resolve(scene);
    factory = jasmine
      .createSpy("factory")
      .and.callFake((_canvas: HTMLCanvasElement, received: HeroViewOptions) => {
        options = received;
        return createView();
      });

    intersectionObserver = jasmine.createSpyObj<IntersectionObserver>("IntersectionObserver", [
      "observe",
      "disconnect",
    ]);
    spyOn(window, "IntersectionObserver").and.callFake(function (
      callback: IntersectionObserverCallback
    ) {
      intersectionCallback = callback;
      return intersectionObserver;
    } as never);
    resizeObserver = jasmine.createSpyObj<ResizeObserver>("ResizeObserver", [
      "observe",
      "disconnect",
    ]);
    spyOn(window, "ResizeObserver").and.callFake(function (callback: ResizeObserverCallback) {
      resizeCallback = callback;
      return resizeObserver;
    } as never);
    spyOn(window, "requestIdleCallback").and.callFake((callback) => {
      idleCallback = callback;
      return 7;
    });
    cancelIdle = spyOn(window, "cancelIdleCallback");
    scrollY = spyOnProperty(window, "scrollY").and.returnValue(0);
    hidden = spyOnProperty(document, "hidden").and.returnValue(false);
  });

  describe("still image", () => {
    beforeEach(render);

    it("is rendered at once and stays hidden until it loads", () => {
      expect(picture()).not.toBeNull();
      expect(picture()!.classList.contains("lion--ready")).toBeFalse();

      element.querySelector("img")!.dispatchEvent(new Event("load"));
      fixture.detectChanges();

      expect(picture()!.classList.contains("lion--ready")).toBeTrue();
    });

    it("has alt text and loads eagerly with high fetch priority", () => {
      const img = element.querySelector("img")!;

      expect(img.getAttribute("alt")).toBe("Statue of a Viennese lion, the Vienna Löwe");
      expect(img.getAttribute("fetchpriority")).toBe("high");
      expect(img.getAttribute("loading")).toBe("eager");
    });

    it("serves a portrait crop to tall viewports and responsive widths to all", () => {
      const [upright, wide] = Array.from(element.querySelectorAll("source"));

      expect(upright.media).toBe("(max-aspect-ratio: 1/1)");
      expect(upright.srcset).toBe(
        "assets/lion-hall-tall-800.webp 800w, assets/lion-hall-tall-1200.webp 1200w"
      );
      expect(wide.media).toBe("");
      expect(wide.srcset).toBe(
        "assets/lion-hall-1200.webp 1200w, assets/lion-hall-1800.webp 1800w, assets/lion-hall-2400.webp 2400w"
      );
      expect(upright.sizes).toBeTruthy();
      expect(wide.sizes).toBeTruthy();
    });

    it("is removed when it fails to load", () => {
      element.querySelector("img")!.dispatchEvent(new Event("error"));
      fixture.detectChanges();

      expect(picture()).toBeNull();
      expect(element.querySelector("img")).toBeNull();
    });
  });

  describe("when the live scene is not used", () => {
    const stills: [string, () => void][] = [
      ["without WebGL", () => (environment.webgl = false)],
      ["with prefers-reduced-motion", () => (environment.reducedMotion = true)],
      ["with Save-Data on", () => (environment.dataSaver = true)],
      [
        "without a fine pointer, where Save-Data is unreliable",
        () => (environment.finePointer = false),
      ],
    ];

    for (const [condition, arrange] of stills) {
      it(`renders no canvas and loads no scene ${condition}`, async () => {
        arrange();
        render();
        await fixture.whenStable();

        expect(canvas()).toBeNull();
        expect(picture()).not.toBeNull();
        expect(factory).not.toHaveBeenCalled();
        expect(window.IntersectionObserver).not.toHaveBeenCalled();
        expect(window.requestIdleCallback).not.toHaveBeenCalled();
      });
    }
  });

  describe("loading the live scene", () => {
    it("renders an aria-hidden canvas that stays hidden before loading", async () => {
      render();
      await fixture.whenStable();

      expect(canvas()!.getAttribute("aria-hidden")).toBe("true");
      expect(canvas()!.classList.contains("live--on")).toBeFalse();
      expect(factory).not.toHaveBeenCalled();
    });

    it("waits for the browser to be idle, even when on screen", async () => {
      render();
      await fixture.whenStable();

      setOnScreen(true);
      expect(factory).not.toHaveBeenCalled();

      becomeIdle();
      expect(factory).toHaveBeenCalledTimes(1);
    });

    it("passes a 2.5 s timeout to requestIdleCallback", async () => {
      render();
      await fixture.whenStable();

      expect(window.requestIdleCallback).toHaveBeenCalledOnceWith(jasmine.any(Function), {
        timeout: 2500,
      });
    });

    it("waits until the host is on screen, even when idle", async () => {
      render();
      await fixture.whenStable();

      becomeIdle();
      setOnScreen(false);
      expect(factory).not.toHaveBeenCalled();

      setOnScreen(true);
      expect(factory).toHaveBeenCalledTimes(1);
    });

    it("waits for the load event before requesting an idle callback", async () => {
      const readyState = spyOnProperty(document, "readyState").and.returnValue("interactive");
      render();
      await fixture.whenStable();
      setOnScreen(true);

      expect(window.requestIdleCallback).not.toHaveBeenCalled();

      readyState.and.returnValue("complete");
      window.dispatchEvent(new Event("load"));
      becomeIdle();

      expect(factory).toHaveBeenCalledTimes(1);
    });

    it("falls back to a 600 ms timeout without requestIdleCallback", () => {
      const spied = window.requestIdleCallback;
      Object.defineProperty(window, "requestIdleCallback", {
        value: undefined,
        configurable: true,
        writable: true,
      });
      jasmine.clock().install();
      try {
        render();
        setOnScreen(true);
        jasmine.clock().tick(599);
        expect(factory).not.toHaveBeenCalled();

        jasmine.clock().tick(1);

        expect(factory).toHaveBeenCalledTimes(1);
      } finally {
        jasmine.clock().uninstall();
        Object.defineProperty(window, "requestIdleCallback", {
          value: spied,
          configurable: true,
          writable: true,
        });
      }
    });

    it("passes the canvas and the model and Draco decoder paths to the factory", async () => {
      await startScene();

      expect(factory).toHaveBeenCalledOnceWith(
        canvas()!,
        jasmine.objectContaining({
          assets: { dracoPath: "assets/draco/", lionModel: "assets/models/vienna-lowe.glb" },
        })
      );
    });

    it("loads only once however often the host leaves and re-enters the viewport", async () => {
      await startScene();

      setOnScreen(false);
      setOnScreen(true);
      setOnScreen(false);
      setOnScreen(true);

      expect(factory).toHaveBeenCalledTimes(1);
    });
  });

  describe("switching to the scene", () => {
    it("shows the canvas over the image only after the scene is ready", async () => {
      await startScene();
      expect(canvas()!.classList.contains("live--on")).toBeFalse();

      options!.onReady();
      fixture.detectChanges();

      expect(canvas()!.classList.contains("live--on")).toBeTrue();
      expect(picture()).not.toBeNull();
    });

    it("sends the initial scroll progress, dust ceiling and pause state", async () => {
      scrollY.and.returnValue(150);

      await startScene();

      expect(scene.setScroll).toHaveBeenCalledOnceWith(150 / exitScrollY(150));
      expect(scene.resize).toHaveBeenCalledOnceWith(ceiling());
      expect(scene.setPaused).toHaveBeenCalledOnceWith(false);
    });
  });

  describe("falling back to the image", () => {
    it("removes the canvas when the scene cannot be created", async () => {
      createView = () => Promise.reject(new Error("no WebGL after all"));

      await startScene();

      expect(canvas()).toBeNull();
      expect(picture()).not.toBeNull();
    });

    it("disposes the scene and removes the canvas when the scene is lost", async () => {
      await startScene();
      options!.onReady();
      fixture.detectChanges();

      options!.onLost();
      fixture.detectChanges();

      expect(scene.dispose).toHaveBeenCalledTimes(1);
      expect(canvas()).toBeNull();
      expect(picture()).not.toBeNull();
    });

    it("removes all listeners and observers once the scene is lost", async () => {
      await startScene();
      options!.onLost();
      scene.setScroll.calls.reset();
      scene.setPointer.calls.reset();
      scene.setPaused.calls.reset();

      scrollTo(200);
      movePointer(10, 10);
      setTabHidden(true);

      expect(scene.setScroll).not.toHaveBeenCalled();
      expect(scene.setPointer).not.toHaveBeenCalled();
      expect(scene.setPaused).not.toHaveBeenCalled();
      expect(intersectionObserver.disconnect).toHaveBeenCalled();
      expect(resizeObserver.disconnect).toHaveBeenCalled();
    });

    it("does not retry when the host re-enters the viewport", async () => {
      await startScene();
      options!.onLost();

      setOnScreen(false);
      setOnScreen(true);

      expect(factory).toHaveBeenCalledTimes(1);
    });

    it("disposes a scene that was lost before creation resolved", async () => {
      let resolveView!: (scene: HeroView) => void;
      createView = () =>
        new Promise((resolve) => {
          resolveView = resolve;
        });
      await startScene();

      options!.onLost();
      resolveView(scene);
      await flush();

      expect(scene.dispose).toHaveBeenCalledTimes(1);
      expect(scene.setPaused).not.toHaveBeenCalled();
    });
  });

  describe("input", () => {
    beforeEach(startScene);

    it("normalizes the mouse position to -1..1 across the window", () => {
      movePointer(0, 0);
      expect(scene.setPointer).toHaveBeenCalledWith(-1, -1);

      movePointer(window.innerWidth, window.innerHeight);
      expect(scene.setPointer).toHaveBeenCalledWith(1, 1);

      movePointer(window.innerWidth / 2, window.innerHeight / 4);
      expect(scene.setPointer).toHaveBeenCalledWith(0, -0.5);
    });

    it("ignores touch and pen pointer moves", () => {
      movePointer(0, 0, "touch");
      movePointer(40, 90, "pen");

      expect(scene.setPointer).not.toHaveBeenCalled();
    });

    it("reports scroll as progress towards the host leaving the viewport", () => {
      scene.setScroll.calls.reset();
      const exit = exitScrollY();

      scrollTo(exit / 2);
      expect(scene.setScroll).toHaveBeenCalledOnceWith(0.5);

      scrollTo(exit * 3);
      expect(scene.setScroll).toHaveBeenCalledWith(1);
    });

    it("refits the scene on canvas or host resize, keeping dust below the host's top", () => {
      scene.resize.calls.reset();
      scene.setScroll.calls.reset();
      scrollY.and.returnValue(100);

      resizeCallback!([], resizeObserver);

      expect(resizeObserver.observe).toHaveBeenCalledWith(canvas()!);
      expect(resizeObserver.observe).toHaveBeenCalledWith(host());
      expect(scene.resize).toHaveBeenCalledOnceWith(ceiling());
      expect(scene.setScroll).toHaveBeenCalledOnceWith(100 / exitScrollY(100));
    });

    it("lays the canvas out with the host's top partway down it", () => {
      expect(canvas()!.getBoundingClientRect().height).toBe(600);
      expect(ceiling()).toBeCloseTo(0.69 - 200 / 600, 3);
    });
  });

  describe("pausing", () => {
    beforeEach(async () => {
      await startScene();
      scene.setPaused.calls.reset();
    });

    it("pauses while the host is off screen and resumes on return", () => {
      setOnScreen(false);
      expect(scene.setPaused).toHaveBeenCalledOnceWith(true);

      setOnScreen(true);
      expect(scene.setPaused).toHaveBeenCalledWith(false);
    });

    it("pauses while the tab is hidden and resumes when it is shown", () => {
      setTabHidden(true);
      expect(scene.setPaused).toHaveBeenCalledOnceWith(true);

      setTabHidden(false);
      expect(scene.setPaused).toHaveBeenCalledWith(false);
    });

    it("stays paused when the tab is shown while the host is off screen", () => {
      setOnScreen(false);
      setTabHidden(true);
      scene.setPaused.calls.reset();

      setTabHidden(false);

      expect(scene.setPaused).toHaveBeenCalledOnceWith(true);
    });
  });

  describe("on destroy", () => {
    it("disposes the scene and removes listeners", async () => {
      await startScene();

      fixture.destroy();
      scrollTo(300);
      movePointer(5, 5);

      expect(scene.dispose).toHaveBeenCalledTimes(1);
      expect(scene.setScroll).toHaveBeenCalledTimes(1);
      expect(scene.setPointer).not.toHaveBeenCalled();
      expect(intersectionObserver.disconnect).toHaveBeenCalled();
      expect(resizeObserver.disconnect).toHaveBeenCalled();
    });

    it("disposes a scene that resolves after destroy", async () => {
      let resolveView!: (scene: HeroView) => void;
      createView = () =>
        new Promise((resolve) => {
          resolveView = resolve;
        });
      await startScene();

      fixture.destroy();
      resolveView(scene);
      await flush();

      expect(scene.dispose).toHaveBeenCalledTimes(1);
      expect(scene.setScroll).not.toHaveBeenCalled();
    });

    it("cancels the pending idle callback", async () => {
      render();
      await fixture.whenStable();

      fixture.destroy();

      expect(cancelIdle).toHaveBeenCalledOnceWith(7);
      expect(factory).not.toHaveBeenCalled();
    });
  });
});
