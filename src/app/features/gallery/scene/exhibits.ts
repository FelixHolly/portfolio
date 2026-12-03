import {
  BackSide,
  CatmullRomCurve3,
  Color,
  CylinderGeometry,
  Group,
  Material,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  PlaneGeometry,
  Texture,
  TubeGeometry,
  Vector3,
} from "three";
import { boxMesh, Palette } from "./building";
import { glowMaterial } from "./atmosphere";
import { FrameSlot, HANG_Z } from "./layout";

/** Colour of a picture surface before its texture has loaded. */
export const EMPTY_PICTURE_COLOR = 0x1b1b1f;

/** Mat width, moulding width and moulding depth, in metres. */
interface FrameProfile {
  mat: number;
  bar: number;
  depth: number;
}

const FRAME_PROFILES = {
  plain: { mat: 0.07, bar: 0.035, depth: 0.07 },
  gilded: { mat: 0.09, bar: 0.06, depth: 0.07 },
  largeGilded: { mat: 0.12, bar: 0.09, depth: 0.07 },
} as const satisfies Record<string, FrameProfile>;

/** Gilded pictures wider than this get the heavier profile. */
const LARGE_PICTURE_WIDTH = 2;

function frameProfile(slot: FrameSlot): FrameProfile {
  if (!slot.gilded) return FRAME_PROFILES.plain;
  return slot.width > LARGE_PICTURE_WIDTH ? FRAME_PROFILES.largeGilded : FRAME_PROFILES.gilded;
}

/** Four moulding bars around a `width` by `height` opening: top, bottom, left, right. */
function frameBars(
  width: number,
  height: number,
  bar: number,
  depth: number,
  material: Material
): Mesh[] {
  const outerWidth = width + bar * 2;
  const barX = width / 2 + bar / 2;
  const barY = height / 2 + bar / 2;
  return [
    boxMesh(outerWidth, bar, depth, 0, barY, 0, material),
    boxMesh(outerWidth, bar, depth, 0, -barY, 0, material),
    boxMesh(bar, height, depth, -barX, 0, 0, material),
    boxMesh(bar, height, depth, barX, 0, 0, material),
  ];
}

export interface FramedPicture<Surface extends Material = MeshBasicMaterial> {
  group: Group;
  /** The picture mesh; its texture is set once it has loaded. */
  picture: Mesh<PlaneGeometry, Surface>;
  slot: FrameSlot;
}

export function framedPicture(
  slot: FrameSlot,
  palette: Palette,
  plainFrame: MeshLambertMaterial
): FramedPicture;
export function framedPicture<Surface extends Material>(
  slot: FrameSlot,
  palette: Palette,
  plainFrame: MeshLambertMaterial,
  surface: Surface
): FramedPicture<Surface>;
export function framedPicture(
  slot: FrameSlot,
  palette: Palette,
  plainFrame: MeshLambertMaterial,
  surface: Material = new MeshBasicMaterial({ color: EMPTY_PICTURE_COLOR, toneMapped: false })
): FramedPicture<Material> {
  const { mat, bar, depth } = frameProfile(slot);
  const material = slot.gilded ? palette.gold : plainFrame;
  const innerWidth = slot.width + mat * 2;
  const innerHeight = slot.height + mat * 2;

  const group = new Group();
  group.position.set(slot.x, slot.y, HANG_Z + depth / 2 + 0.005);
  group.add(...frameBars(innerWidth, innerHeight, bar, depth, material));

  const board = new Mesh(new PlaneGeometry(innerWidth, innerHeight), palette.bone);
  board.position.z = -depth / 2 + 0.01;

  const picture = new Mesh(new PlaneGeometry(slot.width, slot.height), surface);
  picture.position.z = -depth / 2 + 0.018;

  group.add(board, picture);
  return { group, picture, slot };
}

/** Sets a loaded texture on a picture, tinted slightly below white so it does not glow. */
export function hang(picture: FramedPicture["picture"], map: Texture): void {
  picture.material.map = map;
  picture.material.color.set(0xdedede);
  picture.material.needsUpdate = true;
}

/** Picture light dimensions, in metres unless noted. */
const PICTURE_LIGHT = {
  /** Height of the hood above the frame. */
  rise: 0.1,
  /** Distance of the hood out from the frame. */
  reach: 0.12,
  hoodRadius: 0.03,
  /** Forward tilt of the hood, in radians. */
  tilt: 0.1,
  /** Hood length as a share of the frame width, capped at `maxLength`. */
  widthShare: 0.44,
  maxLength: 1.25,
} as const;

