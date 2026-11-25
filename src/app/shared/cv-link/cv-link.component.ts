import { booleanAttribute, ChangeDetectionStrategy, Component, input } from "@angular/core";
import { CORRESPONDENCE } from "../../core/content/correspondence.content";
import { DownloadIconComponent } from "../icons/download.icon";

/** The CV as a download: two letters in a header, or spelled out as a row of a menu. Without a CV it renders nothing. */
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
  /** Says what the link does in full, where there is a line to itself for it. */
  readonly spelledOut = input(false, { transform: booleanAttribute });

  protected readonly href = CORRESPONDENCE.cvHref;
}
