import {
  BoxGeometry,
  DataTexture,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  MeshStandardMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  SpotLight,
  WebGLRenderer,
} from "three";
import { ShaderWarmup } from "./shader-warmup";

// Uses a real WebGL renderer, since the specs depend on how three.js caches and reuses programs.
describe("ShaderWarmup", () => {
  const canDraw = !!document.createElement("canvas").getContext("webgl2");
  let renderer: WebGLRenderer;
  let scene: Scene;
  let camera: PerspectiveCamera;
  let light: SpotLight;

  const programCount = () => renderer.info.programs?.length ?? 0;
  const draw = () => renderer.render(scene, camera);
  const box = (material: MeshLambertMaterial | MeshStandardMaterial | MeshBasicMaterial, x = 0) => {
    const mesh = new Mesh(new BoxGeometry(), material);
    mesh.position.set(x, 0.5, 0);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  };
  /** Compiles with the light's shadow off, as the scene does, then turns the shadow back on. */
  const warmWithoutShadow = (
    root: Scene | Mesh = scene,
    warmup = new ShaderWarmup(renderer, scene, camera)
  ) => {
    light.castShadow = false;
    warmup.add(root);
    light.castShadow = true;
    return warmup;
  };
  const finish = async (warmup: ShaderWarmup) => {
    for (let frame = 0; frame < 500 && !warmup.advance(); frame++)
      await new Promise((resolve) => setTimeout(resolve, 5));
  };

  beforeEach(() => {
    if (!canDraw) pending("needs WebGL");
    renderer = new WebGLRenderer({ canvas: document.createElement("canvas") });
    renderer.setSize(32, 32, false);
    renderer.shadowMap.enabled = true;

    scene = new Scene();
    camera = new PerspectiveCamera(50, 1, 0.1, 50);
    camera.position.set(0, 2, 6);
    camera.lookAt(0, 0, 0);
    light = new SpotLight(0xffffff, 50);
    light.position.set(2, 5, 2);
    light.castShadow = true;

    const floor = new Mesh(new PlaneGeometry(8, 8), new MeshStandardMaterial());
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    scene.add(
      light,
      light.target,
      floor,
      box(new MeshLambertMaterial(), -1),
      box(new MeshBasicMaterial(), 1)
    );
    draw();
  });

  afterEach(() => {
    renderer?.dispose();
    renderer?.forceContextLoss();
  });

  it("confirms that disabling a shadow recompiles every lit material on the next render", () => {
    const before = programCount();

    light.castShadow = false;
    draw();

    expect(programCount() - before).toBe(2);
  });

  it("compiles a shader for each lit material and none for an unlit one", () => {
    const before = programCount();

    warmWithoutShadow();

    expect(programCount() - before).toBe(2);
  });

  it("keeps rendering with the existing programs while the new ones compile", () => {
    warmWithoutShadow();
    const afterWarmup = programCount();

    draw();

    expect(programCount()).toBe(afterWarmup);
  });

  it("leaves nothing to compile when the shadow is then disabled", async () => {
    const warmup = warmWithoutShadow();
    await finish(warmup);
    const ready = programCount();

    light.castShadow = false;
    draw();

    expect(warmup.advance()).toBeTrue();
    expect(programCount()).toBe(ready);
  });

  it("finishes at most one program per call", () => {
    const warmup = warmWithoutShadow();

    expect(warmup.advance()).toBeFalse();
  });

  it("compiles once, with one stand-in per lit material however many meshes share it", () => {
    const shared = new MeshLambertMaterial({ flatShading: true });
    scene.add(box(shared, -2), box(shared, 2));
    draw();
    const compile = spyOn(renderer, "compile").and.callThrough();

    warmWithoutShadow();

    expect(compile).toHaveBeenCalledTimes(1);
    expect(compile.calls.mostRecent().args[0].children.length).toBe(3);
    expect(compile.calls.mostRecent().args[0].parent).toBeNull();
  });

  it("accepts objects added while a warmup is in progress", async () => {
    const warmup = warmWithoutShadow();
    const stone = new DataTexture(new Uint8Array([200, 180, 140, 255]), 1, 1);
    stone.needsUpdate = true;
    const statue = box(new MeshStandardMaterial({ map: stone }), 3);
    scene.add(statue);
    draw();
    const before = programCount();

    warmWithoutShadow(statue, warmup);
    expect(programCount() - before).toBe(1);

    await finish(warmup);
    const ready = programCount();
    light.castShadow = false;
    draw();

    expect(programCount()).toBe(ready);
  });

  it("is done at once when nothing is lit", () => {
    const unlit = new Scene();
    unlit.add(box(new MeshBasicMaterial()));
    const before = programCount();
    const warmup = new ShaderWarmup(renderer, scene, camera);

    warmup.add(unlit);

    expect(warmup.advance()).toBeTrue();
    expect(programCount()).toBe(before);
  });

  it("uploads no geometry or textures of its own", () => {
    const before = { ...renderer.info.memory };

    warmWithoutShadow();
    draw();

    expect(renderer.info.memory).toEqual(before);
  });
});
