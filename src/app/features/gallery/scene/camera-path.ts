import { CatmullRomCurve3, MathUtils, PerspectiveCamera, Vector3 } from "three";
import { FIRST_WORK_STOP } from "./film";
import { PageFraming } from "./gallery-view";
import {
  DESK,
  DOOR,
  DOOR_XS,
  EYE,
  fieldOfView,
  HANG_Z,
  EXIT_X,
  LECTERN,
  PieceSlot,
  PORTRAIT,
  ROTUNDA,
  SKILL_PLAQUES,
  SKILL_WALL,
  STAND,
  WALL_THICKNESS,
} from "./layout";
import { exitStop } from "./vista";

/**
 * Lens change for the closing view: `zoom` multiplies the focal length, and `across` and `up` move
 * the image centre by that many half-screens.
 */
export interface Lens {
  zoom: number;
  across: number;
  up: number;
}

export interface Pose {
  position: Vector3;
  target: Vector3;
  /** Set only on the closing view; `sample` writes it only into an output that has one. */
  lens?: Lens;
}

const PLAIN_LENS: Lens = { zoom: 1, across: 0, up: 0 };

/**
 * Applies `lens` as zoom plus a view offset. Shifting the view window instead of turning the camera
 * moves the far end off-centre while keeping every doorway square.
 */
export function fitLens(camera: PerspectiveCamera, { zoom, across, up }: Lens): void {
  camera.zoom = zoom;
  const { aspect } = camera;
  if (across !== 0 || up !== 0) {
    camera.setViewOffset(aspect, 1, (-across / 2) * aspect, up / 2, aspect, 1);
  } else {
    camera.clearViewOffset();
  }
}

/** Viewport aspect ratio, plus where the component's text sits over the scene. */
export interface Framing extends PageFraming {
  aspect: number;
}

/**
 * Look-ahead while moving: distance along the route, peak blend weight, segment length that gets
 * the full weight, and how far below eye level the look-ahead point sits.
 */
const LOOK_AHEAD = { distance: 4, weight: 0.8, fullWeightStride: 8, drop: 0.05 } as const;
/** Largest share of the width beside the label that a piece may fill. */
const MAX_WIDTH_FILL = 0.84;
/** Largest share of the viewport height that a tall hanging, such as Room I's, may fill. */
const MAX_HEIGHT_FILL = 0.72;
/** Farthest the camera stands from the hanging wall. */
const MAX_WALL_DISTANCE = 6.9;
/** Arc-length samples between neighbouring points of the route. */
const SAMPLES_PER_POINT = 24;
/** Camera position for the works overview, just inside the door into Room II. */
const OVERVIEW = { x: 19.4, z: 3 } as const;
/**
 * Statue as seen on arrival: its width, how far its head and front paws project towards the
 * camera, the nearest camera distance, and the clearance kept from the wall behind the camera.
 */
const STATUE = { width: 2.3, head: 0.7, paws: 0.9, nearest: 4, wallGap: 0.5 } as const;
/**
 * Skill plaques: aim height above the block's centre (to clear the header), frame margin added to
 * the block, horizontal room for the look-around, and nearest camera distance.
 */
const SKILL_VIEW = { rise: 0.1, margin: 0.06, aside: 0.2, nearest: 3.4 } as const;
/**
 * Portrait: mat and frame width around the picture, aim height above its centre, horizontal room
 * for the look-around, and nearest camera distance.
 */
const PORTRAIT_VIEW = { surround: 0.15, rise: 0.17, aside: 0.2, nearest: 2.8 } as const;
/** Lectern: aim height, width to fit, and nearest camera distance. */
const LECTERN_VIEW = { y: 1.3, span: 3, nearest: 4.2 } as const;
/** Desk: aim height, width to fit, and nearest camera distance. */
const DESK_VIEW = { y: 1.25, span: 3.4, nearest: 4.4 } as const;
/**
 * Closing view: largest height share for the nearest doorway, margin beside the stand, zoom range,
 * and look distance. A shifted lens keeps doorways square where a camera turn would skew them.
 */
