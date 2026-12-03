import {
  Camera,
  GreaterDepth,
  Mesh,
  MeshBasicMaterial,
  Object3D,
  OrthographicCamera,
  PlaneGeometry,
  Scene,
  WebGLRenderer,
} from "three";

const WIRE_COLOR = 0xc7a44a;
/** Line opacity on visible surfaces, and on surfaces hidden behind others. */
const WIRE_OPACITY = { visible: 0.42, hidden: 0.14 } as const;
/** Overlay that darkens the rendered frame so the lines stand out. */
const SHADE = { color: 0x141417, opacity: 0.35 } as const;
/** Clip-space depth offset towards the camera, so a line wins the depth test against its face. */
const DEPTH_BIAS = 0.00004;

function wireMaterial(opacity: number): MeshBasicMaterial {
  const material = new MeshBasicMaterial({
    color: WIRE_COLOR,
    wireframe: true,
    transparent: true,
    opacity,
    depthWrite: false,
    toneMapped: false,
  });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace(
      "#include <fog_vertex>",
      `#include <fog_vertex>\n\tgl_Position.z -= ${DEPTH_BIAS} * gl_Position.w;`
    );
  };
  return material;
}

/**
 * Draws every triangle of a scene as lines over a frame that has just been rendered, darkening the
 * frame first. Every scene and renderer setting it changes is restored before `draw` returns.
 */
export class WireframeOverlay {
  private readonly visibleLines = wireMaterial(WIRE_OPACITY.visible);
  private readonly hiddenLines = wireMaterial(WIRE_OPACITY.hidden);
  private readonly shade = new Mesh(
    new PlaneGeometry(2, 2),
    new MeshBasicMaterial({
      color: SHADE.color,
      transparent: true,
      opacity: SHADE.opacity,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
      fog: false,
    })
  );
  private readonly shadeScene = new Scene();
  private readonly screenCamera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);

  constructor() {
    // Hidden lines pass the depth test only where a surface lies in front of them
    this.hiddenLines.depthFunc = GreaterDepth;
    this.shade.position.z = -0.5;
    this.shade.frustumCulled = false;
    this.shadeScene.add(this.shade);
  }

  /** `excluded` objects are hidden while drawing; use it for objects without triangles. */
  draw(
    renderer: WebGLRenderer,
    scene: Scene,
    camera: Camera,
    excluded: readonly Object3D[] = []
  ): void {
    const { autoClear } = renderer;
    const { overrideMaterial, background } = scene;
    const wasVisible = excluded.map((object) => object.visible);
    renderer.autoClear = false;
    try {
      renderer.render(this.shadeScene, this.screenCamera);
      for (const object of excluded) object.visible = false;
      // three.js clears the canvas for a scene with a background colour even with autoClear off
      scene.background = null;
      for (const material of [this.hiddenLines, this.visibleLines]) {
        scene.overrideMaterial = material;
        renderer.render(scene, camera);
      }
    } finally {
      scene.overrideMaterial = overrideMaterial;
      scene.background = background;
      excluded.forEach((object, index) => {
        object.visible = wasVisible[index];
      });
      renderer.autoClear = autoClear;
    }
  }

  dispose(): void {
    this.visibleLines.dispose();
    this.hiddenLines.dispose();
    this.shade.geometry.dispose();
    this.shade.material.dispose();
  }
}
