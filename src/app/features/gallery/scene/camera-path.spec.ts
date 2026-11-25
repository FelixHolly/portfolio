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
  { slug: "a", kind: "commission", images: [1, 2, 3].map((n) => ({ src: `a${n}`, portrait: false })) },
  { slug: "b", kind: "study", images: [{ src: "b", portrait: true }] },
  { slug: "c", kind: "study", images: [{ src: "c", portrait: true }] },
  { slug: "d", kind: "self-portrait", images: [{ src: "d", portrait: false }] },
];

const BAND: PageFraming["statueBand"] = [0.4, 0.88];
const frame = (aspect: number, labelShare: number, statueBand = BAND, vistaLine = MID_LINE): Framing => ({ aspect, labelShare, statueBand, vistaLine });

const FRAMINGS: [string, Framing][] = [
  ["1440x900 beside a label", frame(1.6, 0.377)],
  ["1920x1080 beside a label", frame(16 / 9, 0.3)],
  ["1024x768 beside a label", frame(4 / 3, 0.42)],
  ["900x1200 at the label cap", frame(0.75, 0.6)],
  ["850x1000 with labels over the scene", frame(0.85, 0)],
  ["a phone", frame(390 / 664, 0, [0.42, 0.7])],
  ["a phone held sideways", frame(750 / 342, 0, [0.52, 0.86])],
  ["an ultrawide", frame(3.5, 0.2)],
];

function pathFor(works: SceneWork[], framing: Framing): { path: CameraPath; poses: Pose[] } {
  const slots = pieceSlots(works);
  const poses = buildPoses(slots, framing);
  return { path: new CameraPath(poses, buildWaypoints(slots.length)), poses };
}

/** True when a point is inside the rotunda, the enfilade, or the doorway joining them. */
function insideBuilding(point: Vector3): boolean {
  const inRotunda = Math.hypot(point.x - ROTUNDA.x, point.z) < ROTUNDA.radius - 0.2;
  const inEnfilade = point.x > 4.8 && point.x < END_WALL_X - WALL_THICKNESS / 2 && Math.abs(point.z) < HALF_DEPTH - 0.15;
  return inRotunda || inEnfilade;
}

function throughADoor(point: Vector3): boolean {
  return DOOR_XS.some((x) => Math.abs(point.x - x) < 0.25) ? Math.abs(point.z) < DOOR.width / 2 - 0.2 : true;
}

describe("buildPoses", () => {
  it("gives one pose per stop: the entrance, two in Room I, one for each later room, the exit, plus one per work", () => {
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
        expect(insideBuilding(pose.position)).withContext(`stop ${index} at ${pose.position.toArray()}`).toBeTrue();
      }
    });
  }

  for (const [name, framing] of FRAMINGS) {
    it(`stands every stop in its own room at ${name}`, () => {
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
        expect(x).withContext(`stop ${1 + index}`).toBeGreaterThan(west + wall);
        expect(x).withContext(`stop ${1 + index}`).toBeLessThan(east - wall);
      });
    });
  }

  it("stands each work stop square to the hanging wall, in front of its own piece", () => {
    const slots = pieceSlots(WORKS);
    const poses = buildPoses(slots, frame(1.6, 0));

    slots.forEach((slot, index) => {
      const pose = poses[4 + index];
      expect(pose.target.z).toBe(HANG_Z);
      expect(pose.position.x).toBeCloseTo(slot.centre.x, 6);
      expect(pose.target.x).toBeCloseTo(pose.position.x, 6);
    });
  });

  it("stands further back and off to the right when a label takes part of the screen", () => {
    const slots = pieceSlots(WORKS);
    const open = buildPoses(slots, frame(1.6, 0))[4];
    const beside = buildPoses(slots, frame(1.6, 0.4))[4];

    expect(beside.position.z).toBeGreaterThan(open.position.z);
    expect(beside.position.x).toBeGreaterThan(slots[0].centre.x);
  });

  it("keeps the wide last frame out of sight from in front of the study before it, on a short wide screen", () => {
    // 1288x654, where the label and its gutter take 44% of the width
    const framing = frame(1288 / 654, 0.44);
    const slots = pieceSlots(WORKS);
    const study = buildPoses(slots, framing)[6];
    const wide = slots[3];
    const camera = new PerspectiveCamera(fieldOfView(framing.aspect), framing.aspect, 0.1, 80);
    camera.position.copy(study.position);
    camera.lookAt(study.target);
    // As far as the scene turns when the mouse rests at the right edge of the screen
    camera.rotateY(-0.06);
    camera.updateMatrixWorld();

    const nearEdge = new Vector3(wide.centre.x - wide.span / 2, wide.centre.y, HANG_Z).project(camera);

    expect(nearEdge.x).toBeGreaterThan(1);
  });
});

