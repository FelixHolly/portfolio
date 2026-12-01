import { Camera, GreaterDepth, Mesh, MeshBasicMaterial, Object3D, OrthographicCamera, PlaneGeometry, Scene, WebGLRenderer } from "three";

const GOLD = 0xc7a44a;
/** How much of a line shows: on a surface in sight, and on one that stands behind another. */
const WIRE = { seen: 0.42, hidden: 0.14 } as const;
/** The shade laid over the lit picture so the wires read on it: the gallery's own dark, and how much of it. */
const SHADE = { color: 0x141417, opacity: 0.35 } as const;
/** How far towards the eye a line is drawn, in depth, so that it wins against the surface it lies in. */
const PROUD = 0.00004;

function wire(opacity: number): MeshBasicMaterial {
  const material = new MeshBasicMaterial({ color: GOLD, wireframe: true, transparent: true, opacity, depthWrite: false, toneMapped: false });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace("#include <fog_vertex>", `#include <fog_vertex>\n\tgl_Position.z -= ${PROUD} * gl_Position.w;`);
  };
  return material;
}

/**
 * Draws every triangle of a scene as lines, over a picture of it that has just been drawn and is dimmed for them.
 * The scene is handed back as it came: none of its materials, lights or fog is touched, only what `draw` itself sets and resets.
 */
export class Wires {
  private readonly seen = wire(WIRE.seen);
  private readonly hidden = wire(WIRE.hidden);
  private readonly shade = new Mesh(
    new PlaneGeometry(2, 2),
    new MeshBasicMaterial({ color: SHADE.color, transparent: true, opacity: SHADE.opacity, depthTest: false, depthWrite: false, toneMapped: false, fog: false }),
  );
  private readonly veil = new Scene();
  private readonly flat = new OrthographicCamera(-1, 1, 1, -1, 0, 1);

  constructor() {
    this.hidden.depthFunc = GreaterDepth;
    this.shade.position.z = -0.5;
    this.shade.frustumCulled = false;
    this.veil.add(this.shade);
  }

  /** `unwired` are left out: what is no mesh has no triangles to show. */
  draw(renderer: WebGLRenderer, scene: Scene, camera: Camera, unwired: readonly Object3D[] = []): void {
    const { autoClear } = renderer;
    const { overrideMaterial, background } = scene;
    const shown = unwired.map((object) => object.visible);
    renderer.autoClear = false;
    try {
      renderer.render(this.veil, this.flat);
      for (const object of unwired) object.visible = false;
      // A scene with a colour behind it wipes the canvas before every drawing, asked to or not
      scene.background = null;
      for (const material of [this.hidden, this.seen]) {
        scene.overrideMaterial = material;
        renderer.render(scene, camera);
      }
    } finally {
      scene.overrideMaterial = overrideMaterial;
      scene.background = background;
      unwired.forEach((object, index) => (object.visible = shown[index]));
      renderer.autoClear = autoClear;
    }
  }

  dispose(): void {
    this.seen.dispose();
    this.hidden.dispose();
    this.shade.geometry.dispose();
    this.shade.material.dispose();
  }
}
