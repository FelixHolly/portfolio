import { Box3, Ray, Vector3 } from "three";
import {
  DESK,
  DOOR,
  DOOR_XS,
  FIRST_WORK_STOP,
  HALF_DEPTH,
  HANG_Z,
  LECTERN,
  LETTERBOX,
  PieceSlot,
  PORTRAIT,
  ROTUNDA,
  SKILL_PLAQUE_HEIGHT,
  SKILL_PLAQUES,
  skillPlaqueSlots,
  STAND,
  WALL_HEIGHT,
  WALL_THICKNESS,
} from "./layout";

/** A pickable object: the box a ray is tested against, and the stop it belongs to. */
export interface PieceTarget {
  stop: number;
  box: Box3;
  /** Tested as the ellipsoid inscribed in the box instead of the box itself. */
  isRound?: boolean;
  /**
   * Viewed from further along the building rather than from across the room, so its highlight
   * goes on its +X side.
   */
  isViewedEndOn?: boolean;
}

/** A rectangle on the hanging wall, by its centre and size. */
export interface WallRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Margin that mat and moulding add around a picture. */
const FRAME_MARGIN = 0.18;
/** Depth of a wall target's box, out from the wall. */
const WALL_TARGET_DEPTH = 0.1;
/** Semi-axes of the statue's ellipsoid: along the hall, across it, and vertical with the base. */
const STATUE = { along: 0.95, across: 0.8, tall: 1.5 } as const;
/** Lectern with its book. */
const LECTERN_BOX = { half: 0.42, height: 1.36 } as const;
/** Desk with the objects on it. */
const DESK_BOX = { halfWidth: 0.8, halfDepth: 0.45, height: 1.25 } as const;
/** Catalogue stand, including the upright copy. */
const STAND_BOX = { halfDepth: 0.26, height: 1.22 } as const;

function wallBox({ x, y, width, height }: WallRect, margin = 0): Box3 {
  return new Box3(
    new Vector3(x - width / 2 - margin, y - height / 2 - margin, HANG_Z),
    new Vector3(x + width / 2 + margin, y + height / 2 + margin, HANG_Z + WALL_TARGET_DEPTH)
  );
}

function floorBox(
  x: number,
  z: number,
  halfWidth: number,
  halfDepth: number,
  height: number
): Box3 {
  return new Box3(
    new Vector3(x - halfWidth, 0, z - halfDepth),
    new Vector3(x + halfWidth, height, z + halfDepth)
  );
}

/** Every pickable piece with its stop. `nameBoard` is the visitors' board, when names are shown. */
export function pieceTargets(
  slots: readonly PieceSlot[],
  nameBoard?: WallRect,
  hasStand = false
): PieceTarget[] {
  const visitorsBook = FIRST_WORK_STOP + slots.length;
  const statue = new Box3().setFromCenterAndSize(
    new Vector3(ROTUNDA.x, ROTUNDA.plinthHeight + ROTUNDA.lionHeight / 2, 0),
    new Vector3(STATUE.along * 2, STATUE.tall * 2, STATUE.across * 2)
  );
  const plaques = skillPlaqueSlots().map((plaque) => ({
    stop: 2,
    box: wallBox({ ...plaque, width: SKILL_PLAQUES.width, height: SKILL_PLAQUE_HEIGHT }),
  }));
  const frames = slots.flatMap((slot, work) =>
    slot.frames.map((frame) => ({
      stop: FIRST_WORK_STOP + work,
      box: wallBox(frame, FRAME_MARGIN),
    }))
  );
  const lectern = floorBox(
    LECTERN.x,
    LECTERN.z,
    LECTERN_BOX.half,
    LECTERN_BOX.half,
    LECTERN_BOX.height
  );
  const desk = floorBox(DESK.x, DESK.z, DESK_BOX.halfWidth, DESK_BOX.halfDepth, DESK_BOX.height);
  const stand = floorBox(STAND.x, STAND.z, STAND_BOX.halfDepth, STAND.half, STAND_BOX.height);

  return [
    { stop: 0, box: statue, isRound: true },
    { stop: 1, box: wallBox(PORTRAIT, FRAME_MARGIN) },
    ...plaques,
    ...frames,
    { stop: visitorsBook, box: lectern },
    ...(nameBoard ? [{ stop: visitorsBook, box: wallBox(nameBoard) }] : []),
    { stop: visitorsBook + 1, box: desk },
    { stop: visitorsBook + 1, box: wallBox(LETTERBOX) },
    ...(hasStand ? [{ stop: visitorsBook + 2, box: stand, isViewedEndOn: true }] : []),
  ];
}

