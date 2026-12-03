import {
  AdditiveBlending,
  CylinderGeometry,
  DoubleSide,
  Mesh,
  MeshBasicMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  Vector3,
  WebGLRenderer,
  WebGLRenderTarget,
} from "three";
import { buildWaypoints } from "./camera-path";
import { wells } from "./ceilings";
import { Daylight, buildTopLight, SHAFT, shaftLevel, TOP_LIGHT } from "./daylight";
import {
  CORNICE,
  dadoHeight,
  DOME,
  DOOR,
  DOOR_XS,
  END_WALL_X,
  CAMERA_HEIGHT,
  HALF_DEPTH,
  LAYLIGHT,
  PEDESTAL_RADIUS,
  ROTUNDA,
  roomSpans,
  WALL_HEIGHT,
} from "./layout";
import { buildShading } from "./shading";

interface Patch {
  corners: Vector3[];
  strength: number;
  soft: number;
  rows: [number, number];
}

/** Painted patches, read back from the six vertices of each patch's two triangles. */
function patches(): Patch[] {
  const { geometry } = buildTopLight();
  const [position, uv, wash] = ["position", "uv", "wash"].map((name) =>
    geometry.getAttribute(name)
  );
  const round = (value: number) => Math.round(value * 1e5) / 1e5;
  return Array.from({ length: position.count / 6 }, (_, patch) => {
    const at = [0, 1, 2, 5].map((corner) => patch * 6 + corner);
    return {
      corners: at.map(
        (index) =>
          new Vector3(
            round(position.getX(index)),
            round(position.getY(index)),
            round(position.getZ(index))
          )
      ),
      strength: round(wash.getX(at[0])),
      soft: round(wash.getY(at[0])),
      rows: [round(uv.getY(at[0])), round(uv.getY(at[2]))],
    };
  });
}

const lying = (patch: Patch) => patch.corners.every((corner) => corner.y < 0.01);
const middle = (patch: Patch) =>
  patch.corners.reduce((sum, corner) => sum.add(corner), new Vector3()).divideScalar(4);

