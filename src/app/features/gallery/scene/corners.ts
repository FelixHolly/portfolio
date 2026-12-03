import { BufferGeometry, Vector3 } from "three";

export interface Vertex {
  at: Vector3;
  normal: Vector3;
  /** Linear RGB; black when the geometry has no color attribute. */
  tone: readonly [number, number, number];
}

/** Relative luminance of a linear RGB color (WCAG weights). */
export function luminance([r, g, b]: readonly [number, number, number]): number {
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Every vertex of a non-indexed geometry, rounded to five decimals to absorb float32 error. */
export function vertices(geometry: BufferGeometry): Vertex[] {
  const position = geometry.getAttribute("position");
  const normal = geometry.getAttribute("normal");
  const color = geometry.getAttribute("color");
  // Adding 0 turns -0 into 0, which toEqual would otherwise tell apart
  const round = (value: number) => Math.round(value * 1e5) / 1e5 + 0;
  return Array.from({ length: position.count }, (_, index) => ({
    at: new Vector3(
      round(position.getX(index)),
      round(position.getY(index)),
      round(position.getZ(index))
    ),
    normal: normal
      ? new Vector3(round(normal.getX(index)), round(normal.getY(index)), round(normal.getZ(index)))
      : new Vector3(),
    tone: color ? [color.getX(index), color.getY(index), color.getZ(index)] : [0, 0, 0],
  }));
}
