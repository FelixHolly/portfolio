import { BufferGeometry, Color, Float32BufferAttribute } from "three";

export type Point = readonly [x: number, y: number, z: number];
/** Linear RGB color, as the renderer uses it. */
export type Tone = readonly [r: number, g: number, b: number];
/** One tone for a whole quad, or one per vertex. */
export type Tones = Tone | readonly [Tone, Tone, Tone, Tone];
/** A vertex of a moulding profile: distance out from the wall, and height. */
export type ProfilePoint = readonly [off: number, y: number];
/** A point on a wall face: distance along it, distance out from it, and height. */
export type WallPoint = readonly [run: number, off: number, y: number];
/**
 * Color of a swept moulding: one tone, or a function of each profile segment that returns one
 * tone or a tone for each of its two edges.
 */
export type Paint =
  | Tone
  | ((low: ProfilePoint, high: ProfilePoint) => Tone | readonly [low: Tone, high: Tone]);

export function tone(hex: number, scale = 1): Tone {
  const { r, g, b } = new Color(hex);
  return [r * scale, g * scale, b * scale];
}

export function scaled([r, g, b]: Tone, scale: number): Tone {
  return [r * scale, g * scale, b * scale];
}

export function blend(from: Tone, to: Tone, share: number): Tone {
  return [
    from[0] + (to[0] - from[0]) * share,
    from[1] + (to[1] - from[1]) * share,
    from[2] + (to[2] - from[2]) * share,
  ];
}

function isTone(tones: Tone | readonly Tone[]): tones is Tone {
  return typeof tones[0] === "number";
}

/**
 * Cornice paint that brightens segments facing down and out by `lift`. They only receive bounce
 * light from the floor and would otherwise render as one black band.
 */
export function corniceTone(base: Tone, lift: number): Paint {
  return ([lowOff, lowY], [highOff, highY]) => {
    const facesDownAndOut = highOff > lowOff && highY > lowY;
    return scaled(base, facesDownAndOut ? lift : 1);
  };
}

function edgeTones(
  paint: Paint,
  low: ProfilePoint,
  high: ProfilePoint
): readonly [low: Tone, high: Tone] {
  const tones = typeof paint === "function" ? paint(low, high) : paint;
  return isTone(tones) ? [tones, tones] : tones;
}

const TWO_TRIANGLES = [0, 1, 2, 0, 2, 3] as const;

function faceNormal(a: Point, b: Point, c: Point): Point {
  const [ux, uy, uz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const [vx, vy, vz] = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  const normal: Point = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
  const length = Math.hypot(...normal) || 1;
  return [normal[0] / length, normal[1] / length, normal[2] / length];
}

/**
 * Accumulates static faces with per-vertex colors so that any number of them renders as one mesh.
 * A face is front-facing when its vertices run counter-clockwise.
 */
export class Stonework {
  private readonly positions: number[] = [];
  private readonly normals: number[] = [];
  private readonly colors: number[] = [];

  /** `normals` smooths a facet of a curved surface; without them the quad is flat-shaded. */
  quad(
    a: Point,
    b: Point,
    c: Point,
    d: Point,
    tones: Tones,
    normals?: readonly [Point, Point, Point, Point]
  ): void {
    const vertices = [a, b, c, d];
    const flatNormal = faceNormal(a, b, d);
    for (const index of TWO_TRIANGLES) {
      const vertex = vertices[index];
      const normal = normals ? normals[index] : flatNormal;
      const color = isTone(tones) ? tones : tones[index];
      this.positions.push(vertex[0], vertex[1], vertex[2]);
      this.normals.push(normal[0], normal[1], normal[2]);
      this.colors.push(color[0], color[1], color[2]);
    }
  }

  /** A horizontal face that faces down, such as a ceiling; vertices may be in either winding. */
  soffit(a: Point, b: Point, c: Point, d: Point, tones: Tones): void {
    if (faceNormal(a, b, d)[1] < 0) {
      this.quad(a, b, c, d, tones);
      return;
    }
    this.quad(a, d, c, b, isTone(tones) ? tones : [tones[0], tones[3], tones[2], tones[1]]);
  }

  get triangles(): number {
    return this.positions.length / 9;
  }

  geometry(): BufferGeometry {
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new Float32BufferAttribute(this.positions, 3));
    geometry.setAttribute("normal", new Float32BufferAttribute(this.normals, 3));
    geometry.setAttribute("color", new Float32BufferAttribute(this.colors, 3));
    return geometry;
  }
}

/** A recessed panel: depth behind the surrounding face, and width of the bevel down to it. */
export interface PanelRecess {
  depth: number;
  slope: number;
}

/**
 * One vertical wall face. `run` is measured from its left end as seen when facing it, `off`
 * outward from the face.
 */
export class WallFace {
  private readonly along: readonly [x: number, z: number];

  /** `x` and `z` locate the face's left end at floor level; `out` is its unit normal on x or z. */
  constructor(
    private readonly stone: Stonework,
    private readonly x: number,
    private readonly z: number,
    private readonly out: readonly [x: number, z: number]
  ) {
    this.along = [out[1], -out[0]];
  }

  at(run: number, off: number, y: number): Point {
    return [
      this.x + this.along[0] * run + this.out[0] * off,
      y,
      this.z + this.along[1] * run + this.out[1] * off,
    ];
  }

