import { booleanAttribute, ChangeDetectionStrategy, Component, input, output } from "@angular/core";

/** Toggle for the "Behind the wall" view: the scene as wireframe plus render statistics. */
@Component({
  selector: "app-behind-switch",
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: "inline-flex" },
  templateUrl: "./behind-switch.component.html",
  styleUrl: "./behind-switch.component.scss",
})
export class BehindSwitchComponent {
  readonly pressed = input.required<boolean>();
  /** Smaller header variant. Below 1640px only the icon shows; the text remains the name. */
  readonly compact = input(false, { transform: booleanAttribute });
  readonly toggled = output<void>();
}
