import { booleanAttribute, ChangeDetectionStrategy, Component, input } from "@angular/core";
import { CORRESPONDENCE } from "../../core/content/correspondence.content";
import { DownloadIconComponent } from "../icons/download.icon";

/** CV download link: compact "CV" for headers or a full menu row. Renders nothing without a CV. */
@Component({
  selector: "app-cv-link",
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DownloadIconComponent],
  host: { class: "inline-flex", "[class.hidden]": "!href" },
  template: `
    @if (href) {
      @if (spelledOut()) {
        <a class="cv-row" [href]="href" download>Download my CV (PDF)<app-icon-download /></a>
      } @else {
        <a class="cv-short" [href]="href" download aria-label="Download my CV (PDF)">CV</a>
      }
    }
  `,
  styleUrl: "./cv-link.component.scss",
})
export class CvLinkComponent {
  /** Renders the full label and icon as a menu row instead of the compact "CV". */
  readonly spelledOut = input(false, { transform: booleanAttribute });

  protected readonly href = CORRESPONDENCE.cvHref;
}
