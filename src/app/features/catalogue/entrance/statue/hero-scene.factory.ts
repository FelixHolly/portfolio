import { InjectionToken } from "@angular/core";
import { HeroSceneFactory } from "./scene/hero-view";

/** Lazily imports three.js and creates the statue scene. Specs provide a fake instead. */
export const HERO_SCENE_FACTORY = new InjectionToken<HeroSceneFactory>("HERO_SCENE_FACTORY", {
  providedIn: "root",
  factory: () => async (canvas, options) => {
    const { HeroScene } = await import("./scene/hero-scene");
    return new HeroScene(canvas, options);
  },
});
