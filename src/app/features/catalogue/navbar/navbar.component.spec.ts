import { provideLocationMocks } from "@angular/common/testing";
import { ChangeDetectionStrategy, Component } from "@angular/core";
import { ComponentFixture, TestBed } from "@angular/core/testing";
import { provideRouter, Router } from "@angular/router";
import { CORRESPONDENCE } from "../../../core/content/correspondence.content";
import { PlaceService } from "../../../core/place/place.service";
import { ViewEnvironment } from "../../../core/view-mode/view-environment";
import { ViewModeService } from "../../../core/view-mode/view-mode.service";
import { FakeViewEnvironment } from "../../../core/view-mode/fake-view-environment";
import { NavbarComponent } from "./navbar.component";

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NavbarComponent],
  template: `
    <app-navbar />
    <main id="main" tabindex="-1">
      <section id="home"><h1>Felix Hollndonner</h1></section>
      <section id="projects"><h2>The Works</h2></section>
      <section id="contact"><h2>Write to me</h2></section>
    </main>
  `,
})
class PageComponent {}

describe("NavbarComponent", () => {
  let fixture: ComponentFixture<PageComponent>;
  let element: HTMLElement;
  let place: PlaceService;
  let environment: FakeViewEnvironment;
  let observer: jasmine.SpyObj<IntersectionObserver>;
  /** Reports sentinel visibility to the observer callback, one entry per argument, oldest first. */
  let reportPageTop: (...onScreen: boolean[]) => void;

  beforeEach(() => {
    observer = jasmine.createSpyObj<IntersectionObserver>("IntersectionObserver", [
      "observe",
      "disconnect",
    ]);
    // A function expression, because the component calls it with `new`
    spyOn(window, "IntersectionObserver").and.callFake(function (
      callback: IntersectionObserverCallback
    ) {
      reportPageTop = (...onScreen) =>
        callback(
          onScreen.map((isIntersecting) => ({ isIntersecting }) as IntersectionObserverEntry),
          observer
        );
      return observer;
    });
    environment = new FakeViewEnvironment();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideLocationMocks(),
        { provide: ViewEnvironment, useValue: environment },
      ],
    });
    place = TestBed.inject(PlaceService);
  });

  afterEach(() => fixture.destroy());

  async function render(): Promise<void> {
    fixture = TestBed.createComponent(PageComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    element = fixture.nativeElement;
    // The menu button is hidden from 1024px up; force it visible so specs pass at any window size
    menuButton().style.display = "flex";
  }

  const header = () => element.querySelector("header")!;
  const menu = () => element.querySelector<HTMLDialogElement>("dialog#site-menu")!;
  const menuButton = () => header().querySelector<HTMLButtonElement>("button[aria-controls]")!;
  const closeButton = () =>
    menu().querySelector<HTMLButtonElement>('button[aria-label="Close the menu"]')!;
  const headerContactLink = () => header().querySelector<HTMLAnchorElement>("a.bar-write")!;
  const menuContactLink = () =>
    menu().querySelector<HTMLAnchorElement>('.sheet-foot a[href="/#contact"]');
  const menuLink = (name: string) =>
    Array.from(menu().querySelectorAll<HTMLAnchorElement>("nav a")).find((link) =>
      link.textContent?.includes(name)
    )!;
  const heading = (text: string) =>
    Array.from(element.querySelectorAll<HTMLElement>("main h1, main h2")).find(
      (h) => h.textContent === text
    )!;
  const pageOverflow = () => getComputedStyle(document.documentElement).overflowY;

  /** Polls until `condition` holds, for asynchronous browser work such as a dialog closing. */
  async function waitFor(condition: () => boolean): Promise<void> {
    for (let tries = 0; tries < 100 && !condition(); tries++) {
      await new Promise((resolve) => setTimeout(resolve, 10));
      fixture.detectChanges();
    }
  }
  const menuClosed = () => waitFor(() => menuButton().getAttribute("aria-expanded") === "false");

  describe("header", () => {
    beforeEach(render);

    it("links the wordmark with the full name to #home", () => {
      const wordmark = header().querySelector<HTMLAnchorElement>("a.wordmark")!;

      expect(wordmark.getAttribute("href")).toBe("/#home");
      expect(wordmark.querySelector(".wordmark-full")?.textContent).toBe("Felix Hollndonner");
    });

    it("lists the sections in plain words without Home", () => {
      const links = Array.from(header().querySelectorAll('nav[aria-label="Main"] a'));

      expect(links.map((link) => link.textContent?.trim())).toEqual([
        "About",
        "Work",
        "References",
        "Contact",
      ]);
    });

    it("shows a visible contact link at least 44px tall", () => {
      expect(headerContactLink().textContent?.trim()).toBe("Write to me");
      expect(headerContactLink().getAttribute("href")).toBe("/#contact");
      expect(headerContactLink().querySelector(".plaque")).not.toBeNull();
      expect(getComputedStyle(headerContactLink()).visibility).toBe("visible");
      expect(headerContactLink().getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
    });

    for (const where of [
      "entrance",
      "developer",
      "works",
      "works/kuechenschelle",
      "visitors-book",
    ]) {
      it(`shows the contact link at "${where}"`, () => {
        place.current.set(where);
        fixture.detectChanges();

        expect(headerContactLink().classList.contains("bar-write--away")).toBeFalse();
      });
    }

    it("hides the contact link at the contact section without changing its width", async () => {
      const width = headerContactLink().getBoundingClientRect().width;

      place.current.set("correspondence");
      fixture.detectChanges();

      expect(headerContactLink().classList.contains("bar-write--away")).toBeTrue();
      expect(headerContactLink().getBoundingClientRect().width).toBe(width);
      await waitFor(() => getComputedStyle(headerContactLink()).visibility === "hidden");
      expect(getComputedStyle(headerContactLink()).visibility).toBe("hidden");
    });

    it("shows the contact link again after leaving the contact section", () => {
      place.current.set("correspondence");
      fixture.detectChanges();
      place.current.set("visitors-book");
      fixture.detectChanges();

      expect(headerContactLink().classList.contains("bar-write--away")).toBeFalse();
    });

    it("focuses the contact heading when the contact link is followed", async () => {
      headerContactLink().click();
      await fixture.whenStable();

      expect(document.activeElement).toBe(heading("Write to me"));
      expect(TestBed.inject(Router).url).toBe("/#contact");
    });

    it("focuses main from the skip link", () => {
      const skip = element.querySelector<HTMLAnchorElement>("a.skip-link")!;

      skip.click();

      expect(document.activeElement).toBe(element.querySelector("main"));
    });
  });

  describe("scroll state", () => {
    beforeEach(render);

    it("starts at full height and observes the top sentinel", () => {
      expect(header().classList.contains("slim")).toBeFalse();
      expect(observer.observe).toHaveBeenCalledOnceWith(element.querySelector(".page-top")!);
    });

    it("makes the header and menu slim when the sentinel leaves the viewport", () => {
      reportPageTop(false);
      fixture.detectChanges();

      expect(header().classList.contains("slim")).toBeTrue();
      expect(menu().classList.contains("slim")).toBeTrue();
    });

    it("returns to full height back at the top", () => {
      reportPageTop(false);
      fixture.detectChanges();
      reportPageTop(true);
      fixture.detectChanges();

      expect(header().classList.contains("slim")).toBeFalse();
      expect(menu().classList.contains("slim")).toBeFalse();
    });

    it("uses the latest entry when several arrive at once", () => {
      reportPageTop(true, false);
      fixture.detectChanges();
      expect(header().classList.contains("slim")).toBeTrue();

      reportPageTop(false, true);
      fixture.detectChanges();
      expect(header().classList.contains("slim")).toBeFalse();
    });

    it("disconnects the observer on destroy", () => {
      fixture.destroy();

      expect(observer.disconnect).toHaveBeenCalledTimes(1);
    });
  });

  describe("mobile menu", () => {
    beforeEach(render);

    it("starts closed, with the ARIA state on the menu button", () => {
      expect(menu().open).toBeFalse();
      expect(menuButton().getAttribute("aria-expanded")).toBe("false");
      expect(menuButton().getAttribute("aria-controls")).toBe(menu().id);
      expect(menuButton().getAttribute("aria-haspopup")).toBe("dialog");
      expect(menuButton().getAttribute("aria-label")).toBe("Menu");
    });

    it("is labelled by its own heading", () => {
      const title = element.querySelector(`#${menu().getAttribute("aria-labelledby")}`);

      expect(title?.textContent).toBe("Menu");
      expect(menu().contains(title)).toBeTrue();
    });

    it("opens as a modal dialog and moves focus into it", () => {
      menuButton().focus();

      menuButton().click();
      fixture.detectChanges();

      expect(menu().open).toBeTrue();
      expect(menu().matches(":modal")).toBeTrue();
      expect(menuButton().getAttribute("aria-expanded")).toBe("true");
      expect(document.activeElement).toBe(closeButton());
    });

    it("locks document scrolling while open", () => {
      expect(pageOverflow()).not.toBe("hidden");

      menuButton().click();
      expect(pageOverflow()).toBe("hidden");

      closeButton().click();
      expect(pageOverflow()).not.toBe("hidden");
    });

    it("lists every section in plain words, including Home", () => {
      const rows = Array.from(
        menu().querySelectorAll<HTMLAnchorElement>('nav[aria-label="Main"] a')
      );

      expect(rows.map((row) => row.childNodes[0].textContent?.trim())).toEqual([
        "Home",
        "About",
        "Work",
        "References",
        "Contact",
      ]);
    });

    it("closes from the close button and returns focus to the menu button", async () => {
      menuButton().focus();
      menuButton().click();

      closeButton().click();
      await menuClosed();

      expect(menu().open).toBeFalse();
      expect(menuButton().getAttribute("aria-expanded")).toBe("false");
      expect(document.activeElement).toBe(menuButton());
    });

    it("does not block Escape and returns focus on close", async () => {
      menuButton().focus();
      menuButton().click();

      // Escape on a modal dialog fires cancel and then, unless that is prevented, close()
      const allowed = menu().dispatchEvent(new Event("cancel", { cancelable: true }));
      menu().close();
      await menuClosed();

      expect(allowed).toBeTrue();
      expect(menuButton().getAttribute("aria-expanded")).toBe("false");
      expect(document.activeElement).toBe(menuButton());
    });

    it("reopens after being closed", async () => {
      menuButton().click();
      closeButton().click();
      await menuClosed();

      menuButton().click();
      fixture.detectChanges();

      expect(menu().open).toBeTrue();
      expect(menuButton().getAttribute("aria-expanded")).toBe("true");
    });

    it("closes on link click, navigates and focuses the section heading", async () => {
      menuButton().focus();
      menuButton().click();

      menuLink("Work").click();
      expect(menu().open).toBeFalse();
      await fixture.whenStable();
      await menuClosed();

      expect(TestBed.inject(Router).url).toBe("/#projects");
      expect(document.activeElement).toBe(heading("The Works"));
      expect(menuButton().getAttribute("aria-expanded")).toBe("false");
      expect(pageOverflow()).not.toBe("hidden");
    });

    it("shows a filled contact link at the bottom that closes the menu", async () => {
      menuButton().click();
      fixture.detectChanges();
      expect(menuContactLink()?.textContent?.trim()).toBe("Write to me");
      expect(menuContactLink()?.classList.contains("plaque")).toBeTrue();
      expect(menuContactLink()!.getBoundingClientRect().height).toBeGreaterThanOrEqual(48);

      menuContactLink()!.click();
      expect(menu().open).toBeFalse();
      await fixture.whenStable();

      expect(document.activeElement).toBe(heading("Write to me"));
    });

    it("omits the contact link at the contact section", () => {
      place.current.set("correspondence");
      fixture.detectChanges();

      expect(menuContactLink()).toBeNull();
    });

    it("shows the gallery button after the contact link and closes on switch", () => {
      const switchTo = spyOn(TestBed.inject(ViewModeService), "switchTo").and.resolveTo(true);
      menuButton().click();
      fixture.detectChanges();
      const door = menu().querySelector<HTMLButtonElement>("app-gallery-door button")!;

      expect(door.textContent?.trim()).toBe("Walk the 3D gallery");
      expect(
        menuContactLink()!.compareDocumentPosition(door) & Node.DOCUMENT_POSITION_FOLLOWING
      ).toBeTruthy();

      door.click();

      expect(switchTo).toHaveBeenCalledOnceWith("gallery");
      expect(menu().open).toBeFalse();
    });
  });

  describe("without WebGL", () => {
    beforeEach(async () => {
      environment.webgl = false;
      await render();
    });

    it("shows no gallery button in the bar or menu but keeps the contact link", () => {
      menuButton().click();
      fixture.detectChanges();

      expect(element.querySelector("app-view-switch button")).toBeNull();
      expect(element.querySelector("app-gallery-door button")).toBeNull();
      expect(menuContactLink()).not.toBeNull();
    });
  });

  describe("CV link", () => {
    const cvHref = CORRESPONDENCE.cvHref;
    const barCv = () => header().querySelector<HTMLAnchorElement>("app-cv-link a");
    const menuCv = () => menu().querySelector<HTMLAnchorElement>(".sheet-foot app-cv-link a");

    afterEach(() => (CORRESPONDENCE.cvHref = cvHref));

    it("shows CV in the bar with a descriptive aria-label", async () => {
      await render();

      expect(barCv()?.textContent).toBe("CV");
      expect(barCv()?.getAttribute("aria-label")).toBe("Download my CV (PDF)");
    });

    it("downloads the PDF without navigating or opening a tab", async () => {
      await render();

      expect(barCv()?.getAttribute("href")).toBe(cvHref);
      expect(barCv()?.hasAttribute("download")).toBeTrue();
      expect(barCv()?.hasAttribute("target")).toBeFalse();
    });

    it("sits between the section links and the contact link", async () => {
      await render();
      const follows = (first: Node, second: Node) =>
        !!(first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING);

      expect(follows(header().querySelector('nav[aria-label="Main"]')!, barCv()!)).toBeTrue();
      expect(follows(barCv()!, headerContactLink())).toBeTrue();
    });

    it("is a 44px target and does not change the bar height", async () => {
      await render();
      const box = barCv()!.getBoundingClientRect();

      expect(box.height).toBe(44);
      expect(box.width).toBeGreaterThanOrEqual(24);
      expect([80, 84]).toContain(
        header().querySelector(".bar-row")!.getBoundingClientRect().height
      );
    });

    it("stays visible at the contact section", async () => {
      await render();
      place.current.set("correspondence");
      fixture.detectChanges();

      expect(headerContactLink().classList.contains("bar-write--away")).toBeTrue();
      expect(barCv()).not.toBeNull();
      expect(getComputedStyle(barCv()!).visibility).toBe("visible");
    });

    it("appears spelled out in the menu between the contact link and gallery button", async () => {
      await render();
      menuButton().click();
      fixture.detectChanges();
      const foot = Array.from(menu().querySelector(".sheet-foot")!.children).map((child) =>
        child.tagName.toLowerCase()
      );

      expect(foot).toEqual(["a", "app-cv-link", "app-gallery-door"]);
      expect(menuCv()?.textContent?.trim()).toBe("Download my CV (PDF)");
      expect(menuCv()?.hasAttribute("aria-label")).toBeFalse();
      expect(menuCv()?.getAttribute("href")).toBe(cvHref);
      expect(menuCv()?.hasAttribute("download")).toBeTrue();
      expect(menuCv()!.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
    });

    it("closes the menu on click without preventing the download", async () => {
      await render();
      menuButton().click();
      fixture.detectChanges();
      const followed: boolean[] = [];
      // Records whether anything cancelled the click, then cancels it so the file is not fetched
      menuCv()!.addEventListener("click", (event) => {
        followed.push(event.defaultPrevented);
        event.preventDefault();
      });

      menuCv()!.click();

      expect(followed).toEqual([false]);
      expect(menu().open).toBeFalse();
    });

    it("is absent from bar and menu and takes no space when there is no CV", async () => {
      CORRESPONDENCE.cvHref = null;
      await render();
      menuButton().click();
      fixture.detectChanges();

      expect(element.querySelector("a[download]")).toBeNull();
      expect(element.textContent).not.toContain("CV");
      expect(
        Array.from(element.querySelectorAll("app-cv-link")).map(
          (host) => getComputedStyle(host).display
        )
      ).toEqual(["none", "none"]);
      expect(menuContactLink()).not.toBeNull();
    });
  });

  describe("arriving from the gallery exit", () => {
    it("treats the exit as part of the contact section", async () => {
      place.current.set("correspondence/exit");
      await render();

      expect(headerContactLink().classList.contains("bar-write--away")).toBeTrue();
      menuButton().click();
      fixture.detectChanges();
      expect(menuContactLink()).toBeNull();
    });
  });
});
