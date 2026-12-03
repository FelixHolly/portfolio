import {
  ACESFilmicToneMapping,
  BufferGeometry,
  Color,
  CylinderGeometry,
  Group,
  HemisphereLight,
  Material,
  MathUtils,
  Mesh,
  MeshStandardMaterial,
  PCFSoftShadowMap,
  PerspectiveCamera,
  Scene,
  SpotLight,
  SRGBColorSpace,
  Texture,
  Vector2,
  WebGLRenderer,
} from "three";
import { loadLion } from "../../../../../shared/scene/lion";
import { QualityController, QualityTier } from "../../../../../shared/scene/quality";
import { Motes, PaintedLight } from "./hero-atmosphere";
import {
  cameraLiftFor,
  HeroView,
  HeroViewOptions,
  lightLevelFor,
  orbitAngleFor,
} from "./hero-view";

const BACKGROUND = 0x141417;
/** Twice the pixels of a full-HD window: as sharp as the still image it replaces on a 2x screen. */
const MAX_DRAWN_PIXELS = 1920 * 1080 * 2;
/** Tiers differ only in pixel ratio, as the statue's shadow map renders just once. */
const QUALITY_TIERS: readonly QualityTier[] = [2, 1.5, 1.25, 1].map((pixelRatio) => ({
  pixelRatio,
  statueShadow: true,
  reflections: false,
}));
/** Empty frames timed at startup to measure the display's refresh rate, the limit for any tier. */
const REFRESH_SAMPLE_FRAMES = 20;
/** Upper bound on the time step of a single frame, however long the tab stalled. */
const MAX_FRAME_STEP_S = 0.25;

/** Statue and pedestal dimensions in metres (yaw in radians), matching the gallery hall. */
export const STATUE = {
  height: 2.7,
  plinthHeight: 1,
  drumRadius: 1.4,
  yaw: Math.PI - 0.35,
} as const;
/**
 * Camera eye height and distance from the statue, the height it looks at, and the vertical extent
 * it frames at the statue, all in metres.
 */
export const CAMERA = {
  eyeHeight: 1.65,
  distance: 7,
  targetHeight: 3.2,
  viewHeight: 6.24,
} as const;
/** Rate per second at which the camera eases towards its target; higher is faster. */
const CAMERA_EASE_RATE = 2.4;
/**
 * Seconds after the first frame: the camera holds the still image's pose until `start`, then
 * blends into following pointer and scroll by `end`.
 */
const POSE_HOLD_S = { start: 0.9, end: 2.4 } as const;
/** Orbit and lift offsets closer than this to their target (radians or metres) count as settled. */
const SETTLE_EPSILON = 0.0004;

const KEY_COLOR = 0xffd9a0;
const RIM_COLOR = 0x9fb2d0;
const KEY_LIGHT = {
  position: [-4.4, 6.6, -3.6],
  target: [0, 2.5, 0],
  angle: 0.44,
  intensity: 560,
} as const;
const RIM_LIGHT = {
  position: [1.6, 4.6, 4.8],
  target: [0, 2.6, 0],
  angle: 0.46,
  intensity: 330,
} as const;
const AMBIENT_INTENSITY = 1.9;

function createSpotLight(
  position: readonly [number, number, number],
  target: readonly [number, number, number],
  angle: number,
  color: number
): SpotLight {
  const light = new SpotLight(color, 0, 18, angle, 0.75, 2);
  light.position.set(...position);
  light.target.position.set(...target);
  return light;
}

/** Built like the gallery hall's pedestal, so both views show the same one. */
function createPedestal(): Group {
  const stone = new MeshStandardMaterial({ color: 0x33312e, roughness: 0.6, metalness: 0 });
  const gold = new MeshStandardMaterial({ color: 0xc7a44a, roughness: 0.38, metalness: 0.65 });
  const top = STATUE.plinthHeight;
  const drum = STATUE.drumRadius;
  const cylinder = (radius: number, height: number, y: number, material: Material) => {
    const mesh = new Mesh(new CylinderGeometry(radius, radius, height, 64), material);
    mesh.position.y = y;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  };

  const group = new Group();
  group.add(
    cylinder(drum + 0.2, 0.18, 0.09, stone),
    cylinder(drum, top - 0.26, 0.18 + (top - 0.26) / 2, stone),
    cylinder(drum + 0.1, 0.08, top - 0.04, stone),
    cylinder(drum + 0.006, 0.014, top - 0.2, gold)
  );
  return group;
}

