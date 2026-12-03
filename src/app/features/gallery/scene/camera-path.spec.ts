import { MathUtils, PerspectiveCamera, Vector3 } from "three";
import { buildPoses, buildWaypoints, CameraPath, fitLens, Framing, Pose } from "./camera-path";
import { MID_LINE, PageFraming, SceneWork } from "./gallery-view";
import {
  DESK,
  DOOR,
  DOOR_XS,
  END_WALL_X,
  EXIT_X,
  EYE,
  fieldOfView,
  HALF_DEPTH,
  HANG_Z,
  pieceSlots,
  PORTRAIT,
  ROTUNDA,
  SKILL_PLAQUES,
  SKILL_WALL,
  STAND,
  WALL_THICKNESS,
} from "./layout";

const WORKS: SceneWork[] = [
  {
    slug: "a",
    kind: "commission",
    images: [1, 2, 3].map((n) => ({ src: `a${n}`, portrait: false })),
  },
  { slug: "b", kind: "study", images: [{ src: "b", portrait: true }] },
  { slug: "c", kind: "study", images: [{ src: "c", portrait: true }] },
  { slug: "d", kind: "self-portrait", images: [{ src: "d", portrait: false }] },
];

const BAND: PageFraming["statueBand"] = [0.4, 0.88];
const makeFraming = (
  aspect: number,
  labelShare: number,
  statueBand = BAND,
  vistaLine = MID_LINE
): Framing => ({ aspect, labelShare, statueBand, vistaLine });

const FRAMINGS: [string, Framing][] = [
  ["1440x900 beside a label", makeFraming(1.6, 0.377)],
  ["1920x1080 beside a label", makeFraming(16 / 9, 0.3)],
  ["1024x768 beside a label", makeFraming(4 / 3, 0.42)],
  ["900x1200 at the label cap", makeFraming(0.75, 0.6)],
  ["850x1000 with labels over the scene", makeFraming(0.85, 0)],
  ["a phone", makeFraming(390 / 664, 0, [0.42, 0.7])],
  ["a phone held sideways", makeFraming(750 / 342, 0, [0.52, 0.86])],
  ["an ultrawide", makeFraming(3.5, 0.2)],
];

function pathFor(works: SceneWork[], framing: Framing): { path: CameraPath; poses: Pose[] } {
  const slots = pieceSlots(works);
  const poses = buildPoses(slots, framing);
  return { path: new CameraPath(poses, buildWaypoints(slots.length)), poses };
}

/** True when a point is inside the rotunda, the enfilade, or the doorway joining them. */
function insideBuilding(point: Vector3): boolean {
  const inRotunda = Math.hypot(point.x - ROTUNDA.x, point.z) < ROTUNDA.radius - 0.2;
  const inEnfilade =
    point.x > 4.8 &&
    point.x < END_WALL_X - WALL_THICKNESS / 2 &&
    Math.abs(point.z) < HALF_DEPTH - 0.15;
  return inRotunda || inEnfilade;
}

/** False when a point lies inside a partition wall rather than in its doorway. */
function clearsDoorways(point: Vector3): boolean {
  return DOOR_XS.some((x) => Math.abs(point.x - x) < 0.25)
    ? Math.abs(point.z) < DOOR.width / 2 - 0.2
    : true;
}

describe("buildPoses", () => {
  it("returns one pose per stop: seven fixed stops plus one per work", () => {
    expect(pathFor(WORKS, FRAMINGS[0][1]).poses.length).toBe(11);
    expect(pathFor([], FRAMINGS[0][1]).poses.length).toBe(7);
    expect(pathFor([WORKS[0]], FRAMINGS[0][1]).poses.length).toBe(8);
  });

  for (const [name, framing] of FRAMINGS) {
    it(`keeps every stop inside the building at ${name}`, () => {
      for (const [index, pose] of pathFor(WORKS, framing).poses.entries()) {
        for (const value of [...pose.position.toArray(), ...pose.target.toArray()]) {
          expect(Number.isFinite(value)).withContext(`stop ${index}`).toBeTrue();
        }
        expect(insideBuilding(pose.position))
          .withContext(`stop ${index} at ${pose.position.toArray()}`)
          .toBeTrue();
      }
    });
  }

  for (const [name, framing] of FRAMINGS) {
    it(`places every stop inside its own room at ${name}`, () => {
      const { poses } = pathFor(WORKS, framing);
      const wall = WALL_THICKNESS / 2;
      const rooms = [
        [DOOR_XS[0], DOOR_XS[1]],
        [DOOR_XS[0], DOOR_XS[1]],
        [DOOR_XS[1], DOOR_XS[2]],
        ...WORKS.map(() => [DOOR_XS[1], DOOR_XS[2]]),
        [DOOR_XS[2], DOOR_XS[3]],
        [DOOR_XS[3], END_WALL_X],
        [DOOR_XS[3], END_WALL_X],
      ];

      expect(rooms.length).toBe(poses.length - 1);
      rooms.forEach(([west, east], index) => {
        const { x } = poses[1 + index].position;
        expect(x)
          .withContext(`stop ${1 + index}`)
          .toBeGreaterThan(west + wall);
        expect(x)
          .withContext(`stop ${1 + index}`)
          .toBeLessThan(east - wall);
      });
    });
  }

  it("faces each work squarely from in front of it", () => {
    const slots = pieceSlots(WORKS);
    const poses = buildPoses(slots, makeFraming(1.6, 0));

    slots.forEach((slot, index) => {
      const pose = poses[4 + index];
      expect(pose.target.z).toBe(HANG_Z);
      expect(pose.position.x).toBeCloseTo(slot.centre.x, 6);
      expect(pose.target.x).toBeCloseTo(pose.position.x, 6);
    });
  });

  it("moves back and to the right when a label covers part of the viewport", () => {
    const slots = pieceSlots(WORKS);
    const open = buildPoses(slots, makeFraming(1.6, 0))[4];
    const beside = buildPoses(slots, makeFraming(1.6, 0.4))[4];

    expect(beside.position.z).toBeGreaterThan(open.position.z);
    expect(beside.position.x).toBeGreaterThan(slots[0].centre.x);
  });

  it("hides the wide last frame from the previous study on a short wide viewport", () => {
    // 1288x654, where the label and its gutter take 44% of the width
    const framing = makeFraming(1288 / 654, 0.44);
    const slots = pieceSlots(WORKS);
    const study = buildPoses(slots, framing)[6];
    const wide = slots[3];
    const camera = new PerspectiveCamera(fieldOfView(framing.aspect), framing.aspect, 0.1, 80);
    camera.position.copy(study.position);
    camera.lookAt(study.target);
    // The look-around yaw with the pointer at the right edge
    camera.rotateY(-0.06);
    camera.updateMatrixWorld();

    const nearEdge = new Vector3(wide.centre.x - wide.span / 2, wide.centre.y, HANG_Z).project(
      camera
    );

    expect(nearEdge.x).toBeGreaterThan(1);
  });
});