  /** A rectangle parallel to the wall; per-vertex tones go counter-clockwise from bottom left. */
  rect(from: number, to: number, bottom: number, top: number, off: number, tones: Tones): void {
    this.stone.quad(
      this.at(from, off, bottom),
      this.at(to, off, bottom),
      this.at(to, off, top),
      this.at(from, off, top),
      tones
    );
  }

  /** Any planar quad, its vertices counter-clockwise as seen from the front. */
  quad(a: WallPoint, b: WallPoint, c: WallPoint, d: WallPoint, tones: Tones): void {
    this.stone.quad(this.at(...a), this.at(...b), this.at(...c), this.at(...d), tones);
  }

  /**
   * Extrudes a moulding profile along the wall. The profile runs from its foot outward, up and
   * back to the wall, so that every segment faces the room.
   */
  sweep(from: number, to: number, outline: readonly ProfilePoint[], paint: Paint): void {
    for (let step = 0; step < outline.length - 1; step++) {
      const [low, high] = [outline[step], outline[step + 1]];
      const [lowTone, highTone] = edgeTones(paint, low, high);
      this.stone.quad(
        this.at(from, ...low),
        this.at(to, ...low),
        this.at(to, ...high),
        this.at(from, ...high),
        [lowTone, lowTone, highTone, highTone]
      );
    }
  }

  /** A box spanning `off` to `proud` out from the wall, without the back face, which is hidden. */
  block(
    from: number,
    to: number,
    bottom: number,
    top: number,
    off: number,
    proud: number,
    tint: Tone
  ): void {
    this.rect(from, to, bottom, top, proud, tint);
    this.sweep(
      from,
      to,
      [
        [off, bottom],
        [proud, bottom],
      ],
      tint
    );
    this.sweep(
      from,
      to,
      [
        [proud, top],
        [off, top],
      ],
      tint
    );
    this.stone.quad(
      this.at(from, off, bottom),
      this.at(from, proud, bottom),
      this.at(from, proud, top),
      this.at(from, off, top),
      tint
    );
    this.stone.quad(
      this.at(to, proud, bottom),
      this.at(to, off, bottom),
      this.at(to, off, top),
      this.at(to, proud, top),
      tint
    );
  }

  /**
   * A panel recessed into a face that stands `off` the wall. The field darkens towards the top,
   * where the upper bevel shades it.
   */
  panel(
    from: number,
    to: number,
    bottom: number,
    top: number,
    off: number,
    { depth, slope }: PanelRecess,
    tint: Tone
  ): void {
    const [left, right, low, high, back] = [
      from + slope,
      to - slope,
      bottom + slope,
      top - slope,
      off - depth,
    ];
    const side = scaled(tint, 0.8);
    const shade = scaled(tint, 0.62);
    this.stone.quad(
      this.at(from, off, top),
      this.at(left, back, high),
      this.at(right, back, high),
      this.at(to, off, top),
      tint
    );
    this.stone.quad(
      this.at(from, off, bottom),
      this.at(to, off, bottom),
      this.at(right, back, low),
      this.at(left, back, low),
      tint
    );
    this.stone.quad(
      this.at(from, off, bottom),
      this.at(left, back, low),
      this.at(left, back, high),
      this.at(from, off, top),
      side
    );
    this.stone.quad(
      this.at(to, off, bottom),
      this.at(to, off, top),
      this.at(right, back, high),
      this.at(right, back, low),
      side
    );
    this.rect(left, right, low, high, back, [tint, tint, shade, shade]);
  }
}

/** A circular wall seen from inside: its center on the x axis, and its radius. */
export interface Round {
  x: number;
  radius: number;
}

/** A point on a round wall: `turn` radians from +Z towards +X, `off` inward from the wall. */
export function onRound(round: Round, turn: number, off: number, y: number): Point {
  return [
    round.x + Math.sin(turn) * (round.radius - off),
    y,
    Math.cos(turn) * (round.radius - off),
  ];
}

/**
 * Extrudes a moulding profile around the inside of a round wall through the given angles. Normals
 * are smoothed between facets, while the profile's own corners stay sharp.
 */
export function ringSweep(
  stone: Stonework,
  round: Round,
  turns: readonly number[],
  outline: readonly ProfilePoint[],
  paint: Paint
): void {
  for (let step = 0; step < outline.length - 1; step++) {
    const [low, high] = [outline[step], outline[step + 1]];
    const [lowTone, highTone] = edgeTones(paint, low, high);
    const [inwards, upwards] = [high[1] - low[1], low[0] - high[0]];
    const length = Math.hypot(inwards, upwards) || 1;
    const normal = (turn: number): Point => [
      (-Math.sin(turn) * inwards) / length,
      upwards / length,
      (-Math.cos(turn) * inwards) / length,
    ];

    for (let face = 0; face < turns.length - 1; face++) {
      const [left, right] = [turns[face + 1], turns[face]];
      stone.quad(
        onRound(round, left, ...low),
        onRound(round, right, ...low),
        onRound(round, right, ...high),
        onRound(round, left, ...high),
        [lowTone, lowTone, highTone, highTone],
        [normal(left), normal(right), normal(right), normal(left)]
      );
    }
  }
}
