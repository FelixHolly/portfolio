import { ChangeDetectionStrategy, Component, computed, ElementRef, input, output, viewChild } from "@angular/core";

/** The small fixed bar that shows a guided tour is under way: pause or resume, how far it has come, and stop. */
@Component({
  selector: "app-tour-control",
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: "./tour-control.component.html",
  styleUrl: "./tour-control.component.scss",
})
export class TourControlComponent {
  private readonly toggle = viewChild.required<ElementRef<HTMLButtonElement>>("toggle");

  readonly paused = input.required<boolean>();
  /** The stop the visitor stands at, counted from the entrance as none. */
  readonly at = input.required<number>();
  readonly total = input.required<number>();
  readonly toggled = output<void>();
  readonly stopped = output<void>();

  protected readonly share = computed(() => (this.total() > 0 ? Math.min(this.at() / this.total(), 1) : 0));

  /** Hands the keyboard to the bar as the tour sets off; the stop it is at is read out by the page's own announcement. */
  focus(): void {
    this.toggle().nativeElement.focus({ preventScroll: true });
  }
}