// Viewport sizes with the share of the width the label and its gutter take, as measured in the app
const WINDOWS: [string, Framing][] = [
  ["1288x654", makeFraming(1288 / 654, 0.44)],
  ["1440x790", makeFraming(1440 / 790, 0.42)],
  ["1920x969", makeFraming(1920 / 969, 0.3)],
  ["1024x768", makeFraming(1024 / 768, 0.45)],
  ...FRAMINGS.filter(([, framing]) => framing.labelShare > 0 && framing.aspect > 1),
];
/** Header height as a share of the shortest tested viewport. */
const HEADER = 84 / 654;
/** Look-around yaw with the pointer centred and at either edge. */
const TURNS = [0, 0.06, -0.06];
const PORTRAIT_STOP = 1;
const SKILLS_STOP = 2;
/** Width that mat and moulding add around the picture. */
const PORTRAIT_SURROUND = 0.15;

function cameraAtStop(stop: number, framing: Framing, yaw = 0): PerspectiveCamera {
  const pose = buildPoses(pieceSlots(WORKS), framing)[stop];
  const camera = new PerspectiveCamera(fieldOfView(framing.aspect), framing.aspect, 0.1, 80);
  camera.position.copy(pose.position);
  camera.lookAt(pose.target);
  camera.rotateY(yaw);
  camera.updateMatrixWorld();
  return camera;
}

describe("portrait pose", () => {
  const halfWidth = PORTRAIT.width / 2 + PORTRAIT_SURROUND;
  const halfHeight = PORTRAIT.height / 2 + PORTRAIT_SURROUND;

  /** Frame edges, moulding included, as shares of the viewport from its left and top. */
  function frameOnScreen(camera: PerspectiveCamera): {
    left: number;
    right: number;
    top: number;
    bottom: number;
  } {
    const topLeft = new Vector3(PORTRAIT.x - halfWidth, PORTRAIT.y + halfHeight, HANG_Z).project(
      camera
    );
    const bottomRight = new Vector3(
      PORTRAIT.x + halfWidth,
      PORTRAIT.y - halfHeight,
      HANG_Z
    ).project(camera);
    return {
      left: (topLeft.x + 1) / 2,
      right: (bottomRight.x + 1) / 2,
      top: (1 - topLeft.y) / 2,
      bottom: (1 - bottomRight.y) / 2,
    };
  }

  for (const [name, framing] of WINDOWS) {
    it(`shows the whole frame left of the label and below the header at ${name} at any yaw`, () => {
      for (const yaw of TURNS) {
        const onScreen = frameOnScreen(cameraAtStop(PORTRAIT_STOP, framing, yaw));

        expect(onScreen.left).withContext(`yaw ${yaw}`).toBeGreaterThan(0.02);
        expect(onScreen.right)
          .withContext(`yaw ${yaw}`)
          .toBeLessThan(1 - framing.labelShare - 0.02);
        expect(onScreen.top)
          .withContext(`yaw ${yaw}`)
          .toBeGreaterThan(HEADER + 0.03);
        expect(onScreen.bottom).withContext(`yaw ${yaw}`).toBeLessThan(0.92);
      }
    });

    it(`centres the frame in the space left of the label at ${name}`, () => {
      const onScreen = frameOnScreen(cameraAtStop(PORTRAIT_STOP, framing));

      expect((onScreen.left + onScreen.right) / 2).toBeCloseTo((1 - framing.labelShare) / 2, 1);
    });
  }

  // An ultrawide viewport shows the whole room, plaques included
  for (const [name, framing] of WINDOWS.filter(([, window]) => window.aspect < 3)) {
    it(`keeps the nearest plaque beyond the right edge at ${name}, at any yaw`, () => {
      for (const yaw of TURNS) {
        const camera = cameraAtStop(PORTRAIT_STOP, framing, yaw);
        const nearEdge = new Vector3(
          SKILL_PLAQUES.x - SKILL_WALL.width / 2 - 0.05,
          SKILL_PLAQUES.y,
          HANG_Z
        ).project(camera);

        expect(nearEdge.x).withContext(`yaw ${yaw}`).toBeGreaterThan(1);
      }
    });

    it(`keeps the portrait out of view from the skills stop at ${name}, at any yaw`, () => {
      for (const yaw of TURNS) {
        const camera = cameraAtStop(SKILLS_STOP, framing, yaw);
        const nearEdge = new Vector3(PORTRAIT.x + halfWidth + 0.05, PORTRAIT.y, HANG_Z).project(
          camera
        );

        expect(nearEdge.x).withContext(`yaw ${yaw}`).toBeLessThan(-1);
      }
    });
  }

  it("fills 55 to 70% of the height with the portrait frame at 1288x654", () => {
    const onScreen = frameOnScreen(cameraAtStop(PORTRAIT_STOP, WINDOWS[0][1]));

    expect(onScreen.bottom - onScreen.top).toBeGreaterThan(0.55);
    expect(onScreen.bottom - onScreen.top).toBeLessThan(0.7);
  });

  it("faces the portrait squarely, in Room I and before the skills stop", () => {
    const poses = buildPoses(pieceSlots(WORKS), makeFraming(1.6, 0));
    const pose = poses[PORTRAIT_STOP];

    expect(pose.position.x).toBeCloseTo(PORTRAIT.x, 6);
    expect(pose.target.x).toBeCloseTo(pose.position.x, 6);
    expect(pose.target.z).toBe(HANG_Z);
    expect(pose.position.x).toBeGreaterThan(DOOR_XS[0]);
    expect(pose.position.x).toBeLessThan(poses[SKILLS_STOP].position.x);
  });

  it("stands closer to the wall than the skills stop does, and at least 2.8 m back", () => {
    for (const [name, framing] of WINDOWS) {
      const poses = buildPoses(pieceSlots(WORKS), framing);
      const back = poses[PORTRAIT_STOP].position.z - HANG_Z;

      expect(back).withContext(name).toBeGreaterThanOrEqual(2.8);
      expect(back)
        .withContext(name)
        .toBeLessThan(poses[SKILLS_STOP].position.z - HANG_Z);
    }
  });
});

