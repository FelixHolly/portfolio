import { Mesh, Vector3 } from "three";
import { buildArchitecture, createPalette } from "./building";
import { CASING_TOP } from "./fabric";
import { StoneFloor } from "./floor";
import {
  BENCH,
  DOOR,
  DOOR_CASING,
  DOOR_XS,
  END_WALL_X,
  HALF_DEPTH,
  HALL_FACES,
  LECTERN,
  PEDESTAL_RADIUS,
  ROTUNDA,
  WALL_HEIGHT,
  WALL_THICKNESS,
} from "./layout";
import { buildShading, CORNER_SHADE, GroundShadow, groundShadows } from "./shading";

/** The hall's gilt floor inlay: inner radius, and height above the floor. */
const INLAY = { inner: 3.3, y: 0.004 } as const;

interface Painted {
  at: Vector3;
  /** Shade strength at the vertex; `out` is 0 on the dark edge and 1 on the faded edge. */
  strength: number;
  out: number;
}

function painted(): Painted[] {
  const { geometry } = buildShading();
  const position = geometry.getAttribute("position");
  const shade = geometry.getAttribute("shade");
  // Rounded to absorb float32 error, so values compare equal to the layout's
  const round = (value: number) => Math.round(value * 1e5) / 1e5;
  return Array.from({ length: position.count }, (_, index) => ({
    at: new Vector3(
      round(position.getX(index)),
      round(position.getY(index)),
      round(position.getZ(index))
    ),
    strength: round(shade.getX(index)),
    out: shade.getY(index),
  }));
}

/** True for floor shade; wall shade starts at y = 0 instead. */
const onFloor = (corner: Painted) => corner.at.y > 0 && corner.at.y < 0.01;
const inHall = (corner: Painted) => corner.at.x < DOOR_XS[0] - WALL_THICKNESS / 2 + 0.01;
const fromMiddle = (corner: Painted, shadow: GroundShadow) =>
  Math.hypot(corner.at.x - shadow.x, corner.at.z - shadow.z);

describe("groundShadows", () => {
  const [pedestal, lectern, bench] = groundShadows();

  it("places shadows under the pedestal, the lectern and the bench", () => {
    expect([pedestal.x, pedestal.z]).toEqual([ROTUNDA.x, 0]);
    expect([lectern.x, lectern.z]).toEqual([LECTERN.x, LECTERN.z]);
    expect([bench.x, bench.z]).toEqual([BENCH.x, BENCH.z]);
  });

  it("starts the pedestal shadow at its lowest step and ends it inside the inlay", () => {
    const foot = pedestal.foot as { radius: number };

    expect(foot.radius).toBeCloseTo(PEDESTAL_RADIUS + 0.2, 6);
    expect(foot.radius + pedestal.spread).toBeGreaterThan(foot.radius + 1);
    expect(foot.radius + pedestal.spread).toBeLessThan(INLAY.inner);
  });

  it("keeps the lectern shadow close around its foot", () => {
    const foot = lectern.foot as { radius: number };

    expect(foot.radius).toBeGreaterThan(0.2);
    expect(foot.radius + lectern.spread).toBeLessThan(0.75);
  });

  it("gives the bench a rectangular footprint", () => {
    expect(bench.foot).toEqual({ halfWidth: 1.2, halfDepth: 0.3 });
  });

  it("keeps every strength between 0.3 and 0.7", () => {
    for (const shadow of groundShadows()) {
      expect(shadow.strength).toBeGreaterThan(0.3);
      expect(shadow.strength).toBeLessThan(0.7);
    }
  });
});

