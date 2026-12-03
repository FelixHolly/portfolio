import { Box3, Ray, Vector3 } from "three";
import { buildPoses } from "./camera-path";
import { MID_LINE, OPEN_BAND, SceneWork } from "./gallery-view";
import {
  DESK,
  DOOR,
  DOOR_XS,
  CAMERA_HEIGHT,
  FIRST_WORK_STOP,
  HANG_Z,
  LECTERN,
  LETTERBOX,
  pieceSlots,
  PORTRAIT,
  ROTUNDA,
  skillPlaqueSlots,
  STAND,
  WALL_THICKNESS,
} from "./layout";
import { HighlightLevels, partitionWalls, pieceTargets, PieceTarget, stopHit } from "./picking";

const WORKS: SceneWork[] = [
  {
    slug: "commission",
    kind: "commission",
    images: ["a", "b", "c"].map((src) => ({ src, portrait: false })),
  },
  { slug: "study", kind: "study", images: [{ src: "d", portrait: true }] },
  { slug: "self", kind: "self-portrait", images: [{ src: "e", portrait: false }] },
];
const BOARD = { x: LECTERN.x, y: 2.2, width: 2.3, height: 1.2 };

function ray(from: [number, number, number], to: [number, number, number]): Ray {
  const origin = new Vector3(...from);
  return new Ray(origin, new Vector3(...to).sub(origin).normalize());
}

describe("piece picking", () => {
  const slots = pieceSlots(WORKS);
  const targets = pieceTargets(slots, BOARD);
  const walls = partitionWalls();
  const poses = buildPoses(slots, {
    aspect: 1.97,
    labelShare: 0.38,
    statueBand: OPEN_BAND,
    vistaLine: MID_LINE,
  });
  const visitorsBook = FIRST_WORK_STOP + WORKS.length;
  const eye = (stop: number) => poses[stop].position.toArray();
  const hit = (from: [number, number, number], to: [number, number, number]) =>
    stopHit(ray(from, to), targets, walls);

  it("has a target for every stop except the works overview", () => {
    const stops = new Set(targets.map((target) => target.stop));

    expect([...stops].sort((a, b) => a - b)).toEqual([
      0,
      1,
      2,
      4,
      5,
      6,
      visitorsBook,
      visitorsBook + 1,
    ]);
  });

  it("creates one target per frame, plaque and furniture piece, plus a round statue", () => {
    expect(targets.length).toBe(1 + 1 + 4 + 5 + 2 + 2);
    expect(targets.filter((target) => target.isRound).map((target) => target.stop)).toEqual([0]);
  });

  it("omits the name board when there are no names", () => {
    expect(pieceTargets(slots).length).toBe(targets.length - 1);
  });

  it("hits each work's picture from the Room II overview", () => {
    slots.forEach((slot, work) => {
      const [frame] = slot.frames;
      expect(hit(eye(3), [frame.x, frame.y, HANG_Z]))
        .withContext(slot.slug)
        .toBe(FIRST_WORK_STOP + work);
    });
  });

  it("assigns a commission's companion frames to the commission's stop", () => {
    for (const frame of slots[0].frames)
      expect(hit(eye(FIRST_WORK_STOP), [frame.x, frame.y, HANG_Z])).toBe(FIRST_WORK_STOP);
  });

  it("hits the portrait and every skill plaque from the Room I stops", () => {
    expect(hit(eye(1), [PORTRAIT.x, PORTRAIT.y, HANG_Z])).toBe(1);
    for (const plaque of skillPlaqueSlots())
      expect(hit(eye(1), [plaque.x, plaque.y, HANG_Z])).toBe(2);
    expect(hit(eye(2), [PORTRAIT.x, PORTRAIT.y, HANG_Z])).toBe(1);
  });

  it("hits the lectern, the name board, the desk and the letterbox", () => {
    expect(hit(eye(visitorsBook), [LECTERN.x, 1, LECTERN.z])).toBe(visitorsBook);
    expect(hit(eye(visitorsBook), [BOARD.x + 1, BOARD.y, HANG_Z])).toBe(visitorsBook);
    expect(hit(eye(visitorsBook + 1), [DESK.x, 0.7, DESK.z])).toBe(visitorsBook + 1);
    expect(hit(eye(visitorsBook + 1), [LETTERBOX.x, LETTERBOX.y, HANG_Z])).toBe(visitorsBook + 1);
  });

  it("hits nothing on empty wall, floor or ceiling", () => {
    expect(hit(eye(3), [29.5, 1.9, HANG_Z])).toBeNull();
    expect(hit(eye(3), [24.4, 0, HANG_Z])).toBeNull();
    expect(hit(eye(1), [PORTRAIT.x, 4.6, HANG_Z])).toBeNull();
  });

  it("hits the statue's body but not the corners of its bounding box", () => {
    const top = ROTUNDA.plinthHeight + ROTUNDA.lionHeight;

    expect(hit(eye(0), [ROTUNDA.x, ROTUNDA.plinthHeight + 1.3, 0])).toBe(0);
    expect(hit(eye(0), [ROTUNDA.x, top - 0.05, 1])).toBeNull();
    expect(hit(eye(0), [ROTUNDA.x, ROTUNDA.plinthHeight + 0.05, -1])).toBeNull();
    expect(hit(eye(0), [ROTUNDA.x, 0.5, 0])).toBeNull();
  });

  it("hits nothing through a wall", () => {
    const [first] = slots[0].frames;
    const fromRoomOne: [number, number, number] = [12, CAMERA_HEIGHT, -3];

    expect(hit(fromRoomOne, [first.x, first.y, HANG_Z + 0.05])).toBeNull();
    expect(
      hit([DOOR_XS[2] + 2, CAMERA_HEIGHT, -3.2], [slots[2].frames[0].x, 1.9, HANG_Z + 0.05])
    ).toBeNull();
    expect(
      hit([ROTUNDA.x - 6, CAMERA_HEIGHT, 0], [PORTRAIT.x, PORTRAIT.y, HANG_Z + 0.05])
    ).toBeNull();
  });

  it("hits a piece seen through an open doorway", () => {
    expect(hit([14, CAMERA_HEIGHT, 3.4], [slots[0].frames[0].x + 0.9, 1.95, HANG_Z + 0.05])).toBe(
      FIRST_WORK_STOP
    );
    expect(
      hit([DOOR_XS[0] + 3, CAMERA_HEIGHT, 0], [ROTUNDA.x, ROTUNDA.plinthHeight + 1.3, 0])
    ).toBe(0);
  });

  it("returns the nearest of two pieces along one ray", () => {
    const box = (x: number) => new Box3(new Vector3(x, 0, -1), new Vector3(x + 1, 2, 1));
    const two: PieceTarget[] = [
      { stop: 9, box: box(8) },
      { stop: 7, box: box(4) },
    ];

    expect(stopHit(ray([0, 1, 0], [10, 1, 0]), two, [])).toBe(7);
    expect(stopHit(ray([12, 1, 0], [0, 1, 0]), two, [])).toBe(9);
  });

  it("blocks a piece behind a wall but not one in front of it", () => {
    const piece: PieceTarget[] = [
      { stop: 3, box: new Box3(new Vector3(4, 0, -1), new Vector3(5, 2, 1)) },
    ];
    const wall = (x: number) => [new Box3(new Vector3(x, 0, -4), new Vector3(x + 0.4, 5, 4))];

    expect(stopHit(ray([0, 1, 0], [10, 1, 0]), piece, wall(2))).toBeNull();
    expect(stopHit(ray([0, 1, 0], [10, 1, 0]), piece, wall(7))).toBe(3);
  });

  it("hits nothing behind the camera", () => {
    expect(hit(eye(1), [PORTRAIT.x, PORTRAIT.y, 12])).toBeNull();
  });
});