describe("skills pose", () => {
  const cameraAt = (framing: Framing, yaw = 0) => cameraAtStop(SKILLS_STOP, framing, yaw);

  /** Edges of the plaque block as shares of the viewport from its left and top. */
  function blockOnScreen(camera: PerspectiveCamera): {
    left: number;
    right: number;
    top: number;
    bottom: number;
  } {
    const corner = (across: number, up: number) =>
      new Vector3(
        SKILL_PLAQUES.x + (across * SKILL_WALL.width) / 2,
        SKILL_PLAQUES.y + (up * SKILL_WALL.height) / 2,
        HANG_Z
      ).project(camera);
    const topLeft = corner(-1, 1);
    const bottomRight = corner(1, -1);
    return {
      left: (topLeft.x + 1) / 2,
      right: (bottomRight.x + 1) / 2,
      top: (1 - topLeft.y) / 2,
      bottom: (1 - bottomRight.y) / 2,
    };
  }

  for (const [name, framing] of WINDOWS) {
    it(`shows all four plaques left of the label and below the header at ${name}`, () => {
      const block = blockOnScreen(cameraAt(framing));

      expect(block.left).toBeGreaterThan(0.02);
      expect(block.right).toBeLessThan(1 - framing.labelShare - 0.02);
      expect(block.top).toBeGreaterThan(HEADER + 0.03);
      expect(block.bottom).toBeLessThan(0.9);
    });

    it(`keeps the block left of the label at ${name} at either look-around yaw`, () => {
      for (const yaw of [0.06, -0.06]) {
        const block = blockOnScreen(cameraAt(framing, yaw));

        expect(block.left).withContext(`yaw ${yaw}`).toBeGreaterThan(0);
        expect(block.right)
          .withContext(`yaw ${yaw}`)
          .toBeLessThan(1 - framing.labelShare);
      }
    });

    it(`centres the block in the space left of the label at ${name}`, () => {
      const block = blockOnScreen(cameraAt(framing));

      expect((block.left + block.right) / 2).toBeCloseTo((1 - framing.labelShare) / 2, 1);
    });
  }

  it("renders tool capitals over 14 px and headings over 13.5 px at 1288x654", () => {
    const block = blockOnScreen(cameraAt(WINDOWS[0][1]));
    const pixelsPerMetre = ((block.bottom - block.top) * 654) / SKILL_WALL.height;
    // Tool text is 0.78 of its line and Boska capitals 0.715 of that; headings are 54 of 1024 px
    const capitals = pixelsPerMetre * SKILL_PLAQUES.line * 0.78 * 0.715;
    const heading = (pixelsPerMetre * SKILL_PLAQUES.width * 54) / 1024;

    expect(capitals).toBeGreaterThan(14);
    expect(heading).toBeGreaterThan(13.5);
  });

  it("fits the block's height on wide viewports and its width beside a wide label", () => {
    const back = (framing: Framing) =>
      buildPoses(pieceSlots(WORKS), framing)[SKILLS_STOP].position.z - HANG_Z;
    const tan = Math.tan(MathUtils.degToRad(25));

    expect(back(makeFraming(1288 / 654, 0.44))).toBeCloseTo(back(makeFraming(3.5, 0.2)), 6);
    expect(
      (SKILL_WALL.height + 0.06) / (2 * tan * back(makeFraming(1288 / 654, 0.44)))
    ).toBeCloseTo(0.72, 3);
    expect(back(makeFraming(1024 / 768, 0.45))).toBeGreaterThan(
      back(makeFraming(1288 / 654, 0.44)) + 1
    );
  });

  it("faces the block squarely, in Room I", () => {
    const pose = buildPoses(pieceSlots(WORKS), makeFraming(1.6, 0))[SKILLS_STOP];

    expect(pose.position.x).toBeCloseTo(SKILL_PLAQUES.x, 6);
    expect(pose.target.x).toBeCloseTo(pose.position.x, 6);
    expect(pose.target.z).toBe(HANG_Z);
    expect(pose.position.x).toBeGreaterThan(DOOR_XS[0]);
    expect(pose.position.x).toBeLessThan(DOOR_XS[1]);
  });
});

