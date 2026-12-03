import {
  BufferGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Mesh,
  ShaderMaterial,
  UniformsLib,
  UniformsUtils,
} from "three";
import {
  BENCH,
  DOOR,
  DOOR_CASING,
  DOOR_XS,
  END_WALL_X,
  HALF_DEPTH,
  HALL_DOOR_HALF_ANGLE,
  HALL_FACES,
  hallWallAngle,
  LECTERN,
  PEDESTAL_RADIUS,
  ROTUNDA,
  WALL_HEIGHT,
  WALL_THICKNESS,
} from "./layout";
import { Point } from "./stonework";

const VERTEX = /* glsl */ `
  #include <fog_pars_vertex>
  attribute vec2 shade;
  varying vec2 vShade;
  void main() {
    vShade = shade;
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }
`;

// Alpha-blended black. It fades out with the fog so that distant shade does not darken the fog,
// and the falloff is computed per pixel instead of sampled from a gradient texture.
const FRAGMENT = /* glsl */ `
  #include <fog_pars_fragment>
  varying vec2 vShade;
  void main() {
    float near = 1.0 - clamp(vShade.y, 0.0, 1.0);
    float dark = vShade.x * near * near;
    #ifdef USE_FOG
      dark *= 1.0 - smoothstep(fogNear, fogFar, vFogDepth);
    #endif
    gl_FragColor = vec4(0.0, 0.0, 0.0, dark);
  }
`;

/** Heights of floor shade, below the hall's gilt inlay and the furniture's contact shadows. */
const SHADE_HEIGHT = { corners: 0.002, contact: 0.003 } as const;
/** Distance of wall shade in front of the wall surface. */
const WALL_OFFSET = 0.004;

/** A soft floor shadow around an object: full strength at its `foot`, zero `spread` beyond. */
export interface GroundShadow {
  x: number;
  z: number;
  /** Half width and half depth of the footprint, or `radius` for a round one. */
  foot: { halfWidth: number; halfDepth: number } | { radius: number };
  /** Distance past the footprint over which the shadow fades out. */
  spread: number;
  strength: number;
}

/**
 * Contact shadows of the statue's pedestal, the lectern and the bench. The furniture adds its own
 * wider, fainter shadows; the lectern entry darkens only the area right under its foot.
 */
export function groundShadows(): GroundShadow[] {
  return [
    { x: ROTUNDA.x, z: 0, foot: { radius: PEDESTAL_RADIUS + 0.2 }, spread: 1.35, strength: 0.62 },
    { x: LECTERN.x, z: LECTERN.z, foot: { radius: 0.27 }, spread: 0.3, strength: 0.5 },
    {
      x: BENCH.x,
      z: BENCH.z,
      foot: { halfWidth: 1.2, halfDepth: 0.3 },
      spread: 0.4,
      strength: 0.5,
    },
  ];
}

/**
 * Shade where walls meet the floor (`floor`: on the floor, `foot`: up the wall) and the ceiling
 * (`head`): how far it reaches from the corner, and its strength in the corner.
 */
export const CORNER_SHADE = {
  floor: { reach: 1.15, strength: 0.42 },
  foot: { reach: 0.95, strength: 0.34 },
  head: { reach: 1.3, strength: 0.5 },
} as const;

/**
 * Collects flat shade patches. Each vertex stores the patch strength and whether it lies on the
 * dark edge (0) or the faded edge (1).
 */
class Shade {
  private readonly positions: number[] = [];
  private readonly shades: number[] = [];

  /** A quad fading from its dark edge `a`-`b` to zero at `d`-`c`. */
  quad(a: Point, b: Point, c: Point, d: Point, strengthA: number, strengthB = strengthA): void {
    this.addVertex(a, strengthA, 0);
    this.addVertex(b, strengthB, 0);
    this.addVertex(c, strengthB, 1);
    this.addVertex(a, strengthA, 0);
    this.addVertex(c, strengthB, 1);
    this.addVertex(d, strengthA, 1);
  }

