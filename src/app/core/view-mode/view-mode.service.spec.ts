import { TestBed } from "@angular/core/testing";
import { provideRouter, Router } from "@angular/router";
import { FakeViewEnvironment } from "./fake-view-environment";
import { PlaceService } from "../place/place.service";
import { ViewEnvironment } from "./view-environment";
import { ViewModeService } from "./view-mode.service";

describe("ViewModeService", () => {
  let environment: FakeViewEnvironment;
  let service: ViewModeService;
  let navigate: jasmine.Spy;

  beforeEach(() => {
    environment = new FakeViewEnvironment();
    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: ViewEnvironment, useValue: environment }],
    });
    navigate = spyOn(TestBed.inject(Router), "navigate").and.resolveTo(true);
    service = TestBed.inject(ViewModeService);
  });

  describe("device default", () => {
    it("opens the gallery on a capable desktop", () => {
      expect(service.resolve(null)).toBe("gallery");
    });

    const unsuitedDevices: [string, (env: FakeViewEnvironment) => void][] = [
      ["a narrow window", (env) => (env.size = { width: 1023, height: 900 })],
      ["a short window", (env) => (env.size = { width: 1440, height: 699 })],
      ["a touch device", (env) => (env.finePointer = false)],
      ["reduced motion", (env) => (env.reducedMotion = true)],
      ["data saver", (env) => (env.dataSaver = true)],
      ["no WebGL", (env) => (env.webgl = false)],
    ];
    for (const [name, configure] of unsuitedDevices) {
      it(`opens the catalogue for ${name}`, () => {
        configure(environment);

        expect(service.resolve(undefined)).toBe("catalogue");
      });
    }

    it("accepts a window of exactly the minimum size", () => {
      environment.size = { width: 1024, height: 700 };

      expect(service.resolve(null)).toBe("gallery");
    });

    it("keeps the device default when the window is resized later", () => {
      environment.size = { width: 1440, height: 600 };
      expect(service.resolve(null)).toBe("catalogue");

      environment.size = { width: 1440, height: 900 };
      expect(service.resolve(null)).toBe("catalogue");
    });
  });

  describe("explicit choices", () => {
    it("prefers a stored choice over the device default in both directions", () => {
      environment.stored = "catalogue";
      expect(service.resolve(null)).toBe("catalogue");

      environment.stored = "gallery";
      environment.finePointer = false;
      expect(service.resolve(null)).toBe("gallery");
    });

    it("prefers ?view= over the stored choice and keeps it for the session", () => {
      environment.stored = "gallery";

      expect(service.resolve("catalogue")).toBe("catalogue");
      expect(service.resolve(null)).toBe("catalogue");
      expect(environment.stored).toBe("gallery");
    });

    for (const unknown of ["", "3d", "GALLERY", "catalogue ", "<script>"]) {
      it(`ignores the unknown value "${unknown}"`, () => {
        expect(service.resolve(unknown)).toBe("gallery");
      });
    }

    it("ignores a corrupted stored value", () => {
      environment.stored = "true";

      expect(service.resolve(null)).toBe("gallery");
    });

    it("never opens the gallery without WebGL, even when requested", () => {
      environment.webgl = false;
      environment.stored = "gallery";

      expect(service.resolve("gallery")).toBe("catalogue");
      expect(service.isGalleryAvailable()).toBeFalse();
    });
  });

  describe("switching", () => {
    it("stores the choice and reloads the root without a fragment from the entrance", async () => {
      await service.switchTo("catalogue");

      expect(environment.stored).toBe("catalogue");
      expect(navigate).toHaveBeenCalledOnceWith(["/"], {
        fragment: undefined,
        onSameUrlNavigation: "reload",
      });
      expect(service.resolve(null)).toBe("catalogue");
    });

    it("keeps the current place as a catalogue anchor", async () => {
      TestBed.inject(PlaceService).current.set("works/reloo");

      await service.switchTo("catalogue");

      expect(navigate.calls.mostRecent().args[1].fragment).toBe("works-reloo");
    });

    it("keeps the current place as a gallery stop", async () => {
      TestBed.inject(PlaceService).current.set("visitors-book");

      await service.switchTo("gallery");

      expect(navigate.calls.mostRecent().args[1].fragment).toBe("visitors-book");
    });
  });

  describe("gallery failure", () => {
    it("falls back to the catalogue for the session and keeps the stored choice", async () => {
      environment.stored = "gallery";
      TestBed.inject(PlaceService).current.set("developer");

      await service.fallBackToCatalogue();

      expect(navigate.calls.mostRecent().args[1].fragment).toBe("about");
      expect(environment.stored).toBe("gallery");
      expect(service.isGalleryAvailable()).toBeFalse();
      expect(service.resolve("gallery")).toBe("catalogue");
    });
  });
});
