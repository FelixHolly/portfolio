import {
  Camera,
  Group,
  Material,
  Mesh,
  MeshLambertMaterial,
  MeshStandardMaterial,
  Object3D,
  Scene,
  WebGLRenderer,
} from "three";

type Program = NonNullable<WebGLRenderer["info"]["programs"]>[number];

function isLitMaterial(material: unknown): material is Material {
  return material instanceof MeshLambertMaterial || material instanceof MeshStandardMaterial;
}

/**
 * Compiles lit materials' shaders ahead of a shadow change, which would otherwise stall the frame
 * that needs them, while the current shaders keep drawing. Assumes one program per material.
 */
export class ShaderWarmup {
  private readonly pending: Program[] = [];
  private readonly queuedMaterials = new Set<Material>();

  constructor(
    private readonly renderer: WebGLRenderer,
    private readonly scene: Scene,
    private readonly camera: Camera
  ) {}

  /** Starts compiling what the lit meshes under `root` need with the scene's current lights. */
  add(root: Object3D): void {
    const known = new Set(this.renderer.info.programs);
    const standIns = new Group();
    root.traverse((object) => {
      if (!(object instanceof Mesh)) return;
      const { geometry, material } = object;
      if (!isLitMaterial(material) || this.queuedMaterials.has(material)) return;
      this.queuedMaterials.add(material);
      standIns.add(new Mesh(geometry, material));
    });
    // Unlit materials are skipped: a program compiled here for one is used at once, ready or not
    this.renderer.compile(standIns, this.camera, this.scene);
    const created = (this.renderer.info.programs ?? []).filter((program) => !known.has(program));
    this.pending.push(...created);
  }

  /** Call once per frame. Finishes at most one program; returns true once none are pending. */
  advance(): boolean {
    const next = this.pending[0];
    if (!next) return true;
    const gl = this.renderer.getContext();
    const parallel = gl.getExtension("KHR_parallel_shader_compile");
    // Without the extension the status cannot be polled, so getUniforms() blocks until linked
    if (!parallel || gl.getProgramParameter(next.program, parallel.COMPLETION_STATUS_KHR)) {
      next.getUniforms();
      this.pending.shift();
    }
    return this.pending.length === 0;
  }
}