const VISTA = { doorFill: 0.7, aside: 0.2, shortest: 0.85, longest: 1.5, ahead: 6 } as const;

/** Half the height of the view one metre in front of the camera. */
function tanHalfFov(aspect: number): number {
  return Math.tan(MathUtils.degToRad(fieldOfView(aspect) / 2));
}

function halfViewWidth(distance: number, aspect: number): number {
  return distance * tanHalfFov(aspect) * aspect;
}

/**
 * Faces the hanging wall squarely, far enough back to fit `span` beside the label and `tall` metres
 * into the height. The camera shifts right so the piece sits in the space the label leaves free.
 */
function wallPose(
  x: number,
  y: number,
  span: number,
  nearest: number,
  framing: Framing,
  tall = 0
): Pose {
  const tan = tanHalfFov(framing.aspect);
  const fillableWidthPerMetre =
    MAX_WIDTH_FILL * (1 - framing.labelShare) * 2 * tan * framing.aspect;
  const fitDistance = Math.max(span / fillableWidthPerMetre, tall / (MAX_HEIGHT_FILL * 2 * tan));
  const distance = MathUtils.clamp(fitDistance, nearest, MAX_WALL_DISTANCE);
  const shift = framing.labelShare * halfViewWidth(distance, framing.aspect);
  return {
    position: new Vector3(x + shift, EYE, HANG_Z + distance),
    target: new Vector3(x + shift, y, HANG_Z),
  };
}

/** Faces the statue along the hall's axis, from where it fills the band left by the text. */
function statuePose(framing: Framing): Pose {
  const [top, bottom] = framing.statueBand;
  const tan = tanHalfFov(framing.aspect);
  const crown = ROTUNDA.plinthHeight + ROTUNDA.lionHeight - EYE;
  const feet = ROTUNDA.plinthHeight - EYE;

  // At distance `back`: the pitch that puts the crown at the band's top, and where the feet then
  // appear, as a share of the height from the top
  const pitchAt = (back: number) =>
    Math.atan(crown / (back - STATUE.head)) - Math.atan((1 - 2 * top) * tan);
  const feetAt = (back: number) =>
    (1 - Math.tan(Math.atan(feet / (back - STATUE.paws)) - pitchAt(back)) / tan) / 2;

  const farthest = ROTUNDA.radius - STATUE.wallGap;
  const widthDistance = STATUE.width / (MAX_WIDTH_FILL * 2 * tan * framing.aspect);
  const nearest = Math.min(Math.max(STATUE.nearest, widthDistance), farthest);
  let back = nearest;
  // Bisect for the distance at which the feet reach the band's bottom. If the hall is too small,
  // the crown still sits at the top and the feet extend below the band.
  if (feetAt(nearest) > bottom) {
    let tooClose = nearest;
    back = farthest;
    for (let step = 0; step < 16; step++) {
      const between = (tooClose + back) / 2;
      if (feetAt(between) > bottom) tooClose = between;
      else back = between;
    }
  }

  return {
    position: new Vector3(ROTUNDA.x - back, EYE, 0),
    target: new Vector3(ROTUNDA.x, EYE + back * Math.tan(pitchAt(back)), 0),
  };
}

