import { luminance, Vertex, vertices } from "./corners";
import { buildCasing, buildDoorReveal, CASING_TOP, doorOpening, ROOM_WALLS, STONE } from "./fabric";
import { DOOR, DOOR_CASING, HALF_DEPTH, WALL_THICKNESS } from "./layout";
import { Stonework, Tone, WallFace } from "./stonework";

/** Jamb positions of a door on a wall that starts at the origin and faces +Z. */
const [LEFT, RIGHT] = [HALF_DEPTH - DOOR.width / 2, HALF_DEPTH + DOOR.width / 2];

function casingVertices(
  proud: number = DOOR_CASING.proud,
  stone: Tone = STONE.trim
): { stone: Vertex[]; gold: Vertex[] } {
  const [masonry, gilt] = [new Stonework(), new Stonework()];
  buildCasing(
    new WallFace(masonry, 0, 0, [0, 1]),
    new WallFace(gilt, 0, 0, [0, 1]),
    doorOpening(proud, stone)
  );
  return { stone: vertices(masonry.geometry()), gold: vertices(gilt.geometry()) };
}

/** Front faces of the architrave bands above the door head. */
function overHead(stone: Vertex[]): Vertex[] {
  return stone.filter(
    ({ at, normal }) =>
      normal.z === 1 && at.y > DOOR.height - 1e-6 && at.y < DOOR.height + DOOR_CASING.width + 1e-6
  );
}

describe("STONE and ROOM_WALLS", () => {
  it("makes casing stone and glass lighter than the walls, and the bars near black", () => {
    expect(luminance(STONE.trim)).toBeGreaterThan(luminance(STONE.wall));
    expect(luminance(STONE.trim)).toBeLessThan(luminance(STONE.wall) * 2.5);
    expect(luminance(STONE.glass)).toBeGreaterThan(luminance(STONE.wall));
    expect(luminance(STONE.bar)).toBeLessThan(0.01);
  });

  it("has four near-neutral room wall tones close to the base wall tone", () => {
    expect(ROOM_WALLS.length).toBe(4);
    for (const wall of ROOM_WALLS) {
      expect(Math.abs(luminance(wall) - luminance(STONE.wall))).toBeLessThan(0.02);
      expect(Math.max(...wall) - Math.min(...wall)).toBeLessThan(0.03);
    }
  });
});

describe("buildCasing", () => {
  it("frames the opening on three sides and leaves it clear", () => {
    const inOpening = casingVertices().stone.filter(
      ({ at }) => at.x > LEFT + 1e-6 && at.x < RIGHT - 1e-6 && at.y < DOOR.height - 1e-6
    );

    expect(inOpening).toEqual([]);
  });

  it("spans from the floor to CASING_TOP", () => {
    const ys = casingVertices().stone.map(({ at }) => at.y);

    expect(Math.min(...ys)).toBe(0);
    expect(Math.max(...ys)).toBeCloseTo(CASING_TOP, 5);
    expect(CASING_TOP).toBeGreaterThan(DOOR.height + DOOR_CASING.width);
  });

  it("projects by the given amount, the shelf 0.1 further, and never behind the wall", () => {
    for (const proud of [DOOR_CASING.proud, 0.2]) {
      const { stone } = casingVertices(proud);

      expect(Math.max(...overHead(stone).map(({ at }) => at.z))).toBeCloseTo(proud, 5);
      expect(Math.max(...stone.map(({ at }) => at.z))).toBeCloseTo(proud + 0.1, 5);
      expect(Math.min(...stone.map(({ at }) => at.z))).toBe(0);
      for (const { normal } of stone) expect(normal.z).toBeGreaterThanOrEqual(0);
    }
  });

  it("uses the layout's architrave width on slightly wider plinth blocks", () => {
    const { stone } = casingVertices();
    const bands = overHead(stone);
    const plinths = stone.filter(({ at }) => at.y < 0.2);

    expect(Math.min(...bands.map(({ at }) => at.x))).toBeCloseTo(LEFT - DOOR_CASING.width, 5);
    expect(Math.max(...bands.map(({ at }) => at.x))).toBeCloseTo(RIGHT + DOOR_CASING.width, 5);
    expect(Math.min(...plinths.map(({ at }) => at.x))).toBeLessThan(LEFT - DOOR_CASING.width);
    expect(Math.max(...plinths.map(({ at }) => at.z))).toBeGreaterThan(DOOR_CASING.proud);
  });

  it("uses the given stone tone", () => {
    const grey: Tone = [0.2, 0.2, 0.2];

    for (const { tone } of casingVertices(DOOR_CASING.proud, grey).stone) {
      expect(tone[0]).toBeGreaterThan(0.17);
      expect(tone[0]).toBeLessThanOrEqual(0.2 + 1e-6);
    }
  });

  it("adds a thin gilt fillet just outside the opening, in front of the inner band", () => {
    const { gold, stone } = casingVertices();
    // Front of the inner band, excluding the frieze, which is set back further
    const inner = Math.min(
      ...overHead(stone)
        .filter(({ at }) => at.y < DOOR.height + DOOR_CASING.width - 0.01)
        .map(({ at }) => at.z)
    );

    const outer = (corner: Vertex) => Math.max(LEFT - corner.at.x, corner.at.x - RIGHT);
    const uprights = gold.filter(({ at }) => at.y < DOOR.height);
    const over = gold.filter(({ at }) => at.y > DOOR.height + 0.02);

    expect(gold.length).toBeGreaterThan(0);
    // The head fillet reaches the outer edges of the side fillets
    expect(Math.max(...over.map(outer))).toBeCloseTo(Math.max(...uprights.map(outer)), 5);
    for (const { at } of gold) {
      const beside = Math.max(LEFT - at.x, at.x - RIGHT, at.y - DOOR.height);
      expect(beside).toBeGreaterThan(0);
      expect(beside).toBeLessThan(0.04);
      expect(at.z).toBeGreaterThanOrEqual(inner);
      expect(at.z - inner).toBeLessThan(0.01);
    }
  });
});

describe("buildDoorReveal", () => {
  const x = 20;
  let lining: Vertex[];

  beforeEach(() => {
    const masonry = new Stonework();
    buildDoorReveal(masonry, x);
    lining = vertices(masonry.geometry());
  });

  it("lines the doorway across the wall thickness, between the jambs and up to the head", () => {
    expect(lining.length).toBe(18);
    expect(Math.min(...lining.map(({ at }) => at.x))).toBeCloseTo(x - WALL_THICKNESS / 2, 5);
    expect(Math.max(...lining.map(({ at }) => at.x))).toBeCloseTo(x + WALL_THICKNESS / 2, 5);
    expect(Math.max(...lining.map(({ at }) => Math.abs(at.z)))).toBeCloseTo(DOOR.width / 2, 5);
    expect(Math.max(...lining.map(({ at }) => at.y))).toBeCloseTo(DOOR.height, 5);
  });

  it("points every face into the doorway", () => {
    for (const { at, normal } of lining) {
      if (normal.y !== 0) expect([normal.y, at.y]).toEqual([-1, 3.3]);
      else expect(normal.z).toBe(-Math.sign(at.z));
    }
  });

  it("is lighter on the +x side than on the -x side", () => {
    const west = lining.filter(({ at }) => at.x < x);
    const east = lining.filter(({ at }) => at.x > x);

    expect(Math.max(...west.map(({ tone }) => luminance(tone)))).toBeLessThan(
      Math.min(...east.map(({ tone }) => luminance(tone)))
    );
  });
});
