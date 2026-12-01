import { booleanAttribute, ChangeDetectionStrategy, Component, input, output } from "@angular/core";

/** Turns the view of how the gallery is drawn on and off. The gallery page answers the B key the same way. */
@Component({
  selector: "app-behind-switch",
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: "inline-flex" },
  template: `
    <button type="button" class="view-switch gap-2" [class.compact]="compact()" [class.behind-on]="pressed()" [attr.aria-pressed]="pressed()" aria-keyshortcuts="B" [attr.title]="compact() ? 'Behind the wall (B)' : null" (click)="toggled.emit()">
      <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round" aria-hidden="true">
        <path d="M8 1.5 14 5v6l-6 3.5L2 11V5zM2 5l6 3.5L14 5M8 8.5v6.5" />
      </svg>
      <span class="words">Behind the wall</span>
    </button>
  `,
  styleUrl: "./behind-switch.component.scss",
})
export class BehindSwitchComponent {
  readonly pressed = input.required<boolean>();
  /** Keeps to its icon where a header has no room for the words; the words still name it. */
  readonly compact = input(false, { transform: booleanAttribute });
  readonly toggled = output<void>();
}