describe("entrance pose", () => {
  // Crown and front paws, offset from the statue's centre towards the arriving camera
  const crown = new Vector3(ROTUNDA.x - 0.7, ROTUNDA.plinthHeight + ROTUNDA.lionHeight, 0);
  const feet = new Vector3(ROTUNDA.x - 0.9, ROTUNDA.plinthHeight, 0);
  const farthest = ROTUNDA.radius - 0.5;

  const entrance = (framing: Framing): Pose => buildPoses(pieceSlots(WORKS), framing)[0];
  const distance = (pose: Pose): number => ROTUNDA.x - pose.position.x;

  /** Screen position of a point, as a share of the viewport height from the top. */
  function onScreen(pose: Pose, framing: Framing, point: Vector3): number {
    const camera = new PerspectiveCamera(fieldOfView(framing.aspect), framing.aspect, 0.1, 80);
    camera.position.copy(pose.position);
    camera.lookAt(pose.target);
    camera.updateMatrixWorld();
    return (1 - point.clone().project(camera).y) / 2;
  }

  it("faces the statue head-on along the hall's axis at eye height", () => {
    const pose = entrance(FRAMINGS[0][1]);

    expect(pose.position.z).toBe(0);
    expect(pose.target.z).toBe(0);
    expect(pose.target.x).toBe(ROTUNDA.x);
    expect(pose.position.x).toBeLessThan(ROTUNDA.x - 3.9);
    expect(pose.position.y).toBe(EYE);
  });

  for (const [name, framing] of FRAMINGS) {
    it(`puts the statue's crown at the top of the band at ${name}`, () => {
      expect(onScreen(entrance(framing), framing, crown)).toBeCloseTo(framing.statueBand[0], 3);
    });
  }

  it("fills the band from top to bottom where the hall is deep enough", () => {
    const framing = makeFraming(1440 / 790, 0.4, [0.36, 0.9]);
    const pose = entrance(framing);

    expect(distance(pose)).toBeLessThan(farthest - 0.1);
    expect(onScreen(pose, framing, feet)).toBeCloseTo(0.9, 2);
  });

  it("uses the statue's width to set the distance on a narrow, tall viewport", () => {
    const framing = makeFraming(0.4, 0, [0.05, 0.99]);
    const back = distance(entrance(framing));
    const visibleWidth = 2 * back * Math.tan(MathUtils.degToRad(fieldOfView(0.4) / 2)) * 0.4;

    expect(back).toBeGreaterThan(4.5);
    expect(2.3 / visibleWidth).toBeCloseTo(0.84, 3);
  });

  it("stands further back as the band gets shorter", () => {
    const roomy = distance(entrance(makeFraming(1.8, 0, [0.3, 0.9])));
    const tight = distance(entrance(makeFraming(1.8, 0, [0.3, 0.72])));

    expect(tight).toBeGreaterThan(roomy);
  });

  it("backs up to the wall when the band is too short, letting the feet extend below it", () => {
    const framing = makeFraming(390 / 664, 0, [0.42, 0.5]);
    const pose = entrance(framing);

    expect(distance(pose)).toBeCloseTo(farthest, 6);
    expect(onScreen(pose, framing, crown)).toBeCloseTo(0.42, 3);
    expect(onScreen(pose, framing, feet)).toBeGreaterThan(0.5);
  });

  for (const band of [
    [0.9, 0.2],
    [0, 0],
    [0.5, 0.5],
    [0, 1],
    [1.4, 2],
    [-0.3, 0.1],
  ] as const) {
    it(`stays inside the hall for a band of ${band.join(" to ")}`, () => {
      const pose = entrance(makeFraming(1.6, 0.3, band));

      for (const value of [...pose.position.toArray(), ...pose.target.toArray()])
        expect(Number.isFinite(value)).toBeTrue();
      expect(insideBuilding(pose.position)).toBeTrue();
      expect(distance(pose)).toBeGreaterThanOrEqual(3.99);
    });
  }
});

