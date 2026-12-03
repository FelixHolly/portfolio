import {
  buildCasing,
  buildDoorReveal,
  doorOpening,
  Fabric,
  GILT_PLACEHOLDER,
  Opening,
  ROOM_WALLS,
  STONE,
} from "./fabric";
import {
  CORNICE,
  DADO,
  dadoHeight,
  DOOR_CASING,
  DOOR_XS,
  END_WINDOW,
  HALF_DEPTH,
  RoomSpan,
  roomSpans,
  WALL_HEIGHT,
} from "./layout";
import { corniceTone, PanelRecess, ProfilePoint, scaled, Tone, WallFace } from "./stonework";

/** Interior depth of the enfilade along z. */
const ROOM_DEPTH = HALF_DEPTH * 2;
/**
 * Wainscot: projection of panels, skirting and cap rail, the rail's height, stile width, panel
 * margin, and the widest panel as a multiple of its height on low and on tall dados.
 */
const WAINSCOT = {
  proud: 0.03,
  skirtingProud: 0.05,
  capProud: 0.066,
  capHeight: 0.1,
  stile: 0.11,
  margin: 0.05,
  maxPanelRatio: 6.5,
  maxTallPanelRatio: 1.25,
} as const;
const SUNK_PANEL: PanelRecess = { depth: 0.018, slope: 0.026 };
/** Gilded picture rail below the cornice on the two long walls: height, thickness, projection. */
const PICTURE_RAIL = { y: 4.5, height: 0.03, proud: 0.022 } as const;
/** End window: its pane columns and rows while it has plain glass, and the sill's thickness. */
const WINDOW = { columns: 2, rows: 3, sill: 0.07 } as const;
/**
 * Stone apron under the end window's sill: its projection, the margin around its sunk panel, and
 * its bottom and top heights.
 */
export const APRON = {
  proud: 0.02,
  margin: 0.14,
  foot: 0.2,
  head: END_WINDOW.sill - WINDOW.sill,
} as const;
/** Brightness factor for the cornice's downward-facing slopes, which only get light from below. */
const CORNICE_LIFT = 1.6;

function wainscot(face: WallFace, from: number, to: number, wall: Tone, height: number): void {
  const { proud, skirtingProud, capProud, stile, margin } = WAINSCOT;
  const skirtingHeight = DADO.skirting;
  const capFoot = height - WAINSCOT.capHeight;
  face.sweep(
    from,
    to,
    [
      [skirtingProud, 0],
      [skirtingProud, skirtingHeight - 0.025],
      [proud, skirtingHeight],
    ],
    scaled(wall, 0.5)
  );
  // The cap rail's top slopes back to the wall; it is the only part of the dado that faces up
  face.sweep(
    from,
    to,
    [
      [proud, capFoot],
      [capProud, capFoot + 0.034],
      [capProud, capFoot + 0.062],
      [0, height],
    ],
    wall
  );

  const panelBottom = skirtingHeight + margin;
  const panelTop = capFoot - margin * 0.8;
  // Low dados get long panels, tall ones nearly square panels
  const maxRatio = height > DADO.height ? WAINSCOT.maxTallPanelRatio : WAINSCOT.maxPanelRatio;
  const maxPanelWidth = (panelTop - panelBottom) * maxRatio;
  const panels = Math.max(Math.round((to - from - stile) / maxPanelWidth), 1);
  const panelWidth = (to - from - stile * (panels + 1)) / panels;
  face.rect(from, to, skirtingHeight, panelBottom, proud, wall);
  face.rect(from, to, panelTop, capFoot, proud, wall);
  for (let panel = 0; panel <= panels; panel++) {
    const left = from + panel * (panelWidth + stile);
    face.rect(left, left + stile, panelBottom, panelTop, proud, wall);
    if (panel < panels) {
      face.panel(
        left + stile,
        left + stile + panelWidth,
        panelBottom,
        panelTop,
        proud,
        SUNK_PANEL,
        wall
      );
    }
  }
}

/** Cornice profile as (projection, height) steps from the wall up to the ceiling. */
function corniceOutline(): ProfilePoint[] {
  const foot = WALL_HEIGHT - CORNICE.drop;
  return [
    [0, foot],
    [0.03, foot],
    [0.03, foot + 0.06],
    [0.14, foot + 0.19],
    [0.14, foot + 0.25],
    [0.25, foot + 0.35],
    [0.25, foot + 0.4],
    [CORNICE.reach, foot + 0.4],
    [CORNICE.reach, WALL_HEIGHT],
  ];
}

/** An end wall with a centred opening: plaster, wainscot either side, cornice and door casing. */
function piercedWall(
  face: WallFace,
  gilt: WallFace,
  wall: Tone,
  dado: number,
  opening: Opening
): void {
  const left = opening.middle - opening.width / 2;
  const right = opening.middle + opening.width / 2;
  // Rectangles meet corner to corner; a T-junction could leave a one-pixel crack
  for (const [from, to] of [
    [0, left],
    [right, ROOM_DEPTH],
  ]) {
    face.rect(from, to, 0, opening.height, 0, wall);
    face.rect(from, to, opening.height, WALL_HEIGHT, 0, wall);
  }
  face.rect(left, right, opening.height, WALL_HEIGHT, 0, wall);
  wainscot(face, 0, left - DOOR_CASING.width, wall, dado);
  wainscot(face, right + DOOR_CASING.width, ROOM_DEPTH, wall, dado);
  face.sweep(0, ROOM_DEPTH, corniceOutline(), corniceTone(wall, CORNICE_LIFT));
  buildCasing(face, gilt, opening);
}

