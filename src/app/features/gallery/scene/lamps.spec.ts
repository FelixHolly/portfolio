import {
  Box3,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  Object3D,
  PlaneGeometry,
  ShaderMaterial,
  SpotLight,
  Texture,
  Vector3,
} from "three";
import { createPalette, Palette } from "./building";
import { buildPoses, buildWaypoints, CameraPath, Pose } from "./camera-path";
import { framedPicture, letteredBoard, pictureLight } from "./exhibits";
import { buildWritingDesk } from "./furniture";
import { MID_LINE, OPEN_BAND, SceneWork } from "./gallery-view";
import {
  LAMP_OFF_LEVEL,
  LAMP_REACH,
  LAMP_START_OFFSET,
  LAMP_TIMING,
  LampCascade,
  lampPlan,
  LampRoom,
  LampRoomPlan,
  Lamps,
} from "./lamps";
import {
  DESK,
  DOOR_XS,
  END_WALL_X,
  FIRST_WORK_STOP,
  HANG_Z,
  LECTERN,
  pieceSlots,
  PORTRAIT,
  portraitSlot,
  ROTUNDA,
  SKILL_PLAQUES,
} from "./layout";
import { GalleryLights } from "./lights";

const WORKS: SceneWork[] = [
  {
    slug: "commission",
    kind: "commission",
    images: ["a", "b", "c"].map((src) => ({ src, portrait: false })),
  },
  { slug: "study", kind: "study", images: [{ src: "d", portrait: true }] },
  { slug: "other", kind: "study", images: [{ src: "e", portrait: true }] },
  { slug: "self", kind: "self-portrait", images: [{ src: "f", portrait: false }] },
];
const SLOTS = pieceSlots(WORKS);
const BOARD = { x: LECTERN.x, y: 2.08, width: 2.3, height: 0.96 };
const VISITORS_BOOK = FIRST_WORK_STOP + WORKS.length;
const { ramp, stagger } = LAMP_TIMING;
const FRAME = 1 / 60;

/** Four rooms in a row with the gallery's lamp counts: two, five, one and two. */
const ROOMS: LampRoom[] = [
  { doorX: 5, firstStop: 1, lastStop: 2, lampCount: 2 },
  { doorX: 18, firstStop: 3, lastStop: 7, lampCount: 5 },
  { doorX: 48, firstStop: 8, lastStop: 8, lampCount: 1 },
  { doorX: 56, firstStop: 9, lastStop: 9, lampCount: 2 },
];
const ENTRANCE = { progress: 0, x: -7 };
/** Just inside each room's switch-on distance, on the way into it. */
const INTO = ROOMS.map((room) => ({
  progress: room.firstStop - 0.5,
  x: room.doorX - LAMP_REACH + 0.01,
}));
const INSIDE = ROOMS.map((room) => ({ progress: room.firstStop, x: room.doorX + 3 }));

function levels(cascade: LampCascade, room: number): number[] {
  return Array.from({ length: ROOMS[room].lampCount }, (_, lamp) => cascade.level(room, lamp));
}

function everyLevel(cascade: LampCascade): number[] {
  return ROOMS.flatMap((_, room) => levels(cascade, room));
}

