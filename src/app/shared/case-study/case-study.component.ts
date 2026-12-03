import { ChangeDetectionStrategy, Component, input } from "@angular/core";
import { CaseStudySection } from "../../core/content/work.model";

@Component({
  selector: "app-case-study",
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: "grid gap-x-10 gap-y-6" },
  templateUrl: "./case-study.component.html",
})
export class CaseStudyComponent {
  readonly sections = input.required<readonly CaseStudySection[]>();
  /** Heading level for section titles: one below the surrounding heading. */
  readonly headingLevel = input<3 | 4>(3);
}
