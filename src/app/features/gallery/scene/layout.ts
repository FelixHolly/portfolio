// Building layout in metres. The route runs along +X; works hang on the wall at z = HANG_Z.
import { SceneWork } from "./gallery-view";

/** Vertical field of view in degrees for landscape and for portrait viewports. */
const FOV = { landscape: 50, portrait: 66 } as const;

/** Vertical field of view in degrees; wider on portrait viewports, which are narrow. */
export function fieldOfView(aspect: number): number {
  // Blends from the landscape to the portrait value as the aspect falls from 1 to 0.55
  const upright = Math.min(Math.max((1 - aspect) / 0.45, 0), 1);
  return FOV.landscape + (FOV.portrait - FOV.landscape) * upright;
}
/** Camera height. */
export const EYE = 1.65;
/** Z of the wall the works hang on. */
export const HANG_Z = -4;
/** Half the enfilade's interior depth along z. */
export const HALF_DEPTH = 4;
export const WALL_HEIGHT = 5.2;
export const WALL_THICKNESS = 0.4;
export const DOOR = { width: 2.4, height: 3.3 } as const;
/** X extent of the enfilade's side walls. */
export const ENFILADE = { from: 5, to: 64.6 } as const;
/** Round entrance hall with the statue at its centre; its east wall meets the enfilade. */
export const ROTUNDA = {
  x: -2.5,
  radius: 7.5,
  height: 14,
  plinthHeight: 1,
  lionHeight: 2.7,
} as const;
/** Statue yaw: facing the arriving camera, turned slightly towards the side the route passes. */
export const LION_YAW = Math.PI - 0.35;
/** Radius of the drum the statue stands on, wide enough for its base at any yaw. */
export const PEDESTAL_RADIUS = 1.4;
/** X of each partition wall and its doorway, in route order. */
export const DOOR_XS = [5.2, 18.4, 47.6, 56] as const;
export const END_WALL_X = 64.4;
/** Number of flat faces in the hall's round wall, from one jamb of the Room I door to the other. */
export const HALL_FACES = 72;
/** Half the angle, in radians, that the Room I doorway takes out of the hall's round wall. */
export const HALL_DOOR_HALF_ANGLE = Math.asin(DOOR.width / 2 / ROTUNDA.radius);

/** Angle of the `face`-th vertex of the hall wall, from +Z towards +X, jamb to jamb. */
export function hallWallAngle(face: number): number {
  return (
    Math.PI / 2 +
    HALL_DOOR_HALF_ANGLE +
    (face / HALL_FACES) * (Math.PI * 2 - HALL_DOOR_HALF_ANGLE * 2)
  );
}

/** Hall dome: height where it springs from the cornice, and the radius of the oculus at its top. */
export const DOME = { springing: 10.9, oculus: 1.5 } as const;
/** Stone door surround: architrave width and projection, and the frieze and shelf heights. */
export const DOOR_CASING = { width: 0.24, proud: 0.1, frieze: 0.2, shelf: 0.1 } as const;
/** Panelled base of every wall, up to its rail; nothing hangs lower. Room III uses `tall`. */
export const DADO = { height: 0.56, tall: 1.16, skirting: 0.14 } as const;
/** Cornice under a room's ceiling: its depth down the wall and its projection from it. */
export const CORNICE = { drop: 0.46, reach: 0.32 } as const;
/** Glazed ceiling opening: half its width, its inset from the room's ends, and its well depth. */
export const LAYLIGHT = { halfWidth: 1.25, inset: 1.5, well: 0.42 } as const;
/** Window in the end wall, on the axis: width, sill height, glass recess, and glazing bar width. */
export const END_WINDOW = { width: 1.7, sill: 1, recess: 0.24, bar: 0.05 } as const;

export type RoomFeature = "plain" | "beams" | "panelled" | "window";

/** A room of the enfilade between its walls' inner faces, and its distinguishing feature. */
export interface RoomSpan {
  from: number;
  to: number;
  feature: RoomFeature;
}

const ROOM_FEATURES: readonly RoomFeature[] = ["plain", "beams", "panelled", "window"];

export function dadoHeight(span: RoomSpan): number {
  return span.feature === "panelled" ? DADO.tall : DADO.height;
}

export function roomSpans(): RoomSpan[] {
  return DOOR_XS.map((door, index) => ({
    from: door + WALL_THICKNESS / 2,
    to: (DOOR_XS[index + 1] ?? END_WALL_X) - WALL_THICKNESS / 2,
    feature: ROOM_FEATURES[index],
  }));
}

/** Portrait position near Room I's entrance, and the picture size without mat and frame. */
export const PORTRAIT = { x: 7.7, y: 1.72, width: 1, height: 1.25 } as const;
/**
 * Skill plaques in Room I, `columns` per row in a block centred on `x` and `y`. A plaque is
 * `head` + `lines` x `line` + `foot` tall.
 */
export const SKILL_PLAQUES = {
  x: 13.4,
  y: 1.85,
  count: 4,
  columns: 2,
  lines: 6,
  width: 1.36,
  gap: 0.14,
  head: 0.236,
  line: 0.133,
  foot: 0.077,
} as const;
export const SKILL_PLAQUE_HEIGHT =
  SKILL_PLAQUES.head + SKILL_PLAQUES.line * SKILL_PLAQUES.lines + SKILL_PLAQUES.foot;
const SKILL_ROWS = Math.ceil(SKILL_PLAQUES.count / SKILL_PLAQUES.columns);
/** Width and height of the whole plaque block. */
export const SKILL_WALL = {
  width:
    SKILL_PLAQUES.columns * SKILL_PLAQUES.width + (SKILL_PLAQUES.columns - 1) * SKILL_PLAQUES.gap,
  height: SKILL_ROWS * SKILL_PLAQUE_HEIGHT + (SKILL_ROWS - 1) * SKILL_PLAQUES.gap,
} as const;

