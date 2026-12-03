import { Box3, Group, Mesh, MeshBasicMaterial, Object3D, ShaderMaterial, Vector3 } from "three";
import { createPalette, Palette } from "./building";
import {
  buildCatalogueStand,
  buildLectern,
  buildLetterbox,
  buildWritingDesk,
  CATALOGUE,
  DESK_TOP,
} from "./furniture";
import {
  DESK,
  DOOR,
  DOOR_XS,
  END_WALL_X,
  HALF_DEPTH,
  HANG_Z,
  LECTERN,
  LETTERBOX,
  STAND,
  WALL_THICKNESS,
} from "./layout";
import { pieceTargets } from "./picking";
import { EnvelopeFlight } from "./envelope-flight";

/** Half the envelope's width, thickness (seal included) and depth, as `exhibits.ts` builds it. */
const ENVELOPE = new Vector3(0.115, 0.007, 0.08);

function meshes(object: Object3D): Mesh[] {
  const found: Mesh[] = [];
  object.updateMatrixWorld(true);
  object.traverse((child) => {
    if ((child as Mesh).isMesh) found.push(child as Mesh);
  });
  return found;
}

function triangles(object: Object3D): number {
  return meshes(object).reduce((sum, mesh) => {
    const { index } = mesh.geometry;
    return sum + (index ? index.count : mesh.geometry.getAttribute("position").count) / 3;
  }, 0);
}

/** True for glow-shader planes (painted light and shadow), false for solid parts. */
const painted = (mesh: Mesh) => mesh.material instanceof ShaderMaterial;
function box(object: Object3D): Box3 {
  object.updateWorldMatrix(true, true);
  return new Box3().setFromObject(object, true);
}

function solidBounds(object: Object3D): Box3 {
  const bounds = new Box3();
  for (const mesh of meshes(object)) if (!painted(mesh)) bounds.union(box(mesh));
  return bounds;
}

/** Every vertex of a mesh, in world space. */
function vertices(mesh: Mesh): Vector3[] {
  const position = mesh.geometry.getAttribute("position");
  return Array.from({ length: position.count }, (_, index) =>
    new Vector3().fromBufferAttribute(position, index).applyMatrix4(mesh.matrixWorld)
  );
}