describe("LampCascade", () => {
  let cascade: LampCascade;
  /** Updates the cascade at `at` for `seconds`, heading for `at` unless told otherwise. */
  const updateAt = (seconds: number, at: { progress: number; x: number }, heading = at.progress) =>
    cascade.update(seconds, at, heading);

  beforeEach(() => {
    cascade = new LampCascade(ROOMS);
  });

  it("keeps every room dark and requests no frames while the camera is in the hall", () => {
    expect(updateAt(1, ENTRANCE)).toBeFalse();
    expect(everyLevel(cascade)).toEqual(new Array(10).fill(0));
    expect(cascade.litRooms).toBe(0);
  });

  it("starts a room's lamps once the camera is within reach of its doorway", () => {
    const short = { progress: 0.6, x: ROOMS[0].doorX - LAMP_REACH - 0.01 };

    expect(updateAt(1, short)).toBeFalse();
    expect(levels(cascade, 0)).toEqual([0, 0]);

    expect(updateAt(FRAME, INTO[0])).toBeTrue();
    updateAt(ramp / 2, INTO[0]);
    expect(cascade.level(0, 0)).toBeCloseTo(0.5, 5);
    expect(levels(cascade, 1)).toEqual([0, 0, 0, 0, 0]);
  });

  it("reports each animated room once with its lamp count, and no room lit out of view", () => {
    const onShow = jasmine.createSpy("onShow");
    cascade = new LampCascade(ROOMS, 0, onShow);

    updateAt(1, ENTRANCE);
    expect(onShow).not.toHaveBeenCalled();

    updateAt(FRAME, INTO[0]);
    for (let frame = 0; frame < 120; frame++) updateAt(FRAME, INSIDE[0]);
    expect(onShow.calls.allArgs()).toEqual([[2]]);

    // Heading for the last room: the two rooms on the way are lit before they are visible
    updateAt(FRAME, INSIDE[0], ROOMS[3].firstStop);
    cascade.arrive(INSIDE[2]);
    expect(onShow).toHaveBeenCalledTimes(1);

    updateAt(FRAME, INTO[3], ROOMS[3].firstStop);
    expect(onShow.calls.allArgs()).toEqual([[2], [2]]);
  });

  it("lights nothing at the stop before a doorway, however near, until the camera moves on", () => {
    const beside = { progress: ROOMS[2].firstStop - 1, x: ROOMS[2].doorX - 0.5 };
    cascade.arrive(beside);

    expect(updateAt(1, beside)).toBeFalse();
    expect(levels(cascade, 2)).toEqual([0]);

    expect(
      updateAt(FRAME, { ...beside, progress: beside.progress + LAMP_START_OFFSET - 0.01 })
    ).toBeFalse();
    expect(
      updateAt(FRAME, { ...beside, progress: beside.progress + LAMP_START_OFFSET })
    ).toBeTrue();
  });

  it("switches the lamps on in turn, nearest the doorway first", () => {
    updateAt(0, INTO[1]);
    updateAt(stagger * 2 + ramp / 2, INTO[1]);
    const [first, second, third, fourth, fifth] = levels(cascade, 1);

    expect(first).toBe(1);
    expect(second).toBeGreaterThan(third);
    expect(third).toBeCloseTo(0.5, 5);
    expect(fourth).toBe(0);
    expect(fifth).toBe(0);
  });

  it("starts each lamp a fixed delay after the previous one with the same fade duration", () => {
    for (let lamp = 0; lamp < 5; lamp++) {
      const fresh = new LampCascade(ROOMS);
      fresh.update(0, INTO[1], INTO[1].progress);
      fresh.update(lamp * stagger, INTO[1], INTO[1].progress);
      expect(fresh.level(1, lamp)).withContext(`lamp ${lamp} at its start`).toBe(0);
      fresh.update(ramp, INTO[1], INTO[1].progress);
      expect(fresh.level(1, lamp)).withContext(`lamp ${lamp} a ramp later`).toBeCloseTo(1, 6);
    }
  });

  it("only brightens, in steps small enough to avoid visible flicker", () => {
    updateAt(0, INTO[1]);
    let before = levels(cascade, 1);
    let largest = 0;
    for (let frame = 0; frame < 120; frame++) {
      updateAt(FRAME, INTO[1]);
      const now = levels(cascade, 1);
      now.forEach((level, lamp) => {
        expect(level).toBeGreaterThanOrEqual(before[lamp]);
        largest = Math.max(largest, level - before[lamp]);
      });
      before = now;
    }

    expect(before).toEqual([1, 1, 1, 1, 1]);
    expect(largest).toBeLessThan(0.08);
  });

  it("fully lights the room with the most lamps in under 1.5 s", () => {
    const longest = Math.max(...ROOMS.map((room) => (room.lampCount - 1) * stagger + ramp));

    expect(longest).toBeLessThan(1.5);
    updateAt(0, INTO[1]);
    updateAt(1.49, INTO[1]);
    expect(levels(cascade, 1)).toEqual([1, 1, 1, 1, 1]);
  });

  it("requests frames while a lamp is fading in, and stops once the last one is on", () => {
    const whole = stagger + ramp;

    expect(updateAt(0, INTO[0])).toBeTrue();
    expect(updateAt(whole - 0.01, INTO[0])).toBeTrue();
    expect(updateAt(0.02, INTO[0])).toBeFalse();
    expect(updateAt(FRAME, INSIDE[0])).toBeFalse();
    expect(levels(cascade, 0)).toEqual([1, 1]);
  });

  it("lights a room only once, even when the camera leaves and returns", () => {
    updateAt(0, INTO[0]);
    updateAt(2, INSIDE[0]);
    updateAt(1, ENTRANCE);
    expect(levels(cascade, 0)).toEqual([1, 1]);

    expect(updateAt(FRAME, INTO[0])).toBeFalse();
    expect(levels(cascade, 0)).toEqual([1, 1]);
    expect(cascade.litRooms).toBe(1);
  });

  it("keeps fading in when the camera turns back in the doorway", () => {
    updateAt(0, INTO[1]);
    updateAt(0.1, INTO[1]);
    const turned = cascade.level(1, 0);

    expect(updateAt(0.1, INSIDE[0], INSIDE[0].progress)).toBeTrue();
    expect(cascade.level(1, 0)).toBeGreaterThan(turned);
    updateAt(2, INSIDE[0]);
    expect(levels(cascade, 1)).toEqual([1, 1, 1, 1, 1]);
  });

  it("stays dark when the camera turns back short of the doorway, and animates next time", () => {
    const short = { progress: 2.2, x: ROOMS[1].doorX - LAMP_REACH - 1 };
    updateAt(0.5, short);
    updateAt(1, INSIDE[0]);
    expect(levels(cascade, 1)).toEqual([0, 0, 0, 0, 0]);

    expect(updateAt(0, INTO[1])).toBeTrue();
    updateAt(ramp / 2, INTO[1]);
    expect(cascade.level(1, 0)).toBeCloseTo(0.5, 5);
  });

  it("lights passed rooms at once and animates the room the glide ends in", () => {
    const bound = ROOMS[3].firstStop;

    expect(updateAt(FRAME, ENTRANCE, bound)).toBeFalse();
    expect([0, 1, 2].flatMap((room) => levels(cascade, room))).toEqual(new Array(8).fill(1));
    expect(levels(cascade, 3)).toEqual([0, 0]);

    expect(updateAt(FRAME, INTO[3], bound)).toBeTrue();
    updateAt(ramp / 2, INTO[3], bound);
    expect(cascade.level(3, 0)).toBeGreaterThan(0.4);
    expect(cascade.level(3, 0)).toBeLessThan(1);
  });

  it("animates a room whichever of its stops is the destination", () => {
    updateAt(FRAME, ENTRANCE, 6);
    expect(levels(cascade, 0)).toEqual([1, 1]);
    expect(levels(cascade, 1)).toEqual([0, 0, 0, 0, 0]);

    expect(updateAt(0, INTO[1], 6)).toBeTrue();
  });

  it("lets a started animation finish when the destination moves further on", () => {
    updateAt(0, INTO[2]);
    updateAt(0.1, INTO[2], 9);

    expect(cascade.level(2, 0)).toBeGreaterThan(0);
    expect(cascade.level(2, 0)).toBeLessThan(1);
  });

  it("keeps rooms ahead dark when the camera moves back", () => {
    cascade.arrive(INSIDE[1]);

    expect(updateAt(1, INSIDE[0], 0)).toBeFalse();
    expect(updateAt(1, ENTRANCE, 0)).toBeFalse();
    expect(levels(cascade, 2)).toEqual([0]);
    expect(levels(cascade, 3)).toEqual([0, 0]);
  });

  it("veils only the plaques that are shown", () => {
    expect(lampPlan(SLOTS, BOARD, 2)[0].sites[1].pictures.length).toBe(2);
  });

  it("lights the arrival room and every room before it without animation", () => {
    cascade.arrive(INSIDE[1]);

    expect(levels(cascade, 0)).toEqual([1, 1]);
    expect(levels(cascade, 1)).toEqual([1, 1, 1, 1, 1]);
    expect(levels(cascade, 2)).toEqual([0]);
    expect(cascade.litRooms).toBe(2);
    expect(updateAt(FRAME, INSIDE[1])).toBeFalse();
  });

  it("keeps the next room dark after arriving at the stop before it, then animates it", () => {
    cascade.arrive({ progress: 7, x: ROOMS[2].doorX - 0.5 });
    expect(levels(cascade, 2)).toEqual([0]);

    expect(updateAt(0, { progress: 7.2, x: ROOMS[2].doorX - 0.4 })).toBeTrue();
  });

  it("leaves no room dark behind a camera that passes several doorways in one frame", () => {
    expect(updateAt(0.25, INSIDE[2], INSIDE[2].progress)).toBeTrue();

    expect(levels(cascade, 0)).toEqual([1, 1]);
    expect(levels(cascade, 1)).toEqual([1, 1, 1, 1, 1]);
    expect(cascade.level(2, 0)).toBe(0);
    expect(cascade.litRooms).toBe(3);
  });

  it("starts with every lamp on and requests no frames for reduced motion", () => {
    const still = new LampCascade(ROOMS, Infinity);

    expect(everyLevel(still)).toEqual(new Array(10).fill(1));
    expect(still.update(1, ENTRANCE, 0)).toBeFalse();
    expect(still.update(1, INTO[1], 3)).toBeFalse();
    expect(still.litRooms).toBe(4);
  });

  it("keeps rooms lit by an earlier scene lit, and animates the next", () => {
    const reopened = new LampCascade(ROOMS, 2);

    expect(levels(reopened, 1)).toEqual([1, 1, 1, 1, 1]);
    expect(levels(reopened, 2)).toEqual([0]);
    expect(reopened.update(0, INTO[2], 8)).toBeTrue();
  });
});

