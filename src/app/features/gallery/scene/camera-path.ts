import { CatmullRomCurve3, MathUtils, PerspectiveCamera, Vector3 } from "three";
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

/** A lens other than the screen's own: `zoom` times as long, its middle moved off the screen's by half-screens `across` and `up`. */
export interface Lens {
  zoom: number;
  across: number;
  up: number;
}

export interface Pose {
  position: Vector3;
  target: Vector3;
  /** Only the closing view has one; `sample` fills it in where it is given one to fill. */
  lens?: Lens;
}

const PLAIN_LENS: Lens = { zoom: 1, across: 0, up: 0 };

/** Moved across the picture like a window of the screen's own size, the lens takes the far end out of the middle and leaves every doorway square. */
export function fitLens(camera: PerspectiveCamera, { zoom, across, up }: Lens): void {
  camera.zoom = zoom;
  const { aspect } = camera;
  if (across !== 0 || up !== 0) camera.setViewOffset(aspect, 1, (-across / 2) * aspect, up / 2, aspect, 1);
  else camera.clearViewOffset();
}

/** How the page frames the scene: its proportions and where its text lies. */
export interface Framing extends PageFraming {
  aspect: number;
}

/** How far down the route the walking visitor looks, in metres. */
const LOOK_AHEAD = 4;
/** A piece fills at most this much of the width left free beside the label. */
const FILL = 0.84;
const FARTHEST = 6.9;
/** Length samples taken between neighbouring points of the route. */
const SAMPLES_PER_POINT = 24;
const OVERVIEW = { x: 19.4, z: 3 } as const;
/** The statue as the arriving visitor meets it: its width, how far its head and front paws stand out towards them, and how near they may come. */
const STATUE = { width: 2.3, head: 0.7, paws: 0.9, nearest: 4, wallGap: 0.5 } as const;

/** Room I's plaques: how far above their middle the view aims, so the block clears the header; what their frames add to it; and the room a turn of the head needs to either side. */
const SKILL_VIEW = { rise: 0.1, margin: 0.06, aside: 0.2 } as const;
/** The portrait: what mat and frame add all round, how far above its middle the view aims, the room either side, and the nearest the visitor stands. */
const PORTRAIT_VIEW = { surround: 0.15, rise: 0.17, aside: 0.2, nearest: 2.8 } as const;
/** A hanging as tall as Room I's fills at most this much of the screen's height. */
const TALL_FILL = 0.72;

/**
 * The closing view: how much of the screen's height the door back into Room III may fill, the air kept beside the
 * stand, and the lenses it may take. A shifted lens keeps the doorways square where a turned head would slant them.
 */
const VISTA = { doorFill: 0.7, aside: 0.2, shortest: 0.85, longest: 1.5, ahead: 6 } as const;

/** Half the height of what the camera sees one metre away. */
function lens(aspect: number): number {
  return Math.tan(MathUtils.degToRad(fieldOfView(aspect) / 2));
}

function halfWidth(distance: number, aspect: number): number {
  return distance * lens(aspect) * aspect;
}

/** Stands square to the hanging wall, far enough back to fit the piece beside the label and its `tall` metres into the height. */
function wallPose(x: number, y: number, span: number, nearest: number, framing: Framing, tall = 0): Pose {
  const tan = lens(framing.aspect);
  const toFit = Math.max(span / (FILL * (1 - framing.labelShare) * 2 * tan * framing.aspect), tall / (TALL_FILL * 2 * tan));
  const back = MathUtils.clamp(toFit, nearest, FARTHEST);
  const shift = framing.labelShare * halfWidth(back, framing.aspect);
  return { position: new Vector3(x + shift, EYE, HANG_Z + back), target: new Vector3(x + shift, y, HANG_Z) };
}