  /** A triangle of uniform strength, for the area under a footprint. */
  fill(a: Point, b: Point, c: Point, strength: number): void {
    for (const point of [a, b, c]) this.addVertex(point, strength, 0);
  }

  geometry(): BufferGeometry {
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new Float32BufferAttribute(this.positions, 3));
    geometry.setAttribute("shade", new Float32BufferAttribute(this.shades, 2));
    return geometry;
  }

  private addVertex(point: Point, strength: number, out: number): void {
    this.positions.push(...point);
    this.shades.push(strength, out);
  }
}

const CIRCLE_SEGMENTS = 48;

function addGroundShadow(shade: Shade, shadow: GroundShadow): void {
  const { x, z, foot, spread, strength } = shadow;
  const floorPoint = (dx: number, dz: number): Point => [x + dx, SHADE_HEIGHT.contact, z + dz];

  if ("radius" in foot) {
    const circlePoint = (angle: number, radius: number) =>
      floorPoint(Math.cos(angle) * radius, Math.sin(angle) * radius);
    for (let step = 0; step < CIRCLE_SEGMENTS; step++) {
      const [from, to] = [step, step + 1].map((each) => (each / CIRCLE_SEGMENTS) * Math.PI * 2);
      shade.quad(
        circlePoint(from, foot.radius),
        circlePoint(to, foot.radius),
        circlePoint(to, foot.radius + spread),
        circlePoint(from, foot.radius + spread),
        strength
      );
    }
    return;
  }

  const { halfWidth: w, halfDepth: d } = foot;
  shade.fill(floorPoint(w, d), floorPoint(-w, -d), floorPoint(-w, d), strength);
  shade.fill(floorPoint(w, d), floorPoint(w, -d), floorPoint(-w, -d), strength);
  for (const side of [-1, 1]) {
    shade.quad(
      floorPoint(-w, side * d),
      floorPoint(w, side * d),
      floorPoint(w, side * (d + spread)),
      floorPoint(-w, side * (d + spread)),
      strength
    );
    shade.quad(
      floorPoint(side * w, -d),
      floorPoint(side * w, d),
      floorPoint(side * (w + spread), d),
      floorPoint(side * (w + spread), -d),
      strength
    );
  }
  // Rounded corners: a quarter-circle fan around each corner of the footprint
  const steps = CIRCLE_SEGMENTS / 4;
  for (const [sx, sz] of [
    [1, 1],
    [-1, 1],
    [-1, -1],
    [1, -1],
  ]) {
    const rim = (step: number) => {
      const angle = (step / steps) * (Math.PI / 2);
      return floorPoint(sx * (w + Math.cos(angle) * spread), sz * (d + Math.sin(angle) * spread));
    };
    for (let step = 0; step < steps; step++) {
      const corner = floorPoint(sx * w, sz * d);
      shade.quad(corner, corner, rim(step + 1), rim(step), strength);
    }
  }
}

/** Ring of shade where the round hall meets the floor, left open at the door to Room I. */
function addHallCornerShade(shade: Shade): void {
  const { x, radius } = ROTUNDA;
  const door = HALL_DOOR_HALF_ANGLE;
  const sweep = Math.PI * 2 - door * 2;
  // 0 at the door jamb, rising to 1 one door width further round
  const doorFade = (face: number) =>
    Math.min(((Math.min(face, HALL_FACES - face) / HALL_FACES) * sweep) / (door * 2), 1);
  // Follows the wall's facets: a smoother circle would dip behind the flat faces and show stripes
  const at = (face: number, r: number, y: number): Point => [
    x + Math.sin(hallWallAngle(face)) * r,
    y,
    Math.cos(hallWallAngle(face)) * r,
  ];
  const { floor, foot } = CORNER_SHADE;
  const wall = radius - WALL_OFFSET;
  const floorY = SHADE_HEIGHT.corners;

  for (let face = 0; face < HALL_FACES; face++) {
    const next = face + 1;
    shade.quad(
      at(face, radius, floorY),
      at(next, radius, floorY),
      at(next, radius - floor.reach, floorY),
      at(face, radius - floor.reach, floorY),
      floor.strength * doorFade(face),
      floor.strength * doorFade(next)
    );
    shade.quad(
      at(face, wall, 0),
      at(next, wall, 0),
      at(next, wall, foot.reach),
      at(face, wall, foot.reach),
      foot.strength * doorFade(face),
      foot.strength * doorFade(next)
    );
  }
}

