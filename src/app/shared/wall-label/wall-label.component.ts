import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
} from "@angular/core";
import { KIND_LABEL, Work } from "../../core/content/work.model";
import { ArrowOutIconComponent } from "../icons/arrow-out.icon";

const WALL_LINK_CLASSES =
  "inline-flex items-center gap-2 min-h-6 text-gold hover:text-bone transition-colors";

@Component({
  selector: "app-wall-label",
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ArrowOutIconComponent],
  host: {
    class: "block",
    "[class.wall-label--page]": "isPageLayout()",
    "[class.wall-label--compact]": "compact()",
  },
  templateUrl: "./wall-label.component.html",
  styleUrl: "./wall-label.component.scss",
})
export class WallLabelComponent {
  readonly work = input.required<Work>();
  /**
   * "wall": compact layout for the 3D gallery, whose size must stay stable.
   * "page": centred reading column with button links.
   */
  readonly placement = input<"wall" | "page">("wall");
  /** Shows what was built as a lead paragraph under the title instead of in the entry list. */
  readonly lead = input(false, { transform: booleanAttribute });
  /** On small screens, shrinks the title and text and hides the role entry. */
  readonly compact = input(false, { transform: booleanAttribute });

  protected readonly kindLabel = computed(() => KIND_LABEL[this.work().kind]);
  protected readonly isPageLayout = computed(() => this.placement() === "page");
  protected readonly liveClass = computed(() =>
    this.isPageLayout() ? "plaque" : WALL_LINK_CLASSES
  );
  protected readonly codeClass = computed(() =>
    this.isPageLayout() ? "quiet-action" : WALL_LINK_CLASSES
  );
}