/**
 * The end wall's window: a lined recess, a stone apron under the sill, and plain glass panes
 * between dark bars. `glass` is the same wall face as `face`, built in the unlit plaster mesh.
 */
function endWindow(face: WallFace, glass: WallFace, opening: Opening): void {
  const { trim, bar: barTone } = STONE;
  const { columns, rows } = WINDOW;
  const { recess, bar: barWidth } = END_WINDOW;
  const left = opening.middle - opening.width / 2;
  const right = opening.middle + opening.width / 2;
  // The lining is palest next to the glass, which lights it
  const atFace = scaled(trim, 0.85);
  const atGlass = scaled(trim, 1.5);

  face.sweep(
    left,
    right,
    [
      [-recess, opening.height],
      [0, opening.height],
    ],
    () => [atGlass, atFace]
  );
  face.quad(
    [left, 0, 0],
    [left, -recess, 0],
    [left, -recess, opening.height],
    [left, 0, opening.height],
    [atFace, atGlass, atGlass, atFace]
  );
  face.quad(
    [right, -recess, 0],
    [right, 0, 0],
    [right, 0, opening.height],
    [right, -recess, opening.height],
    [atGlass, atFace, atFace, atGlass]
  );

  const { proud, margin, foot, head } = APRON;
  face.rect(left, right, 0, foot, proud, trim);
  face.rect(left, right, head - margin, head, proud, trim);
  face.rect(left, left + margin, foot, head - margin, proud, trim);
  face.rect(right - margin, right, foot, head - margin, proud, trim);
  face.panel(left + margin, right - margin, foot, head - margin, proud, SUNK_PANEL, trim);
  face.block(left, right, head, END_WINDOW.sill, -recess, opening.proud + 0.03, trim);

  glass.rect(left, right, END_WINDOW.sill, opening.height, -recess, barTone);
  const paneWidth = (opening.width - barWidth * (columns + 1)) / columns;
  const paneHeight = (opening.height - END_WINDOW.sill - barWidth * (rows + 1)) / rows;
  for (let column = 0; column < columns; column++) {
    for (let row = 0; row < rows; row++) {
      const x = left + barWidth + column * (paneWidth + barWidth);
      const y = END_WINDOW.sill + barWidth + row * (paneHeight + barWidth);
      // Panes get paler towards the top
      const bottomTone = scaled(STONE.glass, 0.6 + (0.4 * row) / rows);
      const topTone = scaled(STONE.glass, 0.6 + (0.4 * (row + 1)) / rows);
      glass.rect(x, x + paneWidth, y, y + paneHeight, -recess + 0.008, [
        bottomTone,
        bottomTone,
        topTone,
        topTone,
      ]);
    }
  }
}

function buildRoom({ masonry, plaster, gilt }: Fabric, span: RoomSpan, index: number): void {
  const wall = ROOM_WALLS[index];
  const length = span.to - span.from;
  const dado = dadoHeight(span);
  // The hanging wall and the wall opposite: each face's left end, and the direction it faces
  const longWalls: [x: number, z: number, normal: [number, number]][] = [
    [span.from, -HALF_DEPTH, [0, 1]],
    [span.to, HALF_DEPTH, [0, -1]],
  ];

  for (const [x, z, normal] of longWalls) {
    const face = new WallFace(masonry, x, z, normal);
    face.rect(0, length, 0, WALL_HEIGHT, 0, wall);
    wainscot(face, 0, length, wall, dado);
    face.sweep(0, length, corniceOutline(), corniceTone(wall, CORNICE_LIFT));
    const { y, height, proud } = PICTURE_RAIL;
    new WallFace(gilt, x, z, normal).block(
      0,
      length,
      y - height / 2,
      y + height / 2,
      0,
      proud,
      GILT_PLACEHOLDER
    );
  }

  piercedWall(
    new WallFace(masonry, span.from, HALF_DEPTH, [1, 0]),
    new WallFace(gilt, span.from, HALF_DEPTH, [1, 0]),
    wall,
    dado,
    doorOpening()
  );

  const end = new WallFace(masonry, span.to, -HALF_DEPTH, [-1, 0]);
  const endGilt = new WallFace(gilt, span.to, -HALF_DEPTH, [-1, 0]);
  if (span.feature === "window") {
    const opening: Opening = { ...doorOpening(), width: END_WINDOW.width };
    piercedWall(end, endGilt, wall, dado, opening);
    endWindow(end, new WallFace(plaster, span.to, -HALF_DEPTH, [-1, 0]), opening);
  } else {
    piercedWall(end, endGilt, wall, dado, doorOpening());
  }
}

export function buildRooms(fabric: Fabric): void {
  roomSpans().forEach((span, index) => buildRoom(fabric, span, index));
  for (const x of DOOR_XS) buildDoorReveal(fabric.masonry, x);
}
