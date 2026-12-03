import {
  BackSide,
  BoxGeometry,
  BufferGeometry,
  CylinderGeometry,
  Float32BufferAttribute,
  Group,
  LatheGeometry,
  Material,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  NormalBlending,
  Object3D,
  PlaneGeometry,
  SphereGeometry,
  Vector2,
} from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { glowMaterial } from "./atmosphere";
import { boxMesh, Palette } from "./building";
import { DESK, HANG_Z, LECTERN, LETTERBOX, STAND } from "./layout";
import { lampshadeTexture } from "./textures";

/** Height of the writing desk's top surface; `post.ts` rests the envelope on it. */
export const DESK_TOP = 0.795;

type Axis = "x" | "y" | "z";
type Profile = readonly (readonly [radius: number, height: number])[];

const AXES: Record<Axis, { along: number; across: [number, number] }> = {
  x: { along: 0, across: [1, 2] },
  y: { along: 1, across: [0, 2] },
  z: { along: 2, across: [0, 1] },
};
/** Grain texture repeats per metre, across and along the grain. */
const GRAIN = { across: 2.9, along: 0.85 } as const;

/** Sets UVs so that the grain runs along `axis` at one world scale, matching across all parts. */
function applyGrain<Geometry extends BufferGeometry>(geometry: Geometry, axis: Axis): Geometry {
  const position = geometry.getAttribute("position");
  const normal = geometry.getAttribute("normal");
  const uv = geometry.getAttribute("uv");
  const { along, across } = AXES[axis];
  const [first, second] = across;

  for (let index = 0; index < position.count; index++) {
    // u follows whichever of the two cross axes lies in the face's plane
    const facesFirst =
      Math.abs(normal.getComponent(index, first)) > Math.abs(normal.getComponent(index, second));
    const width = position.getComponent(index, facesFirst ? second : first);
    uv.setXY(index, width * GRAIN.across, position.getComponent(index, along) * GRAIN.along);
  }
  return geometry;
}

/** A box centered at `x`, `y`, `z`; a `radius` of 0 gives square edges, for unlit edges. */
function board(
  width: number,
  height: number,
  depth: number,
  x: number,
  y: number,
  z: number,
  material: Material,
  radius = 0.008,
  segments = 1
): Mesh {
  const geometry =
    radius > 0
      ? new RoundedBoxGeometry(width, height, depth, segments, radius)
      : new BoxGeometry(width, height, depth);
  const mesh = new Mesh(geometry, material);
  mesh.position.set(x, y, z);
  return mesh;
}

/** A walnut board with its grain along `axis`. */
function plank(
  width: number,
  height: number,
  depth: number,
  x: number,
  y: number,
  z: number,
  palette: Palette,
  axis: Axis,
  radius = 0.008,
  segments = 1
): Mesh {
  const mesh = board(width, height, depth, x, y, z, palette.walnut, radius, segments);
  applyGrain(mesh.geometry, axis);
  return mesh;
}

/** A lathe-turned mesh; `profile` lists the radius at each height, from the foot up. */
function latheMesh(profile: Profile, segments: number, material: Material): Mesh<LatheGeometry> {
  const points = profile.map(([radius, height]) => new Vector2(radius, height));
  return new Mesh(new LatheGeometry(points, segments), material);
}

/** A square leg tapering from `top` to `foot` width, with its origin at its foot. */
function taperedLeg(top: number, foot: number, height: number, material: Material): Mesh {
  const geometry = new CylinderGeometry(
    top * Math.SQRT1_2,
    foot * Math.SQRT1_2,
    height,
    4,
    1
  ).toNonIndexed();
  // Turned square to the table and given flat normals; a cylinder's would shade it as a round post
  geometry.rotateY(Math.PI / 4);
  geometry.computeVertexNormals();
  geometry.translate(0, height / 2, 0);
  return new Mesh(geometry, material);
}

/** A grained walnut leg of `height` standing on a gilt shoe of `shoeHeight`, both at `x`, `z`. */
function legOnShoe(
  palette: Palette,
  x: number,
  z: number,
  topWidth: number,
  footWidth: number,
  height: number,
  shoeHeight: number
): [leg: Mesh, shoe: Mesh] {
  const leg = taperedLeg(topWidth, footWidth + 0.004, height, palette.walnut);
  applyGrain(leg.geometry, "y");
  leg.position.set(x, shoeHeight, z);
  const shoe = taperedLeg(footWidth + 0.012, footWidth, shoeHeight, palette.gold);
  shoe.position.set(x, 0, z);
  return [leg, shoe];
}

