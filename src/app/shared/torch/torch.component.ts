import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  OnDestroy,
  viewChild,
} from "@angular/core";

/** Fraction of the remaining distance to the cursor that the glow covers each frame. */
const FOLLOW_FACTOR = 0.1;
/** Distance to the cursor below which the glow counts as caught up and stops animating. */
const CAUGHT_UP_PX = 0.5;

/**
 * Faint warm glow that trails the mouse cursor, or follows it directly under reduced motion.
 * Hidden on coarse pointers via CSS, and transparent until the first mouse move.
 */
@Component({
  selector: "app-torch",
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<div class="torch" #glow aria-hidden="true"></div>`,
  styleUrl: "./torch.component.scss",
  host: { "(document:mousemove)": "onMouseMove($event)" },
})
export class TorchComponent implements OnDestroy {
  private readonly glow = viewChild.required<ElementRef<HTMLDivElement>>("glow");

  private targetX = 0;
  private targetY = 0;
  private x = 0;
  private y = 0;
  private isVisible = false;
  private rafId = 0;
  private readonly followFactor =
    typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches
      ? 1
      : FOLLOW_FACTOR;

  onMouseMove(event: MouseEvent): void {
    this.targetX = event.clientX;
    this.targetY = event.clientY;

    if (!this.isVisible) {
      this.isVisible = true;
      this.x = this.targetX;
      this.y = this.targetY;
      this.glow().nativeElement.style.opacity = "1";
    }
    if (!this.rafId) this.rafId = requestAnimationFrame(this.follow);
  }

  ngOnDestroy(): void {
    cancelAnimationFrame(this.rafId);
  }

  /** Requests frames only until the glow reaches the cursor, so a resting mouse costs nothing. */
  private readonly follow = (): void => {
    this.x += (this.targetX - this.x) * this.followFactor;
    this.y += (this.targetY - this.y) * this.followFactor;
    const { style } = this.glow().nativeElement;
    style.transform = `translate3d(${this.x}px, ${this.y}px, 0) translate(-50%, -50%)`;

    const hasCaughtUp =
      Math.abs(this.targetX - this.x) < CAUGHT_UP_PX &&
      Math.abs(this.targetY - this.y) < CAUGHT_UP_PX;
    this.rafId = hasCaughtUp ? 0 : requestAnimationFrame(this.follow);
  };
}
