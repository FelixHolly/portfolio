import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { Room } from "../../../core/place/places";

/**
 * Full-screen card with a room's numeral and name, shown on entering the room. It is hidden from
 * assistive technology because the header and the stop's label give the same information.
 */
@Component({
  selector: "app-room-title",
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: "./room-title.component.scss",
  host: { "aria-hidden": "true", "[class.shown]": "shown()" },
  template: `
    @for (room of rooms(); track room.id) {
      <div class="card" animate.enter="arrives" animate.leave="leaves">
        <p class="numeral">{{ room.numeral }}</p>
        <span class="rule"></span>
        <p class="name">{{ room.name }}</p>
      </div>
    }
  `,
})
export class RoomTitleComponent {
  readonly room = input<Room | null>(null);
  readonly shown = input(false);
  /** An array, so a room change renders a new card and the old and new titles can cross-fade. */
  readonly rooms = computed(() => {
    const room = this.room();
    return room ? [room] : [];
  });
}