/**
 * Extrudes `outline` (counter-clockwise in x and y) by `depth` along z, centered on z = 0. The
 * outline is fan-triangulated from its first point, which must see every other point.
 */
function prism(
  outline: readonly (readonly [x: number, y: number])[],
  depth: number
): BufferGeometry {
  const front = depth / 2;
  const points: number[] = [];
  const pushVertex = (index: number, z: number) =>
    points.push(outline[index][0], outline[index][1], z);

  for (let index = 1; index < outline.length - 1; index++) {
    for (const each of [0, index, index + 1]) pushVertex(each, front);
    for (const each of [0, index + 1, index]) pushVertex(each, -front);
  }
  outline.forEach((_, index) => {
    const next = (index + 1) % outline.length;
    pushVertex(index, -front);
    pushVertex(next, -front);
    pushVertex(next, front);
    pushVertex(index, -front);
    pushVertex(next, front);
    pushVertex(index, front);
  });

  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(points, 3));
  geometry.computeVertexNormals();
  return geometry;
}

/** A soft shadow painted on the floor, where a real one would need a shadow map for every lamp. */
function contactShadow(width: number, depth: number, strength: number): Mesh {
  const material = glowMaterial("pool", strength);
  material.blending = NormalBlending;
  material.uniforms["tint"].value.set(0x000000);
  const shadow = new Mesh(new PlaneGeometry(width, depth), material);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.004;
  return shadow;
}

/** An empty group on the floor at `at`, turned so that its +z side faces `towards`. */
function groupFacing(at: { x: number; z: number }, towards: { x: number; z: number }): Group {
  const group = new Group();
  group.position.set(at.x, 0, at.z);
  group.rotation.y = Math.atan2(towards.x - at.x, towards.z - at.z);
  return group;
}

const LECTERN_COLUMN: Profile = [
  [0.15, 0.095],
  [0.176, 0.108],
  [0.176, 0.128],
  [0.15, 0.142],
  [0.112, 0.158],
  [0.098, 0.186],
  [0.11, 0.2],
  [0.11, 0.214],
  [0.078, 0.236],
  [0.094, 0.3],
  [0.097, 0.38],
  [0.08, 0.51],
  [0.06, 0.68],
  [0.054, 0.806],
  [0.074, 0.822],
  [0.074, 0.842],
  [0.056, 0.856],
  [0.062, 0.89],
  [0.108, 0.936],
  [0.108, 0.95],
];

/** Open book: page width from gutter to fore-edge, page depth, and segments across a page. */
const BOOK = { page: 0.3, depth: 0.42, steps: 8 } as const;

/** Height of an open book's pages from the gutter (`t` = 0) to the fore-edge (`t` = 1). */
function pageRise(t: number): number {
  return 0.007 + 0.017 * Math.sin(Math.PI * Math.sqrt(t)) * (1 - 0.35 * t);
}

function buildOpenBook(palette: Palette): Group {
  const book = new Group();
  const { page, depth, steps } = BOOK;

  const crossSection: [number, number][] = [
    [0, 0],
    [page, 0],
  ];
  for (let step = steps; step >= 0; step--) {
    crossSection.push([(page * step) / steps, pageRise(step / steps)]);
  }
  const block = prism(crossSection, depth);

  for (const side of [-1, 1]) {
    const pages = new Mesh(block, palette.paper);
    if (side < 0) pages.rotation.y = Math.PI;

    const sheet = new PlaneGeometry(page - 0.012, depth - 0.016, steps, 1);
    sheet.rotateX(-Math.PI / 2);
    const position = sheet.getAttribute("position");
    for (let index = 0; index < position.count; index++) {
      const fromGutter = (side * position.getX(index)) / page + 0.5;
      position.setY(index, pageRise(fromGutter) + 0.0008);
    }
    sheet.computeVertexNormals();
    const written = new Mesh(sheet, palette.page);
    written.position.x = (side * page) / 2;

    book.add(pages, written);
  }

  const ribbon = boxMesh(0.009, 0.002, depth + 0.05, 0, pageRise(0) + 0.002, 0.025, palette.gold);
  book.add(boxMesh(page * 2 + 0.036, 0.014, depth + 0.024, 0, -0.007, 0, palette.dark), ribbon);
  return book;
}

