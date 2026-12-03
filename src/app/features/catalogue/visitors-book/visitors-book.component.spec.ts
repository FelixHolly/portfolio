import { ComponentFixture, TestBed } from "@angular/core/testing";
import { VISITOR_ENTRIES } from "../../../core/content/visitors-book.content";
import { VisitorsBookComponent } from "./visitors-book.component";

describe("VisitorsBookComponent", () => {
  let fixture: ComponentFixture<VisitorsBookComponent>;
  let element: HTMLElement;

  beforeEach(() => {
    fixture = TestBed.createComponent(VisitorsBookComponent);
    fixture.detectChanges();
    element = fixture.nativeElement;
  });

  const boardNames = () =>
    Array.from(element.querySelectorAll(".board p")).map((line) => line.textContent!.trim());

  it("lists each company once on the board, in entry order", () => {
    const companies = VISITOR_ENTRIES.map((entry) => entry.company);

    expect(boardNames()).toEqual([...new Set(companies)]);
    expect(new Set(boardNames()).size).toBe(boardNames().length);
    for (const company of companies) expect(boardNames()).toContain(company);
  });

  it("hides the board from assistive technology, since the captions name the companies", () => {
    const board = element.querySelector(".board")!;
    const captions = Array.from(element.querySelectorAll("figcaption")).map(
      (caption) => caption.textContent!
    );

    expect(board.getAttribute("aria-hidden")).toBe("true");
    expect(board.querySelector("a, button, [tabindex]")).toBeNull();
    VISITOR_ENTRIES.forEach((entry, index) => expect(captions[index]).toContain(entry.company));
  });

  it("places the board between the room label and the first quote", () => {
    const board = element.querySelector(".board")!;
    const label = element.querySelector("app-room-label")!;
    const quote = element.querySelector("figure")!;

    expect(label.compareDocumentPosition(board) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(board.compareDocumentPosition(quote) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(board.getBoundingClientRect().bottom).toBeLessThanOrEqual(
      quote.getBoundingClientRect().top
    );
  });

  it("sets the board in spaced gold capitals, centred within the section", () => {
    const face = getComputedStyle(element.querySelector(".board-face")!);
    const board = element.querySelector(".board")!.getBoundingClientRect();
    const section = element.querySelector("section")!.getBoundingClientRect();

    expect(face.textTransform).toBe("uppercase");
    expect(face.color).toBe("rgb(217, 184, 92)");
    expect(parseFloat(face.letterSpacing)).toBeGreaterThan(2);
    expect(board.width).toBeLessThanOrEqual(section.width);
    expect(Math.abs(board.left + board.right - (section.left + section.right))).toBeLessThan(2);
  });

  it("shows every quote with its author's role", () => {
    expect(element.querySelectorAll("blockquote").length).toBe(VISITOR_ENTRIES.length);
    for (const entry of VISITOR_ENTRIES) expect(element.textContent).toContain(entry.role);
  });

  describe("entries", () => {
    const figures = () => Array.from(element.querySelectorAll<HTMLElement>("figure"));

    it("contains the mark, quote and caption in one figure, in that order", () => {
      figures().forEach((figure, index) => {
        const parts = Array.from(figure.children).map((child) => child.tagName);

        expect(parts)
          .withContext(VISITOR_ENTRIES[index].company)
          .toEqual(["SPAN", "BLOCKQUOTE", "FIGCAPTION"]);
        expect(figure.querySelector("blockquote")?.textContent?.trim()).toBe(
          VISITOR_ENTRIES[index].quote
        );
      });
    });

    it("captions the role and company as one phrase", () => {
      figures().forEach((figure, index) => {
        const entry = VISITOR_ENTRIES[index];
        const caption = figure.querySelector("figcaption")!;

        expect(caption.textContent?.replace(/\s+/g, " ").trim()).toBe(
          `${entry.role}, ${entry.company}`
        );
        expect(caption.querySelector(".company")?.textContent).toBe(entry.company);
      });
    });

    it("sets quotes upright, start-aligned and at least 18px, with a max width", () => {
      for (const figure of figures()) {
        const quote = getComputedStyle(figure.querySelector("blockquote")!);

        expect(quote.fontStyle).toBe("normal");
        expect(["start", "left"]).toContain(quote.textAlign);
        expect(quote.maxWidth).not.toBe("none");
        expect(parseFloat(quote.fontSize)).toBeGreaterThanOrEqual(18);
      }
    });

    it("hangs an aria-hidden quote mark to the left of the quote", () => {
      for (const figure of figures()) {
        const mark = figure.querySelector<HTMLElement>(".mark")!;
        const quote = figure.querySelector("blockquote")!;

        expect(mark.getAttribute("aria-hidden")).toBe("true");
        expect(mark.getBoundingClientRect().right).toBeLessThanOrEqual(
          quote.getBoundingClientRect().left
        );
        expect(figure.querySelector("figcaption")!.getBoundingClientRect().left).toBeCloseTo(
          quote.getBoundingClientRect().left,
          0
        );
      }
    });

    it("sets the caption at 12px or larger", () => {
      for (const figure of figures()) {
        expect(
          parseFloat(getComputedStyle(figure.querySelector("figcaption")!).fontSize)
        ).toBeGreaterThanOrEqual(12);
      }
    });
  });
});
