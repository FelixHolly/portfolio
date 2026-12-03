import { AdditiveBlending, Vector3 } from "three";
import {
  MOTE_FADE_OUT_S,
  MOTE_IDLE_AFTER_S,
  MOTES,
  Motes,
  PaintedLight,
  SHAFT,
  stepMoteOpacity,
} from "./hero-atmosphere";

const FRAME_S = 0.1;

describe("stepMoteOpacity", () => {
  /** Steps the opacity frame by frame for `seconds`, from `idleSeconds` after the last input. */
  function opacityAfter(opacity: number, idleSeconds: number, seconds: number): number {
    for (let elapsed = 0; elapsed < seconds - 1e-9; elapsed += FRAME_S) {
      idleSeconds += FRAME_S;
      opacity = stepMoteOpacity(opacity, idleSeconds, FRAME_S);
    }
    return opacity;
  }

  it("fades in over 1.5 seconds", () => {
    expect(opacityAfter(0, 0, 0.7)).toBeCloseTo(0.47, 1);
    expect(opacityAfter(0, 0, 1.6)).toBe(1);
  });

  it("stays fully visible for a minute without input", () => {
    expect(MOTE_IDLE_AFTER_S).toBe(60);
    expect(opacityAfter(1, 0, 59.8)).toBe(1);
  });

  it("then fades out over about four seconds and stays at 0", () => {
    expect(opacityAfter(1, 60, 2)).toBeCloseTo(0.5, 1);
    expect(opacityAfter(1, 60, 4.2)).toBe(0);
    expect(opacityAfter(0, 80, 5)).toBe(0);
  });
});

describe("Motes", () => {
  let motes: Motes;

  const uniform = (name: string) => motes.points.material.uniforms[name].value as number;
  /** Updates frame by frame for `seconds`; returns whether the last update wanted more frames. */
  function run(seconds: number, level = 1): boolean {
    let needsFrames = false;
    for (let elapsed = 0; elapsed < seconds - 1e-9; elapsed += FRAME_S) {
      needsFrames = motes.update(FRAME_S, level);
    }
    return needsFrames;
  }

  beforeEach(() => (motes = new Motes()));

  it("uses additive blending without depth writes, one point per mote", () => {
    const { material } = motes.points;

    expect(material.blending).toBe(AdditiveBlending);
    expect(material.depthWrite).toBeFalse();
    expect(motes.points.geometry.getAttribute("mote").count).toBe(MOTES.count);
  });

  it("is hidden before the first update, then fades in", () => {
    expect(motes.points.visible).toBeFalse();

    expect(run(0.3)).toBeTrue();
    expect(motes.points.visible).toBeTrue();
    expect(uniform("level")).toBeCloseTo(0.2, 6);

    run(1.5);
    expect(uniform("level")).toBe(1);
  });

  it("scales its brightness with the statue's light level", () => {
    run(2);

    motes.update(FRAME_S, 0.4);

    expect(uniform("level")).toBeCloseTo(0.4, 6);
  });

  it("hides at light level 0 but keeps requesting frames", () => {
    run(2);

    expect(motes.update(FRAME_S, 0)).toBeTrue();
    expect(motes.points.visible).toBeFalse();
  });

  it("fades out after a minute without input and stops requesting frames", () => {
    expect(run(MOTE_IDLE_AFTER_S - 1)).toBeTrue();

    expect(run(MOTE_FADE_OUT_S + 2)).toBeFalse();
    expect(motes.points.visible).toBeFalse();
    expect(uniform("level")).toBe(0);
  });

  it("stays visible while input continues and fades back in on new input", () => {
    for (let minute = 0; minute < 3; minute++) {
      run(50);
      motes.resetIdleTime();
    }
    expect(run(1)).toBeTrue();
    expect(uniform("level")).toBe(1);

    run(MOTE_IDLE_AFTER_S + MOTE_FADE_OUT_S + 1);
    expect(motes.points.visible).toBeFalse();

    motes.resetIdleTime();
    expect(run(0.2)).toBeTrue();
    expect(motes.points.visible).toBeTrue();
  });

  it("falls through a column from above the statue's head to above the plinth", () => {
    const top = motes.points.material.uniforms["top"].value as Vector3;
    const fall = motes.points.material.uniforms["fall"].value as Vector3;

    expect(top.y).toBeGreaterThan(3.7);
    expect(top.y + fall.y).toBeGreaterThan(1);
    expect(fall.y).toBeLessThan(0);
  });

  it("converts the ceiling fraction to clip space", () => {
    expect(uniform("ceiling")).toBe(1);

    motes.setCeiling(0.25);
    expect(uniform("ceiling")).toBe(0.5);

    motes.setCeiling(0.5);
    expect(uniform("ceiling")).toBe(0);
  });
});

describe("PaintedLight", () => {
  it("creates an additive halo and shaft at zero strength", () => {
    const light = new PaintedLight();

    expect(light.objects.length).toBe(2);
    for (const { material } of light.objects) {
      expect(material.blending).toBe(AdditiveBlending);
      expect(material.depthWrite).toBeFalse();
      expect(material.uniforms["strength"].value).toBe(0);
    }
  });

  it("scales both strengths with the light level", () => {
    const light = new PaintedLight();
    const strengths = () =>
      light.objects.map(({ material }) => material.uniforms["strength"].value as number);

    light.setLevel(1);
    const [halo, shaft] = strengths();
    expect(halo).toBeGreaterThan(shaft);
    expect(shaft).toBe(SHAFT.strength);

    light.setLevel(0.5);
    expect(strengths()).toEqual([halo / 2, shaft / 2]);

    light.setLevel(0);
    expect(strengths()).toEqual([0, 0]);
  });

  it("places both behind the statue facing the camera, with the shaft from the upper left", () => {
    const [halo, shaft] = new PaintedLight().objects;
    const facing = (object: typeof halo) => new Vector3(0, 0, 1).applyQuaternion(object.quaternion);
    const along = new Vector3(0, 1, 0).applyQuaternion(shaft.quaternion);

    expect(halo.position.x).toBeGreaterThan(1);
    expect(shaft.position.x).toBeGreaterThan(1);
    expect(facing(halo).x).toBeCloseTo(-1, 6);
    expect(facing(shaft).x).toBeCloseTo(-1, 6);
    expect(along.y).toBeGreaterThan(0.5);
    expect(along.z).toBeLessThan(-0.5);
  });
});