function buildLecternColumn(palette: Palette): Mesh {
  const column = latheMesh(LECTERN_COLUMN, 18, palette.walnut);
  const uv = column.geometry.getAttribute("uv");
  for (let index = 0; index < uv.count; index++) {
    uv.setXY(index, uv.getX(index) * 2, uv.getY(index) * 0.75);
  }
  return column;
}

/** The sloped reading top with the open book on it. */
function buildLecternTop(palette: Palette): Group {
  const top = new Group();
  top.position.y = 1.08;
  top.rotation.x = 0.38;
  const book = buildOpenBook(palette);
  book.position.set(0, 0.03, -0.012);
  top.add(
    plank(0.74, 0.032, 0.54, 0, 0, 0, palette, "x", 0.012, 2),
    plank(0.62, 0.034, 0.42, 0, -0.03, 0, palette, "x", 0.012),
    plank(0.22, 0.05, 0.2, 0, -0.06, 0, palette, "x", 0),
    plank(0.7, 0.042, 0.026, 0, 0.034, 0.25, palette, "x", 0.01),
    book
  );
  return top;
}

export function buildLectern(palette: Palette, towards: { x: number; z: number }): Group {
  const group = groupFacing(LECTERN, towards);
  const column = buildLecternColumn(palette);
  const top = buildLecternTop(palette);

  group.add(
    contactShadow(1.5, 1.5, 0.55),
    plank(0.52, 0.055, 0.52, 0, 0.0275, 0, palette, "x", 0.012),
    plank(0.4, 0.04, 0.4, 0, 0.075, 0, palette, "z", 0.012),
    column,
    plank(0.25, 0.034, 0.25, 0, 0.966, 0, palette, "x"),
    plank(0.17, 0.08, 0.17, 0, 1.008, 0, palette, "y", 0),
    top
  );
  return group;
}

/** Desk legs: x and z offsets, top and foot width, block height under the top, and shoe height. */
const DESK_LEG = {
  x: 0.69,
  z: 0.33,
  size: 0.06,
  foot: 0.034,
  block: 0.125,
  shoeHeight: 0.07,
} as const;
/** Desk apron: height, thickness, and inset from the legs' outer faces. */
const DESK_APRON = { height: 0.11, thickness: 0.022, inset: 0.006 } as const;
const DESK_TOP_THICKNESS = 0.034;
const DESK_UNDERSIDE = DESK_TOP - DESK_TOP_THICKNESS;
const DESK_APRON_Y = DESK_UNDERSIDE - DESK_APRON.height / 2;
/** Offset of the apron's center line from the legs' center lines. */
const DESK_APRON_OFFSET = DESK_LEG.size / 2 - DESK_APRON.inset - DESK_APRON.thickness / 2;

const DRAWER_PULL: Profile = [
  [0.0001, 0],
  [0.017, 0],
  [0.017, 0.003],
  [0.006, 0.006],
  [0.006, 0.012],
  [0.013, 0.02],
  [0.012, 0.027],
  [0.0001, 0.03],
];

const INKWELL: Profile = [
  [0.0001, 0],
  [0.04, 0],
  [0.045, 0.006],
  [0.045, 0.026],
  [0.032, 0.04],
  [0.022, 0.044],
  [0.022, 0.052],
  [0.028, 0.056],
  [0.028, 0.061],
  [0.012, 0.066],
  [0.0001, 0.067],
];

