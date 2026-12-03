import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  input,
  output,
  viewChild,
} from "@angular/core";

/** Floating bar with the tour's progress and its pause/resume and stop buttons. */
@Component({
  selector: "app-tour-control",
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: "./tour-control.component.html",
  styleUrl: "./tour-control.component.scss",
  host: { "[class.raised]": "raised()" },
})
export class TourControlComponent {
  private readonly toggle = viewChild.required<ElementRef<HTMLButtonElement>>("toggle");

  readonly paused = input.required<boolean>();
  /** Index of the current stop; the entrance is 0. */
  readonly currentStop = input.required<number>();
  readonly total = input.required<number>();
  /** Lifts the bar above a notice shown at the bottom of the viewport. */
  readonly raised = input(false, { transform: booleanAttribute });
  readonly toggled = output<void>();
  readonly stopped = output<void>();

  protected readonly progress = computed(() => {
    const total = this.total();
    return total > 0 ? Math.min(this.currentStop() / total, 1) : 0;
  });

  /** Focuses the pause button. The current stop is announced by the gallery's live region. */
  focus(): void {
    this.toggle().nativeElement.focus({ preventScroll: true });
  }
}
