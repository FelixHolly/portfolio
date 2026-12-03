import {
  ACESFilmicToneMapping,
  Color,
  Fog,
  Group,
  MathUtils,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  PCFSoftShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  Raycaster,
  Scene,
  ShaderMaterial,
  SRGBColorSpace,
  Texture,
  TextureLoader,
  Vector2,
  Vector3,
  WebGLRenderer,
} from "three";
import { PointedLight, RotundaAtmosphere } from "./atmosphere";
import { buildArchitecture, createPalette, Palette } from "./building";
import { buildPoses, buildWaypoints, CameraPath, fitLens, Lens, Pose } from "./camera-path";
import { WireframeOverlay } from "./construction";
import { Daylight } from "./daylight";
import { Dust } from "./dust";
import { FramedPicture, framedPicture, hang, letteredBoard, pictureLight } from "./exhibits";
import { filmPlacement, FilmPlacement, filmShouldPlay } from "./film";
import { FilmScreen } from "./film-screen";
import { FloorMirror } from "./floor-mirror";
import {
  buildCatalogueStand,
  buildLectern,
  buildLetterbox,
  buildWritingDesk,
  CATALOGUE,
} from "./furniture";
import {
  GalleryView,
  GalleryViewOptions,
  MID_LINE,
  OPEN_BAND,
  PageFraming,
  SceneReading,
} from "./gallery-view";
import {
  fieldOfView,
  FrameSlot,
  HANG_Z,
  LECTERN,
  LETTERBOX,
  LION_YAW,
  pieceSlots,
  PieceSlot,
  portraitSlot,
  ROTUNDA,
  SKILL_PLAQUE_HEIGHT,
  SKILL_PLAQUES,
  skillPlaqueSlots,
} from "./layout";
import { CameraLocation, LAMP_STEP_S, LAMP_TIMING, lampPlan, Lamps } from "./lamps";
import { LeadedWindow, windowPlaque } from "./leaded-window";
import { GalleryLights } from "./lights";
import { loadLion } from "../../../shared/scene/lion";
import { partitionWalls, pieceTargets, PieceTarget, stopHit, WallRect } from "./picking";
import { hangPortrait, portraitMaterial } from "./portrait";
import { QUALITY_LADDER, QualityController, QualityTier } from "../../../shared/scene/quality";
import { ShaderWarmup } from "./shader-warmup";
import { EnvelopeFlight } from "./envelope-flight";
import {
  catalogueCoverTexture,
  coverFit,
  inscriptionTexture,
  nameBoardTexture,
  plaqueTexture,
} from "./textures";
import { exitStop, hallProgress, vistaLevel } from "./vista";

const BACKGROUND_COLOR = 0x141417;
/**
 * Fog near and far distances: about a room and a half along the route, and the whole building in
 * the closing view.
 */
const FOG_RANGE = { walk: [9, 36], vista: [24, 170] } as const;
const MAX_PIXEL_RATIO = 2;
/** Full HD at the maximum ratio; above this the cost keeps growing with no visible gain. */
const MAX_DRAWING_BUFFER_PIXELS = 1920 * 1080 * MAX_PIXEL_RATIO ** 2;
/** Empty frames timed at startup to measure the display's refresh interval. */
const DISPLAY_SAMPLE_FRAMES = 20;
/** Longest time step applied in one frame, so a stall does not make animations jump. */
const MAX_FRAME_STEP_S = 0.25;
/** Rate, per second, at which progress eases towards the scroll target; higher is faster. */
const PROGRESS_EASE_RATE = 4.5;
/** Distance in stops below which progress snaps to its target. */
const PROGRESS_SNAP = 0.0004;
/** Look-around rotation in radians at the edge of the canvas, and its easing rate per second. */
const LOOK_AROUND = { yaw: 0.06, pitch: 0.035, ease: 6 } as const;
/** Squared offset below which the look-around counts as settled. */
const LOOK_SNAP_SQ = 0.000004;
/** Distance in stops from the target above which the camera counts as moving; picking pauses. */
const MOVING_THRESHOLD = 0.004;
/** Duration of the statue lights' fade-in, which starts once the model loads or fails to. */
const INTRO_MS = 2200;
/** Statue light level before the model has loaded. */
const EMPTY_PLINTH_LEVEL = 0.3;
/** Progress, in stops, after which the picture textures start loading. */
const PICTURE_LOAD_PROGRESS = 0.3;
const MAX_ANISOTROPY = 8;
/** Name board above the visitors' book: width, height per name, margin, and bottom edge height. */
const NAME_BOARD = { width: 2.3, line: 0.31, margin: 0.17, bottom: 1.6 } as const;