describe("buildTopLight", () => {
  it("returns a single mesh with no children", () => {
    const light = buildTopLight();

    expect(light).toBeInstanceOf(Mesh);
    expect(light.children.length).toBe(0);
    expect(light.geometry.getAttribute("position").count % 6).toBe(0);
  });

  it("blends additively without depth writes and has no uniforms besides tint and fog", () => {
    const { material } = buildTopLight();

    expect(material.blending).toBe(AdditiveBlending);
    expect(material.transparent).toBeTrue();
    expect(material.depthWrite).toBeFalse();
    expect(Object.keys(material.uniforms).filter((name) => !name.startsWith("fog"))).toEqual([
      "tint",
    ]);
  });

  it("renders after the painted shade and before render order 0", () => {
    const light = buildTopLight();

    expect(light.renderOrder).toBeGreaterThan(buildShading().renderOrder);
    expect(light.renderOrder).toBeLessThan(0);
  });

  it("fades out with the scene fog", () => {
    const { material } = buildTopLight();

    expect(material.fog).toBeTrue();
    expect(material.uniforms["fogNear"]).toBeDefined();
    expect(material.fragmentShader).toContain("1.0 - smoothstep(fogNear, fogFar, vFogDepth)");
  });

  it("uses a pale, slightly cool tint and strengths below 0.2", () => {
    const tint = buildTopLight().material.uniforms["tint"].value as {
      r: number;
      g: number;
      b: number;
    };

    expect(tint.b).toBeGreaterThanOrEqual(tint.r);
    expect(tint.b - tint.r).toBeLessThan(0.1);
    for (const strength of Object.values(TOP_LIGHT)) {
      expect(strength).toBeGreaterThan(0.05);
      expect(strength).toBeLessThan(0.2);
    }
    for (const patch of patches()) expect(patch.strength).toBeLessThan(0.2);
  });

  it("stays inside the building, slightly off the surfaces", () => {
    for (const patch of patches()) {
      for (const corner of patch.corners) {
        expect(corner.x).toBeGreaterThan(ROTUNDA.x - ROTUNDA.radius);
        expect(corner.x).toBeLessThan(END_WALL_X);
        expect(Math.abs(corner.z)).toBeLessThanOrEqual(HALF_DEPTH);
        expect(corner.y).toBeGreaterThan(0.001);
        expect(corner.y).toBeLessThan(WALL_HEIGHT);
      }
    }
  });

  it("washes both long walls of every room between the dado and the cornice", () => {
    for (const span of roomSpans()) {
      for (const side of [-1, 1]) {
        const onWall = patches().filter(
          (patch) =>
            !lying(patch) &&
            patch.corners.every((corner) => Math.abs(corner.z - side * HALF_DEPTH) < 0.01) &&
            Math.abs(middle(patch).x - (span.from + span.to) / 2) < 0.01
        );

        expect(onWall.length).withContext(`room from ${span.from}, side ${side}`).toBe(1);
        const ys = onWall[0].corners.map((corner) => corner.y);
        expect(Math.min(...ys)).toBeGreaterThanOrEqual(dadoHeight(span));
        expect(Math.max(...ys)).toBeLessThan(WALL_HEIGHT - CORNICE.drop);
        expect(Math.min(...onWall[0].corners.map((corner) => corner.x))).toBeCloseTo(span.from, 4);
        expect(Math.max(...onWall[0].corners.map((corner) => corner.x))).toBeCloseTo(span.to, 4);
      }
    }
  });

  it("peaks on the wall at picture height rather than under the cornice", () => {
    const [onWall] = patches().filter((patch) => !lying(patch));
    const [low, high] = onWall.rows;
    const ys = onWall.corners.map((corner) => corner.y);
    const fullest =
      Math.min(...ys) + ((0.5 - low) / (high - low)) * (Math.max(...ys) - Math.min(...ys));

    expect(high).toBe(1);
    expect(fullest).toBeGreaterThan(1.4);
    expect(fullest).toBeLessThan(2.6);
  });

  it("washes the end walls beside each door but not the door casing", () => {
    const acrossRoom = patches().filter(
      (patch) => !lying(patch) && new Set(patch.corners.map((corner) => corner.x)).size === 1
    );

    expect(acrossRoom.length).toBe(roomSpans().length * 4);
    for (const patch of acrossRoom) {
      expect(Math.min(...patch.corners.map((corner) => Math.abs(corner.z)))).toBeGreaterThan(
        DOOR.width / 2 + 0.24
      );
    }
  });

  it("puts a floor pool under each laylight, wider than the glass and inside the room", () => {
    const pools = patches().filter(lying);

    for (const span of roomSpans()) {
      for (const well of wells(span)) {
        const xs = (patch: Patch) => patch.corners.map((corner) => corner.x);
        const under = pools.filter(
          (patch) =>
            Math.min(...xs(patch)) < well.from &&
            Math.max(...xs(patch)) > well.to &&
            Math.max(...patch.corners.map((corner) => Math.abs(corner.z))) > LAYLIGHT.halfWidth
        );

        expect(under.length).withContext(`well from ${well.from}`).toBe(1);
        expect(middle(under[0]).z).toBe(0);
        expect(Math.min(...xs(under[0]))).toBeGreaterThanOrEqual(span.from - 1e-6);
        expect(Math.max(...xs(under[0]))).toBeLessThanOrEqual(span.to + 1e-6);
      }
    }
  });

  it("puts a floor pool in front of every door", () => {
    const pools = patches().filter(lying);

    for (const x of DOOR_XS) {
      const before = pools.filter((patch) => {
        const xs = patch.corners.map((corner) => corner.x);
        return (
          Math.max(...xs) > x &&
          Math.max(...xs) < x + 1.5 &&
          Math.min(...xs) < x - 2 &&
          Math.min(...xs) > x - 4
        );
      });

      expect(before.length).withContext(`door at ${x}`).toBe(1);
      expect(middle(before[0]).x).toBeLessThan(x);
      expect(Math.max(...before[0].corners.map((corner) => Math.abs(corner.z)))).toBeGreaterThan(
        DOOR.width / 2
      );
    }
  });

  it("faces every patch into its room", () => {
    const spans = roomSpans();

    for (const patch of patches()) {
      const [a, b, , d] = patch.corners;
      const faces = b.clone().sub(a).cross(d.clone().sub(a)).normalize();
      const closesRoom = new Set(patch.corners.map((corner) => corner.x)).size === 1;
      const room = spans.find((span) => a.x > span.from - 0.1 && a.x < span.to + 0.1);
      const inwards = lying(patch)
        ? new Vector3(0, 1, 0)
        : closesRoom
          ? new Vector3(room && a.x < (room.from + room.to) / 2 ? 1 : -1, 0, 0)
          : new Vector3(0, 0, -Math.sign(a.z));

      expect(faces.dot(inwards)).toBeCloseTo(1, 4);
    }
  });
});

