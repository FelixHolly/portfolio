import {
  AdditiveBlending,
  BufferGeometry,
  Mesh,
  MeshBasicMaterial,
  Object3D,
  PlaneGeometry,
  ShaderMaterial,
  Vector3,
} from "three";
import { ContributionYear } from "../contributions/contribution-year";
import { createPalette } from "./building";
import { PANE_COLORS, UNGLAZED } from "./glazing";
import { DESK, DOOR, DOOR_XS, END_WALL_X, END_WINDOW, WALL_THICKNESS } from "./layout";
import {
  glassBounds,
  LeadedWindow,
  lightReach,
  WINDOW_LIGHT,
  WINDOW_PLAQUE,
  windowPlaque,
} from "./leaded-window";
import { APRON } from "./rooms";
import { LEADED, paneBox } from "./textures";

const WALL = END_WALL_X - WALL_THICKNESS / 2;
/** Three weeks: an empty one, one with the busiest day on Wednesday, and a partial last week. */
const YEAR: ContributionYear = {
  from: "2026-01-04",
  to: "2026-01-20",
  total: 64,
  weeks: [
    [0, 0, 0, 0, 0, 0, 0],
    [1, 2, 4, 50, 0, 0, 6],
    [0, 0, 1, null, null, null, null],
  ],
};

function named<T extends Object3D>(leaded: LeadedWindow, name: string): T {
  return leaded.objects.find((object) => object.name === name) as T;
}
const glassOf = (leaded: LeadedWindow) =>
  named<Mesh<PlaneGeometry, MeshBasicMaterial>>(leaded, "leaded-glass");
const lightOf = (leaded: LeadedWindow) =>
  named<Mesh<BufferGeometry, ShaderMaterial>>(leaded, "window-light");

/** RGB at the center of a pane in the glass texture. */
function painted(leaded: LeadedWindow, row: number, column: number): number[] {
  const canvas = glassOf(leaded).material.map?.image as HTMLCanvasElement;
  const [x, y, width, height] = paneBox(row, column);
  return Array.from(
    canvas
      .getContext("2d")!
      .getImageData(x + width / 2, y + height / 2, 1, 1)
      .data.slice(0, 3)
  );
}
const parts = (hex: string) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16));

function expectTint(actual: number[], hex: string, context: string): void {
  const most = 255 * LEADED.uneven + 2;
  parts(hex).forEach((part, channel) =>
    expect(Math.abs(actual[channel] - part))
      .withContext(context)
      .toBeLessThanOrEqual(most)
  );
}