// Window sizes with the share of the width the label and its gutter take, as the page measures it
const WINDOWS: [string, Framing][] = [
  ["1288x654", frame(1288 / 654, 0.44)],
  ["1440x790", frame(1440 / 790, 0.42)],
  ["1920x969", frame(1920 / 969, 0.3)],
  ["1024x768", frame(1024 / 768, 0.45)],
  ...FRAMINGS.filter(([, framing]) => framing.labelShare > 0 && framing.aspect > 1),
];
/** The header's share of the height of the shortest window the gallery is checked at. */
const HEADER = 84 / 654;
/** As far as the scene turns either way when the mouse rests at an edge of the screen. */
const TURNS = [0, 0.06, -0.06];
const PORTRAIT_STOP = 1;
const SKILLS_STOP = 2;
/** What the mat and the bars add to the picture all round. */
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

describe("the portrait pose", () => {
  const halfWidth = PORTRAIT.width / 2 + PORTRAIT_SURROUND;
  const halfHeight = PORTRAIT.height / 2 + PORTRAIT_SURROUND;

  /** The corners of the frame, bars included, as shares of the screen from its left and top. */
  function frameOnScreen(camera: PerspectiveCamera): { left: number; right: number; top: number; bottom: number } {
    const topLeft = new Vector3(PORTRAIT.x - halfWidth, PORTRAIT.y + halfHeight, HANG_Z).project(camera);
    const bottomRight = new Vector3(PORTRAIT.x + halfWidth, PORTRAIT.y - halfHeight, HANG_Z).project(camera);
    return { left: (topLeft.x + 1) / 2, right: (bottomRight.x + 1) / 2, top: (1 - topLeft.y) / 2, bottom: (1 - bottomRight.y) / 2 };
  }

  for (const [name, framing] of WINDOWS) {
    it(`shows the whole frame left of the label and under the header at ${name}, however the mouse turns the view`, () => {
      for (const yaw of TURNS) {
        const onScreen = frameOnScreen(cameraAtStop(PORTRAIT_STOP, framing, yaw));

        expect(onScreen.left).withContext(`yaw ${yaw}`).toBeGreaterThan(0.02);
        expect(onScreen.right).withContext(`yaw ${yaw}`).toBeLessThan(1 - framing.labelShare - 0.02);
        expect(onScreen.top).withContext(`yaw ${yaw}`).toBeGreaterThan(HEADER + 0.03);
        expect(onScreen.bottom).withContext(`yaw ${yaw}`).toBeLessThan(0.92);
      }
    });

    it(`sets the frame in the middle of the space the label leaves at ${name}`, () => {
      const onScreen = frameOnScreen(cameraAtStop(PORTRAIT_STOP, framing));

      expect((onScreen.left + onScreen.right) / 2).toBeCloseTo((1 - framing.labelShare) / 2, 1);
    });
  }

  // An ultrawide sees the whole room, the plaques with it
  for (const [name, framing] of WINDOWS.filter(([, window]) => window.aspect < 3)) {
    it(`shows no plaque at ${name}: the nearest one stays beyond the right edge, however the mouse turns the view`, () => {
      for (const yaw of TURNS) {
        const camera = cameraAtStop(PORTRAIT_STOP, framing, yaw);
        const nearEdge = new Vector3(SKILL_PLAQUES.x - SKILL_WALL.width / 2 - 0.05, SKILL_PLAQUES.y, HANG_Z).project(camera);

        expect(nearEdge.x).withContext(`yaw ${yaw}`).toBeGreaterThan(1);
      }
    });

    it(`keeps the portrait out of sight from in front of the plaques at ${name}, however the mouse turns the view`, () => {
      for (const yaw of TURNS) {
        const camera = cameraAtStop(SKILLS_STOP, framing, yaw);
        const nearEdge = new Vector3(PORTRAIT.x + halfWidth + 0.05, PORTRAIT.y, HANG_Z).project(camera);

        expect(nearEdge.x).withContext(`yaw ${yaw}`).toBeLessThan(-1);
      }
    });
  }

  it("makes the portrait the room's centrepiece in the owner's 1288x654 window: its frame takes over half the height", () => {
    const onScreen = frameOnScreen(cameraAtStop(PORTRAIT_STOP, WINDOWS[0][1]));

    expect(onScreen.bottom - onScreen.top).toBeGreaterThan(0.55);
    expect(onScreen.bottom - onScreen.top).toBeLessThan(0.7);
  });

  it("stands square to the wall in front of the portrait, in Room I and nearer its first door than the plaques' stop", () => {
    const poses = buildPoses(pieceSlots(WORKS), frame(1.6, 0));
    const pose = poses[PORTRAIT_STOP];

    expect(pose.position.x).toBeCloseTo(PORTRAIT.x, 6);
    expect(pose.target.x).toBeCloseTo(pose.position.x, 6);
    expect(pose.target.z).toBe(HANG_Z);
    expect(pose.position.x).toBeGreaterThan(DOOR_XS[0]);
    expect(pose.position.x).toBeLessThan(poses[SKILLS_STOP].position.x);
  });

  it("stands closer to the portrait than to the plaques, and never nearer than a visitor would", () => {
    for (const [name, framing] of WINDOWS) {
      const poses = buildPoses(pieceSlots(WORKS), framing);
      const back = poses[PORTRAIT_STOP].position.z - HANG_Z;

      expect(back).withContext(name).toBeGreaterThanOrEqual(2.8);
      expect(back).withContext(name).toBeLessThan(poses[SKILLS_STOP].position.z - HANG_Z);
    }
  });
});