/** Overview from inside Room II's door, turned so the hanging wall sits left of the label. */
function overviewPose(slots: readonly PieceSlot[], framing: Framing): Pose {
  const depth = OVERVIEW.z - HANG_Z;
  const bearing = (x: number) => Math.atan((x - OVERVIEW.x) / depth);
  const offCentre = (share: number) =>
    Math.atan(share * framing.aspect * tanHalfFov(framing.aspect));

  const first = slots[0];
  const last = slots[slots.length - 1];
  const leftEdge = first ? first.centre.x - first.span / 2 : 22.8;
  const rightEdge = last ? last.centre.x + last.span / 2 : 32.8;

  // Keeps the last work clear of the label without pushing the first one off the left edge
  const heading = Math.min(
    bearing(rightEdge) - offCentre(1 - 2 * framing.labelShare - 0.06),
    bearing(leftEdge) + offCentre(0.92)
  );
  return {
    position: new Vector3(OVERVIEW.x, EYE, OVERVIEW.z),
    target: new Vector3(OVERVIEW.x + depth * Math.tan(heading), 1.8, HANG_Z),
  };
}

/** Closing view from the far end of Room IV, back along the axis through every doorway. */
function vistaPose(framing: Framing): Pose {
  const tan = tanHalfFov(framing.aspect);
  const toDoor = EXIT_X - (DOOR_XS[3] + WALL_THICKNESS / 2);
  const zoomForDoor = (VISTA.doorFill * 2 * tan * toDoor) / DOOR.height;
  // Longest zoom that still shows the stand beside the doorway, in the width the label leaves free
  const freeHalfWidthPerMetre = (1 - framing.labelShare) * tan * framing.aspect;
  const zoomForStand =
    (freeHalfWidthPerMetre * (EXIT_X - STAND.x)) / (STAND.z + STAND.half + VISTA.aside);
  return {
    position: new Vector3(EXIT_X, EYE, 0),
    target: new Vector3(EXIT_X - VISTA.ahead, EYE, 0),
    lens: {
      zoom: MathUtils.clamp(Math.min(zoomForDoor, zoomForStand), VISTA.shortest, VISTA.longest),
      // `0 - x` rather than `-x`, which would give -0 when the share is 0
      across: 0 - framing.labelShare,
      up: 1 - 2 * framing.vistaLine,
    },
  };
}

/**
 * One camera pose per stop: entrance, portrait, skills, works overview, each work, visitors' book,
 * desk, exit.
 */
export function buildPoses(slots: readonly PieceSlot[], framing: Framing): Pose[] {
  return [
    statuePose(framing),
    wallPose(
      PORTRAIT.x,
      PORTRAIT.y + PORTRAIT_VIEW.rise,
      PORTRAIT.width + PORTRAIT_VIEW.surround * 2 + PORTRAIT_VIEW.aside,
      PORTRAIT_VIEW.nearest,
      framing,
      PORTRAIT.height + PORTRAIT_VIEW.surround * 2
    ),
    wallPose(
      SKILL_PLAQUES.x,
      SKILL_PLAQUES.y + SKILL_VIEW.rise,
      SKILL_WALL.width + SKILL_VIEW.aside,
      SKILL_VIEW.nearest,
      framing,
      SKILL_WALL.height + SKILL_VIEW.margin
    ),
    overviewPose(slots, framing),
    ...slots.map((slot) =>
      wallPose(slot.centre.x, slot.centre.y, slot.span, slot.distance, framing)
    ),
    wallPose(LECTERN.x, LECTERN_VIEW.y, LECTERN_VIEW.span, LECTERN_VIEW.nearest, framing),
    wallPose(DESK.x, DESK_VIEW.y, DESK_VIEW.span, DESK_VIEW.nearest, framing),
    vistaPose(framing),
  ];
}

/**
 * Extra route points after each stop, indexed by stop, so the camera walks around the statue and
 * through each door.
 */
export function buildWaypoints(workCount: number): Vector3[][] {
  const door = (index: number) => new Vector3(DOOR_XS[index], EYE, 0);
  const visitorsBook = FIRST_WORK_STOP + workCount;
  const waypoints: Vector3[][] = Array.from({ length: exitStop(workCount) + 1 }, () => []);

  // Around the statue on the side it faces, then square to the doorway before passing through
  waypoints[0] = [
    new Vector3(ROTUNDA.x - 3.4, EYE, -1.9),
    new Vector3(ROTUNDA.x + 0.1, EYE, -3.1),
    new Vector3(ROTUNDA.x + 3.2, EYE, -1.7),
    new Vector3(DOOR_XS[0] - 2.7, EYE, -0.3),
    new Vector3(DOOR_XS[0] - 1.2, EYE, 0),
    door(0),
  ];
  waypoints[2] = [door(1)];
  waypoints[visitorsBook - 1] = [door(2)];
  waypoints[visitorsBook] = [door(3)];
  return waypoints;
}

