import {
  DepthTexture,
  HalfFloatType,
  LinearFilter,
  LinearMipmapLinearFilter,
  Matrix4,
  PerspectiveCamera,
  Plane,
  Scene,
  Vector2,
  Vector3,
  Vector4,
  WebGLRenderer,
  WebGLRenderTarget,
} from "three";
import { MIRROR_STRENGTH, StoneFloor } from "./floor";

type Program = NonNullable<WebGLRenderer["info"]["programs"]>[number];

/** Mirror image height as a fraction of the drawing buffer's, capped at `rows` pixels. */
const MIRROR_RESOLUTION = { share: 0.5, rows: 540 } as const;
/** Fade-in time once the mirror can render, so the reflection never appears in one frame. */
const FADE_IN_S = 0.7;
/** Far plane of the mirror camera, well past the fog, as the oblique projection tilts it. */
const MIRROR_FAR = 2000;

const UP = new Vector3(0, 1, 0);
const FLIP_Y = new Matrix4().makeScale(1, -1, 1);
const FLIP_X = new Matrix4().makeScale(-1, 1, 1);

/** Mirror image size for a drawing buffer of `width` by `height` pixels. */
export function mirrorImageSize(width: number, height: number): [width: number, height: number] {
  const rows = Math.max(
    Math.min(Math.round(height * MIRROR_RESOLUTION.share), MIRROR_RESOLUTION.rows),
    1
  );
  return [Math.max(Math.round((rows * width) / Math.max(height, 1)), 1), rows];
}

/**
 * Turns the near plane of `projection` into `plane` (view space, facing away from the camera), so
 * nothing in front of it is drawn. Returns the scale that relates depth to distance from the plane.
 */
export function obliqueNear(projection: Matrix4, plane: Vector4): number {
  const m = projection.elements;
  const corner = new Vector4(
    (Math.sign(plane.x) + m[8]) / m[0],
    (Math.sign(plane.y) + m[9]) / m[5],
    -1,
    (1 + m[10]) / m[14]
  );
  const scale = 2 / plane.dot(corner);
  m[2] = plane.x * scale;
  m[6] = plane.y * scale;
  m[10] = plane.z * scale + 1;
  m[14] = plane.w * scale;
  return scale;
}

/**
 * Renders the scene from below the floor at low resolution for the floor's faint reflection. It
 * renders only when called during a frame, and holds no GPU resources while disabled.
 */
export class FloorMirror {
  private readonly mirrorCamera = new PerspectiveCamera();
  private readonly plane = new Plane();
  private readonly size = new Vector2();
  private target?: WebGLRenderTarget;
  private isEnabled = false;
  /** Programs for rendering into the target that are still compiling; rendering waits for them. */
  private pendingPrograms: Program[] = [];
  private compiledChildCount = -1;
  private hasRendered = false;
  /** Mirror strength when the mirror was put to rest; undefined while it is not resting. */
  private strengthBeforeRest?: number;

  constructor(private readonly floor: StoneFloor) {
    this.mirrorCamera.matrixAutoUpdate = false;
  }

  get enabled(): boolean {
    return this.isEnabled;
  }

  /** Disabling removes the reflection from the floor at once and frees the render target. */
  set enabled(enabled: boolean) {
    if (enabled === this.isEnabled) return;
    this.isEnabled = enabled;
    if (!enabled) this.release();
  }

  get resting(): boolean {
    return this.strengthBeforeRest !== undefined;
  }

  /**
   * While resting it renders nothing and the floor shows no reflection. The render target is kept,
   * so the reflection is back unchanged on the next frame.
   */
  set resting(resting: boolean) {
    if (resting === this.resting) return;
    const { mirrorStrength } = this.floor.mirror;
    if (resting) {
      this.strengthBeforeRest = mirrorStrength.value;
      mirrorStrength.value = 0;
    } else {
      mirrorStrength.value = this.strengthBeforeRest ?? 0;
      this.strengthBeforeRest = undefined;
    }
  }

  /**
   * Call before rendering a frame with `camera`. Returns true while it needs more frames, because
   * programs are still compiling or the reflection is still fading in.
   */
  render(
    renderer: WebGLRenderer,
    scene: Scene,
    camera: PerspectiveCamera,
    seconds: number
  ): boolean {
    if (!this.isEnabled || this.resting) return false;
    if (!renderer.extensions.has("EXT_color_buffer_float")) {
      this.enabled = false;
      return false;
    }

    const target = this.resizeTarget(renderer);
    if (scene.children.length !== this.compiledChildCount) {
      this.compilePrograms(renderer, scene, target);
    }
    if (!this.finishPendingProgram(renderer)) return true;

    this.updateMirrorCamera(camera);
    const { mirror } = this.floor;
    // Hidden so it does not sample the target it renders into; from below it is not visible anyway
    this.floor.visible = false;
    renderer.setRenderTarget(target);
    renderer.render(scene, this.mirrorCamera);
    renderer.setRenderTarget(null);
    this.floor.visible = true;

    if (!this.hasRendered) {
      this.hasRendered = true;
      mirror.mirrorMap.value = target.texture;
      mirror.mirrorDepth.value = target.depthTexture;
    }
    const projection = camera.projectionMatrix.elements;
    mirror.mirrorSize.value.copy(this.size);
    mirror.mirrorLens.value.set(projection[0] / 2, projection[5] / 2);
    mirror.mirrorTexel.value = 1.5 / target.height;
    mirror.mirrorStrength.value = Math.min(
      mirror.mirrorStrength.value + (MIRROR_STRENGTH * seconds) / FADE_IN_S,
      MIRROR_STRENGTH
    );
    return mirror.mirrorStrength.value < MIRROR_STRENGTH;
  }