describe("partitionWalls", () => {
  it("blocks every door wall except the doorway", () => {
    const walls = partitionWalls();

    for (const x of DOOR_XS) {
      const through = ray([x - 2, CAMERA_HEIGHT, 0], [x + 2, CAMERA_HEIGHT, 0]);
      const beside = ray([x - 2, CAMERA_HEIGHT, 2.5], [x + 2, CAMERA_HEIGHT, 2.5]);
      const above = ray([x - 2, 4, 0], [x + 2, 4, 0]);
      const blocked = (line: Ray) => walls.some((wall) => line.intersectsBox(wall));

      expect(blocked(through)).withContext(`door at ${x}`).toBeFalse();
      expect(blocked(beside)).toBeTrue();
      expect(blocked(above)).toBeTrue();
    }
  });
});

describe("HighlightLevels", () => {
  let levels: HighlightLevels;
  let seen: Record<number, number>;
  const step = (seconds: number) => levels.update(seconds, (stop, level) => (seen[stop] = level));

  beforeEach(() => {
    levels = new HighlightLevels();
    seen = {};
  });

  it("reports nothing until a stop is pointed at", () => {
    expect(step(0.016)).toBeFalse();
    expect(seen).toEqual({});
  });

  it("raises the pointed stop to 1 over 150 ms and then stops changing", () => {
    levels.point(4);

    expect(step(0.075)).toBeTrue();
    expect(seen[4]).toBeCloseTo(0.5, 5);
    expect(step(0.075)).toBeFalse();
    expect(seen[4]).toBe(1);
    expect(step(0.016)).toBeFalse();
  });

  it("fades the stop out once the pointer leaves, then drops it", () => {
    levels.point(4);
    step(0.2);
    levels.point(null);

    expect(step(0.075)).toBeTrue();
    expect(seen[4]).toBeCloseTo(0.5, 5);
    expect(step(0.1)).toBeFalse();
    expect(seen[4]).toBe(0);

    seen = {};
    expect(step(0.016)).toBeFalse();
    expect(seen).toEqual({});
  });

  it("fades one stop out while the next fades in", () => {
    levels.point(4);
    step(0.2);
    levels.point(5);
    step(0.05);

    expect(seen[4]).toBeCloseTo(2 / 3, 5);
    expect(seen[5]).toBeCloseTo(1 / 3, 5);
  });

  it("resumes from the current level when the pointer returns", () => {
    levels.point(4);
    step(0.2);
    levels.point(null);
    step(0.075);
    levels.point(4);
    step(0.03);

    expect(seen[4]).toBeCloseTo(0.7, 5);
  });
});