/** Device pixel ratio, capped at MAX_PIXEL_RATIO and at the pixel budget for this canvas size. */
function maxPixelRatio(width: number, height: number): number {
  return Math.min(
    window.devicePixelRatio,
    MAX_PIXEL_RATIO,
    Math.sqrt(MAX_DRAWING_BUFFER_PIXELS / (width * height))
  );
}

function letteringMaterial(texture: Texture): MeshBasicMaterial {
  return new MeshBasicMaterial({
    map: texture,
    transparent: true,
    depthWrite: false,
    toneMapped: false,
  });
}

function disposeMesh(mesh: Mesh): void {
  mesh.geometry.dispose();
  const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
  for (const material of materials) {
    if ("map" in material && material.map instanceof Texture) material.map.dispose();
    material.dispose();
  }
}

// Tier reached this session, so a re-created scene starts there rather than stepping down again
let sessionQualityTier = QUALITY_LADDER[0];
// Rooms lit in this session, so a re-created scene shows them lit without replaying the animation
let sessionLitRooms = 0;

export class GalleryScene implements GalleryView {
  private readonly renderer: WebGLRenderer;
  private readonly quality: QualityController;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(fieldOfView(1), 1, 0.1, 80);
  private readonly palette: Palette = createPalette();
  private readonly plainFrame = new MeshLambertMaterial({ color: 0x2c2c33 });
  private readonly slots: PieceSlot[];
  private readonly pictures: FramedPicture[] = [];
  private readonly portrait: FramedPicture<ShaderMaterial>;
  private readonly lights: GalleryLights;
  private readonly atmosphere = new RotundaAtmosphere();
  private readonly daylight = new Daylight();
  private readonly endWindow = new LeadedWindow();
  private readonly mirror = new FloorMirror(this.palette.floor);
  private readonly fog = new Fog(BACKGROUND_COLOR, FOG_RANGE.walk[0], FOG_RANGE.walk[1]);
  private readonly pose: Pose & { lens: Lens } = {
    position: new Vector3(),
    target: new Vector3(),
    lens: { zoom: 1, across: 0, up: 0 },
  };
  private readonly appliedLens: Lens = { zoom: 1, across: 0, up: 0 };
  private readonly exit: number;
  /** Pointer position for the look-around, -1 to 1 on both axes. */
  private readonly lookTarget = new Vector2();
  /** Look-around offset, eased towards `lookTarget`. */
  private readonly lookOffset = new Vector2();
  /** Pointer position for picking, in normalized device coordinates. */
  private readonly pickNdc = new Vector2();
  private readonly raycaster = new Raycaster();
  private readonly walls = partitionWalls();
  private readonly cancelLionLoad: () => void;
  private readonly filmPlacement?: FilmPlacement;

