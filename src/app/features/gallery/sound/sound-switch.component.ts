import { ChangeDetectionStrategy, Component, inject } from "@angular/core";
import { GallerySound } from "./gallery-sound";

/** Header toggle for the gallery sound; hidden where the browser has no Web Audio API. */
@Component({
  selector: "app-sound-switch",
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: "inline-flex", "[class.hidden]": "!sound.isSupported" },
  templateUrl: "./sound-switch.component.html",
  styleUrl: "./sound-switch.component.scss",
})
export class SoundSwitchComponent {
  protected readonly sound = inject(GallerySound);
}