/** Faces the statue down the hall's axis, from where it fills the band the entrance text leaves free. */
function statuePose(framing: Framing): Pose {
  const [top, bottom] = framing.statueBand;
  const tan = lens(framing.aspect);
  const crown = ROTUNDA.plinthHeight + ROTUNDA.lionHeight - EYE;
  const feet = ROTUNDA.plinthHeight - EYE;

  // From `back` metres away: the tilt that puts the statue's crown at the top of the band, and where its feet then fall
  const tiltFrom = (back: number) => Math.atan(crown / (back - STATUE.head)) - Math.atan((1 - 2 * top) * tan);
  const feetFrom = (back: number) => (1 - Math.tan(Math.atan(feet / (back - STATUE.paws)) - tiltFrom(back)) / tan) / 2;

  const farthest = ROTUNDA.radius - STATUE.wallGap;
  const nearest = Math.min(Math.max(STATUE.nearest, STATUE.width / (FILL * 2 * tan * framing.aspect)), farthest);
  let back = nearest;
  // Step back until the feet clear the bottom of the band. Where the hall is too small for that, the
  // head still stays under the name and the feet run on behind the plaques.
  if (feetFrom(nearest) > bottom) {
    let tooClose = nearest;
    back = farthest;
    for (let step = 0; step < 16; step++) {
      const between = (tooClose + back) / 2;
      if (feetFrom(between) > bottom) tooClose = between;
      else back = between;
    }
  }

  return {
    position: new Vector3(ROTUNDA.x - back, EYE, 0),
    target: new Vector3(ROTUNDA.x, EYE + back * Math.tan(tiltFrom(back)), 0),
  };
}

/** From the door of Room II, turned so the whole hanging wall reads left of the label where it can. */
function overviewPose(slots: readonly PieceSlot[], framing: Framing): Pose {
  const depth = OVERVIEW.z - HANG_Z;
  const bearing = (x: number) => Math.atan((x - OVERVIEW.x) / depth);
  const offCentre = (share: number) => Math.atan(share * framing.aspect * lens(framing.aspect));

  const first = slots[0];
  const last = slots[slots.length - 1];
  const leftEdge = first ? first.centre.x - first.span / 2 : 22.8;
  const rightEdge = last ? last.centre.x + last.span / 2 : 32.8;

  // Keep the last work clear of the label, but never push the first one off the left edge.
  const heading = Math.min(
    bearing(rightEdge) - offCentre(1 - 2 * framing.labelShare - 0.06),
    bearing(leftEdge) + offCentre(0.92),
  );
  return {
    position: new Vector3(OVERVIEW.x, EYE, OVERVIEW.z),
    target: new Vector3(OVERVIEW.x + depth * Math.tan(heading), 1.8, HANG_Z),
  };
}

/** From the far end of Room IV back along the axis: every doorway nested in the next, the statue in the last, set where the page leaves room. */
function vistaPose(framing: Framing): Pose {
  const tan = lens(framing.aspect);
  const toDoor = EXIT_X - (DOOR_XS[3] + WALL_THICKNESS / 2);
  const tall = (VISTA.doorFill * 2 * tan * toDoor) / DOOR.height;
  // No longer than still shows the stand beside the door, in what the label leaves of the width
  const wide = ((1 - framing.labelShare) * tan * framing.aspect * (EXIT_X - STAND.x)) / (STAND.z + STAND.half + VISTA.aside);
  return {
    position: new Vector3(EXIT_X, EYE, 0),
    target: new Vector3(EXIT_X - VISTA.ahead, EYE, 0),
    lens: {
      zoom: MathUtils.clamp(Math.min(tall, wide), VISTA.shortest, VISTA.longest),
      across: 0 - framing.labelShare,
      up: 1 - 2 * framing.vistaLine,
    },
  };
}

