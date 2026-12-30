import type { ReleaseNoteSection } from '@/lib/release-notes-parser';
import type { ParsedHtmlData } from './text';

export type AssistantEntityType = 'blog' | 'whitepaper' | 'faq' | 'event' | 'release_note';

export type AssistantSeverity = 'error' | 'warning' | 'pass' | 'skipped';

export interface AssistantSeoInput {
  metaTitle?: string;
  metaDescription?: string;
}

export interface AssistantMediaInput {
  coverUrl?: string;
  coverAlt?: string;
}

export interface BlogEntityMeta {
  slug?: string;
  relatedSlugs?: string[];
}

export interface WhitepaperEntityMeta {
  slug?: string;
}

export interface EventEntityMeta {
  slug?: string;
  format?: string;
  startAt?: string;
  endAt?: string;
  timeZone?: string;
  location?: string;
  onlineUrl?: string;
}

export interface ReleaseNoteEntityMeta {
  releaseDate?: string;
  sections?: ReleaseNoteSection[];
}

export type AssistantEntityMeta =
  | BlogEntityMeta
  | WhitepaperEntityMeta
  | EventEntityMeta
  | ReleaseNoteEntityMeta;

/** Normalized editor draft passed into `evaluateAssistantInput`. */
export interface AssistantInput {
  entityType: AssistantEntityType;
  sitePrimaryDomain: string;
  heading: string;
  seo: AssistantSeoInput | null;
  summary: string;
  bodyHtml: string;
  bodyText: string;
  media?: AssistantMediaInput;
  entityMeta?: AssistantEntityMeta;
}

/** Single check result rendered by `WritingAssistantPanel`. */
export interface AssistantFinding {
  ruleId: string;
  severity: AssistantSeverity;
  targetField: string;
  message: string;
  hint?: string;
}

export interface AssistantCounts {
  error: number;
  warning: number;
  pass: number;
  skipped: number;
}

export interface AssistantReport {
  findings: AssistantFinding[];
  counts: AssistantCounts;
}

export interface AssistantRule {
  id: string;
  run: (input: AssistantInput, htmlData: ParsedHtmlData) => AssistantFinding | AssistantFinding[];
}
