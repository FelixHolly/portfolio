import { DecimalPipe } from "@angular/common";
import { booleanAttribute, ChangeDetectionStrategy, Component, computed, DOCUMENT, inject, input, output, signal } from "@angular/core";
import { Room } from "../../../core/place/places";
import { Readout } from "./frame-meter";
import { notesFor } from "./technique-notes";

/** From this width the panel has room beside the entrance's name and opens unasked. */
const ROOMY = "(min-width: 1100px)";

/** The renderer's own numbers and a few notes on how the room is made. Plain text and no live region: it is read when asked for. */
@Component({
  selector: "app-behind-panel",
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DecimalPipe],
  templateUrl: "./behind-panel.component.html",
  styleUrl: "./behind-panel.component.scss",
  host: { "[class.raised]": "raised()", "[class.low]": "room().id === 'entrance'" },
})
export class BehindPanelComponent {
  /** Null until the scene has drawn its first frame for the panel. */
  readonly readout = input.required<Readout | null>();
  readonly room = input.required<Room>();
  /** Keeps clear of the tour's bar where a notice has lifted it. */
  readonly raised = input(false, { transform: booleanAttribute });
  readonly closed = output<void>();

  protected readonly open = signal(inject(DOCUMENT).defaultView?.matchMedia(ROOMY).matches ?? false);
  protected readonly notes = computed(() => notesFor(this.room().id));
  protected readonly where = computed(() => {
    const { numeral, name } = this.room();
    return numeral ? `Room ${numeral}, ${name}` : name;
  });
  protected readonly pulse = computed(() => {
    const readout = this.readout();
    if (!readout) return "Waiting for a frame";
    return `${readout.frames} ${readout.frames === 1 ? "frame" : "frames"} a second`;
  });

  protected fold(): void {
    this.open.update((open) => !open);
  }
}