/** The desk top, a leather blotter on it, and the blotter's gilt rules. */
function buildDeskTop(palette: Palette): Mesh[] {
  const topY = DESK_TOP - DESK_TOP_THICKNESS / 2;
  const top = plank(1.5, DESK_TOP_THICKNESS, 0.78, 0, topY, 0, palette, "x", 0.012, 2);
  top.name = "desk-top";

  const leather = new MeshStandardMaterial({ color: 0x1f2522, roughness: 0.7, metalness: 0 });
  const blotter = { width: 1.04, depth: 0.5, rule: 0.03 };
  const parts = [
    top,
    boxMesh(blotter.width, 0.0012, blotter.depth, 0, DESK_TOP + 0.0002, 0.02, leather),
  ];
  for (const side of [-1, 1]) {
    const across = blotter.width - blotter.rule * 2;
    const down = blotter.depth - blotter.rule * 2;
    parts.push(
      boxMesh(across, 0.0004, 0.004, 0, DESK_TOP + 0.001, 0.02 + (side * down) / 2, palette.gold),
      boxMesh(0.004, 0.0004, down, (side * across) / 2, DESK_TOP + 0.001, 0.02, palette.gold)
    );
  }
  return parts;
}

/** The four aprons under the top, between the legs. */
function buildDeskAprons(palette: Palette): Mesh[] {
  const { height, thickness } = DESK_APRON;
  const { x, z, size } = DESK_LEG;
  const parts: Mesh[] = [];
  for (const side of [-1, 1]) {
    const apronZ = side * (z + DESK_APRON_OFFSET);
    const apronX = side * (x + DESK_APRON_OFFSET);
    parts.push(
      plank((x - size / 2) * 2, height, thickness, 0, DESK_APRON_Y, apronZ, palette, "x", 0),
      plank(thickness, height, (z - size / 2) * 2, apronX, DESK_APRON_Y, 0, palette, "z", 0)
    );
  }
  return parts;
}

/** The four legs, each with a block under the top, a collar below it and a gilt shoe. */
function buildDeskLegs(palette: Palette): Mesh[] {
  const { size, foot, block, shoeHeight } = DESK_LEG;
  const legHeight = DESK_UNDERSIDE - block - shoeHeight;
  const collar = size + 0.008;
  const parts: Mesh[] = [];
  for (const x of [-DESK_LEG.x, DESK_LEG.x]) {
    for (const z of [-DESK_LEG.z, DESK_LEG.z]) {
      const [leg, shoe] = legOnShoe(palette, x, z, size, foot, legHeight, shoeHeight);
      parts.push(
        plank(size, block, size, x, DESK_UNDERSIDE - block / 2, z, palette, "y", 0),
        plank(collar, 0.012, collar, x, DESK_UNDERSIDE - block - 0.004, z, palette, "x", 0),
        leg,
        shoe
      );
    }
  }
  return parts;
}

/** The drawer front in the front apron, with its gilt pull. */
function buildDeskDrawer(palette: Palette): Mesh[] {
  const front = DESK_LEG.z + DESK_APRON_OFFSET + DESK_APRON.thickness / 2;
  const pull = latheMesh(DRAWER_PULL, 10, palette.gold);
  pull.rotation.x = Math.PI / 2;
  pull.position.set(0, DESK_APRON_Y, front + 0.009);
  const recessHeight = DESK_APRON.height - 0.016;
  const panelHeight = DESK_APRON.height - 0.032;
  return [
    boxMesh(0.596, recessHeight, 0.004, 0, DESK_APRON_Y, front - 0.001, palette.dark),
    plank(0.58, panelHeight, 0.014, 0, DESK_APRON_Y, front + 0.003, palette, "x", 0.004),
    pull,
  ];
}

/** Two sheets of paper on the blotter, the second one written on. */
function buildDeskSheets(palette: Palette): Mesh[] {
  const sheets: [x: number, z: number, turn: number, material: Material][] = [
    [-0.05, 0.08, 0.12, palette.paper],
    [0.12, -0.02, -0.2, palette.page],
  ];
  return sheets.map(([x, z, turn, material], index) => {
    const sheet = new Mesh(new PlaneGeometry(0.3, 0.42), material);
    sheet.rotation.x = -Math.PI / 2;
    sheet.rotation.z = turn;
    sheet.position.set(x, DESK_TOP + 0.002 + index * 0.002, z);
    return sheet;
  });
}

