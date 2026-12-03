import { Location } from "@angular/common";
import { provideLocationMocks, SpyLocation } from "@angular/common/testing";
import { ApplicationRef } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { Router, Scroll } from "@angular/router";
import { filter, firstValueFrom } from "rxjs";
import { AppComponent } from "./app.component";
import { appConfig } from "./app.config";
import { EmailService } from "./core/email/email.service";
import { FakeViewEnvironment } from "./core/view-mode/fake-view-environment";
import { ViewEnvironment } from "./core/view-mode/view-environment";
import { HERO_SCENE_FACTORY } from "./features/catalogue/entrance/statue/hero-scene.factory";
import { FakeScrollGlide } from "./shared/scroll/fake-scroll-glide";
import { ScrollGlide } from "./shared/scroll/scroll-glide";

/** scroll-margin-top of section[id] in styles.scss (5.5rem). */
const SCROLL_MARGIN_PX = 88;

// Uses the real router config: catalogue links scroll only via the router's Scroll events.
describe("appConfig anchor scrolling", () => {
  let glide: FakeScrollGlide;
  let glideTo: jasmine.Spy<FakeScrollGlide["to"]>;
  let scrollTo: jasmine.Spy;
  let router: Router;
  let host: HTMLElement;

  /** Resolves with the router's next Scroll event, emitted shortly after a navigation ends. */
  const nextScrollEvent = () =>
    firstValueFrom(router.events.pipe(filter((event) => event instanceof Scroll)));
  const sectionScrollTop = (id: string) =>
    document.getElementById(id)!.getBoundingClientRect().top + window.scrollY - SCROLL_MARGIN_PX;

  /** Bootstraps the app at `url` on a touch device, so the catalogue view is shown. */
  async function bootstrapAt(url: string): Promise<void> {
    (TestBed.inject(Location) as SpyLocation).setInitialPath(url);
    router = TestBed.inject(Router);
    const arrived = nextScrollEvent();
    TestBed.inject(ApplicationRef).bootstrap(AppComponent, host);
    await arrived;
  }

  async function navigateToFragment(fragment: string): Promise<void> {
    const arrived = nextScrollEvent();
    await router.navigate(["/"], { fragment });
    await arrived;
  }

  beforeEach(() => {
    const environment = new FakeViewEnvironment();
    environment.finePointer = false;
    glide = new FakeScrollGlide();
    glideTo = spyOn(glide, "to").and.callThrough();
    scrollTo = spyOn(window, "scrollTo");
    // Silences Angular's development mode message on each bootstrap.
    spyOn(console, "log");
    TestBed.configureTestingModule({
      providers: [
        ...appConfig.providers,
        // Keeps the app from changing the test runner's URL.
        provideLocationMocks(),
        { provide: ViewEnvironment, useValue: environment },
        { provide: ScrollGlide, useValue: glide },
        { provide: HERO_SCENE_FACTORY, useValue: () => new Promise(() => undefined) },
        {
          provide: EmailService,
          useValue: jasmine.createSpyObj<EmailService>("EmailService", ["sendContactEmail"]),
        },
      ],
    });
    host = document.body.appendChild(document.createElement("app-root"));
  });

  afterEach(() => host.remove());

  it("glides to the linked section without the router scrolling by itself", async () => {
    await bootstrapAt("/");
    expect(document.querySelector("app-catalogue")).not.toBeNull();
    expect(glideTo).not.toHaveBeenCalled();

    await navigateToFragment("contact");

    expect(glideTo).toHaveBeenCalledTimes(1);
    expect(glide.target).toBeCloseTo(sectionScrollTop("contact"), 3);
    expect(scrollTo).not.toHaveBeenCalled();
  });

  it("glides to the same section again when its link is followed a second time", async () => {
    await bootstrapAt("/");
    await navigateToFragment("projects");
    await glide.arrive();

    await navigateToFragment("projects");

    expect(glideTo).toHaveBeenCalledTimes(2);
    expect(glide.target).toBeCloseTo(sectionScrollTop("projects"), 3);
  });

  it("scrolls a legacy deep link to its section once the lazy route has rendered", async () => {
    await bootstrapAt("/#projects");

    expect(glideTo).toHaveBeenCalledTimes(1);
    expect(glide.target).toBeCloseTo(sectionScrollTop("projects"), 3);
    expect(scrollTo).not.toHaveBeenCalled();
  });
});