describe("lampPlan", () => {
  const plan = lampPlan(SLOTS, BOARD);
  const [developer, works, visitorsBook, correspondence] = plan;

  it("gives the four rooms their doorways and stops in route order", () => {
    expect(plan.map((room) => room.doorX)).toEqual([...DOOR_XS]);
    expect(plan.map((room) => [room.firstStop, room.lastStop])).toEqual([
      [1, 2],
      [3, VISITORS_BOOK - 1],
      [VISITORS_BOOK, VISITORS_BOOK],
      [VISITORS_BOOK + 1, VISITORS_BOOK + 2],
    ]);
  });

  it("excludes the entrance hall, which is always lit", () => {
    expect(Math.min(...plan.map((room) => room.doorX))).toBeGreaterThan(
      ROTUNDA.x + ROTUNDA.radius - 1
    );
  });

  it("orders each room's lamps from its doorway, all inside the room", () => {
    plan.forEach((room, index) => {
      const xs = room.sites.map((site) => site.x);
      const end = plan[index + 1]?.doorX ?? END_WALL_X;

      expect(xs).toEqual([...xs].sort((a, b) => a - b));
      expect(xs[0]).toBeGreaterThan(room.doorX);
      expect(xs[xs.length - 1]).toBeLessThan(end);
    });
  });

  it("places one lamp over the portrait and one over the skill plaques", () => {
    expect(developer.sites.map((site) => site.x)).toEqual([PORTRAIT.x, SKILL_PLAQUES.x]);
    expect(developer.sites[0].pictures).toEqual([PORTRAIT]);
    expect(developer.sites[1].pictures.length).toBe(SKILL_PLAQUES.count);
  });

  it("places one lamp per column of frames, shared by stacked companions", () => {
    const [main, upper, lower] = SLOTS[0].frames;

    expect(works.sites.length).toBe(5);
    expect(works.sites[0].pictures).toEqual([main]);
    expect(works.sites[1].pictures).toEqual([upper, lower]);
    expect(works.sites.slice(2).map((site) => site.pictures)).toEqual(
      SLOTS.slice(1).map((slot) => slot.frames)
    );
  });

  it("lights the name board from the lectern lamp, which exists without the board too", () => {
    expect(visitorsBook.sites.map((site) => site.pictures)).toEqual([[BOARD]]);
    expect(lampPlan(SLOTS)[2].sites.map((site) => site.pictures)).toEqual([[]]);
  });

  it("gives the desk a reading lamp and an overhead light, reading lamp first", () => {
    expect(correspondence.sites.length).toBe(2);
    expect(correspondence.sites[0].x).toBeLessThan(DESK.x);
    expect(correspondence.sites[1].x).toBe(DESK.x);
    expect(correspondence.sites.flatMap((site) => site.pictures)).toEqual([]);
  });

  it("keeps every room's animation under 1.5 s", () => {
    for (const room of plan) expect((room.sites.length - 1) * stagger + ramp).toBeLessThan(1.5);
  });
});