/** The gallery's statue alone, for the catalogue entrance. Renders only while something changes. */
export class HeroScene implements HeroView {
  private readonly renderer: WebGLRenderer;
  private readonly quality: QualityController;
  private readonly scene = new Scene();
  private readonly camera: PerspectiveCamera;
  private readonly ambient = new HemisphereLight(0xd8d6d2, 0x1a1a1e, AMBIENT_INTENSITY);
  private readonly keyLight = createSpotLight(
    KEY_LIGHT.position,
    KEY_LIGHT.target,
    KEY_LIGHT.angle,
    KEY_COLOR
  );
  private readonly rimLight = createSpotLight(
    RIM_LIGHT.position,
    RIM_LIGHT.target,
    RIM_LIGHT.angle,
    RIM_COLOR
  );
  private readonly paintedLight = new PaintedLight();
  private readonly motes = new Motes();
  private readonly pointer = new Vector2();
  private readonly drawingSize = new Vector2();
  private readonly cancelModelLoad: () => void;

  private scroll = 0;
  private orbit = 0;
  private lift = 0;
  /** Seconds rendered since the statue first appeared. */
  private secondsShown = 0;
  private hasRendered = false;
  private isReady = false;
  /** Pending while the scene's shaders compile. */
  private compiling?: Promise<void>;
  private rafId = 0;
  private lastFrameTime = 0;
  private isRunning = false;
  private isPaused = false;
  private isLost = false;
  private isDisposed = false;

