import { MathUtils, SpotLight, Vector3 } from "three";
import { SceneWork } from "./gallery-view";
import { DOOR_XS, END_WALL_X, pieceSlots, ROTUNDA, STAND } from "./layout";
import { GalleryLights } from "./lights";
import { exitStop } from "./vista";

const WORKS: SceneWork[] = [
  {
    slug: "a",
    kind: "commission",
    images: [1, 2, 3].map((n) => ({ src: `a${n}`, portrait: false })),
  },
  { slug: "b", kind: "study", images: [{ src: "b", portrait: true }] },
  { slug: "c", kind: "study", images: [{ src: "c", portrait: true }] },
  { slug: "d", kind: "self-portrait", images: [{ src: "d", portrait: false }] },
];
const SLOTS = pieceSlots(WORKS);
const EXIT = exitStop(SLOTS.length);

const spots = (lights: GalleryLights) =>
  lights.objects.filter((object): object is SpotLight => object instanceof SpotLight);
const targetOf = (light: SpotLight) => light.target.position;
const statueSpots = (lights: GalleryLights) =>
  spots(lights).filter((light) => targetOf(light).x === ROTUNDA.x);
const standSpots = (lights: GalleryLights) =>
  spots(lights).filter((light) => targetOf(light).x === STAND.x && targetOf(light).z === STAND.z);
/** Intensity of every spotlight at `progress`, with the statue lights at full level. */
const intensitiesAt = (lights: GalleryLights, progress: number) => {
  lights.update(progress, 1);
  return spots(lights).map((light) => light.intensity);
};

describe("GalleryLights", () => {
  describe("statue lights", () => {
    const lights = new GalleryLights(SLOTS);
    const [key, rim] = statueSpots(lights);

    it("are a shadow-casting key light and a rim light", () => {
      expect(statueSpots(lights).length).toBe(2);
      expect(key.castShadow).toBeTrue();
      expect(rim.castShadow).toBeFalse();
    });

    it("are brightest at the entrance and at 35% from Room I onwards", () => {
      lights.update(0, 1);
      const full = key.intensity;

      for (const progress of [1.6, 2, 3, 5, 8, EXIT - 1]) {
        lights.update(progress, 1);
        expect(key.intensity)
          .withContext(`stop ${progress}`)
          .toBeCloseTo(full * 0.35, 6);
      }
    });

    it("are unaffected by the closing view up to the stop before the exit", () => {
      const asBefore = (progress: number) =>
        0.35 + 0.65 * MathUtils.clamp(1 - progress / 1.6, 0, 1);

      for (let progress = 0; progress <= EXIT - 1 + 1e-9; progress += 0.01) {
        lights.update(progress, 1);
        expect(key.intensity)
          .withContext(`key at ${progress.toFixed(2)}`)
          .toBeCloseTo(560 * asBefore(progress), 6);
        expect(rim.intensity)
          .withContext(`rim at ${progress.toFixed(2)}`)
          .toBeCloseTo(330 * asBefore(progress), 6);
      }
    });

    it("rise over the last segment and reach entrance brightness at the exit", () => {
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

    it("stay off at the exit while the statue has not loaded", () => {
      lights.update(EXIT, 0);

      expect(key.intensity).toBe(0);
      expect(rim.intensity).toBe(0);
    });
  });

  describe("piece lights", () => {
    it("are unchanged by adding the stand light, at every point on the route", () => {
      const without = new GalleryLights(SLOTS);
      const withStand = new GalleryLights(SLOTS, true);

      for (let progress = 0; progress <= EXIT + 1e-9; progress += 0.1) {
        const [before, after] = [
          intensitiesAt(without, progress),
          intensitiesAt(withStand, progress),
        ];
        expect(after.slice(0, before.length)).withContext(progress.toFixed(1)).toEqual(before);
      }
    });
  });

  describe("catalogue stand light", () => {
    it("exists only when the stand is built", () => {
      expect(standSpots(new GalleryLights(SLOTS)).length).toBe(0);
      expect(spots(new GalleryLights(SLOTS, true)).length).toBe(
        spots(new GalleryLights(SLOTS)).length + 1
      );
    });

    it("is one spotlight in Room IV above head height, aimed at the stand", () => {
      const [light] = standSpots(new GalleryLights(SLOTS, true));

      expect(light.position.x).toBeGreaterThan(DOOR_XS[3]);
      expect(light.position.x).toBeLessThan(END_WALL_X);
      expect(light.position.y).toBeGreaterThan(3);
      expect(targetOf(light).y).toBeGreaterThan(0.5);
      expect(targetOf(light).y).toBeLessThan(1.3);
    });

    it("shines on the stand from the room side, towards -X", () => {
      const [light] = standSpots(new GalleryLights(SLOTS, true));
      const falls = new Vector3().subVectors(targetOf(light), light.position);

      expect(falls.x).toBeLessThan(0);
    });

    it("brightens towards its stop like the other piece lights and never turns off", () => {
      const lights = new GalleryLights(SLOTS, true);
      const [light] = standSpots(lights);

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

    it("narrows its beam as the camera reaches its stop", () => {
      const lights = new GalleryLights(SLOTS, true);
      const [light] = standSpots(lights);

      lights.update(EXIT - 1, 1);
      const wide = light.angle;
      lights.update(EXIT, 1);

      expect(light.angle).toBeLessThan(wide);
    });
  });
});
