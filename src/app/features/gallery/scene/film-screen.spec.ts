import {
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  SRGBColorSpace,
  Texture,
  VideoTexture,
} from "three";
import { FilmScreen } from "./film-screen";

/** Video element stub that never touches the network and resolves or rejects play() as told. */
function fakeVideo(options: { supported?: boolean; refuse?: DOMException } = {}): HTMLVideoElement {
  const video = document.createElement("video");
  let paused = true;
  Object.defineProperty(video, "paused", { get: () => paused });
  Object.defineProperty(video, "videoWidth", { get: () => 1280 });
  Object.defineProperty(video, "videoHeight", { get: () => 800 });
  // The real setter would start a download
  Object.defineProperty(video, "src", { writable: true, value: "" });
  spyOn(video, "canPlayType").and.returnValue(options.supported === false ? "" : "maybe");
  spyOn(video, "load");
  spyOn(video, "play").and.callFake(() => {
    paused = false;
    if (!options.refuse) return Promise.resolve();
    paused = true;
    return Promise.reject(options.refuse);
  });
  spyOn(video, "pause").and.callFake(() => {
    paused = true;
  });
  return video;
}

describe("FilmScreen", () => {
  let picture: Mesh<PlaneGeometry, MeshBasicMaterial>;
  let changed: jasmine.Spy;
  let lost: jasmine.Spy;
  let create: jasmine.Spy;
  let video: HTMLVideoElement;
  let screen: FilmScreen;

  function build(options: Parameters<typeof fakeVideo>[0] = {}): void {
    video = fakeVideo(options);
    create = spyOn(document, "createElement").withArgs("video").and.returnValue(video);
    create.and.callThrough();
    picture = new Mesh(new PlaneGeometry(2.4, 1.5), new MeshBasicMaterial({ color: 0x1b1b1f }));
    changed = jasmine.createSpy("changed");
    lost = jasmine.createSpy("lost");
    screen = new FilmScreen(picture, "assets/works/film.webm", 1.6, changed, lost);
  }

  afterEach(() => screen.dispose());

  it("creates no video until the first play", () => {
    build();

    expect(create).not.toHaveBeenCalled();
    expect(screen.isPlaying).toBeFalse();

    screen.pause();
    expect(create).not.toHaveBeenCalled();
  });

  it("creates a muted, looping, inline video on the first play", () => {
    build();

    screen.play();

    expect(create).toHaveBeenCalledOnceWith("video");
    expect(video.src).toBe("assets/works/film.webm");
    expect(video.muted).toBeTrue();
    expect(video.loop).toBeTrue();
    expect(video.playsInline).toBeTrue();
    expect(video.play).toHaveBeenCalledTimes(1);
    expect(screen.isPlaying).toBeTrue();
  });

  it("reuses the video and does not restart one that is already playing", () => {
    build();

    screen.play();
    screen.play();

    expect(create).toHaveBeenCalledTimes(1);
    expect(video.play).toHaveBeenCalledTimes(1);
  });

  it("shows the still until the video's first frame", () => {
    build();
    const still = new Texture();
    screen.hangStill(still);

    screen.play();

    expect(picture.material.map).toBe(still);
  });

  it("replaces the still with an uncropped sRGB video texture once playing", () => {
    build();
    screen.hangStill(new Texture());
    screen.play();

    video.dispatchEvent(new Event("playing"));

    const map = picture.material.map as VideoTexture;
    expect(map.isVideoTexture).toBeTrue();
    expect(map.image).toBe(video);
    expect(map.colorSpace).toBe(SRGBColorSpace);
    expect(map.repeat.x).toBeCloseTo(1, 6);
    expect(map.repeat.y).toBeCloseTo(1, 6);
    expect(picture.material.color.getHex()).toBe(0xdedede);
    expect(changed).toHaveBeenCalledTimes(1);
  });

  it("creates a single texture however often the video resumes", () => {
    build();
    screen.play();
    video.dispatchEvent(new Event("playing"));
    const first = picture.material.map;

    screen.pause();
    screen.play();
    video.dispatchEvent(new Event("playing"));

    expect(picture.material.map).toBe(first);
  });

  it("keeps the last frame when paused, and resumes", () => {
    build();
    screen.play();
    video.dispatchEvent(new Event("playing"));
    const film = picture.material.map;

    screen.pause();

    expect(screen.isPlaying).toBeFalse();
    expect(picture.material.map).toBe(film);

    screen.play();
    expect(video.play).toHaveBeenCalledTimes(2);
    expect(screen.isPlaying).toBeTrue();
  });

  it("does not let a late still replace a video that is already showing", () => {
    build();
    screen.play();
    video.dispatchEvent(new Event("playing"));
    const film = picture.material.map;

    screen.hangStill(new Texture());

    expect(picture.material.map).toBe(film);
  });

  it("keeps the still and reports the loss once when WebM is unsupported", () => {
    build({ supported: false });
    const still = new Texture();
    screen.hangStill(still);

    screen.play();
    screen.play();

    expect(video.play).not.toHaveBeenCalled();
    expect(create).toHaveBeenCalledTimes(1);
    expect(screen.isPlaying).toBeFalse();
    expect(picture.material.map).toBe(still);
    expect(lost).toHaveBeenCalledTimes(1);
  });

  it("returns to the still when the video fails to load", () => {
    build();
    const still = new Texture();
    screen.hangStill(still);
    screen.play();

    video.dispatchEvent(new Event("error"));

    expect(screen.isPlaying).toBeFalse();
    expect(picture.material.map).toBe(still);
    expect(changed).toHaveBeenCalled();
    expect(lost).toHaveBeenCalledTimes(1);
  });

  it("releases the video as soon as it fails, not only on dispose", () => {
    build();
    screen.play();

    video.dispatchEvent(new Event("error"));

    expect(video.pause).toHaveBeenCalled();
    expect(video.load).toHaveBeenCalledTimes(1);
  });

  it("clears the map instead of keeping a disposed texture when no still has loaded", () => {
    build();
    screen.play();
    video.dispatchEvent(new Event("playing"));
    const freed = jasmine.createSpy("freed");
    picture.material.map!.addEventListener("dispose", freed);

    video.dispatchEvent(new Event("error"));

    expect(freed).toHaveBeenCalledTimes(1);
    expect(picture.material.map).toBeNull();

    const still = new Texture();
    screen.hangStill(still);
    expect(picture.material.map).toBe(still);
  });

  it("does not report a loss for a video that plays normally", () => {
    build();
    screen.play();
    video.dispatchEvent(new Event("playing"));
    screen.pause();
    screen.play();

    expect(lost).not.toHaveBeenCalled();
  });

  it("returns to the still when a started video fails, and does not retry", () => {
    build();
    const still = new Texture();
    screen.hangStill(still);
    screen.play();
    video.dispatchEvent(new Event("playing"));

    video.dispatchEvent(new Event("error"));
    screen.play();

    expect(picture.material.map).toBe(still);
    expect(video.play).toHaveBeenCalledTimes(1);
    expect(screen.isPlaying).toBeFalse();
  });

  it("gives up after play() is rejected instead of retrying every frame", async () => {
    build({ refuse: new DOMException("not allowed", "NotAllowedError") });

    screen.play();
    await Promise.resolve();
    screen.play();
    screen.play();

    expect(video.play).toHaveBeenCalledTimes(1);
    expect(screen.isPlaying).toBeFalse();
    expect(lost).toHaveBeenCalledTimes(1);
  });

  it("treats an AbortError from play() as routine and plays again later", async () => {
    build({ refuse: new DOMException("interrupted", "AbortError") });

    screen.play();
    await Promise.resolve();
    screen.play();

    expect(video.play).toHaveBeenCalledTimes(2);
    expect(lost).not.toHaveBeenCalled();
  });

  it("stops the video and frees it, its texture and the still on dispose", () => {
    build();
    const still = new Texture();
    const stillFreed = jasmine.createSpy("stillFreed");
    still.addEventListener("dispose", stillFreed);
    screen.hangStill(still);
    screen.play();
    video.dispatchEvent(new Event("playing"));
    const filmFreed = jasmine.createSpy("filmFreed");
    picture.material.map!.addEventListener("dispose", filmFreed);

    screen.dispose();

    expect(video.pause).toHaveBeenCalled();
    expect(video.hasAttribute("src")).toBeFalse();
    expect(video.load).toHaveBeenCalledTimes(1);
    expect(filmFreed).toHaveBeenCalledTimes(1);
    expect(stillFreed).toHaveBeenCalledTimes(1);
    expect(screen.isPlaying).toBeFalse();
  });

  it("ignores video events and play calls once disposed", () => {
    build();
    screen.play();
    screen.dispose();
    changed.calls.reset();

    video.dispatchEvent(new Event("playing"));
    video.dispatchEvent(new Event("error"));
    screen.play();

    expect(picture.material.map).toBeNull();
    expect(changed).not.toHaveBeenCalled();
    expect(lost).not.toHaveBeenCalled();
    expect(video.play).toHaveBeenCalledTimes(1);
  });

  it("can be disposed without ever having played", () => {
    build();

    expect(() => screen.dispose()).not.toThrow();
    expect(create).not.toHaveBeenCalled();
  });
});