describe("CameraPath", () => {
  const sample = (path: CameraPath, progress: number): Pose => {
    const out: Pose = { position: new Vector3(), target: new Vector3() };
    path.sample(progress, out);
    return out;
  };

  it("passes exactly through every stop's pose", () => {
    const { path, poses } = pathFor(WORKS, FRAMINGS[0][1]);

    poses.forEach((pose, index) => {
      const at = sample(path, index);
      expect(at.position.distanceTo(pose.position))
        .withContext(`position ${index}`)
        .toBeLessThan(1e-6);
      expect(at.target.distanceTo(pose.target)).withContext(`target ${index}`).toBeLessThan(1e-6);
    });
  });

  it("clamps positions before the entrance and beyond the last room", () => {
    const { path, poses } = pathFor(WORKS, FRAMINGS[0][1]);

    expect(sample(path, -3).position.distanceTo(poses[0].position)).toBeLessThan(1e-6);
    expect(sample(path, 99).position.distanceTo(poses[poses.length - 1].position)).toBeLessThan(
      1e-6
    );
  });

  for (const [name, framing] of FRAMINGS) {
    it(`stays inside the building and passes through the doorways at ${name}`, () => {
      const { path, poses } = pathFor(WORKS, framing);
      let previous = sample(path, 0).position.clone();

      for (let progress = 0; progress <= poses.length - 1; progress += 0.02) {
        const { position, target } = sample(path, progress);
        expect(insideBuilding(position))
          .withContext(`progress ${progress.toFixed(2)} at ${position.toArray()}`)
          .toBeTrue();
        expect(clearsDoorways(position))
          .withContext(`door at progress ${progress.toFixed(2)}`)
          .toBeTrue();
        expect(position.distanceTo(previous))
          .withContext(`jump at ${progress.toFixed(2)}`)
          .toBeLessThan(1.2);
        expect(position.distanceTo(target))
          .withContext(`look target at ${progress.toFixed(2)}`)
          .toBeGreaterThan(0.5);
        previous = position.clone();
      }
    });
  }

  it("keeps the camera near eye height along the whole route", () => {
    const { path, poses } = pathFor(WORKS, FRAMINGS[0][1]);

    for (let progress = 0; progress <= poses.length - 1; progress += 0.05) {
      const y = sample(path, progress).position.y;
      expect(y).toBeGreaterThan(1.5);
      expect(y).toBeLessThan(1.85);
    }
  });

  it("goes around the statue instead of through it", () => {
    const { path } = pathFor(WORKS, FRAMINGS[0][1]);

    for (let progress = 0; progress <= 1; progress += 0.01) {
      const { position } = sample(path, progress);
      expect(Math.hypot(position.x - ROTUNDA.x, position.z))
        .withContext(`progress ${progress.toFixed(2)}`)
        .toBeGreaterThan(2.2);
    }
  });

  it("passes the first door on its centre line, already turning towards the portrait", () => {
    const { path } = pathFor(WORKS, FRAMINGS[0][1]);
    let atDoor = sample(path, 0);
    for (let progress = 0; progress <= PORTRAIT_STOP; progress += 0.002) {
      const here = sample(path, progress);
      if (Math.abs(here.position.x - DOOR_XS[0]) < Math.abs(atDoor.position.x - DOOR_XS[0]))
        atDoor = here;
    }
    const heading = Math.atan2(
      atDoor.target.z - atDoor.position.z,
      atDoor.target.x - atDoor.position.x
    );

    expect(Math.abs(atDoor.position.z)).toBeLessThan(0.15);
    // The portrait hangs just inside on the left; the view turns towards it by under 45 degrees
    expect(heading).toBeLessThan(0);
    expect(heading).toBeGreaterThan(-Math.PI / 4);
    expect(atDoor.target.x).toBeGreaterThan(atDoor.position.x + 1);
  });

  it("keeps the camera level between the statue and Room I", () => {
    const { path } = pathFor(WORKS, FRAMINGS[0][1]);

    for (const progress of [0.35, 0.5, 0.65]) {
      const { position, target } = sample(path, progress);
      const pitch = Math.atan2(
        target.y - position.y,
        Math.hypot(target.x - position.x, target.z - position.z)
      );
      expect(Math.abs(pitch)).withContext(`progress ${progress}`).toBeLessThan(0.12);
    }
  });

  it("turns the view direction smoothly along the whole route", () => {
    const { path, poses } = pathFor(WORKS, FRAMINGS[0][1]);
    const yawAt = (progress: number) => {
      const { position, target } = sample(path, progress);
      return Math.atan2(target.z - position.z, target.x - position.x);
    };

    let previous = yawAt(0);
    for (let progress = 0.0005; progress <= poses.length - 1; progress += 0.0005) {
      const yaw = yawAt(progress);
      const turn = Math.abs(Math.atan2(Math.sin(yaw - previous), Math.cos(yaw - previous)));
      expect(turn)
        .withContext(`progress ${progress.toFixed(4)}`)
        .toBeLessThan(0.02);
      previous = yaw;
    }
  });

  it("looks ahead along the route mid-segment, not back at the previous stop", () => {
    const { path, poses } = pathFor(WORKS, FRAMINGS[0][1]);
    const { position, target } = sample(path, 0.5);
    const towardsNext = poses[PORTRAIT_STOP].position.clone().sub(position).setY(0).normalize();
    const looking = target.clone().sub(position).setY(0).normalize();

    expect(looking.dot(towardsNext)).toBeGreaterThan(0.5);
  });

  it("works for an empty collection and for a single work", () => {
    for (const works of [[], [WORKS[1]]]) {
      const { path, poses } = pathFor(works, FRAMINGS[0][1]);
      for (let progress = 0; progress <= poses.length - 1; progress += 0.1) {
        const { position, target } = sample(path, progress);
        expect([...position.toArray(), ...target.toArray()].every(Number.isFinite)).toBeTrue();
        expect(insideBuilding(position)).withContext(`progress ${progress}`).toBeTrue();
      }
    }
  });
});

/** Midpoint between the header and the viewport bottom, where the app sets the vista line. */
const VISTA_LINE = (HEADER + 1) / 2;
/** Framings measured at the exit: label beside the scene when wide, below the vista on phones. */
const EXIT_WINDOWS: [string, Framing][] = [
  ["1288x654", makeFraming(1288 / 654, 0.44, BAND, VISTA_LINE)],
  ["1440x790", makeFraming(1440 / 790, 0.42, BAND, VISTA_LINE)],
  ["1920x969", makeFraming(1920 / 969, 0.3, BAND, VISTA_LINE)],
  ["1024x768", makeFraming(1024 / 768, 0.45, BAND, VISTA_LINE)],
  ["a phone, the far end above its label", makeFraming(390 / 844, 0, BAND, 0.19)],
  ["a small phone", makeFraming(320 / 568, 0, BAND, 0.14)],
  ["a tablet held upright", makeFraming(820 / 1180, 0, BAND, 0.2)],
];