describe("lamps along the camera path", () => {
  const plan = lampPlan(SLOTS, BOARD);
  const rooms = plan.map(({ doorX, firstStop, lastStop, sites }) => ({
    doorX,
    firstStop,
    lastStop,
    lampCount: sites.length,
  }));
  const framings = [
    { aspect: 1288 / 654, labelShare: 0.38, statueBand: OPEN_BAND, vistaLine: MID_LINE },
    { aspect: 1920 / 969, labelShare: 0.3, statueBand: OPEN_BAND, vistaLine: MID_LINE },
    { aspect: 390 / 844, labelShare: 0, statueBand: OPEN_BAND, vistaLine: MID_LINE },
  ];

  function route(
    framing: (typeof framings)[number]
  ): (progress: number) => { progress: number; x: number } {
    const path = new CameraPath(buildPoses(SLOTS, framing), buildWaypoints(SLOTS.length));
    const pose: Pose = { position: new Vector3(), target: new Vector3() };
    return (progress) => {
      path.sample(progress, pose);
      return { progress, x: pose.position.x };
    };
  }

  it("stay dark at every stop before a room, on wide and phone viewports", () => {
    for (const framing of framings) {
      const at = route(framing);
      rooms.forEach((room, index) => {
        const cascade = new LampCascade(rooms);
        cascade.arrive(at(room.firstStop - 1));

        expect(cascade.litRooms)
          .withContext(`room ${index + 1} at aspect ${framing.aspect.toFixed(2)}`)
          .toBe(index);
      });
    }
  });

  it("switch on before the camera passes the doorway into the room", () => {
    for (const framing of framings) {
      const at = route(framing);
      rooms.forEach((room, index) => {
        const cascade = new LampCascade(rooms, index);
        let progress = room.firstStop - 1;
        while (cascade.litRooms === index && progress < room.firstStop) {
          progress += 0.005;
          cascade.update(0, at(progress), room.firstStop);
        }

        expect(progress)
          .withContext(`room ${index + 1}`)
          .toBeLessThan(room.firstStop - 0.1);
        expect(progress)
          .withContext(`room ${index + 1}`)
          .toBeGreaterThanOrEqual(room.firstStop - 1 + LAMP_START_OFFSET);
        expect(at(progress).x)
          .withContext(`room ${index + 1}`)
          .toBeLessThan(room.doorX);
      });
    }
  });

  it("are all on after scrolling through every room at any pace, and never dim", () => {
    const at = route(framings[0]);
    const last = rooms[rooms.length - 1].lastStop;

    for (const pace of [0.5, 3, 12, 60]) {
      const cascade = new LampCascade(rooms);
      const all = () =>
        rooms.flatMap((room, index) =>
          Array.from({ length: room.lampCount }, (_, lamp) => cascade.level(index, lamp))
        );
      let target = 0;
      let progress = 0;
      let before = all();
      for (let frame = 0; frame < 60 * 25; frame++) {
        target = Math.min(target + pace * FRAME, last);
        // The scene's easing towards the scroll target
        progress += (target - progress) * (1 - Math.exp(-FRAME * 4.5));
        cascade.update(FRAME, at(progress), target);
        const now = all();
        expect(now.every((level, lamp) => level >= before[lamp]))
          .withContext(`${pace} stops a second`)
          .toBeTrue();
        before = now;
      }

      expect(before)
        .withContext(`${pace} stops a second`)
        .toEqual(new Array(before.length).fill(1));
    }
  });
});

