import { MathUtils, SpotLight, Vector3 } from "three";
import { SceneWork } from "./gallery-view";
import { DOOR_XS, END_WALL_X, pieceSlots, ROTUNDA, STAND } from "./layout";
import { GalleryLights } from "./lights";
import { exitStop } from "./vista";

const WORKS: SceneWork[] = [
  { slug: "a", kind: "commission", images: [1, 2, 3].map((n) => ({ src: `a${n}`, portrait: false })) },
  { slug: "b", kind: "study", images: [{ src: "b", portrait: true }] },
  { slug: "c", kind: "study", images: [{ src: "c", portrait: true }] },
  { slug: "d", kind: "self-portrait", images: [{ src: "d", portrait: false }] },
];
const SLOTS = pieceSlots(WORKS);
const EXIT = exitStop(SLOTS.length);

const spots = (lights: GalleryLights) => lights.objects.filter((object): object is SpotLight => object instanceof SpotLight);
const aimedAt = (light: SpotLight) => light.target.position;
const onTheStatue = (lights: GalleryLights) => spots(lights).filter((light) => aimedAt(light).x === ROTUNDA.x);
const onTheStand = (lights: GalleryLights) => spots(lights).filter((light) => aimedAt(light).x === STAND.x && aimedAt(light).z === STAND.z);
/** What every light gives at one place on the route, with the statue's lights fully up. */
const levels = (lights: GalleryLights, progress: number) => {
  lights.update(progress, 1);
  return spots(lights).map((light) => light.intensity);
};

describe("GalleryLights", () => {
  describe("on the statue", () => {
    const lights = new GalleryLights(SLOTS);
    const [key, rim] = onTheStatue(lights);

    it("are two: a key that casts the statue's shadow, and a rim", () => {
      expect(onTheStatue(lights).length).toBe(2);
      expect(key.castShadow).toBeTrue();
      expect(rim.castShadow).toBeFalse();
    });

    it("are at their fullest at the entrance and at their lowest from Room I on", () => {
      lights.update(0, 1);
      const full = key.intensity;

      for (const progress of [1.6, 2, 3, 5, 8, EXIT - 1]) {
        lights.update(progress, 1);
        expect(key.intensity).withContext(`stop ${progress}`).toBeCloseTo(full * 0.35, 6);
      }
    });

    it("are as they always were at every place up to the letter: the closing view changes no earlier stop", () => {
      const asBefore = (progress: number) => 0.35 + 0.65 * MathUtils.clamp(1 - progress / 1.6, 0, 1);

      for (let progress = 0; progress <= EXIT - 1 + 1e-9; progress += 0.01) {
        lights.update(progress, 1);
        expect(key.intensity).withContext(`key at ${progress.toFixed(2)}`).toBeCloseTo(560 * asBefore(progress), 6);
        expect(rim.intensity).withContext(`rim at ${progress.toFixed(2)}`).toBeCloseTo(330 * asBefore(progress), 6);
      }
    });

    it("come back up over the last stride, and light the statue from the exit as fully as from the entrance", () => {
      lights.update(0, 1);
      const [fullKey, fullRim] = [key.intensity, rim.intensity];

      let before = fullKey * 0.35;
      for (let progress = EXIT - 0.75; progress <= EXIT + 1e-9; progress += 0.05) {
        lights.update(progress, 1);
        expect(key.intensity).withContext(progress.toFixed(2)).toBeGreaterThan(before);
        before = key.intensity;
      }
      lights.update(EXIT, 1);
      expect(key.intensity).toBeCloseTo(fullKey, 6);
      expect(rim.intensity).toBeCloseTo(fullRim, 6);
    });

    it("stay down at the exit while the statue is not there to light", () => {
      lights.update(EXIT, 0);

      expect(key.intensity).toBe(0);
      expect(rim.intensity).toBe(0);
    });
  });

  describe("on the pieces", () => {
    it("give every earlier stop the light it had before there was a stand, at every place on the route", () => {
      const without = new GalleryLights(SLOTS);
      const withStand = new GalleryLights(SLOTS, true);

      for (let progress = 0; progress <= EXIT + 1e-9; progress += 0.1) {
        const [before, after] = [levels(without, progress), levels(withStand, progress)];
        expect(after.slice(0, before.length)).withContext(progress.toFixed(1)).toEqual(before);
      }
    });
  });

  describe("on the stand with the catalogues", () => {
    it("is not there while there are no catalogues to light", () => {
      expect(onTheStand(new GalleryLights(SLOTS)).length).toBe(0);
      expect(spots(new GalleryLights(SLOTS, true)).length).toBe(spots(new GalleryLights(SLOTS)).length + 1);
    });

    it("is one spotlight aimed at the stand from inside Room IV, above head height", () => {
      const [light] = onTheStand(new GalleryLights(SLOTS, true));

      expect(light.position.x).toBeGreaterThan(DOOR_XS[3]);
      expect(light.position.x).toBeLessThan(END_WALL_X);
      expect(light.position.y).toBeGreaterThan(3);
      expect(aimedAt(light).y).toBeGreaterThan(0.5);
      expect(aimedAt(light).y).toBeLessThan(1.3);
    });

    it("falls on the stand from the room's side, where the visitor who has turned round sees it lit", () => {
      const [light] = onTheStand(new GalleryLights(SLOTS, true));
      const falls = new Vector3().subVectors(aimedAt(light), light.position);

      expect(falls.x).toBeLessThan(0);
    });

    it("is lit like the other pieces: low from afar, full where the visitor stands before it, and never off", () => {
      const lights = new GalleryLights(SLOTS, true);
      const [light] = onTheStand(lights);

      lights.update(EXIT, 1);
      const full = light.intensity;
      lights.update(EXIT - 1, 1);
      const fromTheLetter = light.intensity;
      lights.update(2, 1);
      const fromAfar = light.intensity;

      expect(full).toBeGreaterThan(fromTheLetter);
      expect(fromTheLetter).toBeGreaterThan(fromAfar);
      expect(fromAfar).toBeCloseTo(full * 0.3, 6);
    });

    it("draws its beam in as the visitor comes to stand before it", () => {
      const lights = new GalleryLights(SLOTS, true);
      const [light] = onTheStand(lights);

      lights.update(EXIT - 1, 1);
      const wide = light.angle;
      lights.update(EXIT, 1);

      expect(light.angle).toBeLessThan(wide);
    });
  });
});
