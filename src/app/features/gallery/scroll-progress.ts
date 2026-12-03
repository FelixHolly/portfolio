/** Vertical extent of a stop's label in document coordinates, in pixels. */
export interface LabelSpan {
  top: number;
  bottom: number;
}

/**
 * The camera holds at a stop from when its label's top passes `enter` until its bottom passes
 * `leave`, both as shares of the viewport height.
 */
const HOLD_BAND = { enter: 0.6, leave: 0.4 } as const;
/** Progress within this distance of a stop's index counts as being at that stop. */
export const AT_STOP_TOLERANCE = 0.02;
/** Viewport width from which labels sit beside the scene instead of on top of it. */
const SIDE_BY_SIDE_MIN_WIDTH_PX = 900;
const MAX_LABEL_SHARE = 0.6;

/** The scroll range over which the camera holds at a stop. */
function holdRange(
  span: LabelSpan,
  viewportHeight: number,
  isFirst = false
): [start: number, end: number] {
  // The entrance fills the first screen, so the camera starts moving with the first scroll.
  const end = isFirst ? 0 : span.bottom - HOLD_BAND.leave * viewportHeight;
  return [span.top - HOLD_BAND.enter * viewportHeight, end];
}

function smoothstep(t: number): number {
  const clamped = Math.min(Math.max(t, 0), 1);
  return clamped * clamped * (3 - 2 * clamped);
}

/**
 * Maps a scroll position to a position on the route, in stops. The camera holds at a stop while
 * its label crosses the hold band and moves to the next stop over the gap between two labels.
 */
export function progressFromScroll(
  scrollY: number,
  spans: readonly LabelSpan[],
  viewportHeight: number
): number {
  for (let index = 0; index < spans.length; index++) {
    const [start, end] = holdRange(spans[index], viewportHeight, index === 0);

    if (scrollY < start) {
      if (index === 0) return 0;
      const previousEnd = holdRange(spans[index - 1], viewportHeight, index === 1)[1];
      return index - 1 + smoothstep((scrollY - previousEnd) / (start - previousEnd));
    }
    if (scrollY <= end) return index;
  }
  return Math.max(spans.length - 1, 0);
}

/** Scroll position that centres a label, or pins its top below the header if it is too tall. */
export function scrollTargetFor(
  span: LabelSpan,
  viewportHeight: number,
  headerClearance: number
): number {
  const freeSpace = (viewportHeight - (span.bottom - span.top)) / 2;
  return Math.max(span.top - Math.max(freeSpace, headerClearance), 0);
}

/** Share of the viewport width a side label covers, gutter included; 0 for overlaid labels. */
export function labelShareOf(
  labelLeft: number | undefined,
  viewportWidth: number,
  gutter: number
): number {
  if (labelLeft === undefined || viewportWidth < SIDE_BY_SIDE_MIN_WIDTH_PX) return 0;
  const share = (viewportWidth - labelLeft + gutter) / viewportWidth;
  return Math.min(Math.max(share, 0), MAX_LABEL_SHARE);
}

/**
 * Target of a keyboard step: the adjacent stop when the camera is at a stop, otherwise the
 * stop it is moving towards or away from.
 */
export function neighbourStop(progress: number, active: number, direction: -1 | 1): number {
  const isAtStop = Math.abs(progress - active) < AT_STOP_TOLERANCE;
  if (isAtStop) return active + direction;
  return direction > 0 ? Math.ceil(progress) : Math.floor(progress);
}
