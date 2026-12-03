import { ChangeDetectionStrategy, Component } from "@angular/core";
import { VISITOR_ENTRIES } from "../../../core/content/visitors-book.content";
import { RevealDirective } from "../../../shared/reveal/reveal.directive";
import { RoomLabelComponent } from "../../../shared/room-label/room-label.component";

@Component({
  selector: "app-visitors-book",
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RevealDirective, RoomLabelComponent],
  templateUrl: "./visitors-book.component.html",
  styleUrl: "./visitors-book.component.scss",
})
export class VisitorsBookComponent {
  readonly entries = VISITOR_ENTRIES;
  /** Distinct company names in entry order, for the board above the entries. */
  readonly companies = [...new Set(VISITOR_ENTRIES.map((entry) => entry.company))];
}
