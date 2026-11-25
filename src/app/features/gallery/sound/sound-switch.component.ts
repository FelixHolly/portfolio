import { ChangeDetectionStrategy, Component, inject } from "@angular/core";
import { GallerySound } from "./gallery-sound";

/** Renders nothing in a browser that cannot make a sound. */
@Component({
  selector: "app-sound-switch",
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: "inline-flex", "[class.hidden]": "!sound.offered" },
  templateUrl: "./sound-switch.component.html",
  styleUrl: "./sound-switch.component.scss",
})
export class SoundSwitchComponent {
  protected readonly sound = inject(GallerySound);
}
