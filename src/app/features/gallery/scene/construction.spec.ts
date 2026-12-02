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
import { Wires } from "./construction";

const SIZE = 64;

// Drawn for real: that the picture under the wires survives, and comes back untouched, is the renderer's doing and no fake's.
describe("Wires", () => {
  const canDraw = !!document.createElement("canvas").getContext("webgl2");
  let renderer: WebGLRenderer;
  let scene: Scene;
  let camera: PerspectiveCamera;
  let wires: Wires;
  let dust: Points;

  /** The canvas as it stands, read before the browser takes the frame. */
  const pixels = () => {
    const gl = renderer.getContext();
    const data = new Uint8Array(SIZE * SIZE * 4);
    gl.readPixels(0, 0, SIZE, SIZE, gl.RGBA, gl.UNSIGNED_BYTE, data);
    return data;
  };
  const lit = () => {
    renderer.render(scene, camera);
    return pixels();
  };
  const wired = () => {
    renderer.render(scene, camera);
    wires.draw(renderer, scene, camera, [dust]);
    return pixels();
  };
  const differing = (a: Uint8Array, b: Uint8Array) => a.reduce((count, value, index) => count + (value === b[index] ? 0 : 1), 0);
  const materials = () => {
    const found: Material[] = [];
    scene.traverse((object) => {
      const { material } = object as Mesh;
      if (material) found.push(...(Array.isArray(material) ? material : [material]));
    });
    return found;
  };
  /** All of the scene a drawing could have left changed: what each thing is made of and whether it shows, the lights, the fog. */
  const state = () => ({
    objects: (() => {
      const found: unknown[] = [];
      scene.traverse((object: Object3D) => {
        const light = object as SpotLight;
        found.push({ visible: object.visible, layers: object.layers.mask, intensity: light.intensity, shadow: light.castShadow });
      });
      return found;
    })(),
    materials: materials().map((material) => {
      const { uuid, type, visible, transparent, opacity, depthTest, depthWrite, depthFunc, blending, side, toneMapped, version } = material;
      const { wireframe, color, fog } = material as MeshBasicMaterial;
      const uniforms = Object.entries((material as ShaderMaterial).uniforms ?? {}).map(([name, uniform]) => [name, JSON.stringify(uniform.value)]);
      return { uuid, type, visible, transparent, opacity, depthTest, depthWrite, depthFunc, blending, side, fog, toneMapped, version, wireframe, color: color?.getHex(), uniforms };
    }),
    fog: { ...(scene.fog as Fog), color: (scene.fog as Fog).color.getHex() },
    background: scene.background,
    overrideMaterial: scene.overrideMaterial,
    autoClear: [renderer.autoClear, renderer.autoClearColor, renderer.autoClearDepth, renderer.autoClearStencil],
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
    const floor = new Mesh(new PlaneGeometry(12, 12), new MeshStandardMaterial({ color: 0x55504a }));
    floor.rotation.x = -Math.PI / 2;
    const plinth = new Mesh(new BoxGeometry(1.2, 1.6, 1.2), new MeshLambertMaterial({ color: 0xe8e5de }));
    plinth.position.y = 0.8;
    const glow = new Mesh(
      new PlaneGeometry(1, 1),
      new ShaderMaterial({
        uniforms: { strength: { value: 0.4 } },
        vertexShader: "void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
        fragmentShader: "uniform float strength; void main() { gl_FragColor = vec4(vec3(strength), strength); }",
        transparent: true,
        depthWrite: false,
      }),
    );
    glow.position.set(-1.6, 1, 0);
    const unseen = new Mesh(new BoxGeometry(), new MeshBasicMaterial({ color: 0xff0000 }));
    unseen.visible = false;
    const motes = new BufferGeometry();
    motes.setAttribute("position", new Float32BufferAttribute([0, 1, 1, 0.5, 2, 1, -0.5, 1.5, 1], 3));
    dust = new Points(motes, new PointsMaterial({ size: 0.2 }));

    scene.add(new HemisphereLight(0xd8d6d2, 0x1a1a1e, 1.9), spot, spot.target, floor, plinth, glow, unseen, dust);
    wires = new Wires();
  });

  afterEach(() => {
    if (!canDraw) return;
    wires.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
  });

  it("draws the scene's triangles as lines over the picture", () => {
    const plain = lit();
    renderer.info.autoReset = false;
    renderer.info.reset();

    const picture = wired();

    expect(renderer.info.render.lines).toBeGreaterThan(0);
    expect(differing(plain, picture)).toBeGreaterThan(0);
  });

  it("keeps the lit picture under the lines: a scene with a colour behind it is not wiped before they are drawn", () => {
    const bright = (data: Uint8Array) => data.reduce((sum, value, index) => sum + (index % 4 === 3 ? 0 : value), 0);
    scene.background = new Color(0x000000);
    scene.fog = new Fog(0x000000, 9, 36);

    const picture = bright(wired());

    // Wiped first, the canvas would show these lines on black and nothing else
    scene.overrideMaterial = new MeshBasicMaterial({ color: 0xc7a44a, wireframe: true });
    expect(picture).toBeGreaterThan(bright(lit()) * 2);
  });

  it("hands the scene back exactly as it came: every material, light, the fog and the renderer's own settings", () => {
    lit();
    const before = state();

    wired();

    expect(state()).toEqual(before);
  });

  it("leaves no trace in the next frame: the picture drawn after the wires is the picture drawn before them", () => {
    const before = lit();

    wired();

    expect(differing(before, lit())).toBe(0);
  });

  it("puts back a look the scene was already given, and what was already hidden stays hidden", () => {
    const given = new MeshBasicMaterial();
    scene.overrideMaterial = given;
    dust.visible = false;

    wired();

    expect(scene.overrideMaterial).toBe(given);
    expect(dust.visible).toBeFalse();
    expect((scene.background as Color).getHex()).toBe(0x141417);
  });

  it("puts everything back even when the drawing fails", () => {
    const before = state();
    spyOn(renderer, "render").and.throwError("context lost");

    expect(() => wires.draw(renderer, scene, camera, [dust])).toThrowError("context lost");

    expect(state()).toEqual(before);
    expect(dust.visible).toBeTrue();
  });

  it("leaves out what it is told has no triangles, and shows it again afterwards", () => {
    renderer.info.autoReset = false;
    renderer.render(scene, camera);
    renderer.info.reset();

    wires.draw(renderer, scene, camera, [dust]);

    expect(renderer.info.render.points).toBe(0);
    expect(dust.visible).toBeTrue();
  });

  it("draws the lines twice, faint where a surface stands in front of them and full where none does", () => {
    renderer.info.autoReset = false;
    renderer.render(scene, camera);
    renderer.info.reset();
    wires.draw(renderer, scene, camera, [dust]);
    const lines = renderer.info.render.lines;

    // Two triangles of the floor, twelve of the plinth and two of the glow, three lines each, once for each pass
    expect(lines).toBe((2 + 12 + 2) * 3 * 2);
  });
});
