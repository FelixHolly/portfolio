import { NgOptimizedImage } from "@angular/common";
import { ChangeDetectionStrategy, Component, input } from "@angular/core";

/** Decorative envelope shown after a message is sent, addressed to the given name and room. */
@Component({
  selector: "app-letter-envelope",
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NgOptimizedImage],
  templateUrl: "./envelope.component.html",
  styleUrl: "./envelope.component.scss",
})
export class EnvelopeComponent {
  readonly name = input.required<string>();
  readonly room = input.required<string>();
}