describe("Lamps", () => {
  let palette: Palette;
  let lights: GalleryLights;
  let scene: Group;
  let lamps: Lamps;
  let plan: LampRoomPlan[];
  let fittings: Group[];
  let desk: Group;
  const plain = new MeshLambertMaterial();

  const spots = () =>
    lights.objects.filter((object): object is SpotLight => object instanceof SpotLight);
  /** Spotlights whose targets lie inside a room. */
  const aimedInto = (room: number) =>
    spots().filter(
      (spot) =>
        spot.target.position.x >= plan[room].doorX &&
        spot.target.position.x < (plan[room + 1]?.doorX ?? END_WALL_X)
    );
  const veils = () => lamps.objects as Mesh<PlaneGeometry, MeshBasicMaterial>[];
  const wash = (fitting: Object3D) =>
    (fitting.getObjectByName("wash") as Mesh<PlaneGeometry, ShaderMaterial>).material.uniforms[
      "strength"
    ];
  const glass = (fitting: Object3D) => {
    const found: MeshBasicMaterial[] = [];
    fitting.traverse((part) => {
      const material = (part as Mesh).material;
      if (material instanceof MeshBasicMaterial) found.push(material);
    });
    return found;
  };
  const readingLamp = () => desk.getObjectByName("lamp") as Group;
  const pool = () => {
    let found: ShaderMaterial | undefined;
    readingLamp().traverse((part) => {
      const material = (part as Mesh).material;
      if (material instanceof ShaderMaterial) found = material;
    });
    return (found as ShaderMaterial).uniforms["strength"];
  };

  /** One frame: the lights set their intensities, then the lamps scale them. */
  function frame(
    seconds: number,
    at: { progress: number; x: number },
    heading = at.progress
  ): boolean {
    lights.update(at.progress, 1);
    return lamps.update(seconds, at, heading);
  }

  function build(lit = 0): void {
    plan = lampPlan(SLOTS, BOARD);
    lights = new GalleryLights(SLOTS);
    scene = new Group();
    scene.add(...lights.objects);

    fittings = [portraitSlot("portrait"), ...SLOTS[0].frames.slice(0, 2)].map((slot) => {
      const { group } = framedPicture(slot, palette, plain);
      const fitting = pictureLight(slot, palette);
      group.add(fitting);
      scene.add(group);
      return fitting;
    });
    desk = buildWritingDesk(palette, { x: DESK.x + 1.2, z: 0.4 });
    scene.add(desk);

    lamps = new Lamps(plan, lit);
    scene.add(...lamps.objects);
    lamps.attachFixtures(scene);
  }

  const hall = { progress: 0, x: ROTUNDA.x - 5 };
  const into = (room: number) => ({
    progress: plan[room].firstStop - 0.5,
    x: plan[room].doorX - LAMP_REACH + 0.01,
  });

  beforeEach(() => {
    palette = createPalette();
    build();
  });

  it("turns off every room's spotlights and leaves the hall's on", () => {
    frame(0, hall);
    const [key, rim] = spots();

    expect(key.intensity).toBeGreaterThan(0);
    expect(rim.intensity).toBeGreaterThan(0);
    expect(spots().length).toBe(2 + 2 + SLOTS.length + 2);
    for (const room of [0, 1, 2, 3]) {
      expect(aimedInto(room).length)
        .withContext(`room ${room + 1}`)
        .toBeGreaterThan(0);
      for (const spot of aimedInto(room))
        expect(spot.intensity)
          .withContext(`room ${room + 1}`)
          .toBe(0);
    }
  });

  it("leaves each spotlight at the intensity the lights set once its lamp is on", () => {
    frame(0, into(0));
    frame(2, into(0));
    const lit = aimedInto(0).map((spot) => spot.intensity);
    const nextRoom = aimedInto(1).map((spot) => spot.intensity);
    lights.update(into(0).progress, 1);

    expect(lit.every((intensity) => intensity > 0)).toBeTrue();
    expect(lit).toEqual(aimedInto(0).map((spot) => spot.intensity));
    expect(nextRoom).toEqual(new Array(SLOTS.length).fill(0));
  });

  it("scales each spotlight's intensity by its lamp level, consistently every frame", () => {
    frame(0, into(0));
    frame(ramp / 2, into(0));
    const [portrait] = aimedInto(0);
    const half = portrait.intensity;
    frame(0, into(0));

    expect(portrait.intensity).toBe(half);
    lights.update(into(0).progress, 1);
    expect(half).toBeCloseTo(portrait.intensity / 2, 6);
  });

  it("assigns each spotlight to the lamp nearest its target", () => {
    frame(0, into(1));
    frame(ramp, into(1));
    const [commission, study] = aimedInto(1);

    expect(commission.intensity).toBeGreaterThan(0);
    expect(study.intensity).toBe(0);
  });

  it("dims an unlit fitting and restores a lit one to its built colours", () => {
    const built = pictureLight(portraitSlot("portrait"), palette);
    const [portrait, main] = fittings;

    expect(wash(portrait).value).toBe(0);
    glass(portrait).forEach((material, part) => {
      expect(material.color.r).toBeLessThan(glass(built)[part].color.r * 0.2);
      expect(material.color.r).toBeGreaterThan(0);
    });

    frame(0, into(0));
    frame(2, into(0));
    expect(wash(portrait).value).toBe(wash(built).value);
    glass(portrait).forEach((material, part) =>
      expect(material.color.equals(glass(built)[part].color)).toBeTrue()
    );
    expect(wash(main).value).toBe(0);
  });

  it("fades a fitting's glow in with its lamp", () => {
    const [portrait] = fittings;
    const full = wash(pictureLight(portraitSlot("portrait"), palette)).value as number;
    frame(0, into(0));
    frame(ramp / 2, into(0));

    expect(wash(portrait).value).toBeCloseTo(full / 2, 6);
  });

  it("turns the reading lamp on before the overhead light and leaves the desk shadow alone", () => {
    const shadows = () => {
      const found: number[] = [];
      desk.traverse((part) => {
        const material = (part as Mesh).material;
        if (material instanceof ShaderMaterial && !readingLamp().getObjectById(part.id))
          found.push(material.uniforms["strength"].value as number);
      });
      return found;
    };
    const before = shadows();
    const [over] = aimedInto(3);

    expect(pool().value).toBe(0);
    frame(0, into(3));
    frame(stagger, into(3));

    expect(pool().value).toBeGreaterThan(0);
    expect(over.intensity).toBe(0);
    frame(ramp, into(3));
    expect(over.intensity).toBeGreaterThan(0);
    expect(shadows()).toEqual(before);
    expect(before.length).toBe(1);
  });

  it("veils every picture, plaque and the name board, and nothing in Room IV", () => {
    const pictures = plan.flatMap((room) => room.sites.flatMap((site) => site.pictures));

    expect(veils().length).toBe(
      1 + SKILL_PLAQUES.count + SLOTS.flatMap((slot) => slot.frames).length + 1
    );
    veils().forEach((veil, index) => {
      expect(veil.position.x).toBe(pictures[index].x);
      expect(veil.position.y).toBe(pictures[index].y);
      expect(veil.geometry.parameters.width).toBe(pictures[index].width);
      expect(veil.geometry.parameters.height).toBe(pictures[index].height);
    });
  });

  it("places a picture's veil in front of the picture and behind the moulding face", () => {
    const [veil] = veils();
    const { group, picture } = framedPicture(portraitSlot("portrait"), palette, plain);
    group.updateMatrixWorld(true);
    const front = new Box3().setFromObject(group, true).max.z;

    expect(veil.position.z).toBeGreaterThan(picture.getWorldPosition(new Vector3()).z + 0.002);
    expect(veil.position.z).toBeLessThan(front);
  });

  it("places a board's veil in front of its lettering and behind the frame face", () => {
    const veil = veils()[veils().length - 1];
    const board = letteredBoard(
      BOARD.x,
      BOARD.y,
      BOARD.width,
      BOARD.height,
      new Texture(),
      palette
    );
    board.updateMatrixWorld(true);
    const front = new Box3().setFromObject(board, true).max.z;

    expect(veil.position.z).toBeGreaterThan(
      board.children[0].getWorldPosition(new Vector3()).z + 0.002
    );
    expect(veil.position.z).toBeLessThan(front);
    expect(veil.position.z).toBeGreaterThan(HANG_Z);
  });

  it("dims a picture under an unlit lamp, not to black, and hides its veil once lit", () => {
    const [portrait, firstPlaque] = veils();

    expect(portrait.visible).toBeTrue();
    expect(portrait.material.opacity).toBeCloseTo(1 - LAMP_OFF_LEVEL, 6);
    expect(portrait.material.opacity).toBeLessThan(0.9);
    expect(portrait.material.color.getHex()).toBe(0x000000);
    expect(portrait.material.transparent).toBeTrue();
    expect(portrait.material.depthWrite).toBeFalse();

    frame(0, into(0));
    frame(ramp, into(0));
    expect(portrait.visible).toBeFalse();
    expect(firstPlaque.visible).toBeTrue();
    expect(firstPlaque.material.opacity).toBeLessThan(1 - LAMP_OFF_LEVEL);

    frame(stagger + 0.01, into(0));
    expect(firstPlaque.visible).toBeFalse();
  });

  it("lights the rooms up to the arrival room at once and keeps the rest dark", () => {
    lamps.arrive({ progress: FIRST_WORK_STOP, x: SLOTS[0].centre.x });
    expect(frame(0, { progress: FIRST_WORK_STOP, x: SLOTS[0].centre.x })).toBeFalse();

    for (const spot of [...aimedInto(0), ...aimedInto(1)])
      expect(spot.intensity).toBeGreaterThan(0);
    for (const spot of [...aimedInto(2), ...aimedInto(3)]) expect(spot.intensity).toBe(0);
    expect(
      fittings.map((fitting) => wash(fitting).value as number).every((strength) => strength > 0)
    ).toBeTrue();
    expect(veils().filter((veil) => veil.visible).length).toBe(1);
    expect(lamps.litRooms).toBe(2);
  });

  it("is fully lit for reduced motion, with no veils, no dimming and no frames requested", () => {
    build(Infinity);

    expect(frame(1, hall)).toBeFalse();
    expect(veils().some((veil) => veil.visible)).toBeFalse();
    expect(pool().value).toBeGreaterThan(0);
    for (const room of [0, 1, 2, 3])
      for (const spot of aimedInto(room)) expect(spot.intensity).toBeGreaterThan(0);
    expect(lamps.litRooms).toBe(4);
  });
});