/** Partition walls between the rooms, with each doorway left open. They block picking. */
export function partitionWalls(): Box3[] {
  const half = WALL_THICKNESS / 2;
  const jamb = DOOR.width / 2;
  return DOOR_XS.flatMap((x) => [
    new Box3(new Vector3(x - half, 0, -HALF_DEPTH), new Vector3(x + half, WALL_HEIGHT, -jamb)),
    new Box3(new Vector3(x - half, 0, jamb), new Vector3(x + half, WALL_HEIGHT, HALF_DEPTH)),
    new Box3(new Vector3(x - half, DOOR.height, -jamb), new Vector3(x + half, WALL_HEIGHT, jamb)),
  ]);
}

// Scratch vectors, reused to avoid allocating on every pointer move
const point = new Vector3();
const centre = new Vector3();
const radii = new Vector3();
const from = new Vector3();
const along = new Vector3();

function distanceToBox(ray: Ray, box: Box3): number {
  return ray.intersectBox(box, point) ? point.distanceTo(ray.origin) : Infinity;
}

// Scaling by the box's half-sizes turns the inscribed ellipsoid into a unit sphere
function distanceToEllipsoid(ray: Ray, box: Box3): number {
  box.getCenter(centre);
  box.getSize(radii).multiplyScalar(0.5);
  from.copy(ray.origin).sub(centre).divide(radii);
  along.copy(ray.direction).divide(radii);
  const a = along.lengthSq();
  const b = from.dot(along);
  const root = b * b - a * (from.lengthSq() - 1);
  if (root < 0) return Infinity;
  const near = (-b - Math.sqrt(root)) / a;
  const far = (-b + Math.sqrt(root)) / a;
  if (far < 0) return Infinity;
  return Math.max(near, 0);
}

/** Stop of the nearest target the ray hits, or null when it hits none or a wall is closer. */
export function stopHit(
  ray: Ray,
  targets: readonly PieceTarget[],
  walls: readonly Box3[]
): number | null {
  let nearest = Infinity;
  let stop: number | null = null;
  for (const target of targets) {
    const distance = target.isRound
      ? distanceToEllipsoid(ray, target.box)
      : distanceToBox(ray, target.box);
    if (distance < nearest) {
      nearest = distance;
      stop = target.stop;
    }
  }
  if (stop === null) return null;
  return walls.some((wall) => distanceToBox(ray, wall) < nearest) ? null : stop;
}

/** Time for a highlight to fade fully in or out. */
const HIGHLIGHT_FADE_S = 0.15;

/** Highlight level per stop, 0 to 1. Only the pointed stop rises; the others fade out. */
export class HighlightLevels {
  private readonly levels = new Map<number, number>();
  private pointed: number | null = null;

  point(stop: number | null): void {
    this.pointed = stop;
    if (stop !== null && !this.levels.has(stop)) this.levels.set(stop, 0);
  }

  /** Advances every level by `seconds` and passes each to `apply`. True while any is changing. */
  update(seconds: number, apply: (stop: number, level: number) => void): boolean {
    const step = seconds / HIGHLIGHT_FADE_S;
    let isChanging = false;
    for (const [stop, level] of this.levels) {
      const goal = stop === this.pointed ? 1 : 0;
      const next = goal > level ? Math.min(level + step, goal) : Math.max(level - step, goal);
      apply(stop, next);
      if (next === 0 && goal === 0) this.levels.delete(stop);
      else this.levels.set(stop, next);
      if (next !== goal) isChanging = true;
    }
    return isChanging;
  }
}