/** Room walls get floor and ceiling shade only; the wainscot occupies the foot of the wall. */
type RoomCorner = "floor" | "head";

/**
 * Shade along one corner of a straight wall that runs along `along` at `wallAt`, facing `faces`
 * (+1 or -1), from `from` to `to`. `fromShare` and `toShare` scale it down at an end near a door.
 */
function addWallCornerShade(
  shade: Shade,
  corner: RoomCorner,
  along: "x" | "z",
  wallAt: number,
  faces: number,
  [from, to]: readonly [number, number],
  [fromShare, toShare]: readonly [number, number] = [1, 1]
): void {
  const { reach, strength } = CORNER_SHADE[corner];
  const point = (run: number, y: number, off: number): Point =>
    along === "x" ? [run, y, wallAt + faces * off] : [wallAt + faces * off, y, run];
  const onFloor = corner === "floor";
  const darkEdge = (run: number) =>
    onFloor ? point(run, SHADE_HEIGHT.corners, 0) : point(run, WALL_HEIGHT, WALL_OFFSET);
  const fadedEdge = (run: number) =>
    onFloor
      ? point(run, SHADE_HEIGHT.corners, reach)
      : point(run, WALL_HEIGHT - reach, WALL_OFFSET);

  shade.quad(
    darkEdge(from),
    darkEdge(to),
    fadedEdge(to),
    fadedEdge(from),
    strength * fromShare,
    strength * toShare
  );
}

/**
 * Half width of a door opening including its casing (`jamb`), and the distance from the door's
 * axis at which floor shade is back to full strength (`full`).
 */
const DOOR_FADE = {
  jamb: DOOR.width / 2 + DOOR_CASING.width,
  full: DOOR.width / 2 + 1.1,
} as const;

function addRoomCornerShade(shade: Shade): void {
  const first = DOOR_XS[0] + WALL_THICKNESS / 2;
  const last = END_WALL_X - WALL_THICKNESS / 2;
  const across = [-HALF_DEPTH, HALF_DEPTH] as const;

  for (const side of [-1, 1]) {
    for (const corner of ["floor", "head"] as const) {
      addWallCornerShade(shade, corner, "x", side * HALF_DEPTH, -side, [first, last]);
    }
  }
  for (const corner of ["floor", "head"] as const) {
    addWallCornerShade(shade, corner, "z", last, -1, across);
  }

  const { jamb, full } = DOOR_FADE;
  DOOR_XS.forEach((x, index) => {
    for (const faces of [-1, 1]) {
      // The hall side of the first door is covered by the hall's ring of shade
      if (index === 0 && faces < 0) continue;
      const face = x + (faces * WALL_THICKNESS) / 2;
      addWallCornerShade(shade, "head", "z", face, faces, across);
      for (const side of [-1, 1]) {
        addWallCornerShade(shade, "floor", "z", face, faces, [side * full, side * HALF_DEPTH]);
        addWallCornerShade(shade, "floor", "z", face, faces, [side * jamb, side * full], [0, 1]);
      }
    }
  });
}

/** All painted shade in the building as one mesh: wall corners and contact shadows. */
export function buildShading(): Mesh<BufferGeometry, ShaderMaterial> {
  const shade = new Shade();
  addHallCornerShade(shade);
  addRoomCornerShade(shade);
  for (const shadow of groundShadows()) addGroundShadow(shade, shadow);

  const material = new ShaderMaterial({
    uniforms: UniformsUtils.clone(UniformsLib.fog),
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    fog: true,
  });
  const mesh = new Mesh(shade.geometry(), material);
  // Drawn before the painted light and lettering, which belong on top of the shade
  mesh.renderOrder = -1;
  mesh.name = "shading";
  return mesh;
}
