import { booleanAttribute, ChangeDetectionStrategy, Component, input } from "@angular/core";
import { NgOptimizedImage } from "@angular/common";
import { WorkImage } from "../../core/content/work.model";

/** A work image, or any image with at least a source and alt text. */
export type FramedImage = Pick<WorkImage, "src" | "alt"> & Partial<WorkImage>;

@Component({
  selector: "app-framed-image",
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NgOptimizedImage],
  host: { class: "block" },
  templateUrl: "./framed-image.component.html",
  styleUrl: "./framed-image.component.scss",
})
export class FramedImageComponent {
  readonly image = input.required<FramedImage>();
  /** CSS aspect-ratio override; defaults to the image's own `aspect`, then its orientation. */
  readonly aspect = input<string>();
  /** Applies a warm, muted tone and a vignette that match the gallery's portrait shader. */
  readonly toned = input(false, { transform: booleanAttribute });
  readonly variant = input<"gilded" | "plain">("gilded");
  readonly sizes = input("(min-width: 1024px) 50vw, 100vw");
}