/** Inkwell, pen and reading lamp on the desk top. */
function buildDeskItems(palette: Palette): Object3D[] {
  const inkwell = latheMesh(INKWELL, 12, palette.gold);
  inkwell.position.set(0.52, DESK_TOP, -0.22);

  const pen = new Group();
  const barrel = new Mesh(new CylinderGeometry(0.0035, 0.0055, 0.15, 6), palette.dark);
  const nib = new Mesh(new CylinderGeometry(0.0005, 0.0035, 0.032, 6), palette.gold);
  nib.position.y = 0.091;
  pen.add(barrel, nib);
  pen.rotation.set(0, 0.5, Math.PI / 2);
  pen.position.set(0.3, DESK_TOP + 0.009, -0.12);

  const lamp = buildDeskLamp(palette);
  lamp.position.set(-0.54, DESK_TOP, -0.2);
  return [inkwell, pen, lamp];
}

export function buildWritingDesk(palette: Palette, towards: { x: number; z: number }): Group {
  const group = groupFacing(DESK, towards);
  group.add(
    contactShadow(2.4, 1.7, 0.5),
    ...buildDeskTop(palette),
    ...buildDeskAprons(palette),
    ...buildDeskLegs(palette),
    ...buildDeskDrawer(palette),
    ...buildDeskSheets(palette),
    ...buildDeskItems(palette)
  );
  return group;
}

/** Lamp shade: height of its lower rim, its height, and its lower and upper radius. */
const LAMP_SHADE = { foot: 0.33, height: 0.14, wide: 0.15, narrow: 0.075 } as const;

const LAMP_BASE: Profile = [
  [0.0001, 0],
  [0.086, 0],
  [0.09, 0.004],
  [0.09, 0.011],
  [0.072, 0.019],
  [0.062, 0.022],
  [0.03, 0.034],
  [0.016, 0.042],
  [0.011, 0.056],
];

const LAMP_STEM: Profile = [
  [0.011, 0.056],
  [0.011, 0.118],
  [0.019, 0.132],
  [0.021, 0.146],
  [0.012, 0.162],
  [0.0085, 0.2],
  [0.0085, 0.298],
  [0.014, 0.306],
  [0.014, 0.314],
  [0.006, 0.322],
  [0.006, 0.36],
];

/** A lit reading lamp; its light on the desk is a painted glow, not a light source. */
function buildDeskLamp(palette: Palette): Group {
  const lamp = new Group();
  lamp.name = "lamp";
  const { foot, height, wide, narrow } = LAMP_SHADE;

  const base = latheMesh(LAMP_BASE, 20, palette.brass);
  const stem = latheMesh(LAMP_STEM, 10, palette.gold);

  const cone = new CylinderGeometry(narrow, wide, height, 32, 1, true);
  const shade = new Mesh(
    cone,
    new MeshBasicMaterial({ map: lampshadeTexture(), toneMapped: false })
  );
  const lining = new Mesh(
    cone,
    new MeshBasicMaterial({ color: 0xffedc4, side: BackSide, toneMapped: false })
  );
  const bulb = new Mesh(
    new SphereGeometry(0.03, 10, 6),
    new MeshBasicMaterial({ color: 0xfff7e0, toneMapped: false })
  );
  for (const lit of [shade, lining, bulb]) lit.position.y = foot + height / 2;

  const rim = (radius: number, y: number) => {
    const band = new Mesh(
      new CylinderGeometry(radius + 0.0015, radius + 0.0025, 0.007, 28, 1, true),
      palette.gold
    );
    band.position.y = y;
    return band;
  };
  const rod = new Mesh(new CylinderGeometry(0.003, 0.003, height, 6), palette.gold);
  rod.position.y = foot + height / 2 + 0.02;
  const finial = new Mesh(new SphereGeometry(0.011, 8, 6), palette.gold);
  finial.position.y = foot + height + 0.022;

  const pool = new Mesh(new PlaneGeometry(1.1, 0.8), glowMaterial("pool", 0.5));
  pool.rotation.x = -Math.PI / 2;
  pool.position.set(0.22, 0.008, 0.14);

  lamp.add(
    base,
    stem,
    shade,
    lining,
    bulb,
    rim(wide, foot + 0.0035),
    rim(narrow, foot + height - 0.0035),
    rod,
    finial,
    pool
  );
  return lamp;
}

