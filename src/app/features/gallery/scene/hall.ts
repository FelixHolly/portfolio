import { buildCasing, doorOpening, Fabric, STONE } from "./fabric";
import {
  DOME,
  DOOR,
  DOOR_CASING,
  DOOR_XS,
  HALF_DEPTH,
  HALL_DOOR_HALF_ANGLE,
  HALL_FACES,
  hallWallAngle,
  ROTUNDA,
  WALL_THICKNESS,
} from "./layout";
import {
  blend,
  corniceTone,
  ProfilePoint,
  ringSweep,
  Round,
  scaled,
  Stonework,
  Tone,
  tone,
  WallFace,
} from "./stonework";

const HALL: Round = { x: ROTUNDA.x, radius: ROTUNDA.radius };
/** Projection of the flat portal casing from the curved wall; enough to clear it at both jambs. */
const PORTAL_PROUD = 0.2;
/** Number of facets in the wall section above the door. */
const OVER_DOOR_FACETS = 4;
const SKIRTING: readonly ProfilePoint[] = [
  [0.05, 0],
  [0.05, 0.2],
  [0, 0.26],
];
/** Ring cornice: start below the dome springing, height of its lip above it, and projection. */
const RING_CORNICE = { drop: 0.72, lip: 0.1, reach: 0.56 } as const;
/** Dome tessellation. It is dark and seen from far below, so a coarse mesh is enough. */
const DOME_FACES = { round: 40, rings: 8 } as const;
/** Cylinder above the oculus: height, tones at its foot and head, and the sky tone that caps it. */
const NECK = {
  height: 0.9,
  foot: tone(0x30343b),
  head: tone(0x5b626c),
  sky: tone(0x717a88),
} as const;
const DOME_FOOT = DOME.springing + RING_CORNICE.lip;

/** Dome tone stops from its foot (0) to the oculus rim (1): dark, slightly lighter at both ends. */
const DOME_TONES: readonly (readonly [at: number, tone: Tone])[] = [
  [0, tone(0x1f1d1a)],
  [0.1, tone(0x1c1a19)],
  [0.25, tone(0x191818)],
  [0.5, tone(0x161618)],
  [0.8, tone(0x151517)],
  [0.93, tone(0x1b1c20)],
  [1, tone(0x2e3138)],
];

function domeTone(share: number): Tone {
  // Rounding puts the rim slightly above 1, past the last stop
  const within = Math.min(Math.max(share, 0), 1);
  const next = Math.max(
    DOME_TONES.findIndex(([at]) => at >= within),
    1
  );
  const [from, low] = DOME_TONES[next - 1];
  const [to, high] = DOME_TONES[next];
  return blend(low, high, (within - from) / (to - from));
}

/** Wall tone at height `y`: darker towards the cornice, which sits behind the HTML title. */
function wallTone(y: number): Tone {
  return scaled(STONE.wall, 1 - 0.45 * (y / (DOME.springing - RING_CORNICE.drop)) ** 2);
}

/** Facet angles of the drum wall, and of the wall section above the door. */
function drumAngles(): { wall: number[]; door: number[] } {
  const wall = Array.from({ length: HALL_FACES + 1 }, (_, face) => hallWallAngle(face));
  const end = wall[HALL_FACES];
  const door = Array.from(
    { length: OVER_DOOR_FACETS + 1 },
    (_, step) => end + (step / OVER_DOOR_FACETS) * HALL_DOOR_HALF_ANGLE * 2
  );
  return { wall, door };
}

function buildDrum(masonry: Stonework): void {
  const { wall, door } = drumAngles();
  const head = DOME.springing - RING_CORNICE.drop;
  // Split into courses so the vertical gradient follows wallTone's curve, not one linear ramp
  const courses = [0, DOOR.height, head * 0.55, head * 0.8, head];

  for (let course = 0; course < courses.length - 1; course++) {
    const band: ProfilePoint[] = [
      [0, courses[course]],
      [0, courses[course + 1]],
    ];
    const tones = () => [wallTone(band[0][1]), wallTone(band[1][1])] as const;
    ringSweep(masonry, HALL, wall, band, tones);
    if (course > 0) ringSweep(masonry, HALL, door, band, tones);
  }

  // The skirting stops at the portal's plinth blocks so that its ends do not show in the doorway
  const beside =
    Math.asin((DOOR.width / 2 + DOOR_CASING.width) / ROTUNDA.radius) - HALL_DOOR_HALF_ANGLE;
  const skirted = [wall[0] + beside, ...wall.slice(1, -1), wall[HALL_FACES] - beside];
  ringSweep(masonry, HALL, skirted, SKIRTING, scaled(STONE.wall, 0.5));

  const outline: ProfilePoint[] = [
    [0, head],
    [0.07, head],
    [0.07, head + 0.14],
    [0.24, head + 0.34],
    [0.24, head + 0.46],
    [0.44, head + 0.62],
    [0.44, head + 0.7],
    [RING_CORNICE.reach, head + 0.7],
    [RING_CORNICE.reach, DOME_FOOT],
    [0, DOME_FOOT],
  ];
  // Based on the darkest wall tone so that the cornice stays dark behind the title
  ringSweep(masonry, HALL, [...wall, ...door.slice(1)], outline, corniceTone(wallTone(head), 2));
}

function buildDome(plaster: Stonework): void {
  const turns = Array.from(
    { length: DOME_FACES.round + 1 },
    (_, face) => (face / DOME_FACES.round) * Math.PI * 2
  );
  const crown = Math.acos(DOME.oculus / ROTUNDA.radius);
  const rise = (ROTUNDA.height - DOME_FOOT) / Math.sin(crown);
  const rings: ProfilePoint[] = Array.from({ length: DOME_FACES.rings + 1 }, (_, ring) => {
    const lean = (ring / DOME_FACES.rings) * crown;
    return [ROTUNDA.radius * (1 - Math.cos(lean)), DOME_FOOT + rise * Math.sin(lean)];
  });
  const share = ([, y]: ProfilePoint) => Math.asin(Math.min((y - DOME_FOOT) / rise, 1)) / crown;
  ringSweep(plaster, HALL, turns, rings, (low, high) => [
    domeTone(share(low)),
    domeTone(share(high)),
  ]);

  const [reach, top] = [DOME.oculus + 0.1, ROTUNDA.height + NECK.height];
  const oculus = { x: ROTUNDA.x, radius: DOME.oculus };
  const neck: ProfilePoint[] = [
    [0, ROTUNDA.height],
    [0, top],
  ];
  ringSweep(plaster, oculus, turns, neck, () => [NECK.foot, NECK.head]);
  plaster.soffit(
    [ROTUNDA.x - reach, top, -reach],
    [ROTUNDA.x + reach, top, -reach],
    [ROTUNDA.x + reach, top, reach],
    [ROTUNDA.x - reach, top, reach],
    NECK.sky
  );
}

export function buildHall({ masonry, plaster, gilt }: Fabric): void {
  buildDrum(masonry);
  buildDome(plaster);

  const face = DOOR_XS[0] - WALL_THICKNESS / 2;
  // Wall stone rather than trim stone: a lighter casing would stand out behind the statue
  const opening = doorOpening(PORTAL_PROUD, scaled(STONE.wall, 1.12));
  buildCasing(
    new WallFace(masonry, face, -HALF_DEPTH, [-1, 0]),
    new WallFace(gilt, face, -HALF_DEPTH, [-1, 0]),
    opening
  );
}