  dispose(): void {
    this.enabled = false;
  }

  private resizeTarget(renderer: WebGLRenderer): WebGLRenderTarget {
    const { x, y } = renderer.getDrawingBufferSize(this.size);
    const [width, height] = mirrorImageSize(x, y);
    this.target ??= new WebGLRenderTarget(width, height, {
      type: HalfFloatType,
      minFilter: LinearMipmapLinearFilter,
      magFilter: LinearFilter,
      generateMipmaps: true,
      depthTexture: new DepthTexture(width, height),
    });
    this.target.setSize(width, height);
    return this.target;
  }

  /** Places the mirror camera at the camera's reflection in the floor, looking up through it. */
  private updateMirrorCamera(camera: PerspectiveCamera): void {
    const mirrorCamera = this.mirrorCamera;
    camera.updateMatrixWorld();
    // Also flipped on x: mirroring y alone would reverse the winding and render faces inside out
    mirrorCamera.matrix.copy(camera.matrixWorld).premultiply(FLIP_Y).multiply(FLIP_X);
    mirrorCamera.matrixWorldNeedsUpdate = true;
    mirrorCamera.updateMatrixWorld();

    mirrorCamera.fov = camera.fov;
    mirrorCamera.zoom = camera.zoom;
    // The mirror view is flipped on x, so a horizontal view offset is negated
    const view = camera.view;
    if (view?.enabled) {
      mirrorCamera.setViewOffset(
        view.fullWidth,
        view.fullHeight,
        -view.offsetX,
        view.offsetY,
        view.width,
        view.height
      );
    } else if (mirrorCamera.view?.enabled) {
      mirrorCamera.clearViewOffset();
    }
    mirrorCamera.aspect = camera.aspect;
    mirrorCamera.near = camera.near;
    mirrorCamera.far = MIRROR_FAR;
    mirrorCamera.updateProjectionMatrix();

    // Clipped at the floor plane, or the mirror camera would see under walls into other rooms
    this.plane.set(UP, 0).applyMatrix4(mirrorCamera.matrixWorldInverse);
    const { normal, constant } = this.plane;
    this.floor.mirror.mirrorScale.value = obliqueNear(
      mirrorCamera.projectionMatrix,
      new Vector4(normal.x, normal.y, normal.z, constant)
    );
    mirrorCamera.projectionMatrixInverse.copy(mirrorCamera.projectionMatrix).invert();
  }

  // Rendering into the target needs its own programs; compiling them on first use stalls a frame
  private compilePrograms(renderer: WebGLRenderer, scene: Scene, target: WebGLRenderTarget): void {
    const known = new Set(renderer.info.programs);
    renderer.setRenderTarget(target);
    renderer.compile(scene, this.mirrorCamera);
    renderer.setRenderTarget(null);
    const added = (renderer.info.programs ?? []).filter((program) => !known.has(program));
    this.pendingPrograms.push(...added);
    this.compiledChildCount = scene.children.length;
  }

  /** Finishes at most one compiled program per frame; returns true once none are pending. */
  private finishPendingProgram(renderer: WebGLRenderer): boolean {
    const next = this.pendingPrograms[0];
    if (!next) return true;
    const gl = renderer.getContext();
    const parallel = gl.getExtension("KHR_parallel_shader_compile");
    // Without the extension there is no status query, and getUniforms() blocks until it is done
    if (!parallel || gl.getProgramParameter(next.program, parallel.COMPLETION_STATUS_KHR)) {
      next.getUniforms();
      this.pendingPrograms.shift();
    }
    return this.pendingPrograms.length === 0;
  }

  private release(): void {
    const { mirror } = this.floor;
    mirror.mirrorStrength.value = 0;
    mirror.mirrorMap.value = null;
    mirror.mirrorDepth.value = null;
    this.target?.depthTexture?.dispose();
    this.target?.dispose();
    this.target = undefined;
    this.pendingPrograms = [];
    this.compiledChildCount = -1;
    this.hasRendered = false;
    if (this.resting) this.strengthBeforeRest = 0;
  }
}
