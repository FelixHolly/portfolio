import {
  AdditiveBlending,
  Color,
  MathUtils,
  Mesh,
  MeshBasicMaterial,
  Object3D,
  PlaneGeometry,
  ShaderMaterial,
  SpotLight,
  Vector3,
} from "three";
import { FIRST_WORK_STOP } from "./film";
import {
  DESK,
  DOOR_XS,
  HANG_Z,
  LECTERN,
  PieceSlot,
  PORTRAIT,
  SKILL_PLAQUE_HEIGHT,
  SKILL_PLAQUES,
  skillPlaqueSlots,
} from "./layout";
import { WallRect } from "./picking";

/** Brightness of a picture while its lamp is off (0 = black, 1 = fully lit). */
export const LAMP_OFF_LEVEL = 0.3;
/** Seconds a lamp takes to fade in, and the delay between neighbouring lamps in a room. */
export const LAMP_TIMING = { ramp: 0.35, stagger: 0.22 } as const;
/** Distance short of a room's doorway, in metres, at which the room's lamps switch on. */
export const LAMP_REACH = 1.2;
/** Progress past the stop before a room at which its lamps may start; the camera faces the door. */
export const LAMP_START_OFFSET = 0.12;
/** Longest time step a lamp advances in one frame, so a stall never shows as a jump. */
export const LAMP_STEP_S = 0.05;
/** Share of its lit colour that a fitting's glass keeps while the lamp is off. */
const UNLIT_GLASS_LEVEL = 0.12;
/** Distance of a veil from the wall: just in front of a framed picture, or a lettered board. */
const VEIL_OFFSET = { picture: 0.027, board: 0.036 } as const;
/** Distance of the reading lamp from the desk's centre, towards the doorway. */
const READING_LAMP_OFFSET = 0.55;

export interface LampRoom {
  /** X position of the room's doorway. */
  door: number;
  /** First stop in the room. */
  first: number;
  /** Last stop in the room. */
  last: number;
  /** Number of lamps, counted from the doorway. */
  lampCount: number;
}

/** Camera position: progress along the route in stops, and x along the building in metres. */
export interface CameraLocation {
  progress: number;
  x: number;
}

function fadeInLevel(seconds: number): number {
  return MathUtils.smoothstep(seconds / LAMP_TIMING.ramp, 0, 1);
}

function switchOnDuration(lampCount: number): number {
  return (lampCount - 1) * LAMP_TIMING.stagger + LAMP_TIMING.ramp;
}

/**
 * Switches each room's lamps on once, nearest the doorway first, as the camera walks in. Rooms
 * stay lit, so only rooms ahead of the camera are ever dark.
 */
export class LampCascade {
  /** Seconds since each room was switched on; undefined while it is dark. */
  private readonly secondsOn: (number | undefined)[];

  /**
   * The first `litRooms` rooms start lit (Infinity for reduced motion). `onRoomSwitchOn` receives
   * a room's lamp count when its animation starts; rooms lit out of view do not trigger it.
   */
  constructor(
    private readonly rooms: readonly LampRoom[],
    litRooms = 0,
    private readonly onRoomSwitchOn?: (lampCount: number) => void
  ) {
    this.secondsOn = rooms.map((_, index) => (index < litRooms ? Infinity : undefined));
  }

  /** Number of rooms lit or fading in, counted from the first. */
  get litRooms(): number {
    return this.secondsOn.filter((secondsOn) => secondsOn !== undefined).length;
  }

  /** Lights every room up to `location` at once, without animation, after a jump. */
  arrive(location: CameraLocation): void {
    this.rooms.forEach((room, index) => {
      if (this.hasReached(room, location)) this.secondsOn[index] = Infinity;
    });
  }

  /**
   * Advances by `seconds`. Dark rooms passed on the way to `destination` are lit at once; a room
   * the camera reaches is animated. Returns true while a lamp is fading in.
   */
  update(seconds: number, location: CameraLocation, destination: number): boolean {
    let isFading = false;
    this.rooms.forEach((room, index) => {
      const secondsOn = this.secondsOn[index];
      if (secondsOn !== undefined) {
        this.secondsOn[index] = secondsOn + seconds;
      } else if (destination > room.last) {
        this.secondsOn[index] = Infinity;
      } else if (this.hasReached(room, location)) {
        this.secondsOn[index] = 0;
        this.onRoomSwitchOn?.(room.lampCount);
      }
      if ((this.secondsOn[index] ?? Infinity) < switchOnDuration(room.lampCount)) isFading = true;
    });
    return isFading;
  }