describe("shaftLevel", () => {
  const [from, by] = SHAFT.leaves;

  it("rises with the statue's light level", () => {
    expect(shaftLevel(0, 0, true)).toBe(0);
    expect(shaftLevel(0, 0.3, true)).toBeCloseTo(0.3, 6);
    expect(shaftLevel(0, 1, true)).toBe(1);
    expect(shaftLevel(0, 1.4, true)).toBe(1);
  });

  it("stays full around the statue and fades out before Room I", () => {
    expect(shaftLevel(from, 1, true)).toBe(1);
    expect(shaftLevel((from + by) / 2, 1, true)).toBeCloseTo(0.5, 6);
    expect(shaftLevel(by, 1, true)).toBe(0);
    expect(shaftLevel(1, 1, true)).toBe(0);
    expect(shaftLevel(6, 1, true)).toBe(0);
    expect(by).toBeLessThan(1);
  });

  it("returns 0 when costly effects are not allowed", () => {
    expect(shaftLevel(0, 1, false)).toBe(0);
  });
});

describe("Daylight", () => {
  type Shaft = Mesh<CylinderGeometry, ShaderMaterial>;
  let daylight: Daylight;
  let shaft: Shaft;

  beforeEach(() => {
    daylight = new Daylight();
    shaft = daylight.objects.find((object) => object.name === "shaft") as Shaft;
  });

  it("contains only the top light and the shaft", () => {
    expect(daylight.objects.map((object) => object.name)).toEqual(["top-light", "shaft"]);
  });

  it("centers the shaft on the statue, from the floor up to the oculus", () => {
    const { radiusTop, radiusBottom, height } = shaft.geometry.parameters;

    expect([shaft.position.x, shaft.position.z]).toEqual([ROTUNDA.x, 0]);
    expect(shaft.position.y).toBeCloseTo(height / 2, 6);
    expect(height).toBe(ROTUNDA.height);
    expect(radiusTop).toBe(DOME.oculus);
    expect(radiusBottom).toBe(SHAFT.foot);
    expect(radiusBottom).toBeGreaterThan(radiusTop);
  });

  it("passes the mesh's cone dimensions to the shader", () => {
    const { foot, shape } = shaft.material.uniforms;
    const { radiusTop, radiusBottom, height } = shaft.geometry.parameters;

    expect((foot.value as Vector3).toArray()).toEqual([ROTUNDA.x, 0, 0]);
    expect((shape.value as Vector3).toArray()).toEqual([radiusBottom, radiusTop, height]);
  });

  it("is wider than the pedestal and narrower than the camera path around it", () => {
    const atEye =
      SHAFT.foot - ((SHAFT.foot - DOME.oculus) * CAMERA_HEIGHT) / shaft.geometry.parameters.height;
    const nearest = Math.min(
      ...buildWaypoints(4)[0].map((point) => Math.hypot(point.x - ROTUNDA.x, point.z))
    );

    expect(SHAFT.foot).toBeGreaterThan(PEDESTAL_RADIUS + 0.2);
    expect(nearest - atEye).toBeGreaterThan(0.4);
  });

  it("renders both faces additively in one pass without depth writes", () => {
    const { material } = shaft;

    expect(material.blending).toBe(AdditiveBlending);
    expect(material.transparent).toBeTrue();
    expect(material.depthWrite).toBeFalse();
    expect(material.side).toBe(DoubleSide);
    expect(material.forceSinglePass).toBeTrue();
  });

  it("starts hidden with zero strength", () => {
    expect(shaft.visible).toBeFalse();
    expect(shaft.material.uniforms["strength"].value).toBe(0);
  });

  it("scales the shaft strength with the statue's light level", () => {
    daylight.update(0, 0.3, true);
    const dim = shaft.material.uniforms["strength"].value as number;
    daylight.update(0, 1, true);

    expect(shaft.visible).toBeTrue();
    expect(shaft.material.uniforms["strength"].value).toBe(SHAFT.strength);
    expect(dim).toBeCloseTo(SHAFT.strength * 0.3, 6);
  });

  it("hides the shaft after the camera leaves the hall and shows it again on return", () => {
    daylight.update(0, 1, true);
    daylight.update(2, 1, true);
    expect(shaft.visible).toBeFalse();

    daylight.update(0.1, 1, true);
    expect(shaft.visible).toBeTrue();
  });

  it("hides the shaft when costly effects are disabled", () => {
    daylight.update(0, 1, true);
    daylight.update(0, 1, false);

    expect(shaft.visible).toBeFalse();
    expect(shaft.material.uniforms["strength"].value).toBe(0);
  });

  it("thins the shaft above the statue, behind the HTML title", () => {
    const [from, to] = SHAFT.thinsOver;
    // Upper bound of the light added behind the title, on a rising ray through the axis
    const behindName = SHAFT.strength * SHAFT.thin * (4 / 3) * SHAFT.foot * 1.2;

    expect(from).toBeLessThan(ROTUNDA.plinthHeight + ROTUNDA.lionHeight);
    expect(to).toBeLessThan(ROTUNDA.plinthHeight + ROTUNDA.lionHeight + 1);
    expect(SHAFT.thin).toBeLessThan(0.5);
    expect(behindName).toBeLessThan(0.25);
  });

  describe("rendering", () => {
    const SIZE = 256;
    let renderer: WebGLRenderer;
    let target: WebGLRenderTarget;
    let scene: Scene;

    /** Red channel (0 to 255) of the pixel `across` and `up` from the center of the render. */
    function lightAt(camera: PerspectiveCamera, across: number, up: number): number {
      renderer.setRenderTarget(target);
      renderer.clear();
      renderer.render(scene, camera);
      const pixel = new Uint8Array(4);
      renderer.readRenderTargetPixels(target, SIZE / 2 + across, SIZE / 2 + up, 1, 1, pixel);
      renderer.setRenderTarget(null);
      return pixel[0];
    }

    function lookingFrom(x: number, y: number, at: Vector3): PerspectiveCamera {
      const camera = new PerspectiveCamera(50, 1, 0.1, 80);
      camera.position.set(x, y, 0);
      camera.lookAt(at);
      camera.updateMatrixWorld();
      return camera;
    }

    beforeEach(() => {
      if (!document.createElement("canvas").getContext("webgl2")) pending("needs WebGL");
      renderer = new WebGLRenderer({ canvas: document.createElement("canvas") });
      renderer.setClearColor(0x000000, 1);
      target = new WebGLRenderTarget(SIZE, SIZE);
      const floor = new Mesh(new PlaneGeometry(60, 60), new MeshBasicMaterial({ color: 0x000000 }));
      floor.rotation.x = -Math.PI / 2;
      scene = new Scene();
      scene.add(floor, shaft);
      daylight.update(0, 1, true);
      // Stronger than in production, so that 8-bit readback resolves the gradient
      shaft.material.uniforms["strength"].value = 0.25;
    });

    afterEach(() => {
      target?.dispose();
      renderer?.dispose();
      renderer?.forceContextLoss();
    });

    it("is brightest through its axis, fades to its edge and adds nothing outside", () => {
      const level = lookingFrom(ROTUNDA.x - 9, 1.6, new Vector3(ROTUNDA.x, 1.6, 0));
      // Pixels per metre at the shaft's axis
      const metre = SIZE / 2 / (9 * Math.tan((25 * Math.PI) / 180));
      const radius = SHAFT.foot - ((SHAFT.foot - DOME.oculus) * 1.6) / ROTUNDA.height;
      const at = (share: number) => lightAt(level, Math.round(radius * share * metre), 0);

      expect(at(0)).toBeGreaterThan(at(0.5));
      expect(at(0.5)).toBeGreaterThan(at(0.85));
      expect(at(0.85)).toBeGreaterThan(0);
      expect(at(1.3)).toBe(0);
      expect(at(-0.5)).toBeCloseTo(at(0.5), -1);
    });

    it("is thinner above the statue than beside it", () => {
      const level = lookingFrom(ROTUNDA.x - 9, 3.4, new Vector3(ROTUNDA.x, 3.4, 0));
      const metre = SIZE / 2 / (9 * Math.tan((25 * Math.PI) / 180));
      const [beside, above] = [
        lightAt(level, 0, Math.round(-2 * metre)),
        lightAt(level, 0, Math.round(2.4 * metre)),
      ];

      expect(above).toBeLessThan(beside * 0.7);
      expect(above).toBeGreaterThan(0);
    });

    it("shows no hard edge on the floor at its far rim", () => {
      const rim = new Vector3(ROTUNDA.x + SHAFT.foot, 0, 0);
      const down = lookingFrom(ROTUNDA.x - 4, 3, rim);
      const [inside, outside] = [lightAt(down, 0, -3), lightAt(down, 0, 3)];

      expect(inside).toBeGreaterThan(0);
      expect(Math.abs(outside - inside)).toBeLessThan(Math.max(inside * 0.35, 3));
    });

    it("renders the top light and the shaft without shader errors", () => {
      const failed = jasmine.createSpy("shader error");
      renderer.debug.onShaderError = failed;
      scene.add(...daylight.objects);

      renderer.render(
        scene,
        lookingFrom(ROTUNDA.x - 6, CAMERA_HEIGHT, new Vector3(ROTUNDA.x, 3, 0))
      );

      expect(failed).not.toHaveBeenCalled();
      expect(renderer.info.render.calls).toBe(3);
    });
  });
});
