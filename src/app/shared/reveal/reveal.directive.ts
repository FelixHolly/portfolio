import { AfterViewInit, Directive, ElementRef, OnDestroy, inject, input } from "@angular/core";

/**
 * Fades and slides the element in when it scrolls into view. The transitions live in styles.scss
 * (.reveal-init, .reveal-in), which also handles reduced motion.
 */
@Directive({
  selector: "[appReveal]",
})
export class RevealDirective implements AfterViewInit, OnDestroy {
  /** Transition delay in milliseconds, for staggering neighbouring elements. */
  readonly revealDelay = input(0);

  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef);
  private observer?: IntersectionObserver;

  ngAfterViewInit(): void {
    const node = this.element.nativeElement;
    node.classList.add("reveal-init");
    if (this.revealDelay()) {
      node.style.transitionDelay = `${this.revealDelay()}ms`;
    }

    this.observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          node.classList.add("reveal-in");
          this.observer?.disconnect();
        }
      },
      { threshold: 0.12, rootMargin: "0px 0px -8% 0px" }
    );
    this.observer.observe(node);
  }

  ngOnDestroy(): void {
    this.observer?.disconnect();
  }
}
