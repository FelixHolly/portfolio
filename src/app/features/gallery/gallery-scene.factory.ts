import { InjectionToken } from "@angular/core";
import { GallerySceneFactory } from "./scene/gallery-view";

/** Lazy-loads three.js and the scene when the gallery is shown. Specs provide a fake. */
export const GALLERY_SCENE_FACTORY = new InjectionToken<GallerySceneFactory>(
  "GALLERY_SCENE_FACTORY",
  {
    providedIn: "root",
    factory: () => async (canvas, options) => {
      const { GalleryScene } = await import("./scene/gallery-scene");
      return new GalleryScene(canvas, options);
    },
  }
);
