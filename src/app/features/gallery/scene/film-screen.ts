import { SRGBColorSpace, Texture, VideoTexture } from "three";
import { FramedPicture, hang } from "./exhibits";
import { coverFit } from "./textures";

/**
 * Plays a work's film as a video texture in its picture frame. No video is created or fetched
 * before the first `play`, so the film costs nothing until the user reaches it.
 */
export class FilmScreen {
  private video?: HTMLVideoElement;
  private texture?: VideoTexture;
  private still?: Texture;
  private hasFailed = false;

  constructor(
    readonly picture: FramedPicture["picture"],
    private readonly src: string,
    private readonly frameAspect: number,
    private readonly onChange: () => void,
    private readonly onLost: () => void
  ) {}

  get isPlaying(): boolean {
    return !!this.video && !this.hasFailed && !this.video.paused;
  }

  /** Shows `still` until the video's first frame, and again if the video fails. */
  hangStill(still: Texture): void {
    this.still = still;
    if (!this.texture) hang(this.picture, still);
  }

  play(): void {
    if (this.hasFailed) return;
    this.video ??= this.createVideo();
    if (this.video?.paused) this.video.play().catch(this.onPlayRejected);
  }

  /** Pauses on the current frame, which stays visible. */
  pause(): void {
    this.video?.pause();
  }

  dispose(): void {
    this.hasFailed = true;
    this.releaseVideo();
    this.still?.dispose();
  }

  private createVideo(): HTMLVideoElement | undefined {
    const video = document.createElement("video");
    if (!video.canPlayType("video/webm")) {
      this.fail();
      return undefined;
    }
    video.muted = true;
    video.loop = true;
    video.playsInline = true;
    video.addEventListener("playing", this.onPlaying);
    video.addEventListener("error", this.fail);
    video.src = this.src;
    return video;
  }

  private releaseVideo(): void {
    const video = this.video;
    if (video) {
      video.removeEventListener("playing", this.onPlaying);
      video.removeEventListener("error", this.fail);
      video.pause();
      // Removing src and reloading makes the browser release the download and the decoder
      video.removeAttribute("src");
      video.load();
    }
    this.texture?.dispose();
    this.texture = undefined;
  }

  private readonly onPlaying = (): void => {
    const video = this.video;
    if (!video || this.texture || this.hasFailed) return;
    this.texture = new VideoTexture(video);
    this.texture.colorSpace = SRGBColorSpace;
    coverFit(this.texture, this.frameAspect, video.videoWidth / video.videoHeight);
    hang(this.picture, this.texture);
    this.onChange();
  };

  // AbortError means a pause interrupted the start, which is expected. Other rejections are final,
  // as retrying would call play() again on every frame.
  private readonly onPlayRejected = (reason: unknown): void => {
    const isAbort = reason instanceof DOMException && reason.name === "AbortError";
    if (!isAbort) this.fail();
  };

  private readonly fail = (): void => {
    if (this.hasFailed) return;
    this.hasFailed = true;
    const wasShowingVideo = this.texture !== undefined;
    this.releaseVideo();
    // The video texture is disposed now, so the picture must stop referencing it
    if (wasShowingVideo && this.still) {
      hang(this.picture, this.still);
    } else if (wasShowingVideo) {
      this.picture.material.map = null;
      this.picture.material.needsUpdate = true;
    }
    this.onChange();
    this.onLost();
  };
}
