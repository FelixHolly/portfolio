import { ComponentFixture, TestBed } from "@angular/core/testing";
import { CORRESPONDENCE } from "../../core/content/correspondence.content";
import { EmailService } from "../../core/email/email.service";
import { LetterComponent } from "./letter.component";

describe("LetterComponent", () => {
  let fixture: ComponentFixture<LetterComponent>;
  let component: LetterComponent;
  let element: HTMLElement;
  let email: jasmine.SpyObj<EmailService>;
  let posted: jasmine.Spy;

  const VALID = { name: "Ada Lovelace", email: "ada@example.com", message: "Hello" };
  const FIELDS = ["letter-message", "letter-name", "letter-email"];

  beforeEach(() => {
    email = jasmine.createSpyObj<EmailService>("EmailService", ["sendContactEmail"]);
    posted = jasmine.createSpy("posted");

    TestBed.configureTestingModule({ providers: [{ provide: EmailService, useValue: email }] });
    fixture = TestBed.createComponent(LetterComponent);
    component = fixture.componentInstance;
    component.posted.subscribe(posted);
    fixture.detectChanges();
    element = fixture.nativeElement;
  });

  function errors(): string[] {
    return Array.from(element.querySelectorAll("[id$='-error']")).map((node) =>
      node.textContent!.trim()
    );
  }

  function text(node: Element | null | undefined): string {
    return (node?.textContent ?? "").replace(/\s+/g, " ").trim();
  }

  function sheet(): HTMLElement {
    return element.querySelector<HTMLElement>(".sheet")!;
  }

  function sendButton(): HTMLButtonElement {
    return element.querySelector<HTMLButtonElement>("form button[type=submit]")!;
  }

  function message(): HTMLTextAreaElement {
    return element.querySelector<HTMLTextAreaElement>("#letter-message")!;
  }

  function precedes(earlier: Node, later: Node): boolean {
    return !!(earlier.compareDocumentPosition(later) & Node.DOCUMENT_POSITION_FOLLOWING);
  }

  async function send(): Promise<void> {
    await component.send();
    fixture.detectChanges();
    await fixture.whenStable();
  }

  async function sendValid(): Promise<void> {
    email.sendContactEmail.and.resolveTo();
    component.form.setValue(VALID);
    await send();
  }

  describe("form layout", () => {
    it("has a single h2 heading before the sheet", () => {
      const headings = element.querySelectorAll("h1, h2, h3, h4");

      expect(headings.length).toBe(1);
      expect(headings[0].tagName).toBe("H2");
      expect(text(headings[0])).toBe("Write to me");
      expect(element.firstElementChild).toBe(headings[0]);
      expect(sheet().contains(headings[0])).toBeFalse();
    });

    it("shows today's date in long format", () => {
      const today = new Intl.DateTimeFormat(undefined, { dateStyle: "long" }).format(new Date());

      expect(text(sheet().querySelector(".date"))).toBe(today);
    });

    it("labels the message with the salutation and ends with the signature fields", () => {
      const label = element.querySelector('label[for="letter-message"]')!;
      const order = Array.from(element.querySelectorAll("[formControlName]")).map(
        (field) => field.id
      );

      expect(label.textContent).toContain("Dear Felix,");
      expect(label.textContent).toContain("your message");
      expect(order).toEqual(FIELDS);
      expect(text(sheet().querySelector(".closing p"))).toBe("Kind regards,");
    });

    it("uses the invitation as the message placeholder", () => {
      expect(message().placeholder).toBe(
        "Hiring for a role, or want to talk a project through? A few lines are enough."
      );
      expect(message().placeholder).toBe(CORRESPONDENCE.invitation);
    });

    it("places each signature field's label after the field", () => {
      for (const [id, words, autocomplete] of [
        ["letter-name", "Your name", "name"],
        ["letter-email", "Your email, so I can reply", "email"],
      ]) {
        const field = element.querySelector<HTMLInputElement>(`#${id}`)!;
        const label = element.querySelector(`label[for="${id}"]`)!;

        expect(text(label)).withContext(id).toBe(words);
        expect(precedes(field, label)).withContext(id).toBeTrue();
        expect(field.autocomplete).withContext(id).toBe(autocomplete);
      }
      expect(element.querySelector<HTMLInputElement>("#letter-email")!.type).toBe("email");
    });

    it("has nothing on the sheet but the form fields and their text", () => {
      expect(sheet().querySelector("img, svg, button, a, h2, [type=radio]")).toBeNull();
      expect(sheet().querySelectorAll("input, textarea").length).toBe(3);
      expect(text(sheet())).not.toMatch(/Re:|P\.S\.|circle/);
      expect(text(sheet())).not.toContain(CORRESPONDENCE.room);
    });

    it("shows no envelope or stamp before sending", () => {
      expect(element.querySelector(".stamp")).toBeNull();
      expect(element.querySelector("app-letter-envelope")).toBeNull();
    });

    it("lists the CV and profile links below the sheet and no email address", () => {
      const contactLinks = element.querySelector("app-contact-links")!;
      const [cv, ...links] = Array.from(contactLinks.querySelectorAll("a"));

      expect(text(contactLinks)).toBe(
        "Or download my CV, or find me on LinkedIn (opens in a new tab) or GitHub (opens in a new tab)."
      );
      expect(precedes(sheet(), contactLinks)).toBeTrue();
      expect(sheet().contains(contactLinks)).toBeFalse();
      expect(cv.getAttribute("href")).toBe("assets/felix-hollndonner-resume.pdf");
      expect(cv.hasAttribute("download")).toBeTrue();
      expect(links.map((link) => link.getAttribute("href"))).toEqual(
        CORRESPONDENCE.links.map((link) => link.href)
      );
      expect(
        links.every((link) => link.target === "_blank" && link.rel === "noopener noreferrer")
      ).toBeTrue();
      expect(element.querySelector('a[href^="mailto:"]')).toBeNull();
      expect(element.textContent).not.toMatch(/[\w.]+@[\w-]+\.\w+/);
    });
  });

  describe("validation", () => {
    it("shows no errors before any interaction", () => {
      expect(errors()).toEqual([]);
      expect(element.querySelector('[role="alert"]')).toBeNull();
    });

    it("rejects an empty form with three errors in order and focuses the message", async () => {
      await send();

      expect(errors()).toEqual([
        "Write a line or two first",
        "Add your name",
        "Enter a valid email address",
      ]);
      expect(email.sendContactEmail).not.toHaveBeenCalled();
      expect(posted).not.toHaveBeenCalled();
      expect(document.activeElement?.id).toBe("letter-message");
    });

    it("focuses the first invalid field", async () => {
      component.form.setValue({ ...VALID, name: "" });

      await send();

      expect(errors()).toEqual(["Add your name"]);
      expect(document.activeElement?.id).toBe("letter-name");
    });

    it("shows a field's error on blur before any submit", () => {
      const name = element.querySelector<HTMLInputElement>("#letter-name")!;

      name.dispatchEvent(new Event("blur"));
      fixture.detectChanges();

      expect(errors()).toEqual(["Add your name"]);
    });

    it("links each error to its field via aria-describedby and places it after it", async () => {
      await send();

      for (const id of FIELDS) {
        const field = element.querySelector<HTMLElement>(`#${id}`)!;
        const error = element.querySelector(`#${field.getAttribute("aria-describedby")}`)!;

        expect(field.getAttribute("aria-invalid")).withContext(id).toBe("true");
        expect(error).withContext(id).not.toBeNull();
        expect(precedes(field, error)).withContext(id).toBeTrue();
      }
    });

    it("places a signature field's error between the field and its label", async () => {
      await send();

      for (const id of ["letter-name", "letter-email"]) {
        const field = element.querySelector<HTMLElement>(`#${id}`)!;
        const label = element.querySelector(`label[for="${id}"]`)!;

        expect(field.nextElementSibling?.id).withContext(id).toBe(`${id}-error`);
        expect(field.nextElementSibling?.nextElementSibling).withContext(id).toBe(label);
      }
    });

    it("marks no field invalid when the form is valid", () => {
      component.form.setValue(VALID);
      fixture.detectChanges();

      for (const id of FIELDS) {
        const field = element.querySelector<HTMLElement>(`#${id}`)!;
        expect(field.getAttribute("aria-invalid")).withContext(id).toBe("false");
        expect(field.hasAttribute("aria-describedby")).withContext(id).toBeFalse();
      }
    });

    for (const blank of ["", "   ", "\n\t "]) {
      it(`rejects the blank message ${JSON.stringify(blank)}`, async () => {
        component.form.setValue({ ...VALID, message: blank });

        await send();

        expect(errors()).toEqual(["Write a line or two first"]);
        expect(email.sendContactEmail).not.toHaveBeenCalled();
      });
    }

    for (const value of ["Hi", "I'm hiring for ", "  a line with space around it  "]) {
      it(`accepts the message ${JSON.stringify(value)}`, async () => {
        email.sendContactEmail.and.resolveTo();
        component.form.setValue({ ...VALID, message: value });

        await send();

        expect(email.sendContactEmail).toHaveBeenCalledOnceWith({ ...VALID, message: value });
      });
    }

    for (const bad of ["plain", "a@", "@b.co", "a b@c.de"]) {
      it(`rejects the malformed address "${bad}"`, async () => {
        component.form.setValue({ ...VALID, email: bad });

        await send();

        expect(errors()).toEqual(["Enter a valid email address"]);
        expect(email.sendContactEmail).not.toHaveBeenCalled();
      });
    }
  });

  describe("submit button", () => {
    it("is a plaque button after the sheet, named by its text", () => {
      const button = sendButton();

      expect(text(button)).toBe("Send the letter");
      expect(button.classList.contains("plaque")).toBeTrue();
      expect(button.hasAttribute("aria-label")).toBeFalse();
      expect(button.querySelector("svg, img")).toBeNull();
      expect(button.disabled).toBeFalse();
      expect(sheet().contains(button)).toBeFalse();
      expect(precedes(sheet(), button)).toBeTrue();
      expect(element.querySelectorAll("button").length).toBe(1);
    });

    it("follows the signature fields in tab order, before the links", () => {
      const stops = Array.from(
        element.querySelectorAll<HTMLElement>("textarea, input, button, a")
      ).map((stop) => stop.id || stop.tagName);

      expect(stops).toEqual([
        "letter-message",
        "letter-name",
        "letter-email",
        "BUTTON",
        "A",
        "A",
        "A",
      ]);
      expect(element.querySelector("[tabindex]")).toBeNull();
    });

    it("calls send() when the form is submitted", () => {
      const sent = spyOn(component, "send");

      element.querySelector("form")!.dispatchEvent(new Event("submit"));

      expect(sent).toHaveBeenCalledTimes(1);
    });

    it("is disabled and reads Sending while a send is in progress", () => {
      component.loading.set(true);
      fixture.detectChanges();

      expect(sendButton().disabled).toBeTrue();
      expect(text(sendButton())).toBe("Sending");
    });
  });

  describe("sending", () => {
    it("passes the name, email and message unchanged to the email service", async () => {
      await sendValid();

      expect(email.sendContactEmail).toHaveBeenCalledOnceWith(VALID);
      expect(Object.keys(email.sendContactEmail.calls.mostRecent().args[0]).sort()).toEqual([
        "email",
        "message",
        "name",
      ]);
    });

    it("emits posted once and replaces the form with a focused confirmation", async () => {
      await sendValid();

      const status = element.querySelector<HTMLElement>('[role="status"]')!;
      expect(posted).toHaveBeenCalledTimes(1);
      expect(element.querySelector("form")).toBeNull();
      expect(sheet()).toBeNull();
      expect(text(element.querySelector(`#${status.getAttribute("aria-labelledby")}`))).toBe(
        "Your letter is on its way."
      );
      expect(status.textContent).toContain("I will write back to ada@example.com.");
      expect(document.activeElement).toBe(status);
      expect(component.loading()).toBeFalse();
    });

    it("scrolls the component into view after sending", async () => {
      const scrolled = spyOn(element, "scrollIntoView");

      await sendValid();

      expect(scrolled).toHaveBeenCalledOnceWith({ block: "nearest" });
    });

    it("shows a decorative envelope with an accessible address and no controls", async () => {
      await sendValid();

      const envelope = element.querySelector("app-letter-envelope")!;
      const stamp = envelope.querySelector(".stamp")!;
      expect(text(envelope.querySelector(".address"))).toBe(
        "An envelope addressed to Felix Hollndonner, Room IV, Correspondence"
      );
      expect(stamp.getAttribute("aria-hidden")).toBe("true");
      expect(stamp.querySelector("img")?.getAttribute("alt")).toBe("");
      expect(text(stamp)).toBe("");
      expect(envelope.querySelector("svg.postmark")?.getAttribute("aria-hidden")).toBe("true");
      expect(envelope.querySelectorAll("svg").length).toBe(1);
      expect(envelope.querySelector("a, button, input")).toBeNull();
      expect(precedes(envelope, element.querySelector('[role="status"]')!)).toBeTrue();
    });

    it("keeps the heading above the envelope and the contact links below it", async () => {
      const heading = element.querySelector("h2");

      await sendValid();

      expect(element.querySelector("h2")).toBe(heading);
      expect(element.querySelectorAll("h1, h2, h3, h4").length).toBe(1);
      expect(element.querySelectorAll("app-contact-links a").length).toBe(
        CORRESPONDENCE.links.length + 1
      );
      expect(element.textContent!.replace("ada@example.com", "")).not.toMatch(/[\w.]+@[\w-]+\.\w+/);
    });

    it("resets to an empty form from the confirmation and focuses the message", async () => {
      await sendValid();
      const writeAnother = element.querySelector<HTMLButtonElement>("button")!;
      expect(text(writeAnother)).toBe("Write another letter");
      expect(writeAnother.type).toBe("button");

      writeAnother.click();
      fixture.detectChanges();
      await fixture.whenStable();

      expect(element.querySelector('[role="status"]')).toBeNull();
      expect(element.querySelector("app-letter-envelope")).toBeNull();
      expect(component.form.getRawValue()).toEqual({ name: "", email: "", message: "" });
      expect(errors()).toEqual([]);
      expect(document.activeElement).toBe(message());
    });

    it("keeps the input on failure and shows an alert before the button", async () => {
      email.sendContactEmail.and.rejectWith(new Error("network"));
      component.form.setValue(VALID);

      await send();

      const alert = element.querySelector('form [role="alert"]')!;
      expect(text(alert)).toBe(
        "The letter did not go out. What you wrote is still here: try again in a moment, or use the links below."
      );
      expect(alert.querySelector("svg, img")).toBeNull();
      expect(sheet().contains(alert)).toBeFalse();
      expect(precedes(sheet(), alert)).toBeTrue();
      expect(precedes(alert, sendButton())).toBeTrue();
      expect(precedes(alert, element.querySelector("app-contact-links")!)).toBeTrue();
      expect(component.form.getRawValue()).toEqual(VALID);
      expect(message().value).toBe(VALID.message);
      expect(document.activeElement).toBe(sendButton());
      expect(element.querySelector('[role="status"]')).toBeNull();
      expect(posted).not.toHaveBeenCalled();
      expect(component.loading()).toBeFalse();
    });

    it("removes the failure alert after a later successful send", async () => {
      email.sendContactEmail.and.rejectWith(new Error("network"));
      component.form.setValue(VALID);
      await send();

      email.sendContactEmail.and.resolveTo();
      await send();

      expect(element.querySelector('[role="alert"]')).toBeNull();
      expect(element.querySelector('[role="status"]')).not.toBeNull();
      expect(email.sendContactEmail).toHaveBeenCalledTimes(2);
      expect(posted).toHaveBeenCalledTimes(1);
    });
  });
});
