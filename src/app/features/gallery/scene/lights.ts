import { HemisphereLight, MathUtils, Object3D, SpotLight } from "three";
import { FIRST_WORK_STOP } from "./film";
import {
  DESK,
  HANG_Z,
  LECTERN,
  PieceSlot,
  PORTRAIT,
  ROTUNDA,
  SKILL_PLAQUES,
  STAND,
} from "./layout";
import { exitStop, hallProgress } from "./vista";

/** Piece light settings: peak intensity, and beam angle in radians from afar and at its stop. */
interface Beam {
  maxIntensity: number;
  wideAngle: number;
  narrowAngle: number;
}

interface PieceLight extends Beam {
  light: SpotLight;
  /** Stops from which the piece is lit. */
  stops: number[];
  /** The stop in front of the piece, where the beam is narrowest. */
  focus: number;
}

type Point = [number, number, number];

const WARM = 0xffe7c2;
const COOL = 0x9fb2d0;
const AMBER = 0xffd9a0;

const COMMISSION_BEAM: Beam = { maxIntensity: 110, wideAngle: 0.66, narrowAngle: 0.56 };
const PLAIN_FRAME_BEAM: Beam = { maxIntensity: 75, wideAngle: 0.44, narrowAngle: 0.32 };
/** Statue light intensities at full level. */
const STATUE_INTENSITY = { key: 560, rim: 330 } as const;
/** Share of full intensity a light keeps while the camera is out of its reach. */
const MIN_LEVEL = { statue: 0.35, piece: 0.3 } as const;
/** Distance in stops over which a light brightens as the camera approaches. */
const LIGHT_REACH = { statue: 1.6, piece: 1.6 } as const;

function createSpot(from: Point, to: Point, angle: number, color = WARM): SpotLight {
  const light = new SpotLight(color, 0, 18, angle, 0.75, 2);
  light.position.set(...from);
  light.target.position.set(...to);
  return light;
}

/** Spotlight on the hanging wall, high in front of the point it lights. */
function createWallSpot(x: number, y: number, angle: number): SpotLight {
  return createSpot([x, 4.9, HANG_Z + 3.2], [x, y, HANG_Z], angle);
}

/** 1 at `stop`, falling linearly to 0 at `reach` stops away. */
function nearness(progress: number, stop: number, reach: number): number {
  return MathUtils.clamp(1 - Math.abs(progress - stop) / reach, 0, 1);
}

/**
 * Gallery lighting: a dim ambient fill, a key and a rim light on the statue, and one spotlight per
 * piece that brightens as the camera approaches.
 */
export class GalleryLights {
  readonly objects: Object3D[] = [];
  private readonly pieces: PieceLight[] = [];
  // Warm key from the front left as seen on arrival, cool rim from behind on the right
  private readonly lionKey = createSpot(
    [ROTUNDA.x - 4.4, 6.6, -3.6],
    [ROTUNDA.x, 2.5, 0],
    0.44,
    AMBER
  );
  private readonly lionRim = createSpot(
    [ROTUNDA.x + 1.6, 4.6, 4.8],
    [ROTUNDA.x, 2.6, 0],
    0.46,
    COOL
  );
  private readonly exit: number;

  constructor(slots: readonly PieceSlot[], hasStand = false) {
    this.exit = exitStop(slots.length);
    const overview = FIRST_WORK_STOP - 1;
    const visitorsBook = FIRST_WORK_STOP + slots.length;

    this.lionKey.penumbra = 1;
    this.lionKey.castShadow = true;
    this.lionKey.shadow.mapSize.set(1024, 1024);
    this.lionKey.shadow.bias = -0.0006;
    this.objects.push(new HemisphereLight(0xd8d6d2, 0x1a1a1e, 1.9));
    this.addLight(this.lionKey);
    this.addLight(this.lionRim);

    this.addPiece(createWallSpot(PORTRAIT.x, PORTRAIT.y, 0.5), {
      stops: [1],
      focus: 1,
      maxIntensity: 95,
      wideAngle: 0.5,
      narrowAngle: 0.4,
    });
    this.addPiece(createWallSpot(SKILL_PLAQUES.x, SKILL_PLAQUES.y, 0.62), {
      stops: [2],
      focus: 2,
      maxIntensity: 110,
      wideAngle: 0.66,
      narrowAngle: 0.56,
    });

    slots.forEach((slot, index) => {
      const stop = FIRST_WORK_STOP + index;
      const isCommission = slot.frames.length > 1 || slot.frames[0].gilded;
      this.addPiece(createWallSpot(slot.centre.x, slot.centre.y, 0.62), {
        stops: [overview, stop],
        focus: stop,
        ...(isCommission ? COMMISSION_BEAM : PLAIN_FRAME_BEAM),
      });
    });

    this.addPiece(
      createSpot([LECTERN.x - 0.3, 4.7, LECTERN.z + 1.8], [LECTERN.x, 1, LECTERN.z], 0.6),
      {
        stops: [visitorsBook],
        focus: visitorsBook,
        maxIntensity: 110,
        wideAngle: 0.62,
        narrowAngle: 0.5,
      }
    );
    this.addPiece(createSpot([DESK.x - 0.2, 4.7, DESK.z + 1.6], [DESK.x, 0.8, DESK.z], 0.62), {
      stops: [visitorsBook + 1],
      focus: visitorsBook + 1,
      maxIntensity: 110,
      wideAngle: 0.64,
      narrowAngle: 0.52,
    });
    if (hasStand) {
      this.addPiece(
        createSpot([STAND.x + 1.6, 4.7, STAND.z + 0.3], [STAND.x, 0.95, STAND.z], 0.3),
        {
          stops: [this.exit],
          focus: this.exit,
          maxIntensity: 60,
          wideAngle: 0.34,
          narrowAngle: 0.27,
        }
      );
    }
  }

  /** `lionLevel` (0 to 1) fades the statue lights in while the intro runs. */
  update(progress: number, lionLevel: number): void {
    const hallNearness = nearness(hallProgress(progress, this.exit), 0, LIGHT_REACH.statue);
    const hallLevel = MIN_LEVEL.statue + (1 - MIN_LEVEL.statue) * hallNearness;
    this.lionKey.intensity = STATUE_INTENSITY.key * lionLevel * hallLevel;
    this.lionRim.intensity = STATUE_INTENSITY.rim * lionLevel * hallLevel;

    for (const piece of this.pieces) {
      let pieceNearness = 0;
      for (const stop of piece.stops) {
        pieceNearness = Math.max(pieceNearness, nearness(progress, stop, LIGHT_REACH.piece));
      }
      const level = MIN_LEVEL.piece + (1 - MIN_LEVEL.piece) * pieceNearness;
      piece.light.intensity = piece.maxIntensity * level;
      piece.light.angle = MathUtils.lerp(
        piece.wideAngle,
        piece.narrowAngle,
        nearness(progress, piece.focus, 1)
      );
    }
  }

  /** Turns the statue's shadow on or off; the lowest quality tier renders without it. */
  setStatueShadow(enabled: boolean): void {
    this.lionKey.castShadow = enabled;
  }

  private addLight(light: SpotLight): void {
    this.objects.push(light, light.target);
  }

  private addPiece(light: SpotLight, settings: Omit<PieceLight, "light">): void {
    this.addLight(light);
    this.pieces.push({ light, ...settings });
  }
}