describe("LeadedWindow", () => {
  let leaded: LeadedWindow;

  beforeEach(() => {
    leaded = new LeadedWindow();
  });

  describe("before a year is set", () => {
    it("keeps the glass and the floor light hidden", () => {
      leaded.update(true);

      expect(leaded.objects.length).toBe(2);
      expect(glassOf(leaded).visible).toBeFalse();
      expect(lightOf(leaded).visible).toBeFalse();
    });

    it("shares one texture between the glass and the floor light from the start", () => {
      expect(glassOf(leaded).material.map).toBeTruthy();
      expect(lightOf(leaded).material.uniforms["map"].value).toBe(glassOf(leaded).material.map);
    });
  });

  describe("the glass", () => {
    it("sits inside the window frame, in front of the plain panes and behind the wall face", () => {
      const { x, halfWidth, foot, head } = glassBounds();
      const glass = glassOf(leaded);

      expect(x).toBeLessThan(WALL + END_WINDOW.recess - 0.008);
      expect(x).toBeGreaterThan(WALL + END_WINDOW.recess - 0.03);
      expect(halfWidth).toBeCloseTo(END_WINDOW.width / 2 - END_WINDOW.bar, 6);
      expect(foot).toBeCloseTo(END_WINDOW.sill + END_WINDOW.bar, 6);
      expect(head).toBeCloseTo(DOOR.height - END_WINDOW.bar, 6);
      expect(glass.position.toArray()).toEqual([x, (foot + head) / 2, 0]);
      expect(glass.geometry.parameters.width).toBeCloseTo(halfWidth * 2, 6);
      expect(glass.geometry.parameters.height).toBeCloseTo(head - foot, 6);
    });

    it("faces the room with the first week at the top and Sunday on the viewer's left", () => {
      const glass = glassOf(leaded);
      glass.updateMatrixWorld(true);
      const { halfWidth, head } = glassBounds();
      const uv = glass.geometry.getAttribute("uv");
      const position = glass.geometry.getAttribute("position");
      // Top-left corner of the texture: the canvas's first row is its top
      const corner = Array.from({ length: uv.count }, (_, index) => index).find(
        (index) => uv.getX(index) === 0 && uv.getY(index) === 1
      )!;
      const topLeft = new Vector3()
        .fromBufferAttribute(position, corner)
        .applyMatrix4(glass.matrixWorld);

      expect(glass.material.map?.flipY)
        .withContext("the canvas's first row is the top of the texture")
        .toBeTrue();
      expect(glass.getWorldDirection(new Vector3()).x).toBeCloseTo(-1, 6);
      expect(topLeft.y).toBeCloseTo(head, 6);
      // Looking along +x towards the window, left is -z
      expect(topLeft.z).toBeCloseTo(-halfWidth, 6);
    });

    it("paints one row per week with each day in the color of its level", () => {
      leaded.setYear(YEAR);
      const canvas = glassOf(leaded).material.map?.image as HTMLCanvasElement;

      expect(canvas.width).toBe(7 * LEADED.across);
      expect(canvas.height).toBe(3 * LEADED.down);
      expectTint(painted(leaded, 0, 3), PANE_COLORS[0], "a quiet day");
      expectTint(painted(leaded, 1, 0), PANE_COLORS[1], "a day with one contribution");
      expectTint(painted(leaded, 1, 3), PANE_COLORS[4], "the busiest day");
      expectTint(painted(leaded, 2, 6), UNGLAZED, "a day after the year");
    });

    it("shows the glass after glazing on any quality tier", () => {
      leaded.setYear(YEAR);
      leaded.update(false);

      expect(glassOf(leaded).visible).toBeTrue();
    });

    it("ignores a second setYear call", () => {
      leaded.setYear(YEAR);
      const picture = glassOf(leaded).material.map!;
      const version = picture.version;

      leaded.setYear({ ...YEAR, weeks: [...YEAR.weeks, [0, 0, 0, 0, 0, 0, 0]] });

      expect((picture.image as HTMLCanvasElement).height).toBe(3 * LEADED.down);
      expect(picture.version).toBe(version);
    });

    it("is not tone mapped", () => {
      expect(glassOf(leaded).material.toneMapped).toBeFalse();
    });
  });

  describe("the floor light", () => {
    it("is visible only while costly effects are allowed", () => {
      leaded.setYear(YEAR);

      leaded.update(true);
      expect(lightOf(leaded).visible).toBeTrue();
      leaded.update(false);
      expect(lightOf(leaded).visible).toBeFalse();
      leaded.update(true);
      expect(lightOf(leaded).visible).toBeTrue();
    });

    it("stays hidden before the window is glazed", () => {
      leaded.update(true);

      expect(lightOf(leaded).visible).toBeFalse();
    });

    it("projects the window's foot nearest the wall and its head furthest away", () => {
      const { x, foot, head } = glassBounds();
      const { near: nearEnd, far } = lightReach();

      expect(nearEnd).toBeLessThan(WALL);
      expect(far).toBeLessThan(nearEnd);
      expect((x - nearEnd) / foot).toBeCloseTo(1 / Math.tan(WINDOW_LIGHT.sun), 6);
      expect((x - far) / head).toBeCloseTo((x - nearEnd) / foot, 6);
      expect(nearEnd - far)
        .withContext("longer than the glass is tall")
        .toBeGreaterThan(head - foot);
    });

    it("lies flat on the floor facing up, with UVs that follow the projection", () => {
      const light = lightOf(leaded);
      const { halfWidth } = glassBounds();
      const { near: nearEnd, far } = lightReach();
      const position = light.geometry.getAttribute("position");
      const uv = light.geometry.getAttribute("uv");
      const corners = Array.from({ length: position.count }, (_, index) => ({
        at: new Vector3().fromBufferAttribute(position, index),
        u: uv.getX(index),
        v: uv.getY(index),
      }));
      light.geometry.computeVertexNormals();

      expect(corners.length).toBe(4);
      for (const { at, u, v } of corners) {
        expect(at.y).toBeCloseTo(WINDOW_LIGHT.off, 6);
        expect(at.x)
          .withContext("v = 1 maps to the far end")
          .toBeCloseTo(v === 1 ? far : nearEnd, 4);
        expect(at.z)
          .withContext("u = 0 maps to -z")
          .toBeCloseTo(u === 0 ? -halfWidth : halfWidth, 4);
      }
      expect(light.geometry.getAttribute("normal").getY(0)).toBeCloseTo(1, 6);
    });

    it("stays inside the last room, centered and clear of the writing desk", () => {
      const { halfWidth } = glassBounds();
      const { far } = lightReach();

      expect(far).toBeGreaterThan(DOOR_XS[3] + WALL_THICKNESS / 2 + 1);
      expect(halfWidth).toBeLessThan(Math.abs(DESK.z) - 1.5);
    });

    it("blends additively without depth writes and fades with the fog", () => {
      const { material } = lightOf(leaded);

      expect(material.blending).toBe(AdditiveBlending);
      expect(material.transparent).toBeTrue();
      expect(material.depthWrite).toBeFalse();
      expect(material.fog).toBeTrue();
      expect(material.fragmentShader).toContain("fogFar");
      expect(WINDOW_LIGHT.strength).toBeLessThan(0.4);
    });

    it("renders after the daylight wash and before the furniture's shadows", () => {
      expect(lightOf(leaded).renderOrder).toBeGreaterThan(-0.5);
      expect(lightOf(leaded).renderOrder).toBeLessThan(0);
      expect(WINDOW_LIGHT.off).toBeGreaterThan(0.005);
    });
  });
});