describe("the skills pose", () => {
  const cameraAt = (framing: Framing, yaw = 0) => cameraAtStop(SKILLS_STOP, framing, yaw);

  /** The corners of the whole block of plaques, as shares of the screen from its left and top. */
  function blockOnScreen(camera: PerspectiveCamera): { left: number; right: number; top: number; bottom: number } {
    const corner = (across: number, up: number) =>
      new Vector3(SKILL_PLAQUES.x + (across * SKILL_WALL.width) / 2, SKILL_PLAQUES.y + (up * SKILL_WALL.height) / 2, HANG_Z).project(camera);
    const topLeft = corner(-1, 1);
    const bottomRight = corner(1, -1);
    return { left: (topLeft.x + 1) / 2, right: (bottomRight.x + 1) / 2, top: (1 - topLeft.y) / 2, bottom: (1 - bottomRight.y) / 2 };
  }

  for (const [name, framing] of WINDOWS) {
    it(`shows all four plaques left of the label and under the header at ${name}`, () => {
      const block = blockOnScreen(cameraAt(framing));

      expect(block.left).toBeGreaterThan(0.02);
      expect(block.right).toBeLessThan(1 - framing.labelShare - 0.02);
      expect(block.top).toBeGreaterThan(HEADER + 0.03);
      expect(block.bottom).toBeLessThan(0.9);
    });

    it(`keeps the block left of the label at ${name} when the mouse turns the view either way`, () => {
      for (const yaw of [0.06, -0.06]) {
        const block = blockOnScreen(cameraAt(framing, yaw));

        expect(block.left).withContext(`yaw ${yaw}`).toBeGreaterThan(0);
        expect(block.right).withContext(`yaw ${yaw}`).toBeLessThan(1 - framing.labelShare);
      }
    });

    it(`sets the block in the middle of the space the label leaves at ${name}`, () => {
      const block = blockOnScreen(cameraAt(framing));

      expect((block.left + block.right) / 2).toBeCloseTo((1 - framing.labelShare) / 2, 1);
    });

  }

  it("letters the tools about 14 px tall in the owner's 1288x654 window, and the headings large enough to read", () => {
    const block = blockOnScreen(cameraAt(WINDOWS[0][1]));
    const pixelsPerMetre = ((block.bottom - block.top) * 654) / SKILL_WALL.height;
    // A tool is lettered at 0.78 of its line and Boska's capitals stand 0.715 of that; a heading is 54 of the plaque's 1024 pixels
    const capitals = pixelsPerMetre * SKILL_PLAQUES.line * 0.78 * 0.715;
    const heading = (pixelsPerMetre * SKILL_PLAQUES.width * 54) / 1024;

    expect(capitals).toBeGreaterThan(14);
    expect(heading).toBeGreaterThan(13.5);
  });

  it("steps back for the block's height where the screen is wide, and for its width where the label leaves little", () => {
    const back = (framing: Framing) => buildPoses(pieceSlots(WORKS), framing)[SKILLS_STOP].position.z - HANG_Z;
    const tan = Math.tan(MathUtils.degToRad(25));

    expect(back(frame(1288 / 654, 0.44))).toBeCloseTo(back(frame(3.5, 0.2)), 6);
    expect((SKILL_WALL.height + 0.06) / (2 * tan * back(frame(1288 / 654, 0.44)))).toBeCloseTo(0.72, 3);
    expect(back(frame(1024 / 768, 0.45))).toBeGreaterThan(back(frame(1288 / 654, 0.44)) + 1);
  });

  it("stands square to the wall in front of the block, in Room I", () => {
    const pose = buildPoses(pieceSlots(WORKS), frame(1.6, 0))[SKILLS_STOP];

    expect(pose.position.x).toBeCloseTo(SKILL_PLAQUES.x, 6);
    expect(pose.target.x).toBeCloseTo(pose.position.x, 6);
    expect(pose.target.z).toBe(HANG_Z);
    expect(pose.position.x).toBeGreaterThan(DOOR_XS[0]);
    expect(pose.position.x).toBeLessThan(DOOR_XS[1]);
  });
});

