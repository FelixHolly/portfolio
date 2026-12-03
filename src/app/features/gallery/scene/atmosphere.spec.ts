import { AdditiveBlending, Box3, Mesh, PlaneGeometry, ShaderMaterial, Vector3 } from "three";
import { glowMaterial, PointedLight, RotundaAtmosphere } from "./atmosphere";
import { DOOR_XS, HANG_Z, ROTUNDA } from "./layout";
import { PieceTarget } from "./picking";

describe("glowMaterial", () => {
  it("blends additively without depth writes", () => {
    const material = glowMaterial("pool", 0.5);

    expect(material.blending).toBe(AdditiveBlending);
    expect(material.transparent).toBeTrue();
    expect(material.depthWrite).toBeFalse();
    expect(material.uniforms["strength"].value).toBe(0.5);
  });

  it("defaults to zero strength", () => {
    expect(glowMaterial("pool").uniforms["strength"].value).toBe(0);
  });

  it("computes the falloff in the shader without a texture uniform", () => {
    const material = glowMaterial("pool");

    expect(Object.keys(material.uniforms).sort()).toEqual(["rising", "strength", "tint"]);
    expect(material.fragmentShader).toContain("colorspace_fragment");
  });

  it("sets the rising uniform from the shape", () => {
    expect(glowMaterial("pool").uniforms["rising"].value).toBe(0);
    expect(glowMaterial("rising").uniforms["rising"].value).toBe(1);
  });

  it("gives each material its own strength uniform", () => {
    const first = glowMaterial("pool", 0.2);
    const second = glowMaterial("pool", 0.9);

    first.uniforms["strength"].value = 0;

    expect(second.uniforms["strength"].value).toBe(0.9);
  });
});

describe("RotundaAtmosphere", () => {
  type Glow = Mesh<PlaneGeometry, ShaderMaterial>;
  let atmosphere: RotundaAtmosphere;

  const strengths = () =>
    atmosphere.objects.map(
      (object) => (object as Glow).material.uniforms["strength"].value as number
    );

  beforeEach(() => {
    atmosphere = new RotundaAtmosphere();
  });

  it("creates a halo, a doorway glow and a floor spill, all at zero strength", () => {
    expect(atmosphere.objects.length).toBe(3);
    expect(strengths()).toEqual([0, 0, 0]);
  });

  it("lights all three glows at the entrance at full statue light", () => {
    atmosphere.update(0, 1);

    for (const strength of strengths()) expect(strength).toBeGreaterThan(0.1);
  });

  it("scales only the halo with the statue's light level", () => {
    atmosphere.update(0, 0.3);
    const [dimHalo, dimDoor, dimSpill] = strengths();
    atmosphere.update(0, 1);
    const [halo, door, spill] = strengths();

    expect(dimHalo).toBeCloseTo(halo * 0.3, 6);
    expect(dimDoor).toBe(door);
    expect(dimSpill).toBe(spill);
  });

  it("fades the halo out before the camera reaches it", () => {
    atmosphere.update(0.2, 1);
    expect(strengths()[0]).toBeGreaterThan(0);

    atmosphere.update(0.45, 1);
    expect(strengths()[0]).toBe(0);
    expect(strengths()[1]).toBeGreaterThan(0);
  });

  it("is fully dark from Room I onwards", () => {
    for (const progress of [0.6, 1, 3.5, 7]) {
      atmosphere.update(progress, 1);
      expect(strengths()).withContext(`progress ${progress}`).toEqual([0, 0, 0]);
    }
  });

  it("places the halo behind the statue, inside the curved wall", () => {
    const halo = atmosphere.objects[0] as Glow;
    const halfWidth = halo.geometry.parameters.width / 2;

    expect(halo.position.z).toBe(0);
    expect(halo.position.x).toBeGreaterThan(ROTUNDA.x + 2);
    expect(Math.hypot(halo.position.x - ROTUNDA.x, halfWidth)).toBeLessThan(ROTUNDA.radius);
  });

  it("places the doorway glow in the first door", () => {
    expect(atmosphere.objects[1].position.x).toBe(DOOR_XS[0]);
  });
});