/** A printed catalogue at A4 size; `lean` is how far the propped copy tilts back, in radians. */
export const CATALOGUE = { width: 0.21, height: 0.297, thick: 0.011, lean: 0.2 } as const;
/** Table depth and height, top thickness, leg and foot width, leg inset, apron and shoe height. */
const STAND_TABLE = {
  depth: 0.44,
  height: 0.84,
  top: 0.03,
  leg: 0.044,
  foot: 0.026,
  inset: 0.05,
  apron: 0.07,
  shoeHeight: 0.06,
} as const;
/** Offset from the stack's center and rotation of each copy, so that their edges show. */
const STACK: readonly (readonly [x: number, z: number, turn: number])[] = [
  [0.004, 0, 0.02],
  [-0.006, 0.004, -0.05],
  [0.002, -0.003, 0.03],
  [0.008, 0.002, -0.02],
  [-0.004, -0.002, 0.07],
  [0.003, 0.005, -0.11],
];

/** The small table: contact shadow, top, aprons and four legs on gilt shoes. */
function buildStandTable(palette: Palette): Mesh[] {
  const { depth, height, top, leg, foot, inset, apron, shoeHeight } = STAND_TABLE;
  const width = STAND.half * 2;
  const under = height - top;
  const [legX, legZ] = [width / 2 - inset, depth / 2 - inset];

  const parts = [
    contactShadow(1.3, 1.1, 0.5),
    plank(width, top, depth, 0, height - top / 2, 0, palette, "x", 0.01, 2),
  ];
  for (const side of [-1, 1]) {
    parts.push(
      plank(legX * 2 - leg, apron, 0.018, 0, under - apron / 2, side * legZ, palette, "x", 0),
      plank(0.018, apron, legZ * 2 - leg, side * legX, under - apron / 2, 0, palette, "z", 0)
    );
  }
  for (const x of [-legX, legX]) {
    for (const z of [-legZ, legZ]) {
      parts.push(...legOnShoe(palette, x, z, leg, foot, under - shoeHeight, shoeHeight));
    }
  }
  return parts;
}

function buildCatalogueStack(palette: Palette): Mesh[] {
  const { width, height, thick } = CATALOGUE;
  return STACK.map(([x, z, turn], copy) => {
    const y = STAND_TABLE.height + thick * (copy + 0.5);
    const lying = board(width, thick, height, -0.15 + x, y, 0.02 + z, palette.paper, 0.002);
    lying.rotation.y = turn;
    return lying;
  });
}

/** One catalogue propped up on a brass rest. */
function buildProppedCatalogue(palette: Palette): Group {
  const { width, height, thick } = CATALOGUE;
  const rest = new Group();
  rest.position.set(0.15, STAND_TABLE.height, -0.07);
  const propped = new Group();
  propped.position.set(0, 0.012, 0.03);
  propped.rotation.x = -CATALOGUE.lean;
  const cover = board(width, height, thick, 0, height / 2, 0, palette.paper, 0.002);
  cover.name = "cover";
  propped.add(
    cover,
    boxMesh(0.13, height * 0.8, 0.005, 0, height * 0.42, -thick / 2 - 0.0025, palette.brass)
  );
  rest.add(
    boxMesh(width + 0.03, 0.008, 0.13, 0, 0.004, -0.01, palette.brass),
    boxMesh(width + 0.03, 0.022, 0.008, 0, 0.015, 0.045, palette.gold),
    propped
  );
  return rest;
}

/**
 * The table by the exit with a stack of catalogues and one copy propped up on a brass rest. The
 * propped copy is named "cover" so that its lettering can be added once the fonts are loaded.
 */
export function buildCatalogueStand(palette: Palette): Group {
  const group = new Group();
  group.position.set(STAND.x, 0, STAND.z);
  // Front faces +x, towards the camera looking back from the end of the room
  group.rotation.y = Math.PI / 2;
  group.add(
    ...buildStandTable(palette),
    ...buildCatalogueStack(palette),
    buildProppedCatalogue(palette)
  );
  return group;
}

/** Letterbox flap: hinge height above the slot, length, and opening angle in radians. */
const LETTERBOX_FLAP = { rise: 0.066, length: 0.08, open: 0.45 } as const;
/** Access door below the slot: center height, size, frame bar width, and projection. */
const LETTERBOX_DOOR = { y: -0.215, width: 0.46, height: 0.3, bar: 0.03, proud: 0.012 } as const;

