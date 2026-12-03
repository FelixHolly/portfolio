import { ComponentFixture, TestBed } from "@angular/core/testing";
import { CorrespondenceLink } from "../../core/content/correspondence.content";
import { ContactLinksComponent } from "./contact-links.component";

describe("ContactLinksComponent", () => {
  let fixture: ComponentFixture<ContactLinksComponent>;

  const LINKS: CorrespondenceLink[] = [
    { label: "LinkedIn", href: "https://example.com/in" },
    { label: "GitHub", href: "https://example.com/git" },
    { label: "Mastodon", href: "https://example.com/toot" },
  ];

  function renderSentence(links: CorrespondenceLink[], cvHref: string | null = null): string {
    fixture = TestBed.createComponent(ContactLinksComponent);
    fixture.componentRef.setInput("links", links);
    fixture.componentRef.setInput("cvHref", cvHref);
    fixture.detectChanges();
    const copy = fixture.nativeElement.cloneNode(true) as HTMLElement;
    copy.querySelectorAll(".sr-only").forEach((hidden) => hidden.remove());
    return copy.textContent!.replace(/\s+/g, " ").trim();
  }

  it("joins any number of links into one sentence", () => {
    expect(renderSentence(LINKS.slice(0, 1))).toBe("Or find me on LinkedIn.");
    expect(renderSentence(LINKS.slice(0, 2))).toBe("Or find me on LinkedIn or GitHub.");
    expect(renderSentence(LINKS)).toBe("Or find me on LinkedIn, GitHub or Mastodon.");
  });

  it("adds a CV download link when a CV is given", () => {
    expect(renderSentence(LINKS.slice(0, 2), "assets/cv.pdf")).toBe(
      "Or download my CV, or find me on LinkedIn or GitHub."
    );

    const cv = (fixture.nativeElement as HTMLElement).querySelector<HTMLAnchorElement>(
      "a[download]"
    )!;
    expect(cv.getAttribute("href")).toBe("assets/cv.pdf");
    expect(cv.target).toBe("");
  });

  it("marks every external link as opening in a new tab", () => {
    renderSentence(LINKS);

    const links = Array.from(
      (fixture.nativeElement as HTMLElement).querySelectorAll<HTMLAnchorElement>("a")
    );
    expect(links.map((link) => link.getAttribute("href"))).toEqual(LINKS.map((link) => link.href));
    for (const link of links) {
      expect(link.target).toBe("_blank");
      expect(link.rel).toBe("noopener noreferrer");
      expect(link.querySelector(".sr-only")?.textContent).toBe(" (opens in a new tab)");
    }
  });
});
