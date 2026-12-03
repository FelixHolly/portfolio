import { ChangeDetectionStrategy, Component, inject } from "@angular/core";
import { ViewModeService } from "../../../core/view-mode/view-mode.service";

/**
 * Gallery button for small screens. Unlike the shared view switch, whose label is fixed, it names
 * the gallery as the 3D view, which is the heavier one on a phone.
 */
@Component({
  selector: "app-gallery-door",
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: "inline-flex", "[class.hidden]": "!viewMode.isGalleryAvailable()" },
  template: `
    @if (viewMode.isGalleryAvailable()) {
      <button
        type="button"
        class="inline-flex items-center min-h-11 px-4 bg-graphite border border-stone/50 rounded-sm font-mono text-xs uppercase tracking-[0.15em] whitespace-nowrap text-stone transition-colors hover:border-stone hover:text-bone"
        (click)="viewMode.switchTo('gallery')"
      >
        Walk the 3D gallery
      </button>
    }
  `,
})
export class GalleryDoorComponent {
  protected readonly viewMode = inject(ViewModeService);
}
