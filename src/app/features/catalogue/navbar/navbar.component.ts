import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  DOCUMENT,
  ElementRef,
  inject,
  signal,
  viewChild,
} from "@angular/core";
import { RouterLink } from "@angular/router";
import { roomOf } from "../../../core/place/places";
import { PlaceService } from "../../../core/place/place.service";
import { CvLinkComponent } from "../../../shared/cv-link/cv-link.component";
import { ViewSwitchComponent } from "../../../shared/view-switch/view-switch.component";
import { GalleryDoorComponent } from "./gallery-door.component";
import { NavItemsComponent } from "./nav-items/nav-items.component";
import { SectionLinkDirective } from "./section-link.directive";

@Component({
  selector: "app-navbar",
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CvLinkComponent,
    GalleryDoorComponent,
    NavItemsComponent,
    RouterLink,
    SectionLinkDirective,
    ViewSwitchComponent,
  ],
  templateUrl: "./navbar.component.html",
  styleUrl: "./navbar.component.scss",
})
export class NavbarComponent {
  private readonly document = inject(DOCUMENT);
  private readonly place = inject(PlaceService);
  private readonly menu = viewChild.required<ElementRef<HTMLDialogElement>>("menu");
  private readonly pageTop = viewChild.required<ElementRef<HTMLElement>>("pageTop");

  readonly isMenuOpen = signal(false);
  /** True once the document has scrolled past its top; the bar is then shorter on small screens. */
  readonly isScrolled = signal(false);
  /** True while the contact section is current, where the "Write to me" links are hidden. */
  readonly isAtContact = computed(() => roomOf(this.place.current()).id === "correspondence");

  constructor() {
    const destroyRef = inject(DestroyRef);

    afterNextRender(() => {
      // Observing a sentinel at the top avoids running a listener on every scroll event
      const observer = new IntersectionObserver((entries) =>
        this.isScrolled.set(!entries[entries.length - 1].isIntersecting)
      );
      observer.observe(this.pageTop().nativeElement);
      destroyRef.onDestroy(() => observer.disconnect());
    });
  }

  skipToMain(event: Event): void {
    event.preventDefault();
    this.document.getElementById("main")?.focus();
  }

  openMenu(): void {
    this.menu().nativeElement.showModal();
    this.isMenuOpen.set(true);
  }

  closeMenu(): void {
    this.menu().nativeElement.close();
  }
}