/** Centre of each plaque, in reading order: left to right, then top to bottom. */
export function skillPlaqueSlots(): { x: number; y: number }[] {
  const { x, y, count, columns, width, gap } = SKILL_PLAQUES;
  return Array.from({ length: count }, (_, index) => ({
    x: x + ((index % columns) - (columns - 1) / 2) * (width + gap),
    y: y + ((SKILL_ROWS - 1) / 2 - Math.floor(index / columns)) * (SKILL_PLAQUE_HEIGHT + gap),
  }));
}
export const LECTERN = { x: 52, z: -3.25 } as const;
export const DESK = { x: 60.2, z: -3.2 } as const;
/** Letterbox on the wall above the desk; `slotRise` is the slot's height above its centre. */
export const LETTERBOX = {
  x: DESK.x,
  y: 1.98,
  width: 0.62,
  height: 0.78,
  depth: 0.2,
  slotRise: 0.2,
} as const;
export const BENCH = { x: 31.8, z: 3.45 } as const;
/**
 * Catalogue stand against the wall beside the Room IV doorway, across from the desk. `half` is half
 * its width along the wall.
 */
export const STAND = { x: DOOR_XS[3] + WALL_THICKNESS / 2 + 0.34, z: 1.9, half: 0.31 } as const;
/** X of the last stop: on the axis, 1 m in front of the end wall, looking back along the route. */
export const EXIT_X = END_WALL_X - WALL_THICKNESS / 2 - 1;
/** Index of the first work's stop, after the entrance, portrait, skills and works overview. */
export const FIRST_WORK_STOP = 4;

export interface FrameSlot {
  x: number;
  y: number;
  width: number;
  height: number;
  gilded: boolean;
  src: string;
}

/** The portrait's frame slot, gilded like the commission's. */
export function portraitSlot(src: string): FrameSlot {
  return { ...PORTRAIT, gilded: true, src };
}

export interface PieceSlot {
  slug: string;
  frames: FrameSlot[];
  centre: { x: number; y: number };
  /** Width of the whole hanging, frames included. */
  span: number;
  /** Nearest camera distance. */
  distance: number;
}

/** Commission's main picture: centre, size, outer half-width with its frame, camera distance. */
const COMMISSION = {
  x: 24.4,
  y: 1.95,
  width: 2.4,
  height: 1.5,
  outerHalf: 1.41,
  distance: 4.4,
} as const;
/**
 * Companion pictures: x offset from the main picture, vertical offset when stacked, size, and
 * outer half-width with the frame.
 */
const COMPANION = { offset: 2.5, rise: 0.56, width: 1.12, height: 0.7, outerHalf: 0.71 } as const;
/**
 * Plain frames: the first x (far enough that none shows beside the commission's label), the step to
 * the next, and a longer step before a wide frame so its edge stays out of the previous view.
 */
const PLAIN = {
  x: 35.4,
  y: 1.9,
  step: 4.2,
  wideStep: 5.8,
  portraitSize: [0.72, 1.52],
  landscapeSize: [1.5, 0.94],
  /** Width that the frame adds to the picture. */
  frameMargin: 0.3,
  distance: 3.3,
} as const;

/** A single companion hangs level with the main picture; two are stacked above and below it. */
function companionY(index: number, count: number): number {
  if (count === 1) return COMMISSION.y;
  return index === 0 ? COMMISSION.y + COMPANION.rise : COMMISSION.y - COMPANION.rise;
}

function commissionSlot(work: SceneWork): PieceSlot {
  const [main, ...rest] = work.images;
  const companions = rest.slice(0, 2);
  const frames: FrameSlot[] = [
    {
      x: COMMISSION.x,
      y: COMMISSION.y,
      width: COMMISSION.width,
      height: COMMISSION.height,
      gilded: true,
      src: main.src,
    },
    ...companions.map((image, index) => ({
      x: COMMISSION.x + COMPANION.offset,
      y: companionY(index, companions.length),
      width: COMPANION.width,
      height: COMPANION.height,
      gilded: true,
      src: image.src,
    })),
  ];
  const left = COMMISSION.x - COMMISSION.outerHalf;
  const right = companions.length
    ? COMMISSION.x + COMPANION.offset + COMPANION.outerHalf
    : COMMISSION.x + COMMISSION.outerHalf;
  return {
    slug: work.slug,
    frames,
    centre: { x: (left + right) / 2, y: COMMISSION.y },
    span: right - left,
    distance: COMMISSION.distance,
  };
}

function plainSlot(work: SceneWork, x: number): PieceSlot {
  const image = work.images[0];
  const [width, height] = image.portrait ? PLAIN.portraitSize : PLAIN.landscapeSize;
  return {
    slug: work.slug,
    frames: [{ x, y: PLAIN.y, width, height, gilded: false, src: image.src }],
    centre: { x, y: PLAIN.y },
    span: width + PLAIN.frameMargin,
    distance: PLAIN.distance,
  };
}

/** Lays out the works along Room II: commissions with their companions, then plain frames. */
export function pieceSlots(works: readonly SceneWork[]): PieceSlot[] {
  let lastPlainX: number | undefined;

  return works.map((work) => {
    if (work.kind === "commission") return commissionSlot(work);

    const step = work.images[0].portrait ? PLAIN.step : PLAIN.wideStep;
    const x = lastPlainX === undefined ? PLAIN.x : lastPlainX + step;
    lastPlainX = x;
    return plainSlot(work, x);
  });
}