describe("closing pose", () => {
  const exitPose = (framing: Framing): Pose => {
    const poses = buildPoses(pieceSlots(WORKS), framing);
    return poses[poses.length - 1];
  };
  /** Camera at the exit as the scene sets it, with an optional look-around yaw. */
  function cameraAtExit(framing: Framing, yaw = 0): PerspectiveCamera {
    const pose = exitPose(framing);
    const camera = new PerspectiveCamera(fieldOfView(framing.aspect), framing.aspect, 0.1, 80);
    fitLens(camera, pose.lens!);
    camera.position.copy(pose.position);
    camera.lookAt(pose.target);
    camera.rotateY(yaw);
    camera.updateMatrixWorld();
    return camera;
  }
  /** Projects a point to normalized device coordinates. */
  const seen = (camera: PerspectiveCamera, x: number, y: number, z: number) =>
    new Vector3(x, y, z).project(camera);
  const roomFour = { from: DOOR_XS[3] + WALL_THICKNESS / 2, to: END_WALL_X - WALL_THICKNESS / 2 };
  const statueHeart = new Vector3(ROTUNDA.x, ROTUNDA.plinthHeight + ROTUNDA.lionHeight / 2, 0);

  it("is the last pose and the only one with a lens", () => {
    const poses = buildPoses(pieceSlots(WORKS), EXIT_WINDOWS[0][1]);

    expect(poses.map((pose) => pose.lens !== undefined)).toEqual([
      ...poses.slice(1).map(() => false),
      true,
    ]);
  });

  for (const [name, framing] of [...FRAMINGS, ...EXIT_WINDOWS]) {
    it(`stands on the building's axis at the far end of Room IV at eye height, at ${name}`, () => {
      const { position } = exitPose(framing);

      expect(position.z).toBe(0);
      expect(position.y).toBe(EYE);
      expect(position.x).toBe(EXIT_X);
      expect(position.x).toBeGreaterThan((roomFour.from + roomFour.to) / 2);
      expect(position.x).toBeGreaterThan(DESK.x);
      expect(roomFour.to - position.x)
        .withContext("clearance before the end wall")
        .toBeGreaterThan(0.6);
    });
  }

  it("looks straight back along the axis and level", () => {
    const { position, target } = exitPose(EXIT_WINDOWS[0][1]);

    expect(target.z).toBe(0);
    expect(target.y).toBe(position.y);
    expect(target.x).toBeLessThan(position.x - 1);
  });

  it("has a clear line of sight through every doorway to the statue and its plinth", () => {
    const eye = exitPose(EXIT_WINDOWS[0][1]).position;
    const marks = [
      statueHeart,
      new Vector3(ROTUNDA.x, ROTUNDA.plinthHeight, 0),
      new Vector3(ROTUNDA.x, ROTUNDA.plinthHeight + ROTUNDA.lionHeight * 0.8, 0.5),
    ];

    for (const mark of marks) {
      for (const door of DOOR_XS) {
        for (const face of [door - WALL_THICKNESS / 2, door + WALL_THICKNESS / 2]) {
          const through = eye.clone().lerp(mark, (eye.x - face) / (eye.x - mark.x));
          expect(Math.abs(through.z))
            .withContext(`door at ${door}`)
            .toBeLessThan(DOOR.width / 2);
          expect(through.y).withContext(`door at ${door}`).toBeLessThan(DOOR.height);
          expect(through.y).withContext(`door at ${door}`).toBeGreaterThan(0);
        }
      }
    }
  });

  it("uses an eye height at the doors' mid-height, so the doorways nest evenly", () => {
    expect(EYE).toBeCloseTo(DOOR.height / 2, 6);
  });

  for (const [name, framing] of EXIT_WINDOWS) {
    it(`centres the far end of the view in the free space at ${name}`, () => {
      const farEnd = seen(cameraAtExit(framing), ROTUNDA.x, EYE, 0);

      expect(farEnd.x).toBeCloseTo(-framing.labelShare, 6);
      expect((1 - farEnd.y) / 2).toBeCloseTo(framing.vistaLine, 6);
      expect((farEnd.x + 1) / 2)
        .withContext("the middle of the width beside the label")
        .toBeCloseTo((1 - framing.labelShare) / 2, 6);
    });

    it(`keeps every doorway square and nests each in the one before it at ${name}`, () => {
      const camera = cameraAtExit(framing);
      const farEnd = seen(camera, ROTUNDA.x, EYE, 0);
      const doors = DOOR_XS.map((door) => {
        const face = door + WALL_THICKNESS / 2;
        const [left, right] = [
          seen(camera, face, 0, DOOR.width / 2),
          seen(camera, face, 0, -DOOR.width / 2),
        ];
        const [head, foot] = [seen(camera, face, DOOR.height, DOOR.width / 2), left];
        expect(head.x).withContext(`door jamb at ${door} vertical`).toBeCloseTo(foot.x, 6);
        expect(farEnd.x - left.x)
          .withContext(`door at ${door} symmetric horizontally`)
          .toBeCloseTo(right.x - farEnd.x, 6);
        expect(head.y - farEnd.y)
          .withContext(`door at ${door} symmetric vertically`)
          .toBeCloseTo(farEnd.y - foot.y, 6);
        return { left: left.x, right: right.x, head: head.y, foot: foot.y };
      });

      // From the hall door to Room IV's, each nearer doorway encloses the one beyond it
      doors.slice(1).forEach((nearer, index) => {
        const beyond = doors[index];
        expect(nearer.left).toBeLessThan(beyond.left);
        expect(nearer.right).toBeGreaterThan(beyond.right);
        expect(nearer.head).toBeGreaterThan(beyond.head);
        expect(nearer.foot).toBeLessThan(beyond.foot);
      });
    });

    it(`shows the statue inside the hall doorway at ${name}`, () => {
      const camera = cameraAtExit(framing);
      const face = DOOR_XS[0] + WALL_THICKNESS / 2;
      const heart = seen(camera, statueHeart.x, statueHeart.y, statueHeart.z);

      expect(heart.x).toBeGreaterThan(seen(camera, face, 0, DOOR.width / 2).x);
      expect(heart.x).toBeLessThan(seen(camera, face, 0, -DOOR.width / 2).x);
      expect(heart.y).toBeLessThan(seen(camera, face, DOOR.height, 0).y);
      expect(heart.y).toBeGreaterThan(seen(camera, face, 0, 0).y);
      expect(Math.abs(heart.x)).toBeLessThan(1);
      expect(Math.abs(heart.y)).toBeLessThan(1);
    });

    it(`keeps the zoom within its range at ${name}`, () => {
      const { zoom } = exitPose(framing).lens!;

      expect(zoom).toBeGreaterThanOrEqual(0.85);
      expect(zoom).toBeLessThanOrEqual(1.5);
    });
  }

  for (const [name, framing] of EXIT_WINDOWS.filter(([, framing]) => framing.labelShare > 0)) {
    it(`shows the nearest doorway below the header and zooms in when wide at ${name}`, () => {
      const camera = cameraAtExit(framing);
      const face = DOOR_XS[3] + WALL_THICKNESS / 2;
      const head = (1 - seen(camera, face, DOOR.height, 0).y) / 2;
      const foot = (1 - seen(camera, face, 0, 0).y) / 2;

      if (framing.aspect > 1.7) expect(exitPose(framing).lens!.zoom).toBeGreaterThan(1.3);
      expect(head).toBeGreaterThan(HEADER);
      expect(foot).toBeLessThan(1);
      expect(foot - head)
        .withContext("the doorway's share of the height")
        .toBeLessThanOrEqual(0.7 + 1e-9);
    });

    it(`shows the catalogue stand beside that doorway and left of the label at ${name}`, () => {
      const camera = cameraAtExit(framing);
      const jamb = seen(camera, DOOR_XS[3] + WALL_THICKNESS / 2, 1, DOOR.width / 2).x;
      const [near, far] = [
        seen(camera, STAND.x, 0.9, STAND.z - STAND.half).x,
        seen(camera, STAND.x, 0.9, STAND.z + STAND.half).x,
      ];

      expect(near).withContext("clear of the doorway").toBeLessThan(jamb);
      expect(far).withContext("inside the left edge of the viewport").toBeGreaterThan(-1);
      expect((near + 1) / 2).toBeLessThan(1 - framing.labelShare);
    });
  }

  for (const [name, framing] of EXIT_WINDOWS.filter(([, framing]) => framing.labelShare === 0)) {
    it(`keeps the whole stand on screen when the label overlays the scene, at ${name}`, () => {
      const camera = cameraAtExit(framing);

      expect(seen(camera, STAND.x, 0.9, STAND.z + STAND.half).x).toBeGreaterThan(-1);
      expect(seen(camera, STAND.x, 0.9, STAND.z - STAND.half).x).toBeLessThan(
        seen(camera, DOOR_XS[3] + WALL_THICKNESS / 2, 1, DOOR.width / 2).x
      );
    });
  }

  it("zooms out on a phone so the stand stays on screen", () => {
    expect(exitPose(EXIT_WINDOWS[4][1]).lens!.zoom).toBeLessThan(1);
  });

  it("keeps the stand well clear of the line of sight through the doorways", () => {
    expect(STAND.z - STAND.half).toBeGreaterThan(DOOR.width / 2 + 0.24);
    expect(STAND.x).toBeGreaterThan(DOOR_XS[3] + WALL_THICKNESS / 2);
    expect(STAND.x).toBeLessThan(DOOR_XS[3] + 1);
    expect(STAND.z + STAND.half).toBeLessThan(HALF_DEPTH);
  });

  it("keeps the same position and target for every framing; only the lens differs", () => {
    const [wide, phone] = [exitPose(EXIT_WINDOWS[0][1]), exitPose(EXIT_WINDOWS[4][1])];

    expect(phone.position.equals(wide.position)).toBeTrue();
    expect(phone.target.equals(wide.target)).toBeTrue();
  });
});

