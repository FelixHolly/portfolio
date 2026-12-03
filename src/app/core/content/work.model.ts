export type WorkKind = "commission" | "study" | "self-portrait";

export const KIND_LABEL: Record<WorkKind, string> = {
  commission: "Commission",
  study: "Study",
  "self-portrait": "Self-portrait",
};

/** Case study section shown in a work's closer look (detail view). */
export interface CaseStudySection {
  heading: string;
  text: string;
}

export interface WorkFilm {
  src: string;
  /** Text alternative for the video, used as its accessible name. */
  description: string;
}

export interface WorkImage {
  src: string;
  alt: string;
  caption: string;
  orientation: "landscape" | "portrait";
  /** CSS `aspect-ratio` for images that are neither 16:10 (landscape) nor 9:19 (portrait). */
  aspect?: string;
}

export interface Work {
  slug: string;
  title: string;
  kind: WorkKind;
  year: string;
  materials: string[];
  role: string;
  problem: string;
  built: string;
  outcome?: string;
  href?: string;
  repo?: string;
  images: [WorkImage, ...WorkImage[]];
  /** Additional images shown only in the closer look. */
  detailImages?: WorkImage[];
  /** Case study sections shown in the closer look. */
  caseStudy?: CaseStudySection[];
  /** Short silent screen recording of the work in use. */
  film?: WorkFilm;
}