  /** `loadModel` is a parameter so specs can supply a stand-in statue. */
  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly options: HeroViewOptions,
    loadModel: typeof loadLion = loadLion
  ) {
    this.renderer = new WebGLRenderer({ canvas, antialias: true });
    this.quality = new QualityController(
      QUALITY_TIERS,
      0,
      () => this.fitCanvas(),
      () => this.reportLoss()
    );
    this.measureRefreshRate(REFRESH_SAMPLE_FRAMES);
    this.renderer.outputColorSpace = SRGBColorSpace;
    this.renderer.toneMapping = ACESFilmicToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFSoftShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    canvas.addEventListener("webglcontextlost", this.reportLoss);

    const targetDistance = Math.hypot(CAMERA.distance, CAMERA.targetHeight - CAMERA.eyeHeight);
    const fov = MathUtils.radToDeg(2 * Math.atan(CAMERA.viewHeight / 2 / targetDistance));
    this.camera = new PerspectiveCamera(fov, 1, 0.5, 40);

    this.keyLight.penumbra = 1;
    this.keyLight.castShadow = true;
    this.keyLight.shadow.mapSize.set(1024, 1024);
    this.keyLight.shadow.bias = -0.0006;
    this.scene.background = new Color(BACKGROUND);
    this.scene.add(
      this.ambient,
      this.keyLight,
      this.keyLight.target,
      this.rimLight,
      this.rimLight.target,
      createPedestal(),
      ...this.paintedLight.objects,
      this.motes.points
    );
    this.fitCanvas();

    this.cancelModelLoad = loadModel(
      options.assets,
      { height: STATUE.height, at: [0, STATUE.plinthHeight, 0], yaw: STATUE.yaw },
      (statue) => void this.showStatue(statue),
      this.reportLoss
    );
  }

  setPointer(x: number, y: number): void {
    this.pointer.set(x, y);
    this.motes.resetIdleTime();
    this.invalidate();
  }

  setScroll(progress: number): void {
    this.scroll = progress;
    this.motes.resetIdleTime();
    this.invalidate();
  }

  resize(ceiling: number): void {
    this.motes.setCeiling(ceiling);
    this.fitCanvas();
  }

  setPaused(paused: boolean): void {
    this.isPaused = paused;
    if (paused) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
      this.isRunning = false;
    } else {
      this.invalidate();
    }
  }

  dispose(): void {
    this.isDisposed = true;
    cancelAnimationFrame(this.rafId);
    this.canvas.removeEventListener("webglcontextlost", this.reportLoss);
    this.cancelModelLoad();
    // compileAsync keeps using the renderer until it settles, so the renderer is released after it
    if (this.compiling) {
      void this.compiling.then(() => this.release());
    } else {
      this.release();
    }
  }

  private release(): void {
    this.scene.traverse((object) => {
      const { geometry, material } = object as Partial<Mesh<BufferGeometry, Material | Material[]>>;
      geometry?.dispose();
      for (const mat of [material ?? []].flat()) {
        for (const value of Object.values(mat)) {
          if (value instanceof Texture) value.dispose();
        }
        mat.dispose();
      }
    });
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }

  private fitCanvas(): void {
    const { clientWidth: width, clientHeight: height } = this.canvas;
    if (!width || !height) return;
    const pixelRatio = Math.min(
      window.devicePixelRatio,
      this.quality.tier.pixelRatio,
      Math.sqrt(MAX_DRAWN_PIXELS / (width * height))
    );
    const { x, y } = this.renderer.getSize(this.drawingSize);
    if (x === width && y === height && this.renderer.getPixelRatio() === pixelRatio) return;

    this.renderer.setDrawingBufferSize(width, height, pixelRatio);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.quality.skipNextFrames();
    // Resizing clears the canvas; rendering immediately keeps the empty canvas from showing
    if (this.hasRendered) this.renderer.render(this.scene, this.camera);
    this.invalidate();
  }

  /** Requests a frame. Frames run only while something changes, so a still scene costs nothing. */
  private invalidate(): void {
    if (this.rafId || this.isPaused || this.isDisposed || !this.isReady) return;
    // After an idle period, time the next frame from now rather than from the last one rendered
    if (!this.isRunning) this.lastFrameTime = performance.now();
    this.rafId = requestAnimationFrame(this.renderFrame);
  }

  private readonly renderFrame = (now: number): void => {
    this.rafId = 0;
    const elapsed = Math.max(now - this.lastFrameTime, 0) / 1000;
    const seconds = Math.min(elapsed, MAX_FRAME_STEP_S);
    this.lastFrameTime = now;
    // Only steady frames measure performance: not the first after an idle period, and not those
    // during the pose hold, which include startup work such as texture uploads
    if (this.isRunning && this.secondsShown >= POSE_HOLD_S.start) {
      this.quality.recordFrame(elapsed, this.renderer.getPixelRatio());
    } else {
      this.quality.skipNextFrames();
    }
    // A failed quality check can dispose the scene synchronously through onLost
    if (this.isDisposed) return;

    this.secondsShown += seconds;
    const inputBlend = MathUtils.smoothstep(this.secondsShown, POSE_HOLD_S.start, POSE_HOLD_S.end);
    const isCameraMoving = this.moveCamera(seconds, inputBlend);
    const level = 1 - inputBlend * (1 - lightLevelFor(this.scroll));
    const needsMoteFrames = this.motes.update(seconds, level);
    this.setLightLevel(level);
    this.renderer.render(this.scene, this.camera);

    if (!this.hasRendered) {
      this.hasRendered = true;
      this.options.onReady();
    }
    this.isRunning = isCameraMoving || needsMoteFrames || inputBlend < 1;
    if (this.isRunning) this.invalidate();
  };

  /** Eases the camera towards the pointer and scroll target; returns true while it is moving. */
  private moveCamera(seconds: number, inputBlend: number): boolean {
    const targetOrbit = orbitAngleFor(this.pointer.x, this.scroll) * inputBlend;
    const targetLift = cameraLiftFor(this.pointer.y) * inputBlend;
    const isMoving =
      Math.abs(targetOrbit - this.orbit) > SETTLE_EPSILON ||
      Math.abs(targetLift - this.lift) > SETTLE_EPSILON;
    const ease = isMoving ? 1 - Math.exp(-seconds * CAMERA_EASE_RATE) : 1;
    this.orbit += (targetOrbit - this.orbit) * ease;
    this.lift += (targetLift - this.lift) * ease;

    this.camera.position.set(
      -CAMERA.distance * Math.cos(this.orbit),
      CAMERA.eyeHeight + this.lift,
      -CAMERA.distance * Math.sin(this.orbit)
    );
    this.camera.lookAt(0, CAMERA.targetHeight, 0);
    return isMoving;
  }

  private setLightLevel(level: number): void {
    this.ambient.intensity = AMBIENT_INTENSITY * (0.3 + 0.7 * level);
    this.keyLight.intensity = KEY_LIGHT.intensity * level;
    this.rimLight.intensity = RIM_LIGHT.intensity * level;
    this.paintedLight.setLevel(level);
  }

  private async showStatue(statue: Group): Promise<void> {
    this.scene.add(statue);
    this.renderer.shadowMap.needsUpdate = true;
    this.compiling = this.precompile();
    await this.compiling;
    this.compiling = undefined;
    this.isReady = true;
    this.invalidate();
  }

  /** Compiles shaders asynchronously; a blocking first render would freeze the page briefly. */
  private async precompile(): Promise<void> {
    try {
      await this.renderer.compileAsync(this.scene, this.camera);
    } catch {
      // The first render compiles them synchronously instead
    }
  }

  private readonly reportLoss = (): void => {
    if (this.isLost || this.isDisposed) return;
    this.isLost = true;
    this.options.onLost();
  };

  /** Times `frames` empty animation frames so the quality controller knows the refresh rate. */
  private measureRefreshRate(frames: number, previousTime?: number): void {
    requestAnimationFrame((now) => {
      if (this.isDisposed) return;
      if (previousTime !== undefined) {
        this.quality.recordDisplayInterval((now - previousTime) / 1000);
      }
      if (frames > 1) this.measureRefreshRate(frames - 1, now);
    });
  }
}
