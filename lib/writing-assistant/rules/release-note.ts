import { parseDateInput } from '@/lib/release-notes-parser';
import { countWords, splitSentences } from '../text';
import type { AssistantFinding, AssistantInput, AssistantRule, ReleaseNoteEntityMeta } from '../types';

export const RELEASE_NOTE_PARAGRAPH_MAX_WORDS = 40;
export const RELEASE_NOTE_BULLET_MAX_SENTENCES = 2;

function readReleaseNoteMeta(input: AssistantInput): ReleaseNoteEntityMeta {
  if (input.entityMeta && 'sections' in input.entityMeta) {
    return input.entityMeta;
  }
  return {};
}

export const releaseNoteDateRule: AssistantRule = {
  id: 'release_note.date',
  run(input: AssistantInput): AssistantFinding {
    const releaseDate = readReleaseNoteMeta(input).releaseDate?.trim() ?? '';
    if (!releaseDate) {
      return {
        ruleId: 'release_note.date',
        severity: 'warning',
        targetField: 'date',
        message: 'Release date is missing.',
        hint: 'Pick the date this version shipped.',
      };
    }

    if (!parseDateInput(releaseDate)) {
      return {
        ruleId: 'release_note.date',
        severity: 'warning',
        targetField: 'date',
        message: 'Release date is not valid.',
        hint: 'Use a valid calendar date.',
      };
    }

    return {
      ruleId: 'release_note.date',
      severity: 'pass',
      targetField: 'date',
      message: 'Release date is set.',
    };
  },
};

export const releaseNoteItemsRule: AssistantRule = {
  id: 'release_note.items',
  run(input: AssistantInput): AssistantFinding {
    if (countWords(input.bodyText) === 0) {
      return {
        ruleId: 'release_note.items',
        severity: 'skipped',
        targetField: 'content',
        message: 'Add release notes content to check item structure.',
      };
    }

    const sections = readReleaseNoteMeta(input).sections ?? [];
    if (sections.length === 0) {
      return {
        ruleId: 'release_note.items',
        severity: 'warning',
        targetField: 'content',
        message: 'No release note sections found.',
        hint: 'Group changes under Heading 2 sections (e.g., New Features, Fixes) and list each change as a bullet.',
      };
    }

    const emptySection = sections.find((section) => section.items.length === 0);
    if (emptySection) {
      return {
        ruleId: 'release_note.items',
        severity: 'warning',
        targetField: 'content',
        message: `Section "${emptySection.title}" has no listed changes.`,
        hint: 'Add at least one bullet or numbered item under each section.',
      };
    }

    const allItems = sections.flatMap((section) => section.items);
    const listItems = allItems.filter((item) => item.type === 'bullet' || item.type === 'numbered');
    if (listItems.length === 0) {
      return {
        ruleId: 'release_note.items',
        severity: 'warning',
        targetField: 'content',
        message: 'Changes are written as paragraphs instead of separate items.',
        hint: 'List each change as its own bullet or numbered item so readers can scan updates quickly.',
      };
    }

    const longParagraph = allItems.find(
      (item) => item.type === 'paragraph' && countWords(item.text) > RELEASE_NOTE_PARAGRAPH_MAX_WORDS,
    );
    if (longParagraph) {
      return {
        ruleId: 'release_note.items',
        severity: 'warning',
        targetField: 'content',
        message: `A section paragraph exceeds ${RELEASE_NOTE_PARAGRAPH_MAX_WORDS} words.`,
        hint: 'Split multi-change prose into short bullet items.',
      };
    }

    const longListItem = listItems.find(
      (item) => splitSentences(item.text).length > RELEASE_NOTE_BULLET_MAX_SENTENCES,
    );
    if (longListItem) {
      return {
        ruleId: 'release_note.items',
        severity: 'warning',
        targetField: 'content',
        message: 'A list item combines multiple sentences.',
        hint: 'Keep each bullet focused on one change and split extras into separate items.',
      };
    }

    return {
      ruleId: 'release_note.items',
      severity: 'pass',
      targetField: 'content',
      message: `Found ${sections.length} section${sections.length === 1 ? '' : 's'} with ${listItems.length} itemized change${listItems.length === 1 ? '' : 's'}.`,
    };
  },
};

export const releaseNoteRules: AssistantRule[] = [releaseNoteDateRule, releaseNoteItemsRule];