describe("fitLens", () => {
  const plain = () => new PerspectiveCamera(50, 1.8, 0.1, 80);
  const ahead = (camera: PerspectiveCamera) => {
    camera.updateMatrixWorld();
    return new Vector3(0, 0, -30).project(camera);
  };

  it("leaves the camera unchanged for the plain lens", () => {
    const camera = plain();

    fitLens(camera, { zoom: 1, across: 0, up: 0 });

    expect(camera.projectionMatrix.equals(plain().projectionMatrix)).toBeTrue();
    expect(camera.view?.enabled ?? false).toBeFalse();
  });

  it("shifts the point straight ahead by the requested half-screens", () => {
    const camera = plain();

    fitLens(camera, { zoom: 1, across: -0.44, up: 0.3 });

    expect(ahead(camera).x).toBeCloseTo(-0.44, 6);
    expect(ahead(camera).y).toBeCloseTo(0.3, 6);
  });

  it("keeps the camera's aspect ratio", () => {
    const camera = plain();

    fitLens(camera, { zoom: 1.4, across: -0.3, up: -0.1 });

    expect(camera.aspect).toBe(1.8);
  });

  it("scales by the zoom about the shifted centre", () => {
    const [wide, long] = [plain(), plain()];
    fitLens(wide, { zoom: 1, across: -0.3, up: 0 });
    fitLens(long, { zoom: 1.5, across: -0.3, up: 0 });
    const aside = new Vector3(2, 1, -30);

    const [before, after] = [aside.clone().project(wide), aside.clone().project(long)];

    expect(after.x - -0.3).toBeCloseTo((before.x - -0.3) * 1.5, 6);
    expect(after.y).toBeCloseTo(before.y * 1.5, 6);
  });

  it("keeps vertical edges vertical and horizontal edges horizontal", () => {
    const camera = plain();
    fitLens(camera, { zoom: 1.2, across: -0.44, up: 0.2 });
    camera.updateMatrixWorld();
    const corner = (x: number, y: number) => new Vector3(x, y, -12).project(camera);

    expect(corner(-1.2, 1.65).x).toBeCloseTo(corner(-1.2, -1.65).x, 6);
    expect(corner(-1.2, 1.65).y).toBeCloseTo(corner(1.2, 1.65).y, 6);
  });

  it("restores the plain lens after a shifted one", () => {
    const camera = plain();
    fitLens(camera, { zoom: 1.4, across: -0.44, up: 0.2 });

    fitLens(camera, { zoom: 1, across: 0, up: 0 });

    expect(camera.projectionMatrix.equals(plain().projectionMatrix)).toBeTrue();
  });

  it("keeps the shift when the aspect ratio changes", () => {
    const camera = plain();
    fitLens(camera, { zoom: 1, across: -0.44, up: 0 });

    camera.aspect = 0.6;
    camera.updateProjectionMatrix();

    expect(ahead(camera).x).toBeCloseTo(-0.44, 6);
    fitLens(camera, { zoom: 1, across: -0.2, up: 0 });
    expect(camera.aspect).toBe(0.6);
    expect(ahead(camera).x).toBeCloseTo(-0.2, 6);
  });
});

