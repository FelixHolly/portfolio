import { MID_LINE, OPEN_BAND, PageFraming } from "./scene/gallery-view";
import { labelShareOf } from "./scroll-progress";

/** Vertical space kept free between the statue and the entrance text around it. */
const STATUE_MARGIN_PX = { above: 22, below: 8 } as const;
/** Half the statue's width, as a share of the viewport height. */
const STATUE_HALF_WIDTH = 0.2;
/** Horizontal gap between an exhibit and the label next to it. */
const LABEL_GUTTER_PX = 24;
/** Limits of the exit vista's vanishing line, as shares of the viewport height. */
const VISTA_LINE_LIMITS = { min: 0.06, max: 0.6 } as const;

export interface PageLayout {
  /** Label of the first stop, which holds the name above the statue and the buttons below it. */
  entrance: HTMLElement | undefined;
  /** Bounding box of the first label that can sit beside the scene. */
  sideLabel: DOMRect | undefined;
  lastLabel: DOMRect | undefined;
  header: HTMLElement;
  headerClearance: number;
  viewportWidth: number;
  viewportHeight: number;
}

export function isSameFraming(a: PageFraming, b: PageFraming): boolean {
  return (
    a.labelShare === b.labelShare &&
    a.statueBand[0] === b.statueBand[0] &&
    a.statueBand[1] === b.statueBand[1] &&
    a.vistaLine === b.vistaLine
  );
}

/** Measures which parts of the viewport the HTML leaves free, so the camera can frame around it. */
export function measureFraming(layout: PageLayout): PageFraming {
  const labelShare = labelShareOf(layout.sideLabel?.left, layout.viewportWidth, LABEL_GUTTER_PX);
  return {
    labelShare,
    statueBand: measureStatueBand(layout),
    vistaLine: measureVistaLine(layout, labelShare > 0),
  };
}

/** The vertical band of the first screen left for the statue, between the name and the buttons. */
function measureStatueBand(layout: PageLayout): PageFraming["statueBand"] {
  const { entrance, viewportWidth, viewportHeight } = layout;
  const head = entrance?.querySelector(".entrance-head")?.getBoundingClientRect();
  const foot = entrance?.querySelector(".entrance-foot");
  if (!entrance || !head || !foot || viewportHeight <= 0) return OPEN_BAND;

  // Only elements that overlap the statue horizontally limit it. Buttons placed either side of
  // it leave it room down to the hint; stacked buttons end the band sooner.
  const centre = viewportWidth / 2;
  const halfWidth = viewportHeight * STATUE_HALF_WIDTH;
  const overlappingTops = Array.from(foot.querySelectorAll<HTMLElement>(".plaques > *, .hint"))
    .map((element) => element.getBoundingClientRect())
    .filter((box) => box.left < centre + halfWidth && box.right > centre - halfWidth)
    .map((box) => box.top);

  const origin = entrance.getBoundingClientRect().top;
  const bottom = Math.min(...overlappingTops, foot.getBoundingClientRect().bottom);
  return [
    (head.bottom - origin + STATUE_MARGIN_PX.above) / viewportHeight,
    (bottom - origin - STATUE_MARGIN_PX.below) / viewportHeight,
  ];
}

/** The vanishing line of the exit vista: centred in the space between header and last label. */
function measureVistaLine(layout: PageLayout, isLabelBeside: boolean): number {
  const { lastLabel, viewportHeight, headerClearance } = layout;
  if (!lastLabel || viewportHeight <= 0) return MID_LINE;

  const top = layout.header.getBoundingClientRect().bottom;
  // A label beside the scene covers none of its height. One on top of the scene is centred, or
  // pinned below the header when it is taller than the viewport.
  const bottom = isLabelBeside
    ? viewportHeight
    : Math.max((viewportHeight - lastLabel.height) / 2, headerClearance);
  const line = (top + bottom) / 2 / viewportHeight;
  return Math.min(Math.max(line, VISTA_LINE_LIMITS.min), VISTA_LINE_LIMITS.max);
}
