import { inject, Injectable, signal } from "@angular/core";
import { Router } from "@angular/router";
import { catalogueAnchor, roomOf } from "../place/places";
import { PlaceService } from "../place/place.service";
import { ViewEnvironment } from "./view-environment";

export type ViewMode = "gallery" | "catalogue";

const MIN_GALLERY_WIDTH_PX = 1024;
const MIN_GALLERY_HEIGHT_PX = 700;

function isViewMode(value: unknown): value is ViewMode {
  return value === "gallery" || value === "catalogue";
}

@Injectable({ providedIn: "root" })
export class ViewModeService {
  private readonly environment = inject(ViewEnvironment);
  private readonly place = inject(PlaceService);
  private readonly router = inject(Router);
  private isGalleryBroken = false;
  private sessionChoice: ViewMode | null = null;
  private cachedDeviceDefault: ViewMode | null = null;

  /** View currently on screen; set by the gallery or catalogue component. */
  readonly active = signal<ViewMode>("catalogue");

  isGalleryAvailable(): boolean {
    return !this.isGalleryBroken && this.environment.hasWebGL();
  }

  /**
   * Picks the view: a `?view=` request (kept for the session), then the stored choice, then the
   * device default. Falls back to the catalogue when the gallery is unavailable.
   */
  resolve(requested: string | null | undefined): ViewMode {
    if (isViewMode(requested)) this.sessionChoice = requested;
    const chosen = this.sessionChoice ?? this.environment.storedChoice();
    const mode = isViewMode(chosen) ? chosen : this.deviceDefault();
    return mode === "gallery" && !this.isGalleryAvailable() ? "catalogue" : mode;
  }

  switchTo(mode: ViewMode): Promise<boolean> {
    this.sessionChoice = mode;
    this.environment.storeChoice(mode);
    return this.navigateTo(mode);
  }

  /** Shows the catalogue for the session after a gallery failure; the stored choice is kept. */
  fallBackToCatalogue(): Promise<boolean> {
    this.isGalleryBroken = true;
    return this.navigateTo("catalogue");
  }

  private navigateTo(mode: ViewMode): Promise<boolean> {
    const place = this.place.current();
    const fragment = mode === "catalogue" ? catalogueAnchor(place) : place;
    const isAtEntrance = roomOf(place).id === "entrance";
    return this.router.navigate(["/"], {
      fragment: isAtEntrance ? undefined : fragment,
      onSameUrlNavigation: "reload",
    });
  }

  private deviceDefault(): ViewMode {
    // Computed once, so resizing the window never switches the view.
    this.cachedDeviceDefault ??= this.isDeviceSuitedForGallery() ? "gallery" : "catalogue";
    return this.cachedDeviceDefault;
  }

  private isDeviceSuitedForGallery(): boolean {
    const { width, height } = this.environment.viewport();
    return (
      width >= MIN_GALLERY_WIDTH_PX &&
      height >= MIN_GALLERY_HEIGHT_PX &&
      this.environment.hasFinePointer() &&
      !this.environment.prefersReducedMotion() &&
      !this.environment.prefersReducedData()
    );
  }
}