describe("closing lens along the route", () => {
  const lensAt = (path: CameraPath, progress: number) => {
    const out = {
      position: new Vector3(),
      target: new Vector3(),
      lens: { zoom: -1, across: -1, up: -1 },
    };
    path.sample(progress, out);
    return out.lens;
  };

  for (const [name, framing] of EXIT_WINDOWS) {
    it(`is the plain lens at every point up to the desk stop at ${name}`, () => {
      const { path, poses } = pathFor(WORKS, framing);
      const letter = poses.length - 2;

      for (let step = 0; step <= letter * 20; step++) {
        expect(lensAt(path, step / 20))
          .withContext(`progress ${step / 20}`)
          .toEqual({ zoom: 1, across: 0, up: 0 });
      }
    });

    it(`matches the closing pose's lens at and past the exit at ${name}`, () => {
      const { path, poses } = pathFor(WORKS, framing);
      const exit = poses.length - 1;

      expect(lensAt(path, exit)).toEqual(poses[exit].lens!);
      expect(lensAt(path, exit + 5))
        .withContext("past the end of the route")
        .toEqual(poses[exit].lens!);
    });
  }

  it("blends in over the last segment with the view turn, without jumps", () => {
    const { path, poses } = pathFor(WORKS, EXIT_WINDOWS[0][1]);
    const exit = poses.length - 1;
    const { zoom, across, up } = poses[exit].lens!;

    let before = lensAt(path, exit - 1);
    for (let step = 1; step <= 100; step++) {
      const progress = exit - 1 + step / 100;
      const here = lensAt(path, progress);
      expect(Math.abs(here.across - before.across))
        .withContext(`across at ${progress.toFixed(2)}`)
        .toBeLessThan(Math.abs(across) * 0.02);
      expect(Math.abs(here.zoom - before.zoom))
        .withContext(`zoom at ${progress.toFixed(2)}`)
        .toBeLessThan(Math.abs(zoom - 1) * 0.02);
      expect(Math.abs(here.up - before.up))
        .withContext(`up at ${progress.toFixed(2)}`)
        .toBeLessThan(Math.abs(up) * 0.02 + 1e-9);
      expect(Math.abs(here.across)).toBeGreaterThanOrEqual(Math.abs(before.across));
      before = here;
    }
    expect(lensAt(path, exit - 0.5).across).toBeCloseTo(across / 2, 6);
  });

  it("is written only when the output pose has a lens", () => {
    const { path, poses } = pathFor(WORKS, EXIT_WINDOWS[0][1]);
    const out: Pose = { position: new Vector3(), target: new Vector3() };

    path.sample(poses.length - 1, out);

    expect(out.lens).toBeUndefined();
  });

  it("never modifies the input poses", () => {
    const { path, poses } = pathFor(WORKS, EXIT_WINDOWS[0][1]);
    const exit = poses.length - 1;
    const closing = { ...poses[exit].lens! };

    lensAt(path, exit - 0.5);
    lensAt(path, 2);

    expect(poses[exit].lens).toEqual(closing);
    expect(poses.slice(0, exit).every((pose) => pose.lens === undefined)).toBeTrue();
  });
});

describe("route to the exit", () => {
  const sample = (path: CameraPath, progress: number): Pose => {
    const out: Pose = { position: new Vector3(), target: new Vector3() };
    path.sample(progress, out);
    return out;
  };

  for (const [name, framing] of [...FRAMINGS, ...EXIT_WINDOWS]) {
    it(`stays in Room IV from the desk stop on, clear of its walls, at ${name}`, () => {
      const { path, poses } = pathFor(WORKS, framing);
      const exit = poses.length - 1;

      for (let progress = exit - 1; progress <= exit + 1e-9; progress += 0.01) {
        const { position } = sample(path, progress);
        expect(position.x)
          .withContext(`progress ${progress.toFixed(2)}`)
          .toBeGreaterThan(DOOR_XS[3] + WALL_THICKNESS / 2 + 0.3);
        expect(position.x)
          .withContext(`progress ${progress.toFixed(2)}`)
          .toBeLessThan(END_WALL_X - WALL_THICKNESS / 2 - 0.3);
        expect(Math.abs(position.z))
          .withContext(`progress ${progress.toFixed(2)}`)
          .toBeLessThan(HALF_DEPTH - 0.3);
      }
    });

    it(`keeps at least 0.7 m from the catalogue stand on the way to the exit at ${name}`, () => {
      const { path, poses } = pathFor(WORKS, framing);
      const exit = poses.length - 1;

      for (let progress = exit - 2; progress <= exit + 1e-9; progress += 0.01) {
        const { position } = sample(path, progress);
        const apart = Math.hypot(position.x - STAND.x, position.z - STAND.z);
        expect(apart)
          .withContext(`progress ${progress.toFixed(2)} at ${position.toArray()}`)
          .toBeGreaterThan(STAND.half + 0.7);
      }
    });

    it(`turns from the desk wall to face back along the building at ${name}`, () => {
      const { path, poses } = pathFor(WORKS, framing);
      const exit = poses.length - 1;
      const facing = (progress: number) => {
        const { position, target } = sample(path, progress);
        return target.clone().sub(position).normalize();
      };

      expect(facing(exit - 1).z)
        .withContext("at the desk stop, towards the hanging wall")
        .toBeLessThan(-0.8);
      expect(facing(exit).x).toBeCloseTo(-1, 6);
      expect(facing(exit).y).toBeCloseTo(0, 6);
      expect(facing(exit).z).toBeCloseTo(0, 6);
    });
  }

  it("turns the short way, towards the doorway and never towards the end window", () => {
    const { path, poses } = pathFor(WORKS, EXIT_WINDOWS[0][1]);
    const exit = poses.length - 1;

    for (let progress = exit - 1; progress <= exit + 1e-9; progress += 0.01) {
      const { position, target } = sample(path, progress);
      expect(target.x - position.x)
        .withContext(`progress ${progress.toFixed(2)}`)
        .toBeLessThan(0.75);
    }
  });
});