  /** Brightness of a lamp, 0 to 1. */
  level(room: number, lamp: number): number {
    const secondsOn = this.secondsOn[room];
    return secondsOn === undefined ? 0 : fadeInLevel(secondsOn - lamp * LAMP_TIMING.stagger);
  }

  private hasReached(room: LampRoom, location: CameraLocation): boolean {
    return (
      location.progress >= room.first - 1 + LAMP_START_OFFSET &&
      location.x >= room.door - LAMP_REACH
    );
  }
}

/** One lamp: its x position, and the unlit surfaces under it that are veiled while it is off. */
export interface LampSite {
  x: number;
  pictures: readonly WallRect[];
  /** Distance of those surfaces from the wall, in metres. */
  veilOffset: number;
}

export interface LampRoomPlan extends Omit<LampRoom, "lampCount"> {
  /** In switch-on order, nearest the doorway first. */
  sites: LampSite[];
}

function lampSite(
  x: number,
  pictures: readonly WallRect[] = [],
  veilOffset: number = VEIL_OFFSET.picture
): LampSite {
  return { x, pictures, veilOffset };
}

/**
 * Lamps per room: the portrait, the skill plaques, each column of frames, the name board, and two
 * at the desk.
 */
export function lampPlan(
  slots: readonly PieceSlot[],
  nameBoard?: WallRect,
  plaqueCount: number = SKILL_PLAQUES.count
): LampRoomPlan[] {
  const visitorsBook = FIRST_WORK_STOP + slots.length;
  const plaques = skillPlaqueSlots()
    .slice(0, plaqueCount)
    .map((plaque) => ({ ...plaque, width: SKILL_PLAQUES.width, height: SKILL_PLAQUE_HEIGHT }));

  const columns = new Map<number, WallRect[]>();
  for (const frame of slots.flatMap((slot) => slot.frames)) {
    const column = columns.get(frame.x) ?? [];
    column.push(frame);
    columns.set(frame.x, column);
  }
  const works = [...columns]
    .sort(([a], [b]) => a - b)
    .map(([x, pictures]) => lampSite(x, pictures));

  return [
    {
      door: DOOR_XS[0],
      first: 1,
      last: 2,
      sites: [
        lampSite(PORTRAIT.x, [PORTRAIT]),
        lampSite(SKILL_PLAQUES.x, plaques, VEIL_OFFSET.board),
      ],
    },
    { door: DOOR_XS[1], first: FIRST_WORK_STOP - 1, last: visitorsBook - 1, sites: works },
    {
      door: DOOR_XS[2],
      first: visitorsBook,
      last: visitorsBook,
      sites: [lampSite(LECTERN.x, nameBoard ? [nameBoard] : [], VEIL_OFFSET.board)],
    },
    {
      door: DOOR_XS[3],
      first: visitorsBook + 1,
      last: visitorsBook + 2,
      sites: [lampSite(DESK.x - READING_LAMP_OFFSET), lampSite(DESK.x)],
    },
  ];
}

interface Lamp {
  x: number;
  spots: SpotLight[];
  /** Unlit fitting materials that show the lamp's state: a lining, a tube, a shade. */
  glass: { material: MeshBasicMaterial; litColor: Color }[];
  /** Additive glow materials that paint the lamp's light on. */
  glows: { material: ShaderMaterial; litStrength: number }[];
  /** Black overlay on the lamp's unlit pictures, which would otherwise stay bright in the dark. */
  veil: MeshBasicMaterial;
  veils: Mesh[];
  appliedLevel?: number;
}

// Scratch vector, reused to avoid allocating per object
const worldPosition = new Vector3();

/** Applies each lamp's level to its spotlights, fitting materials and veils. */
export class Lamps {
  /** Veil meshes to add to the scene. */
  readonly objects: Object3D[] = [];
  private readonly cascade: LampCascade;
  private readonly rooms: { door: number; lamps: Lamp[] }[];