describe("furniture", () => {
  let palette: Palette;
  const reader = { x: LECTERN.x + 1.7, z: 0.2 };
  const writer = { x: DESK.x + 1.8, z: 0.4 };

  beforeEach(() => {
    palette = createPalette();
  });

  describe("lectern", () => {
    let piece: Group;

    beforeEach(() => {
      piece = buildLectern(palette, reader);
    });

    it("stands on the floor at its layout position, inside Room III and clear of the walls", () => {
      const bounds = solidBounds(piece);

      expect(piece.position.x).toBe(LECTERN.x);
      expect(piece.position.z).toBe(LECTERN.z);
      expect(bounds.min.y).toBeCloseTo(0, 3);
      expect(bounds.min.x).toBeGreaterThan(DOOR_XS[2] + WALL_THICKNESS / 2 + 1);
      expect(bounds.max.x).toBeLessThan(DOOR_XS[3] - WALL_THICKNESS / 2 - 1);
      expect(bounds.min.z).toBeGreaterThan(HANG_Z + 0.05);
    });

    it("is between 1.1 and 1.45 m tall", () => {
      const top = solidBounds(piece).max.y;

      expect(top).toBeGreaterThan(1.1);
      expect(top).toBeLessThan(1.45);
    });

    it("faces the camera position at its stop", () => {
      const facing = new Vector3(0, 0, 1).applyQuaternion(piece.quaternion);
      const wanted = new Vector3(reader.x - LECTERN.x, 0, reader.z - LECTERN.z).normalize();

      expect(facing.distanceTo(wanted)).toBeLessThan(1e-6);
    });

    it("holds an open book on a top that slopes down towards the reader", () => {
      const pages = meshes(piece).filter((mesh) => mesh.material === palette.page);
      const towards = new Vector3(reader.x - LECTERN.x, 0, reader.z - LECTERN.z).normalize();
      const points = pages.flatMap(vertices).sort((a, b) => a.dot(towards) - b.dot(towards));
      const height = (sample: Vector3[]) =>
        sample.reduce((sum, point) => sum + point.y, 0) / sample.length;
      const quarter = Math.floor(points.length / 4);

      expect(pages.length).toBe(2);
      expect(height(points.slice(-quarter))).toBeLessThan(height(points.slice(0, quarter)) - 0.08);
    });

    it("is made of walnut, with a lathe-turned column", () => {
      const parts = meshes(piece);

      expect(parts.filter((mesh) => mesh.material === palette.walnut).length).toBeGreaterThan(6);
      expect(parts.some((mesh) => mesh.material === palette.wood)).toBeFalse();
      expect(
        parts.some(
          (mesh) => mesh.geometry.type === "LatheGeometry" && mesh.material === palette.walnut
        )
      ).toBeTrue();
    });
  });

  describe("writing desk", () => {
    let piece: Group;
    const top = () => piece.getObjectByName("desk-top") as Mesh;

    beforeEach(() => {
      piece = buildWritingDesk(palette, writer);
    });

    it("stands on the floor at its layout position, inside Room IV and clear of the walls", () => {
      const bounds = solidBounds(piece);

      expect(piece.position.x).toBe(DESK.x);
      expect(piece.position.z).toBe(DESK.z);
      expect(bounds.min.y).toBeCloseTo(0, 3);
      expect(bounds.min.x).toBeGreaterThan(DOOR_XS[3] + WALL_THICKNESS / 2 + 1);
      expect(bounds.max.x).toBeLessThan(END_WALL_X - WALL_THICKNESS / 2 - 1);
      expect(bounds.min.z).toBeGreaterThan(HANG_Z + 0.05);
    });

    it("faces the camera position at its stop", () => {
      const facing = new Vector3(0, 0, 1).applyQuaternion(piece.quaternion);
      const wanted = new Vector3(writer.x - DESK.x, 0, writer.z - DESK.z).normalize();

      expect(facing.distanceTo(wanted)).toBeLessThan(1e-6);
    });

    it("has a level top at DESK_TOP with the size the envelope animation expects", () => {
      top().geometry.computeBoundingBox();
      const size = (top().geometry.boundingBox as Box3).getSize(new Vector3());

      expect(box(top()).max.y).toBeCloseTo(DESK_TOP, 4);
      expect(DESK_TOP).toBeCloseTo(0.795, 6);
      expect(size.x).toBeCloseTo(1.5, 3);
      expect(size.z).toBeCloseTo(0.78, 3);
      expect(top().rotation.x).toBe(0);
      expect(top().rotation.z).toBe(0);
    });

    it("rests the envelope on its top without intersecting or floating", () => {
      const flight = new EnvelopeFlight(palette, piece);
      const rest = piece.worldToLocal(flight.envelope.position.clone());
      const underside = flight.envelope.position.y - 0.003;

      expect(underside).toBeGreaterThanOrEqual(DESK_TOP);
      expect(underside).toBeLessThan(DESK_TOP + 0.004);
      expect(Math.abs(rest.x) + ENVELOPE.x).toBeLessThan(0.75);
      expect(Math.abs(rest.z) + ENVELOPE.z).toBeLessThan(0.39);
    });

    it("keeps the envelope's path clear of the lamp and the inkwell", () => {
      const standing = meshes(piece).filter(
        (mesh) => !painted(mesh) && box(mesh).max.y > DESK_TOP + 0.03
      );
      const flight = new EnvelopeFlight(palette, piece);
      flight.send(0, false);

      expect(standing.length).toBeGreaterThan(5);
      for (let now = 0; flight.update(now); now += 25) {
        const envelope = new Box3().setFromCenterAndSize(
          flight.envelope.position,
          ENVELOPE.clone().multiplyScalar(2)
        );
        for (const mesh of standing)
          expect(envelope.intersectsBox(box(mesh)))
            .withContext(`at ${now} ms`)
            .toBeFalse();
      }
    });

    it("stands on four tapered legs with gilt shoes", () => {
      const legs = meshes(piece).filter(
        (mesh) => mesh.material === palette.walnut && box(mesh).getSize(new Vector3()).y > 0.5
      );
      const feet = meshes(piece).filter(
        (mesh) => mesh.material === palette.gold && box(mesh).min.y < 0.001
      );

      expect(legs.length).toBe(4);
      expect(feet.length).toBe(4);
      for (const leg of legs) {
        const points = vertices(leg);
        const { min, max } = box(leg);
        const spread = (near: number) =>
          Math.max(
            ...points
              .filter((point) => Math.abs(point.y - near) < 0.01)
              .map((point) =>
                point.distanceTo(
                  new Vector3(
                    leg.getWorldPosition(new Vector3()).x,
                    point.y,
                    leg.getWorldPosition(new Vector3()).z
                  )
                )
              )
          );
        expect(spread(max.y)).toBeGreaterThan(spread(min.y) * 1.3);
      }
    });

    it("lights its lamp with unlit materials and glow planes instead of a light source", () => {
      const lit = meshes(piece).filter(
        (mesh) => mesh.material instanceof MeshBasicMaterial && !mesh.material.toneMapped
      );
      let lights = 0;
      piece.traverse((child) => {
        if ((child as Object3D & { isLight?: boolean }).isLight) lights += 1;
      });

      expect(lit.some((mesh) => (mesh.material as MeshBasicMaterial).map !== null)).toBeTrue();
      expect(lit.length).toBeGreaterThanOrEqual(3);
      expect(lights).toBe(0);
      expect(meshes(piece).filter(painted).length).toBe(2);
    });
  });

  describe("letterbox", () => {
    let piece: Group;
    const front = HANG_Z + LETTERBOX.depth;
    const slotY = LETTERBOX.y + LETTERBOX.slotRise;
    const slot = () =>
      meshes(piece).find(
        (mesh) =>
          mesh.material === palette.dark &&
          Math.abs(box(mesh).getCenter(new Vector3()).y - slotY) < 0.002
      ) as Mesh;
    const flap = () => piece.children.find((child) => child instanceof Group) as Group;

    beforeEach(() => {
      piece = buildLetterbox(palette);
    });

    it("hangs on the wall above the desk with the body size from the layout", () => {
      const bounds = solidBounds(piece);
      const body = meshes(piece).find((mesh) => {
        const size = box(mesh).getSize(new Vector3());
        return (
          Math.abs(size.x - LETTERBOX.width) < 1e-3 && Math.abs(size.y - LETTERBOX.height) < 1e-3
        );
      });

      expect(bounds.min.z).toBeCloseTo(HANG_Z, 4);
      expect((bounds.min.x + bounds.max.x) / 2).toBeCloseTo(LETTERBOX.x, 3);
      expect(body).toBeDefined();
      expect(box(body as Mesh).max.z).toBeCloseTo(front, 4);
      expect(box(body as Mesh).getCenter(new Vector3()).y).toBeCloseTo(LETTERBOX.y, 4);
    });

    it("has a peaked roof that stays below 2.6 m", () => {
      const bounds = solidBounds(piece);

      expect(bounds.max.y).toBeGreaterThan(LETTERBOX.y + LETTERBOX.height / 2 + 0.08);
      expect(bounds.max.y).toBeLessThan(2.6);
      expect(bounds.min.y).toBeGreaterThan(1.3);
    });

    it("has a slot at the envelope's target, large enough for the envelope", () => {
      const opening = box(slot());
      const size = opening.getSize(new Vector3());

      expect(opening.getCenter(new Vector3()).x).toBeCloseTo(LETTERBOX.x, 4);
      expect(opening.getCenter(new Vector3()).y).toBeCloseTo(slotY, 4);
      expect(opening.max.z).toBeGreaterThan(front);
      expect(size.x).toBeGreaterThan(ENVELOPE.x * 2 + 0.1);
      expect(size.y).toBeGreaterThan(ENVELOPE.y * 2 + 0.01);
    });

    it("holds its flap open above the slot, hinged at the front of the box", () => {
      const awning = box(flap());

      expect(flap().rotation.x).toBeGreaterThan(0.2);
      expect(awning.min.y).toBeGreaterThan(slotY + ENVELOPE.y + 0.004);
      expect(awning.max.y).toBeLessThan(LETTERBOX.y + LETTERBOX.height / 2);
      expect(awning.max.z).toBeGreaterThan(front + 0.05);
      expect(awning.min.z).toBeLessThan(front + 0.02);
    });

    it("lets the envelope fly from the desk into the slot without touching the flap", () => {
      const desk = buildWritingDesk(palette, writer);
      const flight = new EnvelopeFlight(palette, desk);
      const opening = box(slot());
      const awning = box(flap());
      let entered = false;
      flight.send(0, false);

      for (let now = 0; flight.update(now); now += 10) {
        const { x, y, z } = flight.envelope.position;
        const envelope = new Box3().setFromCenterAndSize(
          flight.envelope.position,
          ENVELOPE.clone().multiplyScalar(2)
        );
        expect(envelope.intersectsBox(awning)).withContext(`at ${now} ms`).toBeFalse();
        if (z - ENVELOPE.z < front) {
          entered = true;
          expect(x - ENVELOPE.x).toBeGreaterThan(opening.min.x);
          expect(x + ENVELOPE.x).toBeLessThan(opening.max.x);
          expect(y).toBeGreaterThan(opening.min.y);
          expect(y).toBeLessThan(opening.max.y);
        }
      }
      expect(entered).toBeTrue();
      expect(flight.envelope.visible).toBeFalse();
    });

    it("keeps the lettering band flat and empty", () => {
      const band = new Box3(
        new Vector3(LETTERBOX.x - 0.25, LETTERBOX.y - 0.04, front - 0.01),
        new Vector3(LETTERBOX.x + 0.25, LETTERBOX.y + 0.08, front + 0.5)
      );

      for (const mesh of meshes(piece)) {
        const bounds = box(mesh);
        if (bounds.intersectsBox(band)) expect(bounds.max.z).toBeLessThanOrEqual(front + 1e-6);
      }
    });

    it("has a framed door with a lock below the lettering", () => {
      const below = meshes(piece).filter((mesh) => {
        const bounds = box(mesh);
        return (
          bounds.max.y < LETTERBOX.y - 0.04 &&
          bounds.min.y > LETTERBOX.y - LETTERBOX.height / 2 &&
          bounds.max.z > front + 0.001
        );
      });

      expect(below.filter((mesh) => mesh.material === palette.gold).length).toBeGreaterThanOrEqual(
        5
      );
      expect(below.filter((mesh) => mesh.material === palette.dark).length).toBeGreaterThanOrEqual(
        2
      );
    });
  });

  it("stays within its triangle budget and contains only meshes and groups", () => {
    const pieces = {
      lectern: buildLectern(palette, reader),
      desk: buildWritingDesk(palette, writer),
      letterbox: buildLetterbox(palette),
    };
    const counts = {
      lectern: triangles(pieces.lectern),
      desk: triangles(pieces.desk),
      letterbox: triangles(pieces.letterbox),
    };

    expect(counts.lectern).toBeLessThan(2000);
    expect(counts.desk).toBeLessThan(3000);
    expect(counts.letterbox).toBeLessThan(1800);
    expect(counts.lectern + counts.desk + counts.letterbox).toBeLessThan(6000);
    for (const piece of Object.values(pieces)) {
      piece.traverse((child) =>
        expect((child as Mesh).isMesh || child instanceof Group).toBeTrue()
      );
    }
  });
});