describe("Room IV lamps and the exit", () => {
  const plan = lampPlan(SLOTS, BOARD);
  const rooms = plan.map(({ doorX, firstStop, lastStop, sites }) => ({
    doorX,
    firstStop,
    lastStop,
    lampCount: sites.length,
  }));
  const exit = VISITORS_BOOK + 2;
  const inRoomFour = (progress: number) => ({ progress, x: DOOR_XS[3] + 4 });

  it("counts the exit as the last stop of Room IV", () => {
    expect(rooms[3].lastStop).toBe(exit);
    expect(rooms.every((room, index) => index === 3 || room.lastStop < exit)).toBeTrue();
  });

  it("lights the rooms passed on a glide to the exit at once and animates Room IV", () => {
    const cascade = new LampCascade(rooms);

    cascade.update(0.016, { progress: 0.4, x: 0 }, exit);

    expect([0, 1, 2].map((room) => cascade.level(room, 0))).toEqual([1, 1, 1]);
    expect(cascade.level(3, 0)).toBe(0);
    expect(cascade.litRooms).toBe(3);
  });

  it("lights Room IV without animation when arriving at the exit directly", () => {
    const cascade = new LampCascade(rooms);

    cascade.arrive(inRoomFour(exit));

    expect(rooms.map((_, room) => cascade.level(room, 0))).toEqual([1, 1, 1, 1]);
    expect(cascade.update(0.016, inRoomFour(exit), exit)).toBeFalse();
  });

  it("keeps Room IV unchanged from the desk to the exit and requests no frames", () => {
    const cascade = new LampCascade(rooms);
    cascade.arrive(inRoomFour(exit - 1));

    for (let progress = exit - 1; progress <= exit; progress += 0.1) {
      expect(cascade.update(0.016, inRoomFour(progress), exit))
        .withContext(progress.toFixed(1))
        .toBeFalse();
      expect(rooms[3].lampCount).toBeGreaterThan(0);
      expect(cascade.level(3, rooms[3].lampCount - 1)).toBe(1);
    }
  });
});