describe("PointedLight", () => {
  type Glow = Mesh<PlaneGeometry, ShaderMaterial>;
  const wallPiece = (stop: number, x: number): PieceTarget => ({
    stop,
    box: new Box3(new Vector3(x - 0.5, 1, HANG_Z), new Vector3(x + 0.5, 2, HANG_Z + 0.1)),
  });
  const statue: PieceTarget = {
    stop: 0,
    isRound: true,
    box: new Box3(new Vector3(-3.5, 1, -1), new Vector3(-1.5, 3.7, 1)),
  };
  let light: PointedLight;
  const pool = (index: number) => light.objects[index] as Glow;
  const strength = (index: number) => pool(index).material.uniforms["strength"].value as number;

  beforeEach(() => {
    light = new PointedLight([statue, wallPiece(4, 24), wallPiece(4, 27), wallPiece(5, 35)]);
  });

  it("creates one additive glow per stop, merging targets that share a stop", () => {
    expect(light.objects.length).toBe(3);
    for (const object of light.objects)
      expect((object as Glow).material.blending).toBe(AdditiveBlending);
  });

  it("keeps every glow hidden until a piece is pointed at", () => {
    expect(light.objects.every((object) => !object.visible)).toBeTrue();
    expect(light.update(0.016)).toBeFalse();
    expect(light.objects.every((object) => !object.visible)).toBeTrue();
  });

  it("places a wall piece's glow in front of it, slightly larger than the stop's bounds", () => {
    const { width, height } = pool(1).geometry.parameters;

    expect(pool(1).position.x).toBeCloseTo(25.5, 6);
    expect(pool(1).position.y).toBeCloseTo(1.5, 6);
    expect(pool(1).position.z).toBeGreaterThan(HANG_Z + 0.1);
    expect(pool(1).position.z).toBeLessThan(HANG_Z + 0.2);
    expect(width).toBeGreaterThan(4);
    expect(width).toBeLessThan(4 * 1.6);
    expect(height).toBeGreaterThan(1);
  });

  it("places the statue's glow on its -x side, facing the approaching camera", () => {
    expect(pool(0).position.x).toBeLessThan(-3.5);
    expect(pool(0).position.z).toBe(0);
    expect(Math.abs(pool(0).rotation.y)).toBeCloseTo(Math.PI / 2, 6);
  });

  it("fades in only the pointed glow, to at most 0.2, in about 150 ms", () => {
    light.point(4);

    expect(light.update(0.075)).toBeTrue();
    expect(pool(1).visible).toBeTrue();
    const halfway = strength(1);
    expect(light.update(0.075)).toBeFalse();

    expect(halfway).toBeGreaterThan(0);
    expect(strength(1)).toBeGreaterThan(halfway);
    expect(strength(1)).toBeLessThanOrEqual(0.2);
    expect(pool(0).visible).toBeFalse();
    expect(pool(2).visible).toBeFalse();
  });

  it("fades the glow out and hides it when the pointer leaves", () => {
    light.point(4);
    light.update(0.2);
    light.point(null);

    expect(light.update(0.075)).toBeTrue();
    expect(pool(1).visible).toBeTrue();
    expect(light.update(0.1)).toBeFalse();
    expect(pool(1).visible).toBeFalse();
    expect(strength(1)).toBe(0);
  });

  it("ignores a stop without a glow", () => {
    light.point(9);

    expect(() => light.update(0.2)).not.toThrow();
    expect(light.objects.every((object) => !object.visible)).toBeTrue();
  });
});

describe("PointedLight for an end-on piece", () => {
  type Glow = Mesh<PlaneGeometry, ShaderMaterial>;
  const stand: PieceTarget = {
    stop: 9,
    isViewedEndOn: true,
    box: new Box3(new Vector3(56.3, 0, 1.6), new Vector3(56.8, 1.2, 2.2)),
  };
  const desk: PieceTarget = {
    stop: 8,
    box: new Box3(new Vector3(59.4, 0, -3.65), new Vector3(61, 1.25, -2.75)),
  };
  let light: PointedLight;
  const pool = (index: number) => light.objects[index] as Glow;
  const facing = (index: number) => new Vector3(0, 0, 1).applyEuler(pool(index).rotation);

  beforeEach(() => {
    light = new PointedLight([desk, stand]);
  });

  it("places the glow just in front of the piece on its +x side", () => {
    expect(pool(1).position.x).toBeGreaterThan(56.8);
    expect(pool(1).position.x).toBeLessThan(56.9);
    expect(pool(1).position.y).toBeCloseTo(0.6, 6);
    expect(pool(1).position.z).toBeCloseTo(1.9, 6);
  });

  it("faces the glow along x, while a wall piece's glow faces along z", () => {
    expect(Math.abs(facing(1).x)).toBeCloseTo(1, 6);
    expect(Math.abs(facing(1).z)).toBeCloseTo(0, 6);
    expect(Math.abs(facing(0).z)).toBeCloseTo(1, 6);
  });

  it("sizes the glow from the piece's z extent and height", () => {
    const { width, height } = pool(1).geometry.parameters;

    expect(width).toBeCloseTo(0.6 * 1.5, 6);
    expect(height).toBeCloseTo(1.2 * 1.5, 6);
  });

  it("keeps the wall-piece placement for other targets", () => {
    expect(pool(0).position.x).toBeCloseTo(60.2, 6);
    expect(pool(0).position.z).toBeGreaterThan(-2.75);
    expect(pool(0).geometry.parameters.width).toBeCloseTo(1.6 * 1.5, 6);
  });

  it("fades in and out like any other glow and stays hidden while dark", () => {
    expect(pool(1).visible).toBeFalse();

    light.point(9);
    expect(light.update(0.05)).toBeTrue();
    expect(pool(1).visible).toBeTrue();
    expect(light.update(1)).toBeFalse();
    const full = pool(1).material.uniforms["strength"].value as number;
    expect(full).toBeGreaterThan(0);

    light.point(null);
    light.update(1);
    expect(pool(1).visible).toBeFalse();
    expect(pool(0).visible).toBeFalse();
  });
});
