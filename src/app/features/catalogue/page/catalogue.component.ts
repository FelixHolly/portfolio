import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  DOCUMENT,
  effect,
  inject,
} from "@angular/core";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import { Title } from "@angular/platform-browser";
import { NavigationEnd, Router, Scroll } from "@angular/router";
import { WorksService } from "../../../core/content/works.service";
import {
  BASE_TITLE,
  catalogueAnchor,
  placeFromHash,
  ROOMS,
  titleFor,
} from "../../../core/place/places";
import { PlaceService } from "../../../core/place/place.service";
import { ViewEnvironment } from "../../../core/view-mode/view-environment";
import { ViewModeService } from "../../../core/view-mode/view-mode.service";
import { ScrollGlide } from "../../../shared/scroll/scroll-glide";
import { CorrespondenceComponent } from "../correspondence/correspondence.component";
import { DeveloperComponent } from "../developer/developer.component";
import { EntranceComponent } from "../entrance/entrance.component";
import { FooterComponent } from "../footer/footer.component";
import { NavbarComponent } from "../navbar/navbar.component";
import { VisitorsBookComponent } from "../visitors-book/visitors-book.component";
import { WorksComponent } from "../works/works.component";

@Component({
  selector: "app-catalogue",
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    NavbarComponent,
    EntranceComponent,
    DeveloperComponent,
    WorksComponent,
    VisitorsBookComponent,
    CorrespondenceComponent,
    FooterComponent,
  ],
  templateUrl: "./catalogue.component.html",
  // A running glide would override the scroll position the browser restores on Back and Forward
  host: { "(window:popstate)": "glide.cancel()" },
})
export class CatalogueComponent {
  protected readonly glide = inject(ScrollGlide);
  private readonly document = inject(DOCUMENT);
  private readonly destroyRef = inject(DestroyRef);
  private readonly router = inject(Router);
  private readonly title = inject(Title);
  private readonly place = inject(PlaceService);
  private readonly viewEnvironment = inject(ViewEnvironment);
  private readonly works = inject(WorksService).works();
  private readonly workSlugs = this.works.map((work) => work.slug);
  /** Anchor of the running glide, so following the same link again does not restart it. */
  private glideAnchor?: string;

  constructor() {
    inject(ViewModeService).active.set("catalogue");

    const workTitles = Object.fromEntries(this.works.map((work) => [work.slug, work.title]));
    effect(() => this.title.setTitle(titleFor(this.place.current(), workTitles)));
    // Other routes, such as the privacy policy, set no title of their own
    this.destroyRef.onDestroy(() => this.title.setTitle(BASE_TITLE));

    this.router.events.pipe(takeUntilDestroyed()).subscribe((event) => {
      // Before NavigationEnd, the router's navigation to a typed-in hash would cancel the redirect
      if (event instanceof NavigationEnd) {
        this.redirectGalleryHash();
      }
      // Back and Forward carry a saved position, which the browser restores itself
      if (
        event instanceof Scroll &&
        event.scrollBehavior !== "manual" &&
        event.anchor &&
        !event.position
      ) {
        this.scrollToAnchor(event.anchor);
      }
    });
    this.destroyRef.onDestroy(() => this.glide.cancel());

    afterNextRender(() => {
      // The static placeholder from index.html is replaced by the rendered entrance
      this.document.getElementById("shell")?.remove();
      this.redirectGalleryHash();
      this.trackCurrentRoom();
    });
  }

  /** Rewrites a gallery hash such as #works/kuechenschelle to the matching anchor on this page. */
  private redirectGalleryHash(): void {
    const hash = this.document.location.hash.slice(1);
    const place = placeFromHash(hash, this.workSlugs);
    const anchor = place ? catalogueAnchor(place) : null;
    if (anchor && anchor !== hash && !this.document.getElementById(hash)) {
      void this.router.navigate([], {
        fragment: anchor,
        replaceUrl: true,
        queryParamsHandling: "preserve",
      });
    }
  }

  private scrollToAnchor(id: string): void {
    const window = this.document.defaultView;
    const anchor = this.document.getElementById(id);
    // Following the same link again while its glide runs keeps that glide
    if (!window || !anchor || (this.glide.active && id === this.glideAnchor)) return;

    // The anchor's scroll-margin-top keeps it clear of the fixed navbar. The target is a function
    // so the glide follows layout changes above the anchor.
    const margin = parseFloat(window.getComputedStyle(anchor).scrollMarginTop) || 0;
    const targetTop = () => anchor.getBoundingClientRect().top + window.scrollY - margin;
    if (this.viewEnvironment.prefersReducedMotion()) {
      window.scrollTo({ top: targetTop(), behavior: "instant" });
      return;
    }
    this.glideAnchor = id;
    void this.glide.to(targetTop);
  }

  /** Marks a room as current while it crosses the band from 35% to 45% of the viewport height. */
  private trackCurrentRoom(): void {
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const room = ROOMS.find((candidate) => candidate.catalogueId === entry.target.id);
          if (entry.isIntersecting && room) this.place.current.set(room.id);
        }
      },
      { rootMargin: "-35% 0px -55% 0px", threshold: 0 }
    );

    for (const room of ROOMS) {
      const section = this.document.getElementById(room.catalogueId);
      if (section) observer.observe(section);
    }
    this.destroyRef.onDestroy(() => observer.disconnect());
  }
}
