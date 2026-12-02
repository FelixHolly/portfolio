import { AdditiveBlending, BufferGeometry, Mesh, MeshBasicMaterial, Object3D, PlaneGeometry, ShaderMaterial, Vector3 } from "three";
import { ContributionYear } from "../contributions/contribution-year";
import { createPalette } from "./building";
import { GLASS, UNGLAZED } from "./glazing";
import { DESK, DOOR, DOOR_XS, END_WALL_X, END_WINDOW, WALL_THICKNESS } from "./layout";
import { glassPlace, LeadedWindow, lightReach, WINDOW_LIGHT, WINDOW_PLAQUE, windowPlaque } from "./leaded-window";
import { APRON } from "./rooms";
import { LEADED, paneBox } from "./textures";

const WALL = END_WALL_X - WALL_THICKNESS / 2;
/** Three weeks: a quiet one, then the busiest day on its Wednesday, then a last week that ends on its Tuesday. */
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
const glassOf = (leaded: LeadedWindow) => named<Mesh<PlaneGeometry, MeshBasicMaterial>>(leaded, "leaded-glass");
const lightOf = (leaded: LeadedWindow) => named<Mesh<BufferGeometry, ShaderMaterial>>(leaded, "window-light");

/** The colour in the middle of a pane of the glass's picture, as red, green and blue. */
function painted(leaded: LeadedWindow, row: number, column: number): number[] {
  const canvas = glassOf(leaded).material.map?.image as HTMLCanvasElement;
  const [x, y, width, height] = paneBox(row, column);
  return Array.from(canvas.getContext("2d")!.getImageData(x + width / 2, y + height / 2, 1, 1).data.slice(0, 3));
}
const parts = (hex: string) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16));

function expectTint(actual: number[], hex: string, context: string): void {
  const most = 255 * LEADED.uneven + 2;
  parts(hex).forEach((part, channel) => expect(Math.abs(actual[channel] - part)).withContext(context).toBeLessThanOrEqual(most));
}

