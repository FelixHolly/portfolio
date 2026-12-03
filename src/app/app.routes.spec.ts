import { TestBed } from "@angular/core/testing";
import { provideRouter, Router } from "@angular/router";
import { RouterTestingHarness } from "@angular/router/testing";
import { routes } from "./app.routes";
import { ViewEnvironment } from "./core/view-mode/view-environment";
import { HERO_SCENE_FACTORY } from "./features/catalogue/entrance/statue/hero-scene.factory";
import { GALLERY_SCENE_FACTORY } from "./features/gallery/gallery-scene.factory";
import { GalleryView } from "./features/gallery/scene/gallery-view";
import { FakeViewEnvironment } from "./core/view-mode/fake-view-environment";

describe("routes", () => {
  let harness: RouterTestingHarness;
  let router: Router;
  let environment: FakeViewEnvironment;

  const shownView = () => {
    const tagName = harness.routeNativeElement?.tagName.toLowerCase();
    if (tagName === "app-gallery") return "gallery";
    if (tagName === "app-catalogue") return "catalogue";
    return "other";
  };

  beforeEach(async () => {
    environment = new FakeViewEnvironment();
    const scene = jasmine.createSpyObj<GalleryView>("GalleryView", [
      "setProgress",
      "jumpTo",
      "setPointer",
      "resize",
      "setPaused",
      "setFilmHeld",
      "dispose",
    ]);
    TestBed.configureTestingModule({
      providers: [
        provideRouter(routes),
        { provide: ViewEnvironment, useValue: environment },
        { provide: GALLERY_SCENE_FACTORY, useValue: () => Promise.resolve(scene) },
        // Keeps the catalogue's statue from loading its model and creating a WebGL context.
        { provide: HERO_SCENE_FACTORY, useValue: () => new Promise(() => undefined) },
      ],
    });
    harness = await RouterTestingHarness.create();
    router = TestBed.inject(Router);
  });

  afterEach(() => document.documentElement.classList.remove("gallery-active"));

  it("opens the gallery at the root on a capable desktop", async () => {
    await harness.navigateByUrl("/");

    expect(shownView()).toBe("gallery");
    expect(harness.routeNativeElement?.querySelector("h1")?.textContent?.trim()).toBe(
      "Felix Hollndonner"
    );
  });

  it("opens the catalogue at the same address on a phone", async () => {
    environment.finePointer = false;
    environment.size = { width: 390, height: 800 };

    await harness.navigateByUrl("/");

    expect(shownView()).toBe("catalogue");
    expect(harness.routeNativeElement?.querySelector("h1")?.textContent?.trim()).toBe(
      "Felix Hollndonner"
    );
  });

  it("lets ?view= force either view", async () => {
    await harness.navigateByUrl("/?view=catalogue");
    expect(shownView()).toBe("catalogue");

    environment.finePointer = false;
    await harness.navigateByUrl("/?view=gallery");
    expect(shownView()).toBe("gallery");
  });

  it("uses the stored view choice", async () => {
    environment.stored = "catalogue";

    await harness.navigateByUrl("/");

    expect(shownView()).toBe("catalogue");
  });

  it("routes /privacy-policy to the privacy policy", async () => {
    await harness.navigateByUrl("/privacy-policy");

    expect(router.url).toBe("/privacy-policy");
    expect(harness.routeNativeElement?.querySelector("main h1")?.textContent).toContain(
      "Privacy Policy"
    );
  });

  for (const unknownPath of ["/terms-conditions", "/no-such-page", "/works/kuechenschelle"]) {
    it(`redirects the unknown path ${unknownPath} to the root`, async () => {
      await harness.navigateByUrl(unknownPath);

      expect(router.url).toBe("/");
    });
  }
});