describe("catalogue stand picking", () => {
  const slots = pieceSlots(WORKS);
  const exit = FIRST_WORK_STOP + WORKS.length + 2;
  const targets = pieceTargets(slots, BOARD, true);
  const walls = partitionWalls();
  const poses = buildPoses(slots, {
    aspect: 1.97,
    labelShare: 0.44,
    statueBand: OPEN_BAND,
    vistaLine: MID_LINE,
  });
  const eye = poses[exit].position.toArray();
  const hit = (from: [number, number, number], to: [number, number, number]) =>
    stopHit(ray(from, to), targets, walls);
  const stand = targets.filter((target) => target.stop === exit);

  it("belongs to the last stop of the route", () => {
    expect(exit).toBe(poses.length - 1);
  });

  it("is a target only when the stand is built", () => {
    expect(stand.length).toBe(1);
    expect(pieceTargets(slots, BOARD).some((target) => target.stop === exit)).toBeFalse();
    expect(pieceTargets(slots, BOARD, false).length).toBe(targets.length - 1);
  });

  it("leaves every other target unchanged", () => {
    const others = pieceTargets(slots, BOARD);

    expect(
      targets
        .slice(0, others.length)
        .map(({ stop, box }) => [stop, ...box.min.toArray(), ...box.max.toArray()])
    ).toEqual(others.map(({ stop, box }) => [stop, ...box.min.toArray(), ...box.max.toArray()]));
  });

  it("is the only end-on target and is tested as a box", () => {
    expect(stand[0].isViewedEndOn).toBeTrue();
    expect(stand[0].isRound).toBeFalsy();
    expect(targets.filter((target) => target.isViewedEndOn).length).toBe(1);
  });

  it("matches the stand's bounds, against the wall and clear of the doorway", () => {
    const { min, max } = stand[0].box;

    expect(min.x).toBeGreaterThanOrEqual(DOOR_XS[3] + WALL_THICKNESS / 2);
    expect(max.x).toBeLessThan(DOOR_XS[3] + 1);
    expect(min.z).toBeCloseTo(STAND.z - STAND.half, 6);
    expect(max.z).toBeCloseTo(STAND.z + STAND.half, 6);
    expect(min.z).toBeGreaterThan(DOOR.width / 2);
    expect(min.y).toBe(0);
    expect(max.y).toBeGreaterThan(1.1);
    expect(max.y).toBeLessThan(1.4);
  });

  it("is hit from the exit on its table, its stack and its upright copy", () => {
    expect(hit(eye, [STAND.x, 0.4, STAND.z])).toBe(exit);
    expect(hit(eye, [STAND.x, 0.87, STAND.z + 0.15])).toBe(exit);
    expect(hit(eye, [STAND.x, 1.1, STAND.z - 0.15])).toBe(exit);
  });

  it("is not hit on the wall above, the floor in front or the doorway beside it", () => {
    expect(hit(eye, [STAND.x, 1.9, STAND.z])).toBeNull();
    expect(hit(eye, [STAND.x + 2, 0, STAND.z])).toBeNull();
    expect(hit(eye, [DOOR_XS[3], 1.2, 0.9])).toBeNull();
    expect(hit(eye, [STAND.x, 0.6, STAND.z + 1.2])).toBeNull();
  });

  it("is not hit through the wall from Room III or along the axis from the hall", () => {
    expect(hit([52, CAMERA_HEIGHT, STAND.z], [STAND.x, 0.8, STAND.z])).toBeNull();
    expect(hit([DOOR_XS[0] - 2, CAMERA_HEIGHT, 0], [STAND.x, 0.8, STAND.z])).toBeNull();
  });

  it("leaves the statue pickable from the exit through every doorway", () => {
    expect(hit(eye, [ROTUNDA.x, ROTUNDA.plinthHeight + 1.3, 0])).toBe(0);
    expect(hit(eye, [ROTUNDA.x, ROTUNDA.plinthHeight + 2.2, 0.3])).toBe(0);
  });

  it("still hits the desk and the letterbox from the exit, for the previous stop", () => {
    expect(hit(eye, [DESK.x, 0.7, DESK.z])).toBe(exit - 1);
    expect(hit(eye, [LETTERBOX.x, LETTERBOX.y, HANG_Z + 0.05])).toBe(exit - 1);
  });
});