  constructor(
    plan: readonly LampRoomPlan[],
    litRooms: number,
    onRoomSwitchOn?: (lampCount: number) => void
  ) {
    this.cascade = new LampCascade(
      plan.map(({ door, first, last, sites }) => ({ door, first, last, lampCount: sites.length })),
      litRooms,
      onRoomSwitchOn
    );
    this.rooms = plan.map(({ door, sites }) => ({
      door,
      lamps: sites.map((site) => this.createLamp(site)),
    }));
    this.applyLevels();
  }

  /**
   * Assigns each spotlight under `root` and each fitting named "lamp" to the nearest lamp along the
   * wall. Call once, after the scene is built.
   */
  attachFixtures(root: Object3D): void {
    root.traverse((object) => {
      if (object instanceof SpotLight) {
        this.nearestLamp(object.target.getWorldPosition(worldPosition).x)?.spots.push(object);
      } else if (object.name === "lamp") {
        const lamp = this.nearestLamp(object.getWorldPosition(worldPosition).x);
        if (lamp) object.traverse((part) => this.addFittingPart(lamp, part));
      }
    });
    this.applyLevels(true);
  }

  get litRooms(): number {
    return this.cascade.litRooms;
  }

  arrive(location: CameraLocation): void {
    this.cascade.arrive(location);
    this.applyLevels();
  }

  /**
   * Call once per frame after GalleryLights.update, since it scales the intensities set there.
   * Returns true while a lamp is fading in.
   */
  update(seconds: number, location: CameraLocation, destination: number): boolean {
    const isFading = this.cascade.update(seconds, location, destination);
    this.applyLevels();
    this.forEachLamp((lamp, level) => {
      for (const spot of lamp.spots) spot.intensity *= level;
    });
    return isFading;
  }

  private createLamp(site: LampSite): Lamp {
    const veil = new MeshBasicMaterial({
      color: 0x000000,
      transparent: true,
      depthWrite: false,
      toneMapped: false,
    });
    const veils = site.pictures.map((picture) => {
      const mesh = new Mesh(new PlaneGeometry(picture.width, picture.height), veil);
      mesh.position.set(picture.x, picture.y, HANG_Z + site.veilOffset);
      return mesh;
    });
    this.objects.push(...veils);
    return { x: site.x, spots: [], glass: [], glows: [], veil, veils };
  }

  private applyLevels(force = false): void {
    this.forEachLamp((lamp, level) => {
      if (level === lamp.appliedLevel && !force) return;
      lamp.appliedLevel = level;
      const glassLevel = MathUtils.lerp(UNLIT_GLASS_LEVEL, 1, level);
      for (const { material, litColor } of lamp.glass) {
        material.color.copy(litColor).multiplyScalar(glassLevel);
      }
      for (const { material, litStrength } of lamp.glows) {
        material.uniforms["strength"].value = litStrength * level;
      }
      lamp.veil.opacity = (1 - LAMP_OFF_LEVEL) * (1 - level);
      for (const veil of lamp.veils) veil.visible = level < 1;
    });
  }

  private forEachLamp(callback: (lamp: Lamp, level: number) => void): void {
    this.rooms.forEach((room, roomIndex) => {
      room.lamps.forEach((lamp, lampIndex) => {
        callback(lamp, this.cascade.level(roomIndex, lampIndex));
      });
    });
  }

  private addFittingPart(lamp: Lamp, part: Object3D): void {
    if (!(part instanceof Mesh)) return;
    const material: unknown = part.material;
    if (material instanceof MeshBasicMaterial) {
      lamp.glass.push({ material, litColor: material.color.clone() });
    } else if (
      material instanceof ShaderMaterial &&
      material.blending === AdditiveBlending &&
      material.uniforms["strength"]
    ) {
      lamp.glows.push({ material, litStrength: material.uniforms["strength"].value as number });
    }
  }

  /** Nearest lamp to `x` in the room that contains it; none in the hall, which is always lit. */
  private nearestLamp(x: number): Lamp | undefined {
    const room = this.rooms.filter(({ door }) => door <= x).pop();
    if (!room) return undefined;
    let nearest: Lamp | undefined;
    for (const lamp of room.lamps) {
      if (!nearest || Math.abs(lamp.x - x) < Math.abs(nearest.x - x)) nearest = lamp;
    }
    return nearest;
  }
}
