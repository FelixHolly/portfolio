import { ChangeDetectionStrategy, Component, computed, input, output } from "@angular/core";
import { ROOMS } from "../../../core/place/places";

/** Header navigation with one button per room and the current room's name. */
@Component({
  selector: "app-floor-plan",
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: "./floor-plan.component.html",
  styleUrl: "./floor-plan.component.scss",
})
export class FloorPlanComponent {
  /** Id of the current room. */
  readonly current = input.required<string>();
  /** Emits the id of the room whose button was clicked. */
  readonly visit = output<string>();

  readonly rooms = ROOMS;
  readonly caption = computed(() => {
    const room = ROOMS.find((candidate) => candidate.id === this.current()) ?? ROOMS[0];
    return room.numeral ? `Room ${room.numeral} · ${room.name}` : room.name;
  });
}
