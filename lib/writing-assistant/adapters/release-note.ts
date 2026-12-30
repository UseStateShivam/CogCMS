import {
  buildReleaseNoteMarkdown,
  formatHumanDateFromInput,
  parseReleaseNoteFile,
} from '@/lib/release-notes-parser';
import type { AssistantInput } from '../types';

export interface ReleaseNoteEditorDraftState {
  version: string;
  date: string;
  bodyHtml: string;
  bodyMarkdown: string;
}

export function releaseNoteToAssistantInput({
  formData,
  sitePrimaryDomain,
}: {
  formData: ReleaseNoteEditorDraftState;
  sitePrimaryDomain?: string | null;
}): AssistantInput {
  const dateLabel = formatHumanDateFromInput(formData.date) || 'January 1, 2026';
  // Parse the real draft markdown directly (never the preview fallback) so empty drafts stay empty.
  const trimmedMarkdown = (formData.bodyMarkdown ?? '').trim();
  const sections = trimmedMarkdown
    ? parseReleaseNoteFile(
        buildReleaseNoteMarkdown(formData.version || 'X.Y', dateLabel, trimmedMarkdown),
        'draft.md',
      ).sections
    : [];

  return {
    entityType: 'release_note',
    sitePrimaryDomain: sitePrimaryDomain?.trim() ?? '',
    heading: formData.version ?? '',
    seo: null,
    summary: '',
    bodyHtml: formData.bodyHtml ?? '',
    // Derived from bodyHtml inside evaluateAssistantInput so Markdown syntax does not skew counts.
    bodyText: '',
    entityMeta: {
      releaseDate: formData.date ?? '',
      sections,
    },
  };
}
