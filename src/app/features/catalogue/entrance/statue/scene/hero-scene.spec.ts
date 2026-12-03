import {
  BoxGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
  WebGLRenderer,
} from "three";
import { loadLion } from "../../../../../shared/scene/lion";
import { MOTE_FADE_OUT_S, MOTE_IDLE_AFTER_S } from "./hero-atmosphere";
import { CAMERA, HeroScene, STATUE } from "./hero-scene";
import { CAMERA_LIFT, CAMERA_ORBIT } from "./hero-view";

const FRAME_MS = 16;
/** The longest frame interval the scene applies in full (its MAX_FRAME_STEP_S). */
const MAX_STEP_MS = 250;

// Renders with real WebGL on a small canvas. requestAnimationFrame is faked, so the specs control
// time and can see exactly which frames the scene requests.
describe("HeroScene", () => {
  const canDraw = !!document.createElement("canvas").getContext("webgl2");
  let canvas: HTMLCanvasElement;
  let scene: HeroScene | undefined;
  let ready: jasmine.Spy;
  let lost: jasmine.Spy;
  let cancelLoad: jasmine.Spy;
  let placement: Parameters<typeof loadLion>[1] | undefined;
  let deliverModel: (lion: Group) => void;
  let failModel: () => void;
  let frames: Map<number, FrameRequestCallback>;
  let now: number;

  const internals = () =>
    scene as unknown as { camera: PerspectiveCamera; renderer: WebGLRenderer };
  /** The camera's orbit angle around the statue, in radians. */
  const orbitAngle = () =>
    Math.atan2(-internals().camera.position.z, -internals().camera.position.x);

  function step(ms = FRAME_MS, count = 1): void {
    for (let index = 0; index < count; index++) {
      now += ms;
      const due = [...frames.values()];
      frames.clear();
      for (const frame of due) frame(now);
    }
  }

  function advance(seconds: number): void {
    step(MAX_STEP_MS, Math.round((seconds * 1000) / MAX_STEP_MS));
  }

  async function waitUntil(condition: () => boolean): Promise<void> {
    for (let tries = 0; tries < 400 && !condition(); tries++) {
      await new Promise((resolve) => setTimeout(resolve, 5));
    }
  }

  function standInStatue(): Group {
    const body = new Mesh(new BoxGeometry(1, STATUE.height, 1), new MeshStandardMaterial());
    body.castShadow = true;
    return new Group().add(body);
  }

  /** Creates the scene and completes its refresh-rate sampling, so later frames are its own. */
  function createScene(displayMs = FRAME_MS): void {
    scene = new HeroScene(
      canvas,
      { assets: { dracoPath: "draco/", lionModel: "lion.glb" }, onReady: ready, onLost: lost },
      (_assets, requested, onReady, onFail) => {
        placement = requested;
        deliverModel = onReady;
        failModel = onFail;
        return cancelLoad;
      }
    );
    step(displayMs, 30);
  }

  async function deliverStatue(): Promise<void> {
    deliverModel(standInStatue());
    await waitUntil(() => frames.size > 0);
    step();
  }

  beforeEach(() => {
    if (!canDraw) pending("needs WebGL");
    canvas = document.createElement("canvas");
    canvas.style.cssText = "display:block;width:96px;height:64px";
    document.body.appendChild(canvas);
    ready = jasmine.createSpy("onReady");
    lost = jasmine.createSpy("onLost");
    cancelLoad = jasmine.createSpy("cancelLoad");
    placement = undefined;

    frames = new Map();
    now = 1000;
    let nextFrame = 1;
    spyOn(window, "requestAnimationFrame").and.callFake((frame) => {
      frames.set(nextFrame, frame);
      return nextFrame++;
    });
    spyOn(window, "cancelAnimationFrame").and.callFake((id) => void frames.delete(id));
    spyOn(performance, "now").and.callFake(() => now);
  });

  afterEach(() => {
    scene?.dispose();
    scene = undefined;
    canvas.remove();
  });

  describe("before the model loads", () => {
    beforeEach(() => createScene());

    it("places the model on the plinth with the gallery's height and yaw", () => {
      expect(placement).toEqual({ height: 2.7, at: [0, 1, 0], yaw: Math.PI - 0.35 });
    });

    it("renders nothing and calls no callback", () => {
      scene!.setPointer(0.5, 0);
      scene!.setScroll(0.2);

      expect(frames.size).toBe(0);
      expect(ready).not.toHaveBeenCalled();
      expect(lost).not.toHaveBeenCalled();
    });

    it("reports loss once when the model fails to load", () => {
      failModel();
      canvas.dispatchEvent(new Event("webglcontextlost"));

      expect(lost).toHaveBeenCalledTimes(1);
      expect(ready).not.toHaveBeenCalled();
    });

    it("still becomes ready when shader precompilation fails", async () => {
      spyOn(internals().renderer, "compileAsync").and.throwError("no compiling ahead");

      await deliverStatue();

      expect(ready).toHaveBeenCalledTimes(1);
      expect(lost).not.toHaveBeenCalled();
    });
  });

  describe("after the model loads", () => {
    beforeEach(async () => {
      createScene();
      await deliverStatue();
    });

    it("calls onReady once, after the first frame", () => {
      expect(ready).toHaveBeenCalledTimes(1);

      step(FRAME_MS, 10);

      expect(ready).toHaveBeenCalledTimes(1);
    });

    it("skips resizing when the canvas size is unchanged", () => {
      const refit = spyOn(internals().renderer, "setDrawingBufferSize").and.callThrough();

      scene!.resize(0.3);
      scene!.resize(0.4);

      expect(refit).not.toHaveBeenCalled();
    });

    it("resizes the drawing buffer and camera aspect with the canvas", () => {
      canvas.style.width = "120px";
      canvas.style.height = "60px";

      scene!.resize(0.3);

      expect(canvas.width).toBe(Math.floor(120 * Math.min(window.devicePixelRatio, 2)));
      expect(internals().camera.aspect).toBe(2);
    });

    it("renders synchronously on resize so the cleared canvas is never shown", () => {
      const draw = spyOn(internals().renderer, "render").and.callThrough();
      canvas.style.width = "120px";

      scene!.resize(0.3);

      expect(draw).toHaveBeenCalledTimes(1);
    });

    it("caps the drawing buffer at twice the pixels of full HD", () => {
      canvas.style.width = "3000px";
      canvas.style.height = "2000px";

      scene!.resize(0.3);

      expect(canvas.width * canvas.height).toBeLessThanOrEqual(1920 * 1080 * 2);
      expect(canvas.width / canvas.height).toBeCloseTo(1.5, 2);
    });

    it("reports loss when the WebGL context is lost", () => {
      canvas.dispatchEvent(new Event("webglcontextlost"));

      expect(lost).toHaveBeenCalledTimes(1);
    });
  });

  describe("at devicePixelRatio 2", () => {
    beforeEach(async () => {
      spyOnProperty(window, "devicePixelRatio").and.returnValue(2);
      createScene();
      await deliverStatue();
    });

    it("renders at the device pixel ratio", () => {
      expect(canvas.width).toBe(192);
      expect(canvas.height).toBe(128);
    });

    it("lowers the pixel ratio on slow frames and reports loss only at the lowest tier", () => {
      step(60, 40);
      expect(canvas.width).toBe(96);
      expect(lost).not.toHaveBeenCalled();

      step(60, 40);

      expect(lost).toHaveBeenCalledTimes(1);
    });

    it("settles at the lowest tier without loss when frames are slow but acceptable", () => {
      step(30, 400);

      expect(canvas.width).toBe(96);
      expect(lost).not.toHaveBeenCalled();
    });

    it("ignores slow frames during startup", () => {
      step(60, 14);
      step(FRAME_MS, 200);

      expect(canvas.width).toBe(192);
      expect(lost).not.toHaveBeenCalled();
    });

    it("keeps its pixel ratio through occasional slow frames", () => {
      step(FRAME_MS, 80);
      step(240);
      step(FRAME_MS, 80);
      step(240);
      step(FRAME_MS, 80);

      expect(canvas.width).toBe(192);
      expect(lost).not.toHaveBeenCalled();
    });
  });

  // Time advances in steps of MAX_STEP_MS. The display is sampled at the same interval, so these
  // steps do not count as slow frames.
  describe("animation", () => {
    beforeEach(async () => {
      createScene(MAX_STEP_MS);
      await deliverStatue();
    });

    afterEach(() => expect(lost).not.toHaveBeenCalled());

    it("holds the still image's camera pose at first, regardless of pointer and scroll", () => {
      scene!.setPointer(1, 1);
      scene!.setScroll(0.5);

      step(FRAME_MS, 40);

      expect(internals().camera.position.toArray()).toEqual([
        -CAMERA.distance,
        CAMERA.eyeHeight,
        -0,
      ]);
    });

    it("then orbits towards the pointer and scroll target and settles there", () => {
      scene!.setPointer(1, -1);
      scene!.setScroll(0.5);

      advance(8);

      expect(orbitAngle()).toBeCloseTo(CAMERA_ORBIT.pointer + CAMERA_ORBIT.scroll / 2, 3);
      expect(internals().camera.position.y).toBeCloseTo(CAMERA.eyeHeight - CAMERA_LIFT, 3);
      expect(Math.hypot(internals().camera.position.x, internals().camera.position.z)).toBeCloseTo(
        CAMERA.distance,
        6
      );
    });

    it("orbits back when the pointer returns to the centre", () => {
      scene!.setPointer(-1, 0);
      advance(8);
      expect(orbitAngle()).toBeCloseTo(-CAMERA_ORBIT.pointer, 3);

      scene!.setPointer(0, 0);
      advance(8);

      expect(orbitAngle()).toBeCloseTo(0, 3);
    });

    it("keeps rendering while dust is visible and stops after a minute without input", () => {
      advance(MOTE_IDLE_AFTER_S - 1);
      expect(frames.size).toBe(1);

      advance(MOTE_FADE_OUT_S + 2);

      expect(frames.size).toBe(0);
    });

    it("resumes rendering on pointer or scroll input", () => {
      advance(MOTE_IDLE_AFTER_S + MOTE_FADE_OUT_S + 2);
      expect(frames.size).toBe(0);

      scene!.setPointer(0.2, 0);
      expect(frames.size).toBe(1);

      advance(MOTE_IDLE_AFTER_S + MOTE_FADE_OUT_S + 2);
      scene!.setScroll(0.1);
      expect(frames.size).toBe(1);
    });

    it("renders nothing while paused and resumes when unpaused", () => {
      scene!.setPaused(true);
      expect(frames.size).toBe(0);

      scene!.setPointer(0.4, 0);
      scene!.setScroll(0.3);
      expect(frames.size).toBe(0);

      scene!.setPaused(false);
      expect(frames.size).toBe(1);
    });
  });

  describe("dispose", () => {
    it("stops requesting frames, releases the WebGL context and does not report loss", async () => {
      createScene();
      await deliverStatue();

      scene!.dispose();
      scene!.setPointer(1, 0);
      await new Promise((resolve) => setTimeout(resolve, 20));

      expect(frames.size).toBe(0);
      expect(cancelLoad).toHaveBeenCalledTimes(1);
      expect(canvas.getContext("webgl2")?.isContextLost()).toBeTrue();
      expect(lost).not.toHaveBeenCalled();
      scene = undefined;
    });

    it("releases the renderer only after shader compilation and stays disposed", async () => {
      createScene();
      const released = spyOn(internals().renderer, "forceContextLoss").and.callThrough();
      deliverModel(standInStatue());

      scene!.dispose();
      scene = undefined;
      expect(released).not.toHaveBeenCalled();
      await waitUntil(() => released.calls.any());

      expect(released).toHaveBeenCalledTimes(1);
      expect(frames.size).toBe(0);
      expect(ready).not.toHaveBeenCalled();
      expect(lost).not.toHaveBeenCalled();
    });
  });
});
