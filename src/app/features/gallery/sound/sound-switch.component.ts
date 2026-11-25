import { ChangeDetectionStrategy, Component, inject } from "@angular/core";
import { GallerySound } from "./gallery-sound";

/** Turns the gallery's sound on and off. It renders nothing in a browser that cannot make any. */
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