describe("buildShading", () => {
  it("returns a single mesh with no children", () => {
    const shading = buildShading();

    expect(shading).toBeInstanceOf(Mesh);
    expect(shading.children.length).toBe(0);
    expect(shading.geometry.getAttribute("position").count % 3).toBe(0);
  });

  it("blends without depth writes and renders before the painted light", () => {
    const { material, renderOrder } = buildShading();

    expect(material.transparent).toBeTrue();
    expect(material.depthWrite).toBeFalse();
    expect(renderOrder).toBeLessThan(0);
    expect(material.fragmentShader).toContain("vec4(0.0, 0.0, 0.0, dark)");
  });

  it("fades out with the scene fog", () => {
    const { material } = buildShading();

    expect(material.fog).toBeTrue();
    expect(material.uniforms["fogNear"]).toBeDefined();
    expect(material.fragmentShader).toContain("1.0 - smoothstep(fogNear, fogFar, vFogDepth)");
  });

  it("computes the falloff per pixel without a texture", () => {
    const { material } = buildShading();

    expect(Object.keys(material.uniforms).some((name) => /map|texture/i.test(name))).toBeFalse();
    expect(material.fragmentShader).toContain("near * near");
  });

  it("never exceeds the strongest configured strength and marks each vertex as edge 0 or 1", () => {
    const darkest = Math.max(
      ...groundShadows().map((shadow) => shadow.strength),
      ...Object.values(CORNER_SHADE).map((corner) => corner.strength)
    );

    for (const corner of painted()) {
      expect(corner.strength).toBeGreaterThanOrEqual(0);
      expect(corner.strength).toBeLessThanOrEqual(darkest);
      expect([0, 1]).toContain(corner.out);
    }
  });

  it("stays inside the building", () => {
    for (const { at } of painted()) {
      expect(at.x).toBeGreaterThanOrEqual(ROTUNDA.x - ROTUNDA.radius - 1e-6);
      expect(at.x).toBeLessThanOrEqual(END_WALL_X);
      expect(Math.abs(at.z)).toBeLessThanOrEqual(ROTUNDA.radius + 1e-6);
      expect(at.y).toBeGreaterThanOrEqual(0);
      expect(at.y).toBeLessThanOrEqual(WALL_HEIGHT);
    }
  });

  it("lies above both floor meshes and below the gilt inlay", () => {
    const heights = new Set(
      painted()
        .filter(onFloor)
        .map((corner) => corner.at.y)
    );

    for (const height of heights) {
      expect(height).toBeGreaterThan(0.001);
      expect(height).toBeLessThan(INLAY.y);
    }
    expect(heights.size).toBeGreaterThan(1);
  });

  describe("ground shadows", () => {
    it("is full strength at a round footprint and zero at the end of its spread", () => {
      for (const shadow of groundShadows()) {
        const reach = "radius" in shadow.foot ? shadow.foot.radius + shadow.spread : undefined;
        if (reach === undefined) continue;
        const ring = painted().filter(
          (corner) =>
            onFloor(corner) &&
            corner.strength === shadow.strength &&
            fromMiddle(corner, shadow) < reach + 1e-6
        );

        expect(ring.length).toBeGreaterThan(0);
        for (const corner of ring) {
          const far = fromMiddle(corner, shadow);
          expect(far).toBeCloseTo(corner.out === 0 ? reach - shadow.spread : reach, 4);
        }
      }
    });

    it("covers the bench footprint and rounds its corners", () => {
      const bench = groundShadows()[2];
      const foot = bench.foot as { halfWidth: number; halfDepth: number };
      const near = painted().filter(
        (corner) =>
          onFloor(corner) &&
          Math.abs(corner.at.x - bench.x) <= foot.halfWidth + bench.spread + 1e-6 &&
          Math.abs(corner.at.z - bench.z) <= foot.halfDepth + bench.spread + 1e-6
      );
      const gone = near.filter((corner) => corner.out === 1 && corner.strength === bench.strength);
      const beyondFoot = (corner: Painted) =>
        Math.hypot(
          Math.max(Math.abs(corner.at.x - bench.x) - foot.halfWidth, 0),
          Math.max(Math.abs(corner.at.z - bench.z) - foot.halfDepth, 0)
        );

      expect(gone.length).toBeGreaterThan(8);
      for (const corner of gone) expect(beyondFoot(corner)).toBeCloseTo(bench.spread, 4);
      const inside = near.filter(
        (corner) => corner.out === 0 && corner.strength === bench.strength
      );
      expect(Math.max(...inside.map((corner) => Math.abs(corner.at.x - bench.x)))).toBeCloseTo(
        foot.halfWidth,
        4
      );
      expect(Math.max(...inside.map((corner) => Math.abs(corner.at.z - bench.z)))).toBeCloseTo(
        foot.halfDepth,
        4
      );
    });
  });

  describe("hall corner shade", () => {
    const ring = () =>
      painted().filter(
        (corner) =>
          inHall(corner) &&
          Math.hypot(corner.at.x - ROTUNDA.x, corner.at.z) >
            ROTUNDA.radius - CORNER_SHADE.floor.reach - 1e-6
      );

    it("runs around the foot of the wall, on the floor and up the wall", () => {
      const corners = ring();

      expect(corners.some((corner) => onFloor(corner) && corner.out === 1)).toBeTrue();
      expect(Math.max(...corners.map((corner) => corner.at.y))).toBeCloseTo(
        CORNER_SHADE.foot.reach,
        6
      );
    });

    it("sits just in front of the wall and follows its facets", () => {
      const onWall = ring().filter((corner) => corner.at.y > 0.01);
      const angles = new Set(
        onWall.map((corner) => Math.atan2(corner.at.z, corner.at.x - ROTUNDA.x).toFixed(3))
      );

      for (const corner of onWall) {
        const far = Math.hypot(corner.at.x - ROTUNDA.x, corner.at.z);
        expect(far).toBeLessThan(ROTUNDA.radius);
        expect(far).toBeGreaterThan(ROTUNDA.radius - 0.01);
      }
      expect(angles.size).toBe(HALL_FACES + 1);
    });

    it("has zero strength at the door to Room I", () => {
      const inDoorway = ring().filter(
        (corner) => corner.at.x > ROTUNDA.x && Math.abs(corner.at.z) <= DOOR.width / 2 + 1e-6
      );

      for (const corner of inDoorway) expect(corner.strength).toBe(0);
    });
  });

  describe("room corner shade", () => {
    const rooms = () => painted().filter((corner) => !inHall(corner));

    it("shades both long walls at the floor and the ceiling, end to end", () => {
      for (const side of [-1, 1]) {
        const along = rooms().filter(
          (corner) => Math.abs(corner.at.z - side * HALF_DEPTH) < 0.01 && corner.out === 0
        );

        expect(along.some(onFloor)).toBeTrue();
        expect(along.some((corner) => corner.at.y === WALL_HEIGHT)).toBeTrue();
        expect(Math.min(...along.map((corner) => corner.at.x))).toBeCloseTo(
          DOOR_XS[0] + WALL_THICKNESS / 2,
          4
        );
        expect(Math.max(...along.map((corner) => corner.at.x))).toBeCloseTo(
          END_WALL_X - WALL_THICKNESS / 2,
          4
        );
      }
    });

    it("ends the ceiling shade above the door casings", () => {
      expect(WALL_HEIGHT - CORNER_SHADE.head.reach).toBeGreaterThan(CASING_TOP);
    });

    it("puts no shade inside a doorway", () => {
      const inDoorway = rooms().filter(
        (corner) =>
          corner.at.y > 0.01 &&
          corner.at.y < DOOR.height &&
          Math.abs(corner.at.z) < DOOR.width / 2 &&
          DOOR_XS.some((x) => Math.abs(corner.at.x - x) < WALL_THICKNESS)
      );

      expect(inDoorway).toEqual([]);
    });

    it("fades the floor shade to zero at the door casings and keeps thresholds clear", () => {
      const onThreshold = rooms().filter(
        (corner) =>
          onFloor(corner) &&
          Math.abs(corner.at.z) < DOOR.width / 2 &&
          DOOR_XS.some(
            (x) => Math.abs(corner.at.x - x) < WALL_THICKNESS / 2 + CORNER_SHADE.floor.reach + 1e-6
          )
      );
      const atJamb = rooms().filter(
        (corner) =>
          onFloor(corner) &&
          Math.abs(Math.abs(corner.at.z) - (DOOR.width / 2 + DOOR_CASING.width)) < 1e-4 &&
          Math.abs(corner.at.x - DOOR_XS[1]) < 2
      );

      expect(onThreshold).toEqual([]);
      expect(atJamb.length).toBeGreaterThan(0);
      for (const corner of atJamb) expect(corner.strength).toBe(0);
    });

    it("shades the end wall across its whole width", () => {
      const face = END_WALL_X - WALL_THICKNESS / 2;
      const end = rooms().filter(
        (corner) =>
          Math.abs(corner.at.x - face) < 0.01 && corner.out === 0 && corner.at.y === WALL_HEIGHT
      );

      expect(Math.min(...end.map((corner) => corner.at.z))).toBe(-HALF_DEPTH);
      expect(Math.max(...end.map((corner) => corner.at.z))).toBe(HALF_DEPTH);
    });
  });
});

describe("buildArchitecture floor", () => {
  it("uses the stone floor material for the hall and the rooms and adds the shading once", () => {
    const palette = createPalette();
    const building = buildArchitecture(palette);
    const floors: Mesh[] = [];
    let shadings = 0;
    building.traverse((object) => {
      const mesh = object as Mesh;
      if (mesh.isMesh && mesh.material === palette.floor) floors.push(mesh);
      if (object.name === "shading") shadings += 1;
    });

    expect(palette.floor).toBeInstanceOf(StoneFloor);
    expect(floors.length).toBe(2);
    expect(shadings).toBe(1);
  });
});