  private path!: CameraPath;
  private envelopeFlight!: EnvelopeFlight;
  private film?: FilmScreen;
  private targets: PieceTarget[] = [];
  private pointedLight!: PointedLight;
  private lamps!: Lamps;
  private dust!: Dust;
  private isPointerOverScene = false;
  private pointedStop: number | null = null;
  /** Progress at which the pointer was last tested; once the camera moves it is tested again. */
  private pickedAtProgress = 0;
  private isFilmHeld = false;
  private progress = 0;
  private target = 0;
  /** Stop the camera is heading for: the scroll target, or the end of a scripted glide. */
  private destination = 0;
  private lionLevel = EMPTY_PLINTH_LEVEL;
  private introStart: number | null = null;
  private hasRequestedPictures = false;
  private rafId = 0;
  private lastFrameTime = 0;
  private isAnimating = false;
  private isPaused = false;
  private isDisposed = false;
  private isCompiled = false;
  /** GPU texture, geometry and program counts after the last frame; a change means an upload. */
  private gpuResourceCounts: number[] = [];
  /** Shaders for the scene without the statue's shadow, compiling in the background. */
  private shadowlessWarmup?: ShaderWarmup;
  private wireframe?: WireframeOverlay;
  /** Receives a reading of every frame while the construction view is on. */
  private reportReading?: (reading: SceneReading) => void;
  private readonly drawingBufferSize = new Vector2();

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly options: GalleryViewOptions
  ) {
    this.renderer = new WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: "high-performance",
    });
    this.quality = new QualityController(
      QUALITY_LADDER,
      QUALITY_LADDER.indexOf(sessionQualityTier),
      (tier) => this.applyQuality(tier),
      () => options.onSlow()
    );
    if (!options.reducedMotion) this.sampleDisplayRate(DISPLAY_SAMPLE_FRAMES);
    this.configureRenderer();
    this.scene.background = new Color(BACKGROUND_COLOR);
    this.scene.fog = this.fog;

    this.slots = pieceSlots(options.works);
    this.exit = exitStop(this.slots.length);
    this.filmPlacement = filmPlacement(options.works, options.autoplayFilms);
    this.lights = new GalleryLights(this.slots, !!options.catalogue);
    this.portrait = framedPicture(
      portraitSlot(options.portrait),
      this.palette,
      this.plainFrame,
      portraitMaterial()
    );

    this.scene.add(
      buildArchitecture(this.palette),
      ...this.lights.objects,
      ...this.atmosphere.objects,
      ...this.daylight.objects,
      ...this.endWindow.objects
    );
    this.furnish();
    void this.glazeEndWindow(this.addLettering());

    this.cancelLionLoad = loadLion(
      options.assets,
      { height: ROTUNDA.lionHeight, at: [ROTUNDA.x, ROTUNDA.plinthHeight, 0], yaw: LION_YAW },
      (lion) => void this.addLion(lion),
      () => this.startIntro()
    );

    this.lights.setStatueShadow(this.quality.tier.statueShadow);
    this.mirror.enabled = this.quality.allowsCostlyEffects;
    this.palette.gold.sheenEnabled = this.quality.allowsCostlyEffects;
    this.resize({ labelShare: 0, statueBand: OPEN_BAND, vistaLine: MID_LINE });
    // A blocking first render would freeze the page for most of a second while shaders compile
    this.renderer.compileAsync(this.scene, this.camera).finally(() => {
      this.isCompiled = true;
      this.invalidate();
    });
  }

  setProgress(progress: number, destination = progress): void {
    this.target = progress;
    this.destination = destination;
    this.dust.resetIdle();
    this.loadPictures();
    this.invalidate();
  }

  jumpTo(progress: number): void {
    this.target = progress;
    this.progress = progress;
    this.destination = progress;
    this.path.sample(progress, this.pose);
    this.lamps.arrive(this.cameraLocation());
    this.loadPictures();
    this.invalidate();
  }

  setPointer(x: number, y: number): void {
    if (this.options.reducedMotion) return;
    this.lookTarget.set(x, y);
    this.dust.resetIdle();
    this.invalidate();
  }

  pointAt(x: number, y: number): void {
    this.pickNdc.set(x, -y);
    this.isPointerOverScene = true;
    this.setPointedStop(this.pickStop());
  }

  pointAway(): void {
    this.isPointerOverScene = false;
    this.setPointedStop(null);
  }

  click(x: number, y: number): void {
    this.pickNdc.set(x, -y);
    const stop = this.pickStop();
    if (stop !== null) this.options.onSelect(stop);
  }

  resize(framing: PageFraming): void {
    const [width, height] = this.canvasSize();
    this.renderer.setDrawingBufferSize(width, height, this.targetPixelRatio(width, height));
    this.quality.skipNextFrames();
    this.camera.aspect = width / height;
    this.camera.fov = fieldOfView(this.camera.aspect);
    this.camera.updateProjectionMatrix();
    this.path = new CameraPath(
      buildPoses(this.slots, { aspect: this.camera.aspect, ...framing }),
      buildWaypoints(this.slots.length)
    );
    this.invalidate();
  }

  postLetter(): void {
    this.envelopeFlight.send(performance.now(), this.options.reducedMotion);
    this.invalidate();
  }

  setPaused(paused: boolean): void {
    this.isPaused = paused;
    if (paused) {
      this.film?.pause();
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
      this.isAnimating = false;
    } else {
      this.invalidate();
    }
  }

  setFilmHeld(held: boolean): void {
    this.isFilmHeld = held;
    this.invalidate();
  }

  showConstruction(report: ((reading: SceneReading) => void) | null): void {
    this.reportReading = report ?? undefined;
    if (report) this.wireframe ??= new WireframeOverlay();
    // A frame takes several render calls; with autoReset on, info would count only the last one
    this.renderer.info.autoReset = !report;
    // The floor reflection is off while the wireframe is shown, to keep the frame cost down
    this.mirror.paused = !!report;
    this.quality.skipNextFrames();
    this.invalidate();
  }

  dispose(): void {
    this.isDisposed = true;
    sessionLitRooms = Math.max(sessionLitRooms, this.lamps.litRooms);
    cancelAnimationFrame(this.rafId);
    this.cancelLionLoad();
    this.film?.dispose();
    this.mirror.dispose();
    this.dust.dispose();
    this.wireframe?.dispose();

    this.scene.traverse((object) => {
      if (object instanceof Mesh) disposeMesh(object);
    });
    // The portrait texture is a shader uniform, which the traversal does not reach
    const portraitTexture: unknown = this.portrait.picture.material.uniforms["map"].value;
    if (portraitTexture instanceof Texture) portraitTexture.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }

  /** Schedules a frame. Frames run only while something changes, so a still scene costs nothing. */
  private invalidate(): void {
    if (this.rafId || this.isPaused || this.isDisposed || !this.isCompiled) return;
    if (!this.isAnimating) this.lastFrameTime = performance.now();
    this.rafId = requestAnimationFrame(this.renderFrame);
  }

  private readonly renderFrame = (now: number): void => {
    this.rafId = 0;
    if (this.isDisposed) return;
    const elapsed = Math.max(now - this.lastFrameTime, 0) / 1000;
    const seconds = Math.min(elapsed, MAX_FRAME_STEP_S);
    this.lastFrameTime = now;
    if (this.reportReading) this.renderer.info.reset();
    this.updateQuality(elapsed);

    const isProgressEasing = this.easeProgress(seconds);
    const isLooking = this.easeLookAround(seconds);
    const isIntroRunning = this.advanceIntro(now);
    const isEnvelopeFlying = this.envelopeFlight.update(now);
    const isFilmPlaying = this.updateFilm();
    const isHighlightFading = this.followPointer(seconds);
    const isDustMoving = this.dust.update(
      seconds,
      this.progress,
      this.lionLevel,
      this.quality.allowsCostlyEffects
    );

    this.placeCamera(this.lookOffset);
    const isLampFading = this.updateLighting(seconds);
    const isMirrorAnimating = this.mirror.render(this.renderer, this.scene, this.camera, seconds);
    this.renderer.render(this.scene, this.camera);
    // The interval is only meaningful when the previous frame was part of the same animation
    this.reportFrame(this.isAnimating ? elapsed * 1000 : undefined);

    this.isAnimating =
      isProgressEasing ||
      isLooking ||
      isIntroRunning ||
      isEnvelopeFlying ||
      isFilmPlaying ||
      isMirrorAnimating ||
      isHighlightFading ||
      isDustMoving ||
      isLampFading;
    if (this.isAnimating) this.invalidate();
  };

  private configureRenderer(): void {
    this.renderer.outputColorSpace = SRGBColorSpace;
    this.renderer.toneMapping = ACESFilmicToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFSoftShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.needsUpdate = true;
  }

  private updateQuality(elapsed: number): void {
    const isWarmingUp = this.shadowlessWarmup !== undefined;
    const isWarmupDone = this.shadowlessWarmup?.advance() ?? false;
    if (isWarmupDone) {
      this.shadowlessWarmup = undefined;
      this.lights.setStatueShadow(false);
    }
    // Measured before rendering: a lower tier clears the canvas, and this frame redraws it
    this.measureFrame(elapsed, isWarmingUp);
  }

  /** Moves progress towards the target. Returns true while it is still moving. */
  private easeProgress(seconds: number): boolean {
    const gap = this.target - this.progress;
    const isEasing = Math.abs(gap) > PROGRESS_SNAP;
    this.progress = isEasing
      ? this.progress + gap * (1 - Math.exp(-seconds * PROGRESS_EASE_RATE))
      : this.target;
    return isEasing;
  }

  /** Eases the look-around offset towards the pointer. Returns true while it is still moving. */
  private easeLookAround(seconds: number): boolean {
    const isLooking = this.lookOffset.distanceToSquared(this.lookTarget) > LOOK_SNAP_SQ;
    if (isLooking) {
      this.lookOffset.lerp(this.lookTarget, 1 - Math.exp(-seconds * LOOK_AROUND.ease));
    }
    return isLooking;
  }

  /** Places the camera at the current progress, turned by a look-around `offset`. */
  private placeCamera(offset: Vector2): void {
    this.path.sample(this.progress, this.pose);
    this.applyLens(this.pose.lens);
    this.camera.position.copy(this.pose.position);
    this.camera.lookAt(this.pose.target);
    this.camera.rotateY(-offset.x * LOOK_AROUND.yaw);
    this.camera.rotateX(-offset.y * LOOK_AROUND.pitch);
  }

  /** Updates the fog and every light for the current progress. True while a lamp is fading in. */
  private updateLighting(seconds: number): boolean {
    const vista = vistaLevel(this.progress, this.exit);
    this.fog.near = MathUtils.lerp(FOG_RANGE.walk[0], FOG_RANGE.vista[0], vista);
    this.fog.far = MathUtils.lerp(FOG_RANGE.walk[1], FOG_RANGE.vista[1], vista);
    const hall = hallProgress(this.progress, this.exit);
    this.lights.update(this.progress, this.lionLevel);
    const isLampFading = this.lamps.update(
      Math.min(seconds, LAMP_STEP_S),
      this.cameraLocation(),
      this.destination
    );
    this.atmosphere.update(hall, this.lionLevel);
    this.daylight.update(hall, this.lionLevel, this.quality.allowsCostlyEffects);
    this.endWindow.update(this.quality.allowsCostlyEffects);
    return isLampFading;
  }

  private cameraLocation(): CameraLocation {
    return { progress: this.progress, x: this.pose.position.x };
  }

  /** True when the construction view is on and the device still runs at full quality. */
  private get isWireframeShown(): boolean {
    return this.reportReading !== undefined && this.quality.allowsCostlyEffects;
  }

  /** Draws the wireframe over the rendered frame where affordable, and reports the frame's cost. */
  private reportFrame(interval: number | undefined): void {
    const report = this.reportReading;
    if (!report) return;
    // Draw calls and triangles are read first, so the overlay's own are not counted
    const { calls, triangles } = this.renderer.info.render;
    const isWireframeShown = this.isWireframeShown;
    if (isWireframeShown) {
      this.wireframe?.draw(this.renderer, this.scene, this.camera, this.dust.objects);
    }
    const { memory, programs } = this.renderer.info;
    const { x, y } = this.renderer.getDrawingBufferSize(this.drawingBufferSize);
    report({
      interval,
      calls,
      triangles,
      isWireframeShown,
      textures: memory.textures,
      programs: programs?.length ?? 0,
      tier: QUALITY_LADDER.indexOf(this.quality.tier) + 1,
      tiers: QUALITY_LADDER.length,
      width: x,
      height: y,
      pixelRatio: this.renderer.getPixelRatio(),
    });
  }

  private isMoving(): boolean {
    return Math.abs(this.target - this.progress) > MOVING_THRESHOLD;
  }

  /** Stop of the piece under the pointer, or null while the camera is moving. */
  private pickStop(): number | null {
    if (this.isMoving()) {
      // Infinity makes followPointer test the pointer again as soon as the camera stops
      this.pickedAtProgress = Number.POSITIVE_INFINITY;
      return null;
    }
    this.pickedAtProgress = this.progress;
    // Picks from where the look-around settles, not from its current eased offset
    this.placeCamera(this.lookTarget);
    this.camera.updateMatrixWorld();
    this.raycaster.setFromCamera(this.pickNdc, this.camera);
    return stopHit(this.raycaster.ray, this.targets, this.walls);
  }

  private setPointedStop(stop: number | null): void {
    if (stop === this.pointedStop) return;
    this.pointedStop = stop;
    this.pointedLight.point(stop);
    this.options.onHover(stop);
    this.invalidate();
  }

  /**
   * Clears the highlight while the camera moves, and tests a resting pointer again once it stops.
   * Returns true while a highlight is fading.
   */
  private followPointer(seconds: number): boolean {
    if (this.isMoving()) {
      this.setPointedStop(null);
    } else if (
      this.isPointerOverScene &&
      Math.abs(this.progress - this.pickedAtProgress) > MOVING_THRESHOLD
    ) {
      const stop = this.pickStop();
      // Scrolling may have moved a text label under the pointer, which only the component knows
      this.setPointedStop(this.options.isMouseOverScene() ? stop : null);
    }
    return this.pointedLight.update(seconds);
  }

  /** Applies the lens only when it changes, which happens on the last segment of the route. */
  private applyLens(lens: Lens): void {
    const applied = this.appliedLens;
    if (lens.zoom === applied.zoom && lens.across === applied.across && lens.up === applied.up) {
      return;
    }
    Object.assign(applied, lens);
    fitLens(this.camera, lens);
  }

  private canvasSize(): [width: number, height: number] {
    return [
      this.canvas.clientWidth || window.innerWidth,
      this.canvas.clientHeight || window.innerHeight,
    ];
  }

  private targetPixelRatio(width: number, height: number): number {
    return Math.min(maxPixelRatio(width, height), this.quality.tier.pixelRatio);
  }

  /** Times `framesLeft` empty frames to tell the quality controller the display's refresh rate. */
  private sampleDisplayRate(framesLeft: number, previousTime?: number): void {
    requestAnimationFrame((now) => {
      if (this.isDisposed) return;
      if (previousTime !== undefined) {
        this.quality.recordDisplayInterval((now - previousTime) / 1000);
      }
      if (framesLeft > 1) this.sampleDisplayRate(framesLeft - 1, now);
    });
  }

  private applyQuality(tier: QualityTier): void {
    sessionQualityTier = tier;
    this.mirror.enabled = tier.reflections;
    this.palette.gold.sheenEnabled = tier.reflections;
    const [width, height] = this.canvasSize();
    const ratio = this.targetPixelRatio(width, height);
    if (ratio !== this.renderer.getPixelRatio()) {
      this.renderer.setDrawingBufferSize(width, height, ratio);
    }
    if (!tier.statueShadow) this.warmUpShadowlessShaders(this.scene);
  }

  // The shadow is off only for the compile call; the scene keeps it until the new shaders are ready
  private warmUpShadowlessShaders(root: Scene | Group): void {
    this.shadowlessWarmup ??= new ShaderWarmup(this.renderer, this.scene, this.camera);
    this.lights.setStatueShadow(false);
    this.shadowlessWarmup.add(root);
    this.lights.setStatueShadow(true);
  }

  /** Plays or pauses the film for the current progress. Returns true while it plays. */
  private updateFilm(): boolean {
    if (!this.film || !this.filmPlacement) return false;
    if (filmShouldPlay(this.progress, this.filmPlacement.stop, this.isFilmHeld)) {
      this.film.play();
    } else {
      this.film.pause();
    }
    return this.film.isPlaying;
  }

  private async addLion(lion: Group): Promise<void> {
    try {
      await this.renderer.compileAsync(lion, this.camera, this.scene);
    } catch {
      // Without the precompile, the first frame with the statue compiles its shaders synchronously
    }
    if (this.isDisposed) return;
    this.scene.add(lion);
    if (this.shadowlessWarmup) this.warmUpShadowlessShaders(lion);
    this.renderer.shadowMap.needsUpdate = true;
    this.startIntro();
  }

  private startIntro(): void {
    if (this.options.reducedMotion) {
      this.lionLevel = 1;
    } else {
      this.introStart = performance.now();
    }
    this.invalidate();
  }

  /** Fades the statue lights in with an ease-out curve. Returns true while the fade runs. */
  private advanceIntro(now: number): boolean {
    if (this.introStart === null) return false;
    const t = Math.min((now - this.introStart) / INTRO_MS, 1);
    this.lionLevel = EMPTY_PLINTH_LEVEL + (1 - EMPTY_PLINTH_LEVEL) * (1 - Math.pow(1 - t, 3));
    if (t >= 1) this.introStart = null;
    return t < 1;
  }

  /**
   * Passes the frame time to the quality controller. Frames after a rest, an upload, shader work
   * or a wireframe draw are left out, since their cost is not the scene's.
   */
  private measureFrame(seconds: number, isWarmingUp: boolean): void {
    const { memory, programs } = this.renderer.info;
    const counts = [memory.textures, memory.geometries, programs?.length ?? 0];
    const hasUploaded = counts.some((count, index) => count !== this.gpuResourceCounts[index]);
    this.gpuResourceCounts = counts;
    if (this.isAnimating && !hasUploaded && !isWarmingUp && !this.isWireframeShown) {
      this.quality.recordFrame(seconds, this.renderer.getPixelRatio());
    } else {
      this.quality.skipNextFrames();
    }
  }

  private furnish(): void {
    const nameBoard = this.nameBoardRect();
    const hasStand = !!this.options.catalogue;
    this.addFurniture(hasStand);

    this.targets = pieceTargets(this.slots, nameBoard, hasStand);
    this.pointedLight = new PointedLight(this.targets);
    this.dust = new Dust(this.options.reducedMotion);
    this.scene.add(...this.pointedLight.objects, ...this.dust.objects);

    this.hangWorks();
    this.addLamps(nameBoard);
  }

  private addFurniture(hasStand: boolean): void {
    // The lectern and desk face their stops' camera positions for a typical landscape framing
    const poses = buildPoses(this.slots, {
      aspect: 1.6,
      labelShare: 0.38,
      statueBand: OPEN_BAND,
      vistaLine: MID_LINE,
    });
    const visitorsBookView = poses[this.exit - 2].position;
    const deskView = poses[this.exit - 1].position;

    const desk = buildWritingDesk(this.palette, deskView);
    this.envelopeFlight = new EnvelopeFlight(this.palette, desk);
    this.portrait.group.add(pictureLight(this.portrait.slot, this.palette));
    this.scene.add(
      this.portrait.group,
      buildLectern(this.palette, visitorsBookView),
      desk,
      buildLetterbox(this.palette),
      this.envelopeFlight.envelope
    );
    if (hasStand) this.scene.add(buildCatalogueStand(this.palette));
  }

  private hangWorks(): void {
    this.slots.forEach((slot, work) => {
      slot.frames.forEach((frame, index) => {
        const picture = framedPicture(frame, this.palette, this.plainFrame);
        // One picture light per column of frames, on the topmost
        const isTopOfColumn = !slot.frames.some(
          (other) => other.x === frame.x && other.y > frame.y
        );
        if (frame.gilded && isTopOfColumn) picture.group.add(pictureLight(frame, this.palette));
        this.pictures.push(picture);
        this.scene.add(picture.group);
        if (index === 0 && work === this.filmPlacement?.work) {
          this.film = new FilmScreen(
            picture.picture,
            this.filmPlacement.src,
            frame.width / frame.height,
            () => this.invalidate(),
            () => this.options.onFilmLost()
          );
        }
      });
    });
  }

  private addLamps(nameBoard: WallRect | undefined): void {
    this.lamps = new Lamps(
      lampPlan(this.slots, nameBoard, this.options.skills.length),
      this.options.reducedMotion ? Infinity : sessionLitRooms,
      (lampCount) => this.options.onLampsLit?.(lampCount, LAMP_TIMING.stagger)
    );
    this.scene.add(...this.lamps.objects);
    this.lamps.attachFixtures(this.scene);
  }

  /** The name board above the visitors' book, sized to the names; undefined when there are none. */
  private nameBoardRect(): WallRect | undefined {
    const count = this.options.visitors.length;
    if (!count) return undefined;
    const height = NAME_BOARD.margin * 2 + NAME_BOARD.line * count;
    return {
      x: LECTERN.x,
      y: NAME_BOARD.bottom + height / 2,
      width: NAME_BOARD.width,
      height,
    };
  }

  /** Starts loading the picture textures once the camera leaves the entrance, and only once. */
  private loadPictures(): void {
    if (this.hasRequestedPictures) return;
    if (Math.max(this.progress, this.target) < PICTURE_LOAD_PROGRESS) return;
    this.hasRequestedPictures = true;

    const loader = new TextureLoader();
    const anisotropy = Math.min(this.renderer.capabilities.getMaxAnisotropy(), MAX_ANISOTROPY);
    const loadTexture = (slot: FrameSlot, apply: (texture: Texture) => void) => {
      loader.load(slot.src, (texture) => {
        if (this.isDisposed) {
          texture.dispose();
          return;
        }
        texture.colorSpace = SRGBColorSpace;
        texture.anisotropy = anisotropy;
        apply(texture);
        this.invalidate();
      });
    };

    for (const { picture, slot } of this.pictures) {
      loadTexture(slot, (texture) => {
        coverFit(texture, slot.width / slot.height);
        if (picture === this.film?.picture) this.film.hangStill(texture);
        else hang(picture, texture);
      });
    }
    const { picture, slot } = this.portrait;
    loadTexture(slot, (texture) =>
      hangPortrait(picture.material, texture, slot.width / slot.height)
    );
  }

  /** Adds the wall lettering once the web fonts it uses have loaded. */
  private async addLettering(): Promise<void> {
    try {
      await Promise.all([
        document.fonts.load('500 160px "Boska"'),
        document.fonts.load('400 40px "JetBrains Mono"'),
      ]);
    } catch {
      // Lettering falls back to the system serif and monospace fonts
    }
    if (this.isDisposed) return;

    this.addLetterboxLabel();
    this.addSkillPlaques();
    this.addCatalogueTitle();
    this.addNameBoard();
    this.invalidate();
  }

  private addLetterboxLabel(): void {
    const texture = inscriptionTexture({
      text: "LETTERS",
      font: '500 120px "Boska", Georgia, serif',
      color: "#2a2114",
      width: 1024,
      height: 220,
      spacing: "0.3em",
    });
    const label = new Mesh(new PlaneGeometry(0.46, 0.1), letteringMaterial(texture));
    label.position.set(LETTERBOX.x, LETTERBOX.y + 0.02, HANG_Z + LETTERBOX.depth + 0.004);
    this.scene.add(label);
  }

  private addSkillPlaques(): void {
    const plaqueSlots = skillPlaqueSlots();
    const { width, lines, count } = SKILL_PLAQUES;
    this.options.skills.slice(0, count).forEach((group, index) => {
      const texture = plaqueTexture(group.area, group.tools, lines, width / SKILL_PLAQUE_HEIGHT);
      const { x, y } = plaqueSlots[index];
      this.scene.add(letteredBoard(x, y, width, SKILL_PLAQUE_HEIGHT, texture, this.palette));
    });
  }

  private addCatalogueTitle(): void {
    const cover = this.scene.getObjectByName("cover");
    if (!cover || !this.options.catalogue) return;
    const { width, height, thick } = CATALOGUE;
    const texture = catalogueCoverTexture(this.options.catalogue, width / height);
    const title = new Mesh(new PlaneGeometry(width, height), letteringMaterial(texture));
    title.position.z = thick / 2 + 0.0008;
    cover.add(title);
  }

  private addNameBoard(): void {
    const board = this.nameBoardRect();
    if (!board) return;
    const texture = nameBoardTexture(this.options.visitors, board.width / board.height);
    this.scene.add(
      letteredBoard(board.x, board.y, board.width, board.height, texture, this.palette)
    );
  }

  /** Glazes the end window once the year is known, and adds its plaque once lettering is ready. */
  private async glazeEndWindow(lettering: Promise<void>): Promise<void> {
    const year = await this.options.contributions;
    if (this.isDisposed || !year) return;
    this.endWindow.setYear(year);
    this.invalidate();

    // If lettering failed, the window is left without its plaque
    const hasLettering = await lettering.then(
      () => true,
      () => false
    );
    if (!hasLettering || this.isDisposed) return;
    this.scene.add(windowPlaque(year.total, this.palette));
    this.invalidate();
  }
}