/** The flap over the slot, held open so that the envelope can pass underneath. */
function buildLetterboxFlap(palette: Palette, face: number): Group {
  const flap = new Group();
  flap.position.set(0, LETTERBOX.slotRise + LETTERBOX_FLAP.rise, face + 0.014);
  flap.rotation.x = LETTERBOX_FLAP.open;
  const barrel = new Mesh(new CylinderGeometry(0.008, 0.008, 0.47, 8), palette.gold);
  barrel.rotation.z = Math.PI / 2;
  const { length } = LETTERBOX_FLAP;
  flap.add(barrel, board(0.45, 0.006, length, 0, 0, length / 2, palette.gold, 0.003));
  return flap;
}

/** The framed access door with its lock and hinges. */
function buildLetterboxDoor(palette: Palette, face: number): Mesh[] {
  const door = LETTERBOX_DOOR;
  const railY = door.height / 2 - door.bar / 2;
  const stileX = door.width / 2 - door.bar / 2;
  const proud = face + door.proud / 2;
  const escutcheon = new Mesh(new CylinderGeometry(0.024, 0.026, 0.006, 16), palette.gold);
  const keyhole = new Mesh(new CylinderGeometry(0.0065, 0.0065, 0.002, 12), palette.dark);
  for (const round of [escutcheon, keyhole]) round.rotation.x = Math.PI / 2;
  escutcheon.position.set(0.13, door.y, face + 0.003);
  keyhole.position.set(0.13, door.y + 0.004, face + 0.0065);

  const innerWidth = door.width - door.bar * 2 + 0.004;
  const innerHeight = door.height - door.bar * 2 + 0.004;
  const stileHeight = door.height - door.bar * 2;
  const parts = [
    boxMesh(door.width + 0.012, door.height + 0.012, 0.002, 0, door.y, face + 0.001, palette.dark),
    boxMesh(innerWidth, innerHeight, 0.003, 0, door.y, face + 0.0015, palette.brass),
    board(door.width, door.bar, door.proud, 0, door.y + railY, proud, palette.gold, 0.004),
    board(door.width, door.bar, door.proud, 0, door.y - railY, proud, palette.gold, 0.004),
    board(door.bar, stileHeight, door.proud, -stileX, door.y, proud, palette.gold, 0.004),
    board(door.bar, stileHeight, door.proud, stileX, door.y, proud, palette.gold, 0.004),
    escutcheon,
    keyhole,
    boxMesh(0.004, 0.014, 0.002, 0.13, door.y - 0.006, face + 0.0065, palette.dark),
  ];

  for (const y of [door.y + 0.085, door.y - 0.085]) {
    const hinge = new Mesh(new CylinderGeometry(0.007, 0.007, 0.05, 8), palette.gold);
    hinge.position.set(-door.width / 2 - 0.004, y, face + door.proud);
    parts.push(hinge);
  }
  return parts;
}

/** A brass letterbox on the wall above the writing desk; its lettering is added later. */
export function buildLetterbox(palette: Palette): Group {
  const { width, height, depth, slotRise } = LETTERBOX;
  const face = depth / 2;
  const group = new Group();
  group.position.set(LETTERBOX.x, LETTERBOX.y, HANG_Z + face);

  const eaves = width / 2 + 0.045;
  const roofOutline: [number, number][] = [
    [-eaves, 0],
    [eaves, 0],
    [0, 0.095],
  ];
  const roof = new Mesh(prism(roofOutline, depth + 0.06), palette.gold);
  roof.position.set(0, height / 2 + 0.028, 0.03);

  group.add(
    boxMesh(width + 0.05, height + 0.05, 0.012, 0, 0, -face + 0.006, palette.gold),
    board(width, height, depth, 0, 0, 0, palette.brass, 0.014, 2),
    board(width + 0.07, 0.03, depth + 0.05, 0, height / 2 + 0.014, 0.025, palette.gold, 0.008),
    roof,
    board(width + 0.04, 0.026, depth + 0.03, 0, -height / 2 - 0.012, 0.015, palette.gold, 0.008),
    board(0.5, 0.12, 0.01, 0, slotRise + 0.018, face + 0.004, palette.gold, 0.004),
    boxMesh(0.42, 0.03, 0.004, 0, slotRise, face + 0.0085, palette.dark),
    buildLetterboxFlap(palette, face),
    ...buildLetterboxDoor(palette, face)
  );
  return group;
}