describe("the entrance pose", () => {
  // The statue's crown and front paws stand this far towards the arriving visitor from its middle.
  const crown = new Vector3(ROTUNDA.x - 0.7, ROTUNDA.plinthHeight + ROTUNDA.lionHeight, 0);
  const feet = new Vector3(ROTUNDA.x - 0.9, ROTUNDA.plinthHeight, 0);
  const farthest = ROTUNDA.radius - 0.5;

  const entrance = (framing: Framing): Pose => buildPoses(pieceSlots(WORKS), framing)[0];
  const distance = (pose: Pose): number => ROTUNDA.x - pose.position.x;

  /** Where a point of the hall lands on screen, as a share of the screen's height from the top. */
  function onScreen(pose: Pose, framing: Framing, point: Vector3): number {
    const camera = new PerspectiveCamera(fieldOfView(framing.aspect), framing.aspect, 0.1, 80);
    camera.position.copy(pose.position);
    camera.lookAt(pose.target);
    camera.updateMatrixWorld();
    return (1 - point.clone().project(camera).y) / 2;
  }

  it("faces the statue head-on down the hall's axis, from standing height", () => {
    const pose = entrance(FRAMINGS[0][1]);

    expect(pose.position.z).toBe(0);
    expect(pose.target.z).toBe(0);
    expect(pose.target.x).toBe(ROTUNDA.x);
    expect(pose.position.x).toBeLessThan(ROTUNDA.x - 3.9);
    expect(pose.position.y).toBe(EYE);
  });

  for (const [name, framing] of FRAMINGS) {
    it(`keeps the statue's head exactly under the name at ${name}`, () => {
      expect(onScreen(entrance(framing), framing, crown)).toBeCloseTo(framing.statueBand[0], 3);
    });
  }

  it("fills the band from the name down to the plaques where the hall is deep enough", () => {
    const framing = frame(1440 / 790, 0.4, [0.36, 0.9]);
    const pose = entrance(framing);

    expect(distance(pose)).toBeLessThan(farthest - 0.1);
    expect(onScreen(pose, framing, feet)).toBeCloseTo(0.9, 2);
  });

  it("lets the statue's width set the distance on a narrow screen with height to spare", () => {
    const framing = frame(0.4, 0, [0.05, 0.99]);
    const back = distance(entrance(framing));
    const visibleWidth = 2 * back * Math.tan(MathUtils.degToRad(fieldOfView(0.4) / 2)) * 0.4;

    expect(back).toBeGreaterThan(4.5);
    expect(2.3 / visibleWidth).toBeCloseTo(0.84, 3);
  });

  it("stands further back the less room the text leaves", () => {
    const roomy = distance(entrance(frame(1.8, 0, [0.3, 0.9])));
    const tight = distance(entrance(frame(1.8, 0, [0.3, 0.72])));

    expect(tight).toBeGreaterThan(roomy);
  });

  it("backs up to the far wall when the band is too short, and lets the feet run on behind the plaques", () => {
    const framing = frame(390 / 664, 0, [0.42, 0.5]);
    const pose = entrance(framing);

    expect(distance(pose)).toBeCloseTo(farthest, 6);
    expect(onScreen(pose, framing, crown)).toBeCloseTo(0.42, 3);
    expect(onScreen(pose, framing, feet)).toBeGreaterThan(0.5);
  });

  for (const band of [[0.9, 0.2], [0, 0], [0.5, 0.5], [0, 1], [1.4, 2], [-0.3, 0.1]] as const) {
    it(`still stands inside the hall for a band of ${band.join(" to ")}`, () => {
      const pose = entrance(frame(1.6, 0.3, band));

      for (const value of [...pose.position.toArray(), ...pose.target.toArray()]) expect(Number.isFinite(value)).toBeTrue();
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
      expect(at.position.distanceTo(pose.position)).withContext(`position ${index}`).toBeLessThan(1e-6);
      expect(at.target.distanceTo(pose.target)).withContext(`target ${index}`).toBeLessThan(1e-6);
    });
  });

  it("clamps positions before the entrance and beyond the last room", () => {
    const { path, poses } = pathFor(WORKS, FRAMINGS[0][1]);

    expect(sample(path, -3).position.distanceTo(poses[0].position)).toBeLessThan(1e-6);
    expect(sample(path, 99).position.distanceTo(poses[poses.length - 1].position)).toBeLessThan(1e-6);
  });

  for (const [name, framing] of FRAMINGS) {
    it(`walks the whole route inside the building and through the doors at ${name}`, () => {
      const { path, poses } = pathFor(WORKS, framing);
      let previous = sample(path, 0).position.clone();

      for (let progress = 0; progress <= poses.length - 1; progress += 0.02) {
        const { position, target } = sample(path, progress);
        expect(insideBuilding(position)).withContext(`progress ${progress.toFixed(2)} at ${position.toArray()}`).toBeTrue();
        expect(throughADoor(position)).withContext(`door at progress ${progress.toFixed(2)}`).toBeTrue();
        expect(position.distanceTo(previous)).withContext(`jump at ${progress.toFixed(2)}`).toBeLessThan(1.2);
        expect(position.distanceTo(target)).withContext(`look target at ${progress.toFixed(2)}`).toBeGreaterThan(0.5);
        previous = position.clone();
      }
    });
  }

  it("keeps the eye near standing height along the whole route", () => {
    const { path, poses } = pathFor(WORKS, FRAMINGS[0][1]);

    for (let progress = 0; progress <= poses.length - 1; progress += 0.05) {
      const y = sample(path, progress).position.y;
      expect(y).toBeGreaterThan(1.5);
      expect(y).toBeLessThan(1.85);
    }
  });

  it("rounds the statue instead of walking through it", () => {
    const { path } = pathFor(WORKS, FRAMINGS[0][1]);

    for (let progress = 0; progress <= 1; progress += 0.01) {
      const { position } = sample(path, progress);
      expect(Math.hypot(position.x - ROTUNDA.x, position.z)).withContext(`progress ${progress.toFixed(2)}`).toBeGreaterThan(2.2);
    }
  });

  it("walks through the first door on its middle line, looking on into the room and already turning to the portrait", () => {
    const { path } = pathFor(WORKS, FRAMINGS[0][1]);
    let atDoor = sample(path, 0);
    for (let progress = 0; progress <= PORTRAIT_STOP; progress += 0.002) {
      const here = sample(path, progress);
      if (Math.abs(here.position.x - DOOR_XS[0]) < Math.abs(atDoor.position.x - DOOR_XS[0])) atDoor = here;
    }
    const heading = Math.atan2(atDoor.target.z - atDoor.position.z, atDoor.target.x - atDoor.position.x);

    expect(Math.abs(atDoor.position.z)).toBeLessThan(0.15);
    // The portrait hangs a few steps inside, on the left: the head turns to it, but never past half way to the wall
    expect(heading).toBeLessThan(0);
    expect(heading).toBeGreaterThan(-Math.PI / 4);
    expect(atDoor.target.x).toBeGreaterThan(atDoor.position.x + 1);
  });

  it("holds the camera level while walking from the statue to Room I", () => {
    const { path } = pathFor(WORKS, FRAMINGS[0][1]);

    for (const progress of [0.35, 0.5, 0.65]) {
      const { position, target } = sample(path, progress);
      const pitch = Math.atan2(target.y - position.y, Math.hypot(target.x - position.x, target.z - position.z));
      expect(Math.abs(pitch)).withContext(`progress ${progress}`).toBeLessThan(0.12);
    }
  });

  it("never snaps its view: the look direction turns smoothly along the whole route", () => {
    const { path, poses } = pathFor(WORKS, FRAMINGS[0][1]);
    const yawAt = (progress: number) => {
      const { position, target } = sample(path, progress);
      return Math.atan2(target.z - position.z, target.x - position.x);
    };

    let previous = yawAt(0);
    for (let progress = 0.0005; progress <= poses.length - 1; progress += 0.0005) {
      const yaw = yawAt(progress);
      const turn = Math.abs(Math.atan2(Math.sin(yaw - previous), Math.cos(yaw - previous)));
      expect(turn).withContext(`progress ${progress.toFixed(4)}`).toBeLessThan(0.02);
      previous = yaw;
    }
  });

  it("looks ahead along the route mid-stride, not back at the stop it left", () => {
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

/** The header's foot and the screen's own, halved: where the page puts the closing view's far end beside a label. */
const VISTA_LINE = (HEADER + 1) / 2;
/** Windows as the page measures them at the exit: beside a label on a wide screen, above one on a phone. */
const EXIT_WINDOWS: [string, Framing][] = [
  ["1288x654", frame(1288 / 654, 0.44, BAND, VISTA_LINE)],
  ["1440x790", frame(1440 / 790, 0.42, BAND, VISTA_LINE)],
  ["1920x969", frame(1920 / 969, 0.3, BAND, VISTA_LINE)],
  ["1024x768", frame(1024 / 768, 0.45, BAND, VISTA_LINE)],
  ["a phone, the far end above its label", frame(390 / 844, 0, BAND, 0.19)],
  ["a small phone", frame(320 / 568, 0, BAND, 0.14)],
  ["a tablet held upright", frame(820 / 1180, 0, BAND, 0.2)],
];

describe("the closing pose", () => {
  const exitPose = (framing: Framing): Pose => {
    const poses = buildPoses(pieceSlots(WORKS), framing);
    return poses[poses.length - 1];
  };
  /** The camera as the scene sets it at the exit, turned as far as the mouse turns it. */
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
  /** A point of the building on screen, in half-screens right of and above the screen's middle. */
  const seen = (camera: PerspectiveCamera, x: number, y: number, z: number) => new Vector3(x, y, z).project(camera);
  const roomFour = { from: DOOR_XS[3] + WALL_THICKNESS / 2, to: END_WALL_X - WALL_THICKNESS / 2 };
  const statueHeart = new Vector3(ROTUNDA.x, ROTUNDA.plinthHeight + ROTUNDA.lionHeight / 2, 0);

  it("is the last pose of the route, and the only one with a lens of its own", () => {
    const poses = buildPoses(pieceSlots(WORKS), EXIT_WINDOWS[0][1]);

    expect(poses.map((pose) => pose.lens !== undefined)).toEqual([...poses.slice(1).map(() => false), true]);
  });

  for (const [name, framing] of [...FRAMINGS, ...EXIT_WINDOWS]) {
    it(`stands on the building's axis at the far end of Room IV, at eye height, at ${name}`, () => {
      const { position } = exitPose(framing);

      expect(position.z).toBe(0);
      expect(position.y).toBe(EYE);
      expect(position.x).toBe(EXIT_X);
      expect(position.x).toBeGreaterThan((roomFour.from + roomFour.to) / 2);
      expect(position.x).toBeGreaterThan(DESK.x);
      expect(roomFour.to - position.x).withContext("room to stand in before the last wall").toBeGreaterThan(0.6);
    });
  }

  it("looks straight back along the axis, level, the way the visitor came", () => {
    const { position, target } = exitPose(EXIT_WINDOWS[0][1]);

    expect(target.z).toBe(0);
    expect(target.y).toBe(position.y);
    expect(target.x).toBeLessThan(position.x - 1);
  });

  it("has a clear line through every doorway to the statue, and to the top of the base it stands on", () => {
    const eye = exitPose(EXIT_WINDOWS[0][1]).position;
    const marks = [statueHeart, new Vector3(ROTUNDA.x, ROTUNDA.plinthHeight, 0), new Vector3(ROTUNDA.x, ROTUNDA.plinthHeight + ROTUNDA.lionHeight * 0.8, 0.5)];

    for (const mark of marks) {
      for (const door of DOOR_XS) {
        for (const face of [door - WALL_THICKNESS / 2, door + WALL_THICKNESS / 2]) {
          const through = eye.clone().lerp(mark, (eye.x - face) / (eye.x - mark.x));
          expect(Math.abs(through.z)).withContext(`door at ${door}`).toBeLessThan(DOOR.width / 2);
          expect(through.y).withContext(`door at ${door}`).toBeLessThan(DOOR.height);
          expect(through.y).withContext(`door at ${door}`).toBeGreaterThan(0);
        }
      }
    }
  });

  it("stands at the height of the middle of the doors, so each doorway frames the next evenly above and below", () => {
    expect(EYE).toBeCloseTo(DOOR.height / 2, 6);
  });

  for (const [name, framing] of EXIT_WINDOWS) {
    it(`sets the far end of the view in the middle of what the page leaves free at ${name}`, () => {
      const farEnd = seen(cameraAtExit(framing), ROTUNDA.x, EYE, 0);

      expect(farEnd.x).toBeCloseTo(-framing.labelShare, 6);
      expect((1 - farEnd.y) / 2).toBeCloseTo(framing.vistaLine, 6);
      expect((farEnd.x + 1) / 2).withContext("the middle of the width beside the label").toBeCloseTo((1 - framing.labelShare) / 2, 6);
    });

    it(`keeps every doorway square and nests each in the one before it at ${name}`, () => {
      const camera = cameraAtExit(framing);
      const farEnd = seen(camera, ROTUNDA.x, EYE, 0);
      const doors = DOOR_XS.map((door) => {
        const face = door + WALL_THICKNESS / 2;
        const [left, right] = [seen(camera, face, 0, DOOR.width / 2), seen(camera, face, 0, -DOOR.width / 2)];
        const [head, foot] = [seen(camera, face, DOOR.height, DOOR.width / 2), left];
        expect(head.x).withContext(`jamb of the door at ${door} upright`).toBeCloseTo(foot.x, 6);
        expect(farEnd.x - left.x).withContext(`door at ${door} as wide to the left as to the right`).toBeCloseTo(right.x - farEnd.x, 6);
        expect(head.y - farEnd.y).withContext(`door at ${door} as tall above as below`).toBeCloseTo(farEnd.y - foot.y, 6);
        return { left: left.x, right: right.x, head: head.y, foot: foot.y };
      });

      // From the hall's door to Room IV's: each nearer doorway takes in the whole of the one beyond it
      doors.slice(1).forEach((nearer, index) => {
        const beyond = doors[index];
        expect(nearer.left).toBeLessThan(beyond.left);
        expect(nearer.right).toBeGreaterThan(beyond.right);
        expect(nearer.head).toBeGreaterThan(beyond.head);
        expect(nearer.foot).toBeLessThan(beyond.foot);
      });
    });

    it(`shows the statue inside the hall's own doorway at ${name}`, () => {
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

    it(`keeps the lens within what it may take at ${name}`, () => {
      const { zoom } = exitPose(framing).lens!;

      expect(zoom).toBeGreaterThanOrEqual(0.85);
      expect(zoom).toBeLessThanOrEqual(1.5);
    });
  }

  for (const [name, framing] of EXIT_WINDOWS.filter(([, framing]) => framing.labelShare > 0)) {
    it(`shows the whole of the nearest doorway under the header, and brings the statue nearer with a longer lens where the screen is wide, at ${name}`, () => {
      const camera = cameraAtExit(framing);
      const face = DOOR_XS[3] + WALL_THICKNESS / 2;
      const head = (1 - seen(camera, face, DOOR.height, 0).y) / 2;
      const foot = (1 - seen(camera, face, 0, 0).y) / 2;

      if (framing.aspect > 1.7) expect(exitPose(framing).lens!.zoom).toBeGreaterThan(1.3);
      expect(head).toBeGreaterThan(HEADER);
      expect(foot).toBeLessThan(1);
      expect(foot - head).withContext("the doorway's share of the height").toBeLessThanOrEqual(0.7 + 1e-9);
    });

    it(`shows the stand with the catalogues beside that doorway, left of the label and inside the screen, at ${name}`, () => {
      const camera = cameraAtExit(framing);
      const jamb = seen(camera, DOOR_XS[3] + WALL_THICKNESS / 2, 1, DOOR.width / 2).x;
      const [near, far] = [seen(camera, STAND.x, 0.9, STAND.z - STAND.half).x, seen(camera, STAND.x, 0.9, STAND.z + STAND.half).x];

      expect(near).withContext("clear of the doorway, which it must not stand in").toBeLessThan(jamb);
      expect(far).withContext("inside the left edge of the screen").toBeGreaterThan(-1);
      expect((near + 1) / 2).toBeLessThan(1 - framing.labelShare);
    });
  }

  for (const [name, framing] of EXIT_WINDOWS.filter(([, framing]) => framing.labelShare === 0)) {
    it(`keeps the whole stand on screen where the label lies over the scene, at ${name}`, () => {
      const camera = cameraAtExit(framing);

      expect(seen(camera, STAND.x, 0.9, STAND.z + STAND.half).x).toBeGreaterThan(-1);
      expect(seen(camera, STAND.x, 0.9, STAND.z - STAND.half).x).toBeLessThan(seen(camera, DOOR_XS[3] + WALL_THICKNESS / 2, 1, DOOR.width / 2).x);
    });
  }

  it("takes a wider lens than the screen's own on a phone, rather than lose the stand off its narrow edge", () => {
    expect(exitPose(EXIT_WINDOWS[4][1]).lens!.zoom).toBeLessThan(1);
  });

  it("leaves the vista to the doorways: the stand is nowhere near the line of sight", () => {
    expect(STAND.z - STAND.half).toBeGreaterThan(DOOR.width / 2 + 0.24);
    expect(STAND.x).toBeGreaterThan(DOOR_XS[3] + WALL_THICKNESS / 2);
    expect(STAND.x).toBeLessThan(DOOR_XS[3] + 1);
    expect(STAND.z + STAND.half).toBeLessThan(HALF_DEPTH);
  });

  it("stays the same closing view however the label is laid: only the lens differs, never where the visitor stands or looks", () => {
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

  it("leaves a camera with the screen's own lens exactly as it was", () => {
    const camera = plain();

    fitLens(camera, { zoom: 1, across: 0, up: 0 });

    expect(camera.projectionMatrix.equals(plain().projectionMatrix)).toBeTrue();
    expect(camera.view?.enabled ?? false).toBeFalse();
  });

  it("moves what lies straight ahead off the middle of the screen, by the half-screens asked for", () => {
    const camera = plain();

    fitLens(camera, { zoom: 1, across: -0.44, up: 0.3 });

    expect(ahead(camera).x).toBeCloseTo(-0.44, 6);
    expect(ahead(camera).y).toBeCloseTo(0.3, 6);
  });

  it("keeps the screen's own proportions, which a moved lens must not change", () => {
    const camera = plain();

    fitLens(camera, { zoom: 1.4, across: -0.3, up: -0.1 });

    expect(camera.aspect).toBe(1.8);
  });

  it("enlarges by its zoom about the place straight ahead, moved or not", () => {
    const [wide, long] = [plain(), plain()];
    fitLens(wide, { zoom: 1, across: -0.3, up: 0 });
    fitLens(long, { zoom: 1.5, across: -0.3, up: 0 });
    const aside = new Vector3(2, 1, -30);

    const [before, after] = [aside.clone().project(wide), aside.clone().project(long)];

    expect(after.x - -0.3).toBeCloseTo((before.x - -0.3) * 1.5, 6);
    expect(after.y).toBeCloseTo(before.y * 1.5, 6);
  });

  it("turns nothing: upright edges stay upright and level ones level, as a turned head would not leave them", () => {
    const camera = plain();
    fitLens(camera, { zoom: 1.2, across: -0.44, up: 0.2 });
    camera.updateMatrixWorld();
    const corner = (x: number, y: number) => new Vector3(x, y, -12).project(camera);

    expect(corner(-1.2, 1.65).x).toBeCloseTo(corner(-1.2, -1.65).x, 6);
    expect(corner(-1.2, 1.65).y).toBeCloseTo(corner(1.2, 1.65).y, 6);
  });

  it("goes back to the screen's own lens when the visitor walks away from the exit", () => {
    const camera = plain();
    fitLens(camera, { zoom: 1.4, across: -0.44, up: 0.2 });

    fitLens(camera, { zoom: 1, across: 0, up: 0 });

    expect(camera.projectionMatrix.equals(plain().projectionMatrix)).toBeTrue();
  });

  it("follows a window that changes its proportions while the lens is moved", () => {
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

describe("the closing lens along the route", () => {
  const lensAt = (path: CameraPath, progress: number) => {
    const out = { position: new Vector3(), target: new Vector3(), lens: { zoom: -1, across: -1, up: -1 } };
    path.sample(progress, out);
    return out.lens;
  };

  for (const [name, framing] of EXIT_WINDOWS) {
    it(`is the screen's own at every stop and on every stride up to the letter at ${name}`, () => {
      const { path, poses } = pathFor(WORKS, framing);
      const letter = poses.length - 2;

      for (let step = 0; step <= letter * 20; step++) {
        expect(lensAt(path, step / 20)).withContext(`progress ${step / 20}`).toEqual({ zoom: 1, across: 0, up: 0 });
      }
    });

    it(`is the closing pose's own at the exit at ${name}`, () => {
      const { path, poses } = pathFor(WORKS, framing);
      const exit = poses.length - 1;

      expect(lensAt(path, exit)).toEqual(poses[exit].lens!);
      expect(lensAt(path, exit + 5)).withContext("past the end of the route").toEqual(poses[exit].lens!);
    });
  }

  it("is taken up over the last stride in step with the turn of the head, never in a jump", () => {
    const { path, poses } = pathFor(WORKS, EXIT_WINDOWS[0][1]);
    const exit = poses.length - 1;
    const { zoom, across, up } = poses[exit].lens!;

    let before = lensAt(path, exit - 1);
    for (let step = 1; step <= 100; step++) {
      const progress = exit - 1 + step / 100;
      const here = lensAt(path, progress);
      expect(Math.abs(here.across - before.across)).withContext(`across at ${progress.toFixed(2)}`).toBeLessThan(Math.abs(across) * 0.02);
      expect(Math.abs(here.zoom - before.zoom)).withContext(`zoom at ${progress.toFixed(2)}`).toBeLessThan(Math.abs(zoom - 1) * 0.02);
      expect(Math.abs(here.up - before.up)).withContext(`up at ${progress.toFixed(2)}`).toBeLessThan(Math.abs(up) * 0.02 + 1e-9);
      expect(Math.abs(here.across)).toBeGreaterThanOrEqual(Math.abs(before.across));
      before = here;
    }
    expect(lensAt(path, exit - 0.5).across).toBeCloseTo(across / 2, 6);
  });

  it("is filled in only where the caller gives it a lens to fill", () => {
    const { path, poses } = pathFor(WORKS, EXIT_WINDOWS[0][1]);
    const out: Pose = { position: new Vector3(), target: new Vector3() };

    path.sample(poses.length - 1, out);

    expect(out.lens).toBeUndefined();
  });

  it("is never written into the poses themselves", () => {
    const { path, poses } = pathFor(WORKS, EXIT_WINDOWS[0][1]);
    const exit = poses.length - 1;
    const closing = { ...poses[exit].lens! };

    lensAt(path, exit - 0.5);
    lensAt(path, 2);

    expect(poses[exit].lens).toEqual(closing);
    expect(poses.slice(0, exit).every((pose) => pose.lens === undefined)).toBeTrue();
  });
});

describe("the walk to the exit", () => {
  const sample = (path: CameraPath, progress: number): Pose => {
    const out: Pose = { position: new Vector3(), target: new Vector3() };
    path.sample(progress, out);
    return out;
  };

  for (const [name, framing] of [...FRAMINGS, ...EXIT_WINDOWS]) {
    it(`stays in Room IV from the letter on, clear of its walls, at ${name}`, () => {
      const { path, poses } = pathFor(WORKS, framing);
      const exit = poses.length - 1;

      for (let progress = exit - 1; progress <= exit + 1e-9; progress += 0.01) {
        const { position } = sample(path, progress);
        expect(position.x).withContext(`progress ${progress.toFixed(2)}`).toBeGreaterThan(DOOR_XS[3] + WALL_THICKNESS / 2 + 0.3);
        expect(position.x).withContext(`progress ${progress.toFixed(2)}`).toBeLessThan(END_WALL_X - WALL_THICKNESS / 2 - 0.3);
        expect(Math.abs(position.z)).withContext(`progress ${progress.toFixed(2)}`).toBeLessThan(HALF_DEPTH - 0.3);
      }
    });

    it(`passes the stand with the catalogues at arm's length or more, into the room and on to the exit, at ${name}`, () => {
      const { path, poses } = pathFor(WORKS, framing);
      const exit = poses.length - 1;

      for (let progress = exit - 2; progress <= exit + 1e-9; progress += 0.01) {
        const { position } = sample(path, progress);
        const apart = Math.hypot(position.x - STAND.x, position.z - STAND.z);
        expect(apart).withContext(`progress ${progress.toFixed(2)} at ${position.toArray()}`).toBeGreaterThan(STAND.half + 0.7);
      }
    });

    it(`ends level and turned right round at ${name}: from facing the desk's wall to facing back down the building`, () => {
      const { path, poses } = pathFor(WORKS, framing);
      const exit = poses.length - 1;
      const facing = (progress: number) => {
        const { position, target } = sample(path, progress);
        return target.clone().sub(position).normalize();
      };

      expect(facing(exit - 1).z).withContext("at the letter, towards the hanging wall").toBeLessThan(-0.8);
      expect(facing(exit).x).toBeCloseTo(-1, 6);
      expect(facing(exit).y).toBeCloseTo(0, 6);
      expect(facing(exit).z).toBeCloseTo(0, 6);
    });
  }

  it("turns the head the short way round, past the door the visitor came in by and never past the window behind them", () => {
    const { path, poses } = pathFor(WORKS, EXIT_WINDOWS[0][1]);
    const exit = poses.length - 1;

    for (let progress = exit - 1; progress <= exit + 1e-9; progress += 0.01) {
      const { position, target } = sample(path, progress);
      expect(target.x - position.x).withContext(`progress ${progress.toFixed(2)}`).toBeLessThan(0.75);
    }
  });
});
