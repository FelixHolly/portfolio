import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DOCUMENT,
  inject,
  input,
} from "@angular/core";
import { WorkFilm } from "../../core/content/work.model";

/** MIME type per file extension, for canPlayType(). */
const VIDEO_TYPES: Readonly<Record<string, string | undefined>> = {
  webm: "video/webm",
  mp4: "video/mp4",
};

/** File extension of a URL, ignoring any query string or fragment. */
function fileExtension(url: string): string {
  const path = url.split(/[?#]/)[0];
  return path.split(".").pop() ?? "";
}

@Component({
  selector: "app-work-film",
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: "block", "[class.hidden]": "isUnplayable()" },
  template: `
    <figure>
      <video
        class="block w-full aspect-[16/10] bg-graphite border border-gold/30"
        controls
        muted
        playsinline
        preload="none"
        [muted]="true"
        [src]="film().src"
        [poster]="poster()"
        [attr.aria-label]="film().description"
      ></video>
      <figcaption class="exhibit-caption">Film · Silent screen recording</figcaption>
    </figure>
  `,
})
export class WorkFilmComponent {
  private readonly probe = inject(DOCUMENT).createElement("video");

  readonly film = input.required<WorkFilm>();
  readonly poster = input.required<string>();

  /** True when the browser reports it cannot play the film's format; the component then hides. */
  protected readonly isUnplayable = computed(() => {
    const type = VIDEO_TYPES[fileExtension(this.film().src)];
    return type !== undefined && this.probe.canPlayType(type) === "";
  });
}