describe("LeadedWindow", () => {
  let leaded: LeadedWindow;

  beforeEach(() => {
    leaded = new LeadedWindow();
  });

  describe("before there is a year", () => {
    it("stands in the scene unseen, so the plain window is what shows", () => {
      leaded.update(true);

      expect(leaded.objects.length).toBe(2);
      expect(glassOf(leaded).visible).toBeFalse();
      expect(lightOf(leaded).visible).toBeFalse();
    });

    it("has its picture in hand from the start, so its shaders are made with everyone else's", () => {
      expect(glassOf(leaded).material.map).toBeTruthy();
      expect(lightOf(leaded).material.uniforms["map"].value).toBe(glassOf(leaded).material.map);
    });
  });

  describe("the glass", () => {
    it("stands inside the window's dark frame, in front of the plain panes and behind the wall's face", () => {
      const { x, halfWidth, foot, head } = glassPlace();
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

    it("faces the room, with the first week at the top and Sunday to the left of someone looking at it", () => {
      const glass = glassOf(leaded);
      glass.updateMatrixWorld(true);
      const { halfWidth, head } = glassPlace();
      const uv = glass.geometry.getAttribute("uv");
      const position = glass.geometry.getAttribute("position");
      // The picture's top left corner: the canvas's first row is the top of the texture
      const corner = Array.from({ length: uv.count }, (_, index) => index).find((index) => uv.getX(index) === 0 && uv.getY(index) === 1)!;
      const topLeft = new Vector3().fromBufferAttribute(position, corner).applyMatrix4(glass.matrixWorld);

      expect(glass.material.map?.flipY).withContext("the canvas's first row is the top of the picture").toBeTrue();
      expect(glass.getWorldDirection(new Vector3()).x).toBeCloseTo(-1, 6);
      expect(topLeft.y).toBeCloseTo(head, 6);
      // Looking along +x, towards the window, the left hand is at -z
      expect(topLeft.z).toBeCloseTo(-halfWidth, 6);
    });

    it("is painted with the year: a row a week, each day in the glass of its level", () => {
      leaded.glaze(YEAR);
      const canvas = glassOf(leaded).material.map?.image as HTMLCanvasElement;

      expect(canvas.width).toBe(7 * LEADED.across);
      expect(canvas.height).toBe(3 * LEADED.down);
      expectTint(painted(leaded, 0, 3), GLASS[0], "a quiet day");
      expectTint(painted(leaded, 1, 0), GLASS[1], "a day with one");
      expectTint(painted(leaded, 1, 3), GLASS[4], "the busiest day");
      expectTint(painted(leaded, 2, 6), UNGLAZED, "a day still to come");
    });

    it("shows once it is glazed, whatever the quality", () => {
      leaded.glaze(YEAR);
      leaded.update(false);

      expect(glassOf(leaded).visible).toBeTrue();
    });

    it("is glazed once: a second year, of another length, leaves the picture as it was", () => {
      leaded.glaze(YEAR);
      const picture = glassOf(leaded).material.map!;
      const version = picture.version;

      leaded.glaze({ ...YEAR, weeks: [...YEAR.weeks, [0, 0, 0, 0, 0, 0, 0]] });

      expect((picture.image as HTMLCanvasElement).height).toBe(3 * LEADED.down);
      expect(picture.version).toBe(version);
    });

    it("is drawn as painted, not through the lens that the lit walls are", () => {
      expect(glassOf(leaded).material.toneMapped).toBeFalse();
    });
  });

  describe("the light on the floor", () => {
    it("goes with the quality: it lies there only while costly effects are allowed", () => {
      leaded.glaze(YEAR);

      leaded.update(true);
      expect(lightOf(leaded).visible).toBeTrue();
      leaded.update(false);
      expect(lightOf(leaded).visible).toBeFalse();
      leaded.update(true);
      expect(lightOf(leaded).visible).toBeTrue();
    });

    it("never lies there for a window in plain glass", () => {
      leaded.update(true);

      expect(lightOf(leaded).visible).toBeFalse();
    });

    it("falls as daylight through the glass would: the window's foot nearest the wall, its head furthest", () => {
      const { x, foot, head } = glassPlace();
      const { near: nearEnd, far } = lightReach();

      expect(nearEnd).toBeLessThan(WALL);
      expect(far).toBeLessThan(nearEnd);
      expect((x - nearEnd) / foot).toBeCloseTo(1 / Math.tan(WINDOW_LIGHT.sun), 6);
      expect((x - far) / head).toBeCloseTo((x - nearEnd) / foot, 6);
      expect(nearEnd - far).withContext("longer than the glass is tall").toBeGreaterThan(head - foot);
    });

    it("lies flat on the floor, facing up, and carries the glass's picture the way the light throws it", () => {
      const light = lightOf(leaded);
      const { halfWidth } = glassPlace();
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
        expect(at.x).withContext("the head of the window falls furthest").toBeCloseTo(v === 1 ? far : nearEnd, 4);
        expect(at.z).withContext("each day keeps its side").toBeCloseTo(u === 0 ? -halfWidth : halfWidth, 4);
      }
      expect(light.geometry.getAttribute("normal").getY(0)).toBeCloseTo(1, 6);
    });

    it("stays inside the room, on the walk's own axis and clear of the writing desk", () => {
      const { halfWidth } = glassPlace();
      const { far } = lightReach();

      expect(far).toBeGreaterThan(DOOR_XS[3] + WALL_THICKNESS / 2 + 1);
      expect(halfWidth).toBeLessThan(Math.abs(DESK.z) - 1.5);
    });

    it("is painted light: it only adds, writes no depth and thins out with the fog", () => {
      const { material } = lightOf(leaded);

      expect(material.blending).toBe(AdditiveBlending);
      expect(material.transparent).toBeTrue();
      expect(material.depthWrite).toBeFalse();
      expect(material.fog).toBeTrue();
      expect(material.fragmentShader).toContain("fogFar");
      expect(WINDOW_LIGHT.strength).toBeLessThan(0.4);
    });

    it("is laid over the painted light from above and under the furniture's shadows", () => {
      expect(lightOf(leaded).renderOrder).toBeGreaterThan(-0.5);
      expect(lightOf(leaded).renderOrder).toBeLessThan(0);
      expect(WINDOW_LIGHT.off).toBeGreaterThan(0.005);
    });
  });
});

describe("windowPlaque", () => {
  it("is lettered with the year's own total", () => {
    const palette = createPalette();
    const written = spyOn(CanvasRenderingContext2D.prototype, "fillText").and.callThrough();

    windowPlaque(2892, palette);
    const lines = written.calls.allArgs().map(([text]) => text);

    expect(lines).toEqual(["MY LAST YEAR ON GITHUB", "2,892 contributions", "One pane for each day"]);
  });

  it("hangs on the apron under the sill, inside its panel, and faces the room", () => {
    const plaque = windowPlaque(12, createPalette());
    plaque.updateMatrixWorld(true);
    const bar = 0.028;

    expect(plaque.position.x).toBeLessThan(WALL);
    expect(plaque.position.x).toBeGreaterThan(WALL - 0.05);
    expect(plaque.position.z).toBe(0);
    expect(plaque.position.y - WINDOW_PLAQUE.height / 2 - bar).toBeGreaterThan(APRON.foot);
    expect(plaque.position.y + WINDOW_PLAQUE.height / 2 + bar).toBeLessThan(APRON.head - APRON.margin);
    expect(WINDOW_PLAQUE.width / 2 + bar).toBeLessThan(END_WINDOW.width / 2 - APRON.margin);
    expect(plaque.getWorldDirection(new Vector3()).x).toBeCloseTo(-1, 6);
  });

  it("is dimmer than a board under a lamp: it stands in the window's shade, and the room's title is set over it", () => {
    const face = windowPlaque(12, createPalette()).children[0] as Mesh<PlaneGeometry, MeshBasicMaterial>;

    expect(face.material.map).toBeTruthy();
    expect(face.material.color.r).toBeCloseTo(WINDOW_PLAQUE.shade, 6);
    expect(WINDOW_PLAQUE.shade).toBeLessThan(0.6);
    expect(WINDOW_PLAQUE.shade).toBeGreaterThan(0.3);
  });
});
