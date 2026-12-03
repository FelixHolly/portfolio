import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  inject,
  Injector,
  output,
  signal,
  viewChild,
} from "@angular/core";
import {
  AbstractControl,
  FormBuilder,
  ReactiveFormsModule,
  ValidationErrors,
  Validators,
} from "@angular/forms";
import { CORRESPONDENCE } from "../../core/content/correspondence.content";
import { EmailService } from "../../core/email/email.service";
import { ElsewhereComponent } from "./elsewhere.component";
import { EnvelopeComponent } from "./envelope.component";

type FieldName = "name" | "email" | "message";

/** Like Validators.required, but also rejects whitespace-only text. */
function notBlank(control: AbstractControl<string>): ValidationErrors | null {
  return control.value.trim() ? null : { blank: true };
}

@Component({
  selector: "app-letter",
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, ElsewhereComponent, EnvelopeComponent],
  templateUrl: "./letter.component.html",
  styleUrl: "./letter.component.scss",
})
export class LetterComponent {
  private readonly emailService = inject(EmailService);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly formElement = viewChild<ElementRef<HTMLFormElement>>("letter");
  private readonly messageField = viewChild<ElementRef<HTMLTextAreaElement>>("message");
  private readonly sentStatus = viewChild<ElementRef<HTMLElement>>("sentStatus");

  readonly posted = output<void>();

  readonly content = CORRESPONDENCE;
  /** Today's date in the user's locale, long format. */
  readonly date = new Intl.DateTimeFormat(undefined, { dateStyle: "long" }).format(new Date());
  readonly loading = signal(false);
  readonly submitted = signal(false);
  /** True after a failed send, until the next attempt. */
  readonly failed = signal(false);
  /** Email address of the sent message; while set, the envelope replaces the form. */
  readonly repliesTo = signal<string | null>(null);

  readonly form = inject(FormBuilder).nonNullable.group({
    message: ["", notBlank],
    name: ["", Validators.required],
    email: ["", [Validators.required, Validators.email]],
  });

  showError(field: FieldName): boolean {
    const control = this.form.controls[field];
    return control.invalid && (control.touched || this.submitted());
  }

  async send(): Promise<void> {
    this.submitted.set(true);

    if (this.form.invalid) {
      this.form.markAllAsTouched();
      // Focus after render, so screen readers announce the field together with its error.
      this.focusAfterRender(() =>
        this.formElement()?.nativeElement.querySelector<HTMLElement>(".ng-invalid[formControlName]")
      );
      return;
    }

    this.loading.set(true);
    this.failed.set(false);
    try {
      const letter = this.form.getRawValue();
      await this.emailService.sendContactEmail(letter);
      this.form.reset();
      this.submitted.set(false);
      this.repliesTo.set(letter.email);
      this.posted.emit();
      // The form is removed, so focus moves to the confirmation.
      this.focusAfterRender(() => this.sentStatus()?.nativeElement);
      // The envelope is shorter than the form and can end up partly under the fixed header.
      afterNextRender(() => this.host.nativeElement.scrollIntoView({ block: "nearest" }), {
        injector: this.injector,
      });
    } catch {
      this.failed.set(true);
      // Disabling the submit button during the send removed its focus.
      this.focusAfterRender(() =>
        this.formElement()?.nativeElement.querySelector<HTMLElement>("button[type=submit]")
      );
    } finally {
      this.loading.set(false);
    }
  }

  writeAnother(): void {
    this.repliesTo.set(null);
    this.focusAfterRender(() => this.messageField()?.nativeElement);
  }

  private focusAfterRender(findTarget: () => HTMLElement | null | undefined): void {
    afterNextRender(() => findTarget()?.focus(), { injector: this.injector });
  }
}
