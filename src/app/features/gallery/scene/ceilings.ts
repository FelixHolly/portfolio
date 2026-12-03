import { STONE } from "./fabric";
import { HALF_DEPTH, LAYLIGHT, RoomSpan, roomSpans, WALL_HEIGHT } from "./layout";
import { blend, scaled, Stonework, tone, Tones, WallFace } from "./stonework";

/** Unlit ceiling tones: darker at the walls, lighter beside the laylight. */
const CEILING_TONES = { far: tone(0x17171a), near: tone(0x26262b) } as const;
/** Tones of a laylight well's sides, from the ceiling up to the glass. */
const WELL_TONES = { foot: tone(0x2c2d32), head: tone(0x474a51) } as const;
/** Laylight panes: target size, glazing bar width, and how far the panes sit below the bars. */
const PANE = { size: 1.25, bar: 0.05, lift: 0.012 } as const;
/** Room II beams: number of bays, beam width and depth, and gap between beam and laylight. */
export const BEAMS = { bays: 7, width: 0.34, drop: 0.3, margin: 0.66 } as const;
/** Beam underside tone, and side tones from the walls (dim) to the room's middle (lit). */
const BEAM_TONES = { under: tone(0x141417), dim: tone(0x1c1c20), lit: tone(0x303137) } as const;

const GLASS_Y = WALL_HEIGHT + LAYLIGHT.well;

/** A laylight opening along a room, centered across its ceiling. */
export interface Well {
  from: number;
  to: number;
}

/** Deterministic per-pane brightness factor in [0.93, 1.07). */
function paneVariation(column: number, row: number): number {
  const hash = Math.sin(column * 12.9898 + row * 78.233) * 43758.5453;
  return 0.93 + 0.14 * (hash - Math.floor(hash));
}

const bayLength = (span: RoomSpan) => (span.to - span.from) / BEAMS.bays;

/** Laylight openings of a room: one long laylight, or one per bay in the beamed room. */
export function wells(span: RoomSpan): Well[] {
  if (span.feature !== "beams") {
    return [{ from: span.from + LAYLIGHT.inset, to: span.to - LAYLIGHT.inset }];
  }
  return Array.from({ length: BEAMS.bays }, (_, index) => ({
    from: span.from + index * bayLength(span) + BEAMS.margin,
    to: span.from + (index + 1) * bayLength(span) - BEAMS.margin,
  }));
}

/** x positions of the beams in the beamed room; empty for every other room. */
export function beams(span: RoomSpan): number[] {
  if (span.feature !== "beams") return [];
  return Array.from(
    { length: BEAMS.bays - 1 },
    (_, index) => span.from + (index + 1) * bayLength(span)
  );
}

function ceilingQuad(
  plaster: Stonework,
  fromX: number,
  toX: number,
  fromZ: number,
  toZ: number,
  y: number,
  tones: Tones
): void {
  plaster.soffit([fromX, y, fromZ], [toX, y, fromZ], [toX, y, toZ], [fromX, y, toZ], tones);
}

function buildLaylight(plaster: Stonework, { from, to }: Well): void {
  const half = LAYLIGHT.halfWidth;
  const length = to - from;
  const sides: [x: number, z: number, out: [number, number], run: number][] = [
    [from, -half, [0, 1], length],
    [to, half, [0, -1], length],
    [from, half, [1, 0], half * 2],
    [to, -half, [-1, 0], half * 2],
  ];
  const { foot, head } = WELL_TONES;
  for (const [x, z, out, run] of sides) {
    new WallFace(plaster, x, z, out).rect(0, run, WALL_HEIGHT, GLASS_Y, 0, [
      foot,
      foot,
      head,
      head,
    ]);
  }

  ceilingQuad(plaster, from, to, -half, half, GLASS_Y, STONE.bar);
  const columns = Math.max(Math.round(length / PANE.size), 1);
  const rows = Math.max(Math.round((half * 2) / PANE.size), 1);
  const paneWidth = (length - PANE.bar * (columns + 1)) / columns;
  const paneDepth = (half * 2 - PANE.bar * (rows + 1)) / rows;
  const middle = (from + to) / 2;
  // Brightest in the middle of the laylight, falling off towards its sides and ends
  const falloff = (x: number, z: number) =>
    (1 - 0.3 * (z / half) ** 2) * (1 - 0.22 * ((x - middle) / (length / 2)) ** 2);

  for (let column = 0; column < columns; column++) {
    for (let row = 0; row < rows; row++) {
      const x = from + PANE.bar + column * (paneWidth + PANE.bar);
      const z = -half + PANE.bar + row * (paneDepth + PANE.bar);
      const pane = scaled(STONE.glass, paneVariation(column + Math.round(from * 7), row));
      const toneAt = (px: number, pz: number) => scaled(pane, falloff(px, pz));
      ceilingQuad(plaster, x, x + paneWidth, z, z + paneDepth, GLASS_Y - PANE.lift, [
        toneAt(x, z),
        toneAt(x + paneWidth, z),
        toneAt(x + paneWidth, z + paneDepth),
        toneAt(x, z + paneDepth),
      ]);
    }
  }
}

function buildBeam(plaster: Stonework, x: number): void {
  // Spans the full depth; ending at the cornice lips would leave gaps above their lower mouldings
  const [half, reach, foot] = [BEAMS.width / 2, HALF_DEPTH, WALL_HEIGHT - BEAMS.drop];
  const { under, dim, lit } = BEAM_TONES;
  ceilingQuad(plaster, x - half, x + half, -reach, reach, foot, under);
  const sides = [
    [x - half, -reach, [-1, 0]],
    [x + half, reach, [1, 0]],
  ] as const;
  for (const [at, z, out] of sides) {
    const side = new WallFace(plaster, at, z, out);
    side.rect(0, reach, foot, WALL_HEIGHT, 0, [dim, lit, lit, dim]);
    side.rect(reach, reach * 2, foot, WALL_HEIGHT, 0, [lit, dim, dim, lit]);
  }
}

function buildCeiling(plaster: Stonework, span: RoomSpan): void {
  const half = LAYLIGHT.halfWidth;
  const { far, near } = CEILING_TONES;
  ceilingQuad(plaster, span.from, span.to, -HALF_DEPTH, -half, WALL_HEIGHT, [far, far, near, near]);
  ceilingQuad(plaster, span.from, span.to, half, HALF_DEPTH, WALL_HEIGHT, [near, near, far, far]);

  const laylights = wells(span);
  const edges = [span.from, ...laylights.flatMap((well) => [well.from, well.to]), span.to];
  // Fills the strip between the laylights and at the room's ends
  for (let gap = 0; gap < edges.length; gap += 2) {
    ceilingQuad(
      plaster,
      edges[gap],
      edges[gap + 1],
      -half,
      half,
      WALL_HEIGHT,
      blend(far, near, 0.8)
    );
  }
  for (const well of laylights) buildLaylight(plaster, well);
  for (const x of beams(span)) buildBeam(plaster, x);
}

export function buildCeilings(plaster: Stonework): void {
  for (const span of roomSpans()) buildCeiling(plaster, span);
}
