import { afterNextRender, Directive, DOCUMENT, inject, Injector } from "@angular/core";
import { RouterLink } from "@angular/router";

/**
 * Moves focus to the heading of the section a router link points to, so keyboard and screen reader
 * users continue from there. The scrolling itself is done by CatalogueComponent.
 */
@Directive({
  selector: "a[routerLink][appSectionLink]",
  host: { "(click)": "handleClick($event)" },
})
export class SectionLinkDirective {
  private readonly document = inject(DOCUMENT);
  private readonly injector = inject(Injector);
  private readonly link = inject(RouterLink, { self: true });

  protected handleClick(event: MouseEvent): void {
    // Modified and non-primary clicks open the link elsewhere, so focus stays where it is
    if (event.button !== 0 || event.ctrlKey || event.shiftKey || event.altKey || event.metaKey) {
      return;
    }
    // Wait a render so an enclosing menu can close and return focus to its button first
    afterNextRender(() => this.focusHeading(), { injector: this.injector });
  }

  private focusHeading(): void {
    const { fragment } = this.link;
    const section = fragment ? this.document.getElementById(fragment)?.closest("section") : null;
    const heading = section?.querySelector<HTMLElement>("h1, h2");
    if (!heading) return;
    heading.tabIndex = -1;
    heading.focus({ preventScroll: true });
  }
}
