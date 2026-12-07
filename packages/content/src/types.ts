export interface Faq {
  q: string;
  /** Plain text; rendered as a paragraph. */
  a: string;
}

/** Hand-written copy for one /convert/<slug>/ page. Facts that live in the registry are not repeated here. */
export interface ConvertCopy {
  /** Registry edge this page documents. Must be published. */
  edgeId: string;
  /** Meta description, 70–160 characters, unique. */
  description: string;
  /** One or two sentences: who needs this and why. */
  intent: string;
  /** Route-specific practical points (quality, size, compatibility, gotchas). */
  notes: string[];
  faq: Faq[];
  /** Other /convert/ slugs worth linking. */
  related: string[];
}

export interface ToolCopy {
  toolId: string;
  /** Page <h1>. */
  heading: string;
  description: string;
  intent: string;
  steps: string[];
  notes: string[];
  faq: Faq[];
  /** /convert/ slugs or tool ids to link. */
  related: string[];
}

export interface FormatFacts {
  /** What the format is and where it is used, in one or two sentences. */
  summary: string;
  goodFor: string;
  watchOut: string;
}

export interface OptionDoc {
  name: string;
  detail: string;
}

export interface CommonError {
  problem: string;
  fix: string;
}