export class CameraPath {
  private readonly curve: CatmullRomCurve3;
  /** Arc length to each stop; between stops the camera moves at constant speed. */
  private readonly stopLengths: number[];
  private readonly length: number;
  private readonly lookAheadPoint = new Vector3();

  constructor(
    private readonly poses: readonly Pose[],
    waypoints: readonly Vector3[][]
  ) {
    const points: Vector3[] = [];
    const stopPoints: number[] = [];
    poses.forEach((pose, index) => {
      stopPoints.push(points.length);
      points.push(pose.position, ...(waypoints[index] ?? []));
    });
    this.curve = new CatmullRomCurve3(points, false, "centripetal");
    // A whole number of samples per point puts every stop exactly on a sample
    this.curve.arcLengthDivisions = Math.max(points.length - 1, 1) * SAMPLES_PER_POINT;
    const lengths = this.curve.getLengths();
    this.length = lengths[lengths.length - 1];
    this.stopLengths = stopPoints.map((point) => lengths[point * SAMPLES_PER_POINT]);
  }

  /** Writes the camera pose at `progress` stops along the route into `out`. */
  sample(progress: number, out: Pose): void {
    const last = this.poses.length - 1;
    const clamped = MathUtils.clamp(progress, 0, last);
    const from = Math.min(Math.floor(clamped), Math.max(last - 1, 0));
    const to = Math.min(from + 1, last);
    const fraction = clamped - from;

    const walked = MathUtils.lerp(this.stopLengths[from], this.stopLengths[to], fraction);
    this.curve.getPointAt(this.length > 0 ? walked / this.length : 0, out.position);
    const turn = MathUtils.smoothstep(fraction, 0, 1);
    out.target.lerpVectors(this.poses[from].target, this.poses[to].target, turn);
    if (out.lens) {
      const fromLens = this.poses[from].lens ?? PLAIN_LENS;
      const toLens = this.poses[to].lens ?? PLAIN_LENS;
      out.lens.zoom = MathUtils.lerp(fromLens.zoom, toLens.zoom, turn);
      out.lens.across = MathUtils.lerp(fromLens.across, toLens.across, turn);
      out.lens.up = MathUtils.lerp(fromLens.up, toLens.up, turn);
    }
    this.lookAhead(from, to, fraction, walked, out);
  }

  /**
   * Mid-segment, turns the view towards a point further along the route, so the camera faces into
   * bends and through doorways. Short moves along one wall keep facing the wall.
   */
  private lookAhead(from: number, to: number, fraction: number, walked: number, out: Pose): void {
    const stride = this.poses[from].position.distanceTo(this.poses[to].position);
    const strideWeight = Math.min(1, stride / LOOK_AHEAD.fullWeightStride);
    const weight = Math.sin(Math.PI * fraction) * LOOK_AHEAD.weight * strideWeight;
    if (weight > 0 && this.length > 0) {
      const ahead = Math.min((walked + LOOK_AHEAD.distance) / this.length, 1);
      this.curve.getPointAt(ahead, this.lookAheadPoint);
      this.lookAheadPoint.y = out.position.y - LOOK_AHEAD.drop;
      // Near the end of the route the point is clamped there, so its weight fades with distance
      const distance = this.lookAheadPoint.distanceTo(out.position);
      out.target.lerp(this.lookAheadPoint, weight * Math.min(1, distance / LOOK_AHEAD.distance));
    }
  }
}
