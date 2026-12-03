import {
  BoxGeometry,
  BufferGeometry,
  Color,
  Float32BufferAttribute,
  Fog,
  HemisphereLight,
  Material,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  MeshStandardMaterial,
  Object3D,
  PerspectiveCamera,
  PlaneGeometry,
  Points,
  PointsMaterial,
  Scene,
  ShaderMaterial,
  SpotLight,
  WebGLRenderer,
} from "three";
import { WireframeOverlay } from "./construction";

const SIZE = 64;

// Uses a real WebGL renderer, since the specs depend on how three.js clears and draws the canvas.
describe("WireframeOverlay", () => {
  const canDraw = !!document.createElement("canvas").getContext("webgl2");
  let renderer: WebGLRenderer;
  let scene: Scene;
  let camera: PerspectiveCamera;
  let overlay: WireframeOverlay;
  let dust: Points;

  /** Reads the canvas pixels before the browser presents the frame. */
  const pixels = () => {
    const gl = renderer.getContext();
    const data = new Uint8Array(SIZE * SIZE * 4);
    gl.readPixels(0, 0, SIZE, SIZE, gl.RGBA, gl.UNSIGNED_BYTE, data);
    return data;
  };
  const renderPlain = () => {
    renderer.render(scene, camera);
    return pixels();
  };
  const renderWithOverlay = () => {
    renderer.render(scene, camera);
    overlay.draw(renderer, scene, camera, [dust]);
    return pixels();
  };
  const countDifferences = (a: Uint8Array, b: Uint8Array) =>
    a.reduce((count, value, index) => count + (value === b[index] ? 0 : 1), 0);
  const materials = () => {
    const found: Material[] = [];
    scene.traverse((object) => {
      const { material } = object as Mesh;
      if (material) found.push(...(Array.isArray(material) ? material : [material]));
    });
    return found;
  };
  /** Snapshot of every scene and renderer setting a draw could change. */
  const snapshot = () => ({
    objects: (() => {
      const found: unknown[] = [];
      scene.traverse((object: Object3D) => {
        const light = object as SpotLight;
        found.push({
          visible: object.visible,
          layers: object.layers.mask,
          intensity: light.intensity,
          shadow: light.castShadow,
        });
      });
      return found;
    })(),
    materials: materials().map((material) => {
      const {
        uuid,
        type,
        visible,
        transparent,
        opacity,
        depthTest,
        depthWrite,
        depthFunc,
        blending,
        side,
        toneMapped,
        version,
      } = material;
      const { wireframe, color, fog } = material as MeshBasicMaterial;
      const uniforms = Object.entries((material as ShaderMaterial).uniforms ?? {}).map(
        ([name, uniform]) => [name, JSON.stringify(uniform.value)]
      );
      return {
        uuid,
        type,
        visible,
        transparent,
        opacity,
        depthTest,
        depthWrite,
        depthFunc,
        blending,
        side,
        fog,
        toneMapped,
        version,
        wireframe,
        color: color?.getHex(),
        uniforms,
      };
    }),
    fog: { ...(scene.fog as Fog), color: (scene.fog as Fog).color.getHex() },
    background: scene.background,
    overrideMaterial: scene.overrideMaterial,
    autoClear: [
      renderer.autoClear,
      renderer.autoClearColor,
      renderer.autoClearDepth,
      renderer.autoClearStencil,
    ],
    exposure: renderer.toneMappingExposure,
    camera: camera.projectionMatrix.toArray(),
  });

  beforeEach(() => {
    if (!canDraw) pending("needs WebGL");
    renderer = new WebGLRenderer({ canvas: document.createElement("canvas") });
    renderer.setSize(SIZE, SIZE, false);

    scene = new Scene();
    scene.background = new Color(0x141417);
    scene.fog = new Fog(0x141417, 9, 36);
    camera = new PerspectiveCamera(50, 1, 0.1, 80);
    camera.position.set(0, 1.2, 5);
    camera.lookAt(0, 0.8, 0);

    const spot = new SpotLight(0xffe7c2, 80);
    spot.position.set(2, 5, 3);
    const floor = new Mesh(
      new PlaneGeometry(12, 12),
      new MeshStandardMaterial({ color: 0x55504a })
    );
    floor.rotation.x = -Math.PI / 2;
    const plinth = new Mesh(
      new BoxGeometry(1.2, 1.6, 1.2),
      new MeshLambertMaterial({ color: 0xe8e5de })
    );
    plinth.position.y = 0.8;
    const glow = new Mesh(
      new PlaneGeometry(1, 1),
      new ShaderMaterial({
        uniforms: { strength: { value: 0.4 } },
        vertexShader:
          "void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
        fragmentShader:
          "uniform float strength; void main() { gl_FragColor = vec4(vec3(strength), strength); }",
        transparent: true,
        depthWrite: false,
      })
    );
    glow.position.set(-1.6, 1, 0);
    const unseen = new Mesh(new BoxGeometry(), new MeshBasicMaterial({ color: 0xff0000 }));
    unseen.visible = false;
    const motes = new BufferGeometry();
    motes.setAttribute(
      "position",
      new Float32BufferAttribute([0, 1, 1, 0.5, 2, 1, -0.5, 1.5, 1], 3)
    );
    dust = new Points(motes, new PointsMaterial({ size: 0.2 }));

    scene.add(
      new HemisphereLight(0xd8d6d2, 0x1a1a1e, 1.9),
      spot,
      spot.target,
      floor,
      plinth,
      glow,
      unseen,
      dust
    );
    overlay = new WireframeOverlay();
  });

  afterEach(() => {
    if (!canDraw) return;
    overlay.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
  });

  it("draws the scene's triangles as lines over the rendered frame", () => {
    const plain = renderPlain();
    renderer.info.autoReset = false;
    renderer.info.reset();

    const picture = renderWithOverlay();

    expect(renderer.info.render.lines).toBeGreaterThan(0);
    expect(countDifferences(plain, picture)).toBeGreaterThan(0);
  });

  it("keeps the rendered frame under the lines when the scene has a background colour", () => {
    const bright = (data: Uint8Array) =>
      data.reduce((sum, value, index) => sum + (index % 4 === 3 ? 0 : value), 0);
    scene.background = new Color(0x000000);
    scene.fog = new Fog(0x000000, 9, 36);

    const picture = bright(renderWithOverlay());

    // If the canvas were cleared first, only the lines would show, on black
    scene.overrideMaterial = new MeshBasicMaterial({ color: 0xc7a44a, wireframe: true });
    expect(picture).toBeGreaterThan(bright(renderPlain()) * 2);
  });

  it("restores every material, light, the fog and the renderer settings", () => {
    renderPlain();
    const before = snapshot();

    renderWithOverlay();

    expect(snapshot()).toEqual(before);
  });

  it("leaves the next frame identical to the frame before the overlay", () => {
    const before = renderPlain();

    renderWithOverlay();

    expect(countDifferences(before, renderPlain())).toBe(0);
  });

  it("restores an existing override material and keeps hidden objects hidden", () => {
    const given = new MeshBasicMaterial();
    scene.overrideMaterial = given;
    dust.visible = false;

    renderWithOverlay();

    expect(scene.overrideMaterial).toBe(given);
    expect(dust.visible).toBeFalse();
    expect((scene.background as Color).getHex()).toBe(0x141417);
  });

  it("restores everything even when rendering throws", () => {
    const before = snapshot();
    spyOn(renderer, "render").and.throwError("context lost");

    expect(() => overlay.draw(renderer, scene, camera, [dust])).toThrowError("context lost");

    expect(snapshot()).toEqual(before);
    expect(dust.visible).toBeTrue();
  });

  it("hides the excluded objects while drawing and shows them again afterwards", () => {
    renderer.info.autoReset = false;
    renderer.render(scene, camera);
    renderer.info.reset();

    overlay.draw(renderer, scene, camera, [dust]);

    expect(renderer.info.render.points).toBe(0);
    expect(dust.visible).toBeTrue();
  });

  it("draws the lines in two passes, for hidden and for visible surfaces", () => {
    renderer.info.autoReset = false;
    renderer.render(scene, camera);
    renderer.info.reset();
    overlay.draw(renderer, scene, camera, [dust]);
    const lines = renderer.info.render.lines;

    // Floor 2, plinth 12 and glow 2 triangles, 3 lines each, drawn in both passes
    expect(lines).toBe((2 + 12 + 2) * 3 * 2);
  });
});