/** One camera pose per stop: entrance, portrait, skills, works overview, each work, visitors' book, correspondence, exit. */
export function buildPoses(slots: readonly PieceSlot[], framing: Framing): Pose[] {
  return [
    statuePose(framing),
    wallPose(
      PORTRAIT.x,
      PORTRAIT.y + PORTRAIT_VIEW.rise,
      PORTRAIT.width + PORTRAIT_VIEW.surround * 2 + PORTRAIT_VIEW.aside,
      PORTRAIT_VIEW.nearest,
      framing,
      PORTRAIT.height + PORTRAIT_VIEW.surround * 2,
    ),
    wallPose(
      SKILL_PLAQUES.x,
      SKILL_PLAQUES.y + SKILL_VIEW.rise,
      SKILL_WALL.width + SKILL_VIEW.aside,
      3.4,
      framing,
      SKILL_WALL.height + SKILL_VIEW.margin,
    ),
    overviewPose(slots, framing),
    ...slots.map((slot) => wallPose(slot.centre.x, slot.centre.y, slot.span, slot.distance, framing)),
    wallPose(LECTERN.x, 1.3, 3, 4.2, framing),
    wallPose(DESK.x, 1.25, 3.4, 4.4, framing),
    vistaPose(framing),
  ];
}

/** Points the route passes between stops, so the camera rounds the lion and walks through each door. */
export function buildWaypoints(workCount: number): Vector3[][] {
  const door = (index: number) => new Vector3(DOOR_XS[index], EYE, 0);
  const waypoints: Vector3[][] = Array.from({ length: workCount + 7 }, () => []);

  // Round the statue on the side it faces, then squared up to the doorway before stepping through
  waypoints[0] = [
    new Vector3(ROTUNDA.x - 3.4, EYE, -1.9),
    new Vector3(ROTUNDA.x + 0.1, EYE, -3.1),
    new Vector3(ROTUNDA.x + 3.2, EYE, -1.7),
    new Vector3(DOOR_XS[0] - 2.7, EYE, -0.3),
    new Vector3(DOOR_XS[0] - 1.2, EYE, 0),
    door(0),
  ];
  waypoints[2] = [door(1)];
  waypoints[workCount + 3] = [door(2)];
  waypoints[workCount + 4] = [door(3)];
  return waypoints;
}

export class CameraPath {
  private readonly curve: CatmullRomCurve3;
  /** How far along the route each stop lies, in metres; between stops the visitor walks at an even pace. */
  private readonly stopLengths: number[];
  private readonly length: number;
  private readonly ahead = new Vector3();

  constructor(
    private readonly poses: readonly Pose[],
    waypoints: readonly Vector3[][],
  ) {
    const points: Vector3[] = [];
    const stopPoints: number[] = [];
    poses.forEach((pose, index) => {
      stopPoints.push(points.length);
      points.push(pose.position, ...(waypoints[index] ?? []));
    });
    this.curve = new CatmullRomCurve3(points, false, "centripetal");
    // A whole number of samples per point, so every stop falls exactly on one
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
    const turned = MathUtils.smoothstep(fraction, 0, 1);
    out.target.lerpVectors(this.poses[from].target, this.poses[to].target, turned);
    if (out.lens) {
      const [left, bound] = [this.poses[from].lens ?? PLAIN_LENS, this.poses[to].lens ?? PLAIN_LENS];
      out.lens.zoom = MathUtils.lerp(left.zoom, bound.zoom, turned);
      out.lens.across = MathUtils.lerp(left.across, bound.across, turned);
      out.lens.up = MathUtils.lerp(left.up, bound.up, turned);
    }

    // Mid-stride the visitor looks where they are going; short hops along one wall keep facing it.
    const stride = this.poses[from].position.distanceTo(this.poses[to].position);
    const forward = Math.sin(Math.PI * fraction) * 0.8 * Math.min(1, stride / 8);
    if (forward > 0 && this.length > 0) {
      // Looking at a point further down the route turns the head into a bend before the feet follow,
      // so a doorway is faced squarely on the way in.
      this.curve.getPointAt(Math.min((walked + LOOK_AHEAD) / this.length, 1), this.ahead);
      this.ahead.y = out.position.y - 0.05;
      // Fades out where the route ends, so the last metre does not snap back to the stop's own view
      out.target.lerp(this.ahead, forward * Math.min(1, this.ahead.distanceTo(out.position) / LOOK_AHEAD));
    }
  }
}
