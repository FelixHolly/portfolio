import { DecimalPipe } from "@angular/common";
import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  DOCUMENT,
  inject,
  input,
  output,
  signal,
} from "@angular/core";
import { Room } from "../../../core/place/places";
import { Readout } from "./frame-meter";
import { notesFor } from "./technique-notes";

/** Viewport width from which the panel fits beside the entrance's name and starts expanded. */
const WIDE_VIEWPORT_QUERY = "(min-width: 1100px)";

/**
 * Render statistics and notes on how the current room is built. Deliberately not a live region:
 * the numbers change every frame and are read only when the user navigates to them.
 */
@Component({
  selector: "app-behind-panel",
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DecimalPipe],
  templateUrl: "./behind-panel.component.html",
  styleUrl: "./behind-panel.component.scss",
  host: { "[class.raised]": "raised()", "[class.low]": "room().id === 'entrance'" },
})
export class BehindPanelComponent {
  /** Null until the scene has rendered its first frame for the panel. */
  readonly readout = input.required<Readout | null>();
  readonly room = input.required<Room>();
  /** Shortens the panel to stay clear of the tour bar when a notice has raised it. */
  readonly raised = input(false, { transform: booleanAttribute });
  readonly closed = output<void>();

  protected readonly isExpanded = signal(
    inject(DOCUMENT).defaultView?.matchMedia(WIDE_VIEWPORT_QUERY).matches ?? false
  );
  protected readonly notes = computed(() => notesFor(this.room().id));
  protected readonly roomName = computed(() => {
    const { numeral, name } = this.room();
    return numeral ? `Room ${numeral}, ${name}` : name;
  });
  protected readonly frameRate = computed(() => {
    const readout = this.readout();
    if (!readout) return "Waiting for a frame";
    return `${readout.frames} ${readout.frames === 1 ? "frame" : "frames"} a second`;
  });

  protected toggleExpanded(): void {
    this.isExpanded.update((expanded) => !expanded);
  }
}