/** Light painted on the mat below the hood. */
const WASH = {
  strength: 0.42,
  /** Glow width as a multiple of the mat width. */
  across: 1.7,
  /** How far down the mat the glow reaches, as a share of its height. */
  down: 0.6,
} as const;

/**
 * Brass picture light to add to a frame's group. Its light on the mat is an additive glow placed
 * behind the picture, so only the mat shows it.
 */
export function pictureLight(slot: FrameSlot, palette: Palette): Group {
  const { mat, bar, depth } = frameProfile(slot);
  const { rise, reach, hoodRadius, tilt } = PICTURE_LIGHT;
  const innerWidth = slot.width + mat * 2;
  const innerHeight = slot.height + mat * 2;
  const top = innerHeight / 2 + bar;
  const length = Math.min(
    (innerWidth + bar * 2) * PICTURE_LIGHT.widthShare,
    PICTURE_LIGHT.maxLength
  );
  const fitting = new Group();
  fitting.name = "lamp";

  const hoodGeometry = new CylinderGeometry(
    hoodRadius,
    hoodRadius,
    length,
    12,
    1,
    false,
    0,
    Math.PI
  );
  const hood = new Group();
  hood.position.set(0, top + rise, depth / 2 + reach);
  hood.rotation.x = tilt;
  const shell = new Mesh(hoodGeometry, palette.gold);
  const lining = new Mesh(
    hoodGeometry,
    new MeshBasicMaterial({ color: 0xffe3ab, side: BackSide, toneMapped: false })
  );
  const tube = new Mesh(
    new CylinderGeometry(0.008, 0.008, length - 0.05, 8),
    new MeshBasicMaterial({ color: 0xfff6dd, toneMapped: false })
  );
  // The half cylinder is open towards -X; a quarter turn about Z lays it along X, open side down
  for (const part of [shell, lining, tube]) part.rotation.z = Math.PI / 2;
  tube.position.y = 0.008;
  hood.add(shell, lining, tube);

  const armXs = length > 0.8 ? [-length * 0.28, length * 0.28] : [0];
  for (const x of armXs) {
    const armCurve = new CatmullRomCurve3([
      new Vector3(x, top - 0.02, -depth / 2 + 0.012),
      new Vector3(x, top + rise * 0.7, -depth / 2 + 0.02),
      new Vector3(x, top + rise + 0.035, depth / 2 + reach * 0.4),
      new Vector3(x, top + rise + 0.02, depth / 2 + reach - 0.004),
    ]);
    fitting.add(
      new Mesh(new TubeGeometry(armCurve, 10, 0.006, 6), palette.gold),
      boxMesh(0.05, 0.014, 0.03, x, top + 0.007, -depth / 2 + 0.015, palette.gold)
    );
  }

  const wash = new Mesh(
    new PlaneGeometry(innerWidth, innerHeight),
    glowMaterial("pool", WASH.strength)
  );
  const uv = wash.geometry.getAttribute("uv");
  // The glow fades from its UV centre; these UVs move that centre to the top edge of the mat
  for (let index = 0; index < uv.count; index++) {
    uv.setXY(
      index,
      0.5 + (uv.getX(index) - 0.5) / WASH.across,
      0.5 - (1 - uv.getY(index)) / (WASH.down * 2)
    );
  }
  wash.position.z = -depth / 2 + 0.014;
  wash.name = "wash";

  fitting.add(hood, wash);
  return fitting;
}

/**
 * Unlit lettered board in a thin gold frame, so it reads the same inside and outside a pool of
 * light. `shade` scales its brightness, where 1 is full.
 */
export function letteredBoard(
  x: number,
  y: number,
  width: number,
  height: number,
  lettering: Texture,
  palette: Palette,
  shade = 1
): Group {
  const bar = 0.028;
  const group = new Group();
  group.position.set(x, y, HANG_Z + 0.02);

  const face = new Mesh(
    new PlaneGeometry(width, height),
    new MeshBasicMaterial({
      map: lettering,
      color: new Color().setScalar(shade),
      toneMapped: false,
    })
  );
  face.position.z = 0.012;
  group.add(face, ...frameBars(width, height, bar, 0.04, palette.gold));
  return group;
}

export function envelope(palette: Palette): Group {
  const group = new Group();
  const seal = new Mesh(new CylinderGeometry(0.016, 0.016, 0.004, 18), palette.gold);
  seal.position.y = 0.005;
  group.add(
    boxMesh(0.23, 0.006, 0.16, 0, 0, 0, palette.bone),
    boxMesh(0.23, 0.001, 0.002, 0, 0.0036, -0.02, palette.dark),
    seal
  );
  return group;
}
