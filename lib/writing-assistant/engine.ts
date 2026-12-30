import { commonRules } from './rules/common';
import { eventRules } from './rules/event';
import { faqRules } from './rules/faq';
import { longFormRules } from './rules/long-form';
import { releaseNoteRules } from './rules/release-note';
import { extractHtmlDocumentData } from './text';
import type {
  AssistantCounts,
  AssistantEntityType,
  AssistantFinding,
  AssistantInput,
  AssistantReport,
  AssistantRule,
} from './types';

const ENTITY_RULE_MAP: Record<AssistantEntityType, AssistantRule[]> = {
  blog: [...commonRules, ...longFormRules],
  whitepaper: [...commonRules, ...longFormRules],
  faq: [...commonRules, ...faqRules],
  event: [...commonRules, ...eventRules],
  release_note: [...commonRules, ...releaseNoteRules],
};

export function evaluateAssistantInput(input: AssistantInput): AssistantReport {
  // Parse HTML once per debounced run instead of inside every rule (and never per keystroke).
  const htmlData = extractHtmlDocumentData(input.bodyHtml);
  const resolvedInput: AssistantInput = input.bodyText.trim()
    ? input
    : { ...input, bodyText: htmlData.plainText };
  const rules = ENTITY_RULE_MAP[resolvedInput.entityType] ?? commonRules;
  const findings: AssistantFinding[] = [];

  for (const rule of rules) {
    const output = rule.run(resolvedInput, htmlData);
    if (Array.isArray(output)) {
      findings.push(...output);
    } else {
      findings.push(output);
    }
  }

  const counts: AssistantCounts = { error: 0, warning: 0, pass: 0, skipped: 0 };
  for (const finding of findings) {
    counts[finding.severity] += 1;
  }

  return { findings, counts };
}