describe("windowPlaque", () => {
  it("letters the heading and the year's total", () => {
    const palette = createPalette();
    const written = spyOn(CanvasRenderingContext2D.prototype, "fillText").and.callThrough();

    windowPlaque(2892, palette);
    const lines = written.calls.allArgs().map(([text]) => text);

    expect(lines).toEqual([
      "MY LAST YEAR ON GITHUB",
      "2,892 contributions",
      "One pane for each day",
    ]);
  });

  it("hangs on the apron panel below the sill, facing the room", () => {
    const plaque = windowPlaque(12, createPalette());
    plaque.updateMatrixWorld(true);
    const bar = 0.028;

    expect(plaque.position.x).toBeLessThan(WALL);
    expect(plaque.position.x).toBeGreaterThan(WALL - 0.05);
    expect(plaque.position.z).toBe(0);
    expect(plaque.position.y - WINDOW_PLAQUE.height / 2 - bar).toBeGreaterThan(APRON.foot);
    expect(plaque.position.y + WINDOW_PLAQUE.height / 2 + bar).toBeLessThan(
      APRON.head - APRON.margin
    );
    expect(WINDOW_PLAQUE.width / 2 + bar).toBeLessThan(END_WINDOW.width / 2 - APRON.margin);
    expect(plaque.getWorldDirection(new Vector3()).x).toBeCloseTo(-1, 6);
  });

  it("uses a reduced brightness between 0.3 and 0.6", () => {
    const face = windowPlaque(12, createPalette()).children[0] as Mesh<
      PlaneGeometry,
      MeshBasicMaterial
    >;

    expect(face.material.map).toBeTruthy();
    expect(face.material.color.r).toBeCloseTo(WINDOW_PLAQUE.shade, 6);
    expect(WINDOW_PLAQUE.shade).toBeLessThan(0.6);
    expect(WINDOW_PLAQUE.shade).toBeGreaterThan(0.3);
  });
});
