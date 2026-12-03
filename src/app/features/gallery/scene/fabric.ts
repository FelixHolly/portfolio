import { DOOR, DOOR_CASING, HALF_DEPTH, WALL_THICKNESS } from "./layout";
import { scaled, Stonework, Tone, tone, WallFace } from "./stonework";

/** Static geometry grouped by material, each built as one mesh: lit stone, unlit plaster, gilt. */
export interface Fabric {
  masonry: Stonework;
  plaster: Stonework;
  gilt: Stonework;
}

export function createFabric(): Fabric {
  return { masonry: new Stonework(), plaster: new Stonework(), gilt: new Stonework() };
}

/** Wall graphite, the lighter casing stone, and the laylight glass with its glazing bars. */
export const STONE = {
  wall: tone(0x646362),
  trim: tone(0x8b8983),
  glass: tone(0x6a6e75),
  bar: tone(0x0e0e10),
} as const;

/** Placeholder tone for gilt faces: the gilt material ignores vertex colors. */
export const GILT: Tone = [1, 1, 1];

/** Wall tone of each room, varying slightly from cool to warm. */
export const ROOM_WALLS: readonly Tone[] = [
  tone(0x616265),
  tone(0x646362),
  tone(0x666360),
  tone(0x69645e),
];

/** An opening centered on a wall face, with the projection and stone of its casing. */
export interface Opening {
  middle: number;
  width: number;
  height: number;
  proud: number;
  stone: Tone;
}

export function doorOpening(proud: number = DOOR_CASING.proud, stone: Tone = STONE.trim): Opening {
  return { middle: HALF_DEPTH, width: DOOR.width, height: DOOR.height, proud, stone };
}

/** Inner architrave band: its width, and how far it is set back from the outer band. */
const INNER = { width: 0.15, back: 0.03 } as const;
/** Plinth blocks at the casing's foot: height, and extra projection and width over the band. */
const PLINTH = { height: 0.26, proud: 0.025, wider: 0.015 } as const;
/** Gilt fillet beside the opening: width, projection, and gap from the opening's edge. */
const FILLET = { width: 0.022, proud: 0.008, off: 0.012 } as const;
/** Shelf over the frieze and the bed moulding under it (overhang and projection of each). */
const SHELF = {
  wider: 0.09,
  proud: 0.1,
  bed: 0.045,
  bedWider: 0.03,
  bedProud: 0.03,
  friezeBack: 0.04,
} as const;

export const CASING_TOP = DOOR.height + DOOR_CASING.width + DOOR_CASING.frieze + DOOR_CASING.shelf;

/** Returns the two values in ascending order. */
function sorted(a: number, b: number): [number, number] {
  return [Math.min(a, b), Math.max(a, b)];
}

/**
 * A stone door casing: a two-band architrave on plinth blocks, a frieze, a shelf, and a gilt
 * fillet beside the opening. `gilt` is the same face as `face`, built into the gilt mesh.
 */
export function casing(
  face: WallFace,
  gilt: WallFace,
  { middle, width, height, proud, stone: trim }: Opening
): void {
  const [left, right] = [middle - width / 2, middle + width / 2];
  const band = DOOR_CASING.width;
  const inner = proud - INNER.back;
  const head = height + band;
  const frieze = head + DOOR_CASING.frieze;

  for (const [jamb, side] of [
    [left, -1],
    [right, 1],
  ] as const) {
    const [near, far] = [jamb + side * INNER.width, jamb + side * band];
    face.block(...sorted(jamb, near), PLINTH.height, height, 0, inner, trim);
    face.block(...sorted(near, far), PLINTH.height, head, 0, proud, trim);
    const plinthOuter = far + side * PLINTH.wider;
    face.block(
      ...sorted(jamb, plinthOuter),
      0,
      PLINTH.height,
      0,
      proud + PLINTH.proud,
      scaled(trim, 0.9)
    );
    const fillet = jamb + side * FILLET.off;
    gilt.block(
      ...sorted(fillet, fillet + side * FILLET.width),
      PLINTH.height,
      height + FILLET.off,
      inner,
      inner + FILLET.proud,
      GILT
    );
  }
  face.block(left - INNER.width, right + INNER.width, height, height + INNER.width, 0, inner, trim);
  face.block(left - INNER.width, right + INNER.width, height + INNER.width, head, 0, proud, trim);
  // Reaches the outer edges of the side fillets so the gilt line meets them at the corners
  const corner = FILLET.off + FILLET.width;
  gilt.block(
    left - corner,
    right + corner,
    height + FILLET.off,
    height + corner,
    inner,
    inner + FILLET.proud,
    GILT
  );

  face.block(left - band, right + band, head, frieze, 0, proud - SHELF.friezeBack, trim);
  face.block(
    left - band - SHELF.bedWider,
    right + band + SHELF.bedWider,
    frieze - SHELF.bed,
    frieze,
    0,
    proud + SHELF.bedProud,
    trim
  );
  face.block(
    left - band - SHELF.wider,
    right + band + SHELF.wider,
    frieze,
    frieze + DOOR_CASING.shelf,
    0,
    proud + SHELF.proud,
    trim
  );
}

/**
 * Lines the doorway through the wall at `x`, between the casings on its two faces. The lining is
 * lighter towards +x to suggest light falling in from the next room.
 */
export function doorReveal(masonry: Stonework, x: number): void {
  const [west, east] = [x - WALL_THICKNESS / 2, x + WALL_THICKNESS / 2];
  const [half, height, depth] = [DOOR.width / 2, DOOR.height, east - west];
  const [dim, lit] = [scaled(STONE.wall, 0.75), scaled(STONE.wall, 1.2)];

  new WallFace(masonry, west, -half, [0, 1]).rect(0, depth, 0, height, 0, [dim, lit, lit, dim]);
  new WallFace(masonry, east, half, [0, -1]).rect(0, depth, 0, height, 0, [lit, dim, dim, lit]);
  masonry.soffit(
    [west, height, -half],
    [east, height, -half],
    [east, height, half],
    [west, height, half],
    [dim, lit, lit, dim]
  );
}
