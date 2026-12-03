import { ComponentFixture, TestBed } from "@angular/core/testing";
import { CaseStudySection } from "../../core/content/work.model";
import { CaseStudyComponent } from "./case-study.component";

const SECTIONS: CaseStudySection[] = [
  { heading: "How it is built", text: "One app serves both sites." },
  { heading: "In numbers", text: "About 2,500 tests." },
];

describe("CaseStudyComponent", () => {
  let fixture: ComponentFixture<CaseStudyComponent>;
  let element: HTMLElement;

  function render(sections: CaseStudySection[], headingLevel?: 3 | 4): void {
    fixture = TestBed.createComponent(CaseStudyComponent);
    fixture.componentRef.setInput("sections", sections);
    if (headingLevel) fixture.componentRef.setInput("headingLevel", headingLevel);
    fixture.detectChanges();
    element = fixture.nativeElement;
  }

  it("renders each section in order as a heading and a paragraph", () => {
    render(SECTIONS);

    const sections = Array.from(element.querySelectorAll("section"));

    expect(sections.map((section) => section.querySelector("h3")?.textContent)).toEqual([
      "How it is built",
      "In numbers",
    ]);
    expect(sections.map((section) => section.querySelector("p")?.textContent)).toEqual([
      "One app serves both sites.",
      "About 2,500 tests.",
    ]);
    expect(sections.every((section) => section.firstElementChild?.tagName === "H3")).toBeTrue();
  });

  it("uses h3 headings by default", () => {
    render(SECTIONS);

    expect(element.querySelectorAll("h3").length).toBe(2);
    expect(element.querySelectorAll("h4").length).toBe(0);
  });

  it("uses h4 headings when headingLevel is 4", () => {
    render(SECTIONS, 4);

    expect(element.querySelectorAll("h3").length).toBe(0);
    expect(
      Array.from(element.querySelectorAll("h4")).map((heading) => heading.textContent)
    ).toEqual(["How it is built", "In numbers"]);
  });

  it("updates when the sections input changes", () => {
    render(SECTIONS);

    fixture.componentRef.setInput("sections", [SECTIONS[1]]);
    fixture.detectChanges();

    expect(
      Array.from(element.querySelectorAll("h3")).map((heading) => heading.textContent)
    ).toEqual(["In numbers"]);
  });

  it("renders nothing without sections", () => {
    render([]);

    expect(element.children.length).toBe(0);
  });
});
