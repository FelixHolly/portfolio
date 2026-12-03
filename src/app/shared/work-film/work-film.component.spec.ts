import { ComponentFixture, TestBed } from "@angular/core/testing";
import { WorkFilm } from "../../core/content/work.model";
import { WorkFilmComponent } from "./work-film.component";

const FILM: WorkFilm = {
  src: "assets/works/piece-film.webm",
  description: "A visit to the site, from home page to recipe.",
};

describe("WorkFilmComponent", () => {
  let fixture: ComponentFixture<WorkFilmComponent>;
  let video: HTMLVideoElement;

  beforeEach(() => {
    fixture = TestBed.createComponent(WorkFilmComponent);
    fixture.componentRef.setInput("film", FILM);
    fixture.componentRef.setInput("poster", "assets/works/piece.webp");
    fixture.detectChanges();
    video = fixture.nativeElement.querySelector("video");
  });

  it("renders the video with native controls", () => {
    expect(video.controls).toBeTrue();
    expect(video.getAttribute("src")).toBe(FILM.src);
  });

  it("does not autoplay, loop or preload", () => {
    expect(video.autoplay).toBeFalse();
    expect(video.hasAttribute("autoplay")).toBeFalse();
    expect(video.loop).toBeFalse();
    expect(video.preload).toBe("none");
    expect(video.paused).toBeTrue();
  });

  it("is muted and plays inline", () => {
    expect(video.muted).toBeTrue();
    expect(video.hasAttribute("muted")).toBeTrue();
    expect(video.hasAttribute("playsinline")).toBeTrue();
  });

  it("has a poster and uses the description as its accessible name", () => {
    expect(video.getAttribute("poster")).toBe("assets/works/piece.webp");
    expect(video.getAttribute("aria-label")).toBe(FILM.description);
  });

  it("has a figure caption", () => {
    const figure: HTMLElement = fixture.nativeElement.querySelector("figure");

    expect(figure.contains(video)).toBeTrue();
    expect(figure.querySelector("figcaption")?.textContent).toContain("Film");
  });

  it("updates when the film input changes", () => {
    fixture.componentRef.setInput("film", {
      src: "assets/works/other.webm",
      description: "Another film.",
    });
    fixture.detectChanges();

    expect(video.getAttribute("src")).toBe("assets/works/other.webm");
    expect(video.getAttribute("aria-label")).toBe("Another film.");
  });

  describe("unsupported formats", () => {
    let canPlayType: jasmine.Spy;

    function isShown(film: WorkFilm, canPlay: CanPlayTypeResult): boolean {
      canPlayType = spyOn(HTMLVideoElement.prototype, "canPlayType").and.returnValue(canPlay);
      const other = TestBed.createComponent(WorkFilmComponent);
      other.componentRef.setInput("film", film);
      other.componentRef.setInput("poster", "assets/works/piece.webp");
      other.detectChanges();
      return !other.nativeElement.classList.contains("hidden");
    }

    it("is visible when the format is playable", () => {
      expect(fixture.nativeElement.classList.contains("hidden")).toBeFalse();
    });

    it("is hidden when the format cannot be played", () => {
      expect(isShown(FILM, "")).toBeFalse();
      expect(canPlayType).toHaveBeenCalledOnceWith("video/webm");
    });

    it("stays visible when canPlayType returns maybe", () => {
      expect(isShown(FILM, "maybe")).toBeTrue();
    });

    it("checks the MIME type for the file extension", () => {
      expect(isShown({ ...FILM, src: "assets/works/piece-film.mp4" }, "")).toBeFalse();
      expect(canPlayType).toHaveBeenCalledOnceWith("video/mp4");
    });

    it("ignores a query string and fragment in the URL", () => {
      expect(isShown({ ...FILM, src: "assets/works/piece-film.webm?v=2#t=3" }, "")).toBeFalse();
      expect(canPlayType).toHaveBeenCalledOnceWith("video/webm");
    });

    it("stays visible for an unknown extension without checking", () => {
      expect(isShown({ ...FILM, src: "assets/works/piece-film.ogv" }, "")).toBeTrue();
      expect(canPlayType).not.toHaveBeenCalled();
    });
  });
});