describe("buildCatalogueStand", () => {
  let palette: Palette;
  let stand: Group;
  const wallFace = DOOR_XS[3] + WALL_THICKNESS / 2;
  const cover = () => stand.getObjectByName("cover") as Mesh;
  const lying = () =>
    meshes(stand).filter((mesh) => mesh.material === palette.paper && mesh.name !== "cover");

  beforeEach(() => {
    palette = createPalette();
    stand = buildCatalogueStand(palette);
    stand.updateMatrixWorld(true);
  });

  it("stands on the floor against the wall beside the door into Room IV", () => {
    const { min, max } = solidBounds(stand);

    expect(min.y).toBeCloseTo(0, 6);
    expect(min.x).toBeGreaterThan(wallFace + 0.05);
    expect(min.x).toBeLessThan(wallFace + 0.3);
    expect(max.x).toBeLessThan(wallFace + 0.75);
    expect(max.z).toBeLessThan(HALF_DEPTH - 1);
  });

  it("stays clear of the doorway and its casing", () => {
    expect(solidBounds(stand).min.z).toBeGreaterThan(DOOR.width / 2 + 0.24);
  });

  it("spans the layout's width along the wall, centered on STAND.z", () => {
    const { min, max } = solidBounds(stand);

    expect(min.z).toBeCloseTo(STAND.z - STAND.half, 2);
    expect(max.z).toBeCloseTo(STAND.z + STAND.half, 2);
  });

  it("stays inside its pointer target box", () => {
    const pointed = pieceTargets([], undefined, true)
      .find((target) => target.isViewedEndOn)!
      .box.clone()
      .expandByScalar(0.005);
    const { min, max } = solidBounds(stand);

    expect(pointed.containsPoint(min)).withContext(`from ${min.toArray()}`).toBeTrue();
    expect(pointed.containsPoint(max)).withContext(`to ${max.toArray()}`).toBeTrue();
  });

  it("is a walnut table between 0.75 and 0.95 m tall on four gilt shoes", () => {
    const top = meshes(stand)
      .filter((mesh) => mesh.material === palette.walnut)
      .reduce((highest, mesh) => Math.max(highest, box(mesh).max.y), 0);
    const shoes = meshes(stand).filter(
      (mesh) => mesh.material === palette.gold && box(mesh).min.y < 0.001
    );

    expect(top).toBeGreaterThan(0.75);
    expect(top).toBeLessThan(0.95);
    expect(shoes.length).toBe(4);
    expect(
      new Set(
        shoes.map((shoe) =>
          box(shoe)
            .getCenter(new Vector3())
            .toArray()
            .map((v) => v.toFixed(2))
            .join()
        )
      ).size
    ).toBe(4);
  });

  it("props one copy on a brass rest with its cover facing +x", () => {
    const facing = new Vector3(0, 0, 1).transformDirection(cover().matrixWorld);

    expect(cover().material).toBe(palette.paper);
    expect(facing.x).toBeGreaterThan(0.95);
    expect(Math.abs(facing.z)).toBeLessThan(1e-6);
    expect(meshes(stand).some((mesh) => mesh.material === palette.brass)).toBeTrue();
  });

  it("tilts the propped copy back by CATALOGUE.lean and rests it on the table top", () => {
    const facing = new Vector3(0, 0, 1).transformDirection(cover().matrixWorld);
    const tableTop = meshes(stand)
      .filter((mesh) => mesh.material === palette.walnut)
      .reduce((highest, mesh) => Math.max(highest, box(mesh).max.y), 0);

    expect(Math.asin(facing.y)).toBeCloseTo(CATALOGUE.lean, 6);
    expect(box(cover()).min.y).toBeGreaterThanOrEqual(tableTop);
    expect(box(cover()).min.y).toBeLessThan(tableTop + 0.03);
  });

  it("sizes every copy to the CATALOGUE dimensions", () => {
    const size = new Box3()
      .setFromBufferAttribute(cover().geometry.getAttribute("position") as never)
      .getSize(new Vector3());

    expect(size.x).toBeCloseTo(CATALOGUE.width, 3);
    expect(size.y).toBeCloseTo(CATALOGUE.height, 3);
    expect(size.z).toBeCloseTo(CATALOGUE.thick, 3);
    for (const copy of lying()) {
      const flat = new Box3()
        .setFromBufferAttribute(copy.geometry.getAttribute("position") as never)
        .getSize(new Vector3());
      expect([flat.x, flat.y, flat.z].map((side) => +side.toFixed(3))).toEqual([
        CATALOGUE.width,
        CATALOGUE.thick,
        CATALOGUE.height,
      ]);
    }
  });

  it("stacks the other copies from the table top up, each slightly rotated", () => {
    const stack = lying().sort((a, b) => box(a).min.y - box(b).min.y);
    const tableTop = box(stack[0]).min.y;

    expect(stack.length).toBeGreaterThanOrEqual(5);
    stack.forEach((copy, level) => {
      expect(copy.position.y - CATALOGUE.thick / 2)
        .withContext(`copy ${level}`)
        .toBeCloseTo(tableTop + level * CATALOGUE.thick, 6);
    });
    expect(new Set(stack.map((copy) => copy.rotation.y)).size).toBe(stack.length);
    expect(stack.every((copy) => Math.abs(copy.rotation.y) < 0.2)).toBeTrue();
  });

  it("places the propped copy beside the stack, nearer the doorway", () => {
    const stack = new Box3();
    for (const copy of lying()) stack.union(box(copy));

    expect(box(cover()).max.z).toBeLessThan(stack.min.z);
    expect(box(cover()).getCenter(new Vector3()).z).toBeLessThan(STAND.z);
  });

  it("has one painted shadow and no unlit materials", () => {
    const paintedParts = meshes(stand).filter(painted);

    expect(paintedParts.length).toBe(1);
    expect(box(paintedParts[0]).max.y).toBeLessThan(0.01);
    expect(meshes(stand).some((mesh) => mesh.material instanceof MeshBasicMaterial)).toBeFalse();
  });

  it("has no lamp of its own", () => {
    expect(stand.getObjectByName("lamp")).toBeUndefined();
  });

  it("uses fewer than 2500 triangles", () => {
    expect(triangles(stand)).toBeLessThan(2500);
  });
});
