import {
  computeFleschReadingEase,
  countWords,
  isLikelyEnglishText,
  READABILITY_MIN_WORDS,
  type ParsedHtmlData,
} from '../text';
import type { AssistantEntityType, AssistantFinding, AssistantInput, AssistantRule } from '../types';

export { READABILITY_MIN_WORDS };
export const SEO_TITLE_MIN = 30;
export const SEO_TITLE_MAX = 60;
export const META_DESC_MIN = 120;
export const META_DESC_MAX = 160;

function headingTargetField(entityType: AssistantEntityType): string {
  if (entityType === 'faq') return 'question';
  if (entityType === 'release_note') return 'version';
  return 'title';
}

function bodyTargetField(entityType: AssistantEntityType): string {
  return entityType === 'faq' ? 'answer' : 'content';
}

export const requiredFieldsRule: AssistantRule = {
  id: 'common.required',
  run(input: AssistantInput): AssistantFinding[] {
    const findings: AssistantFinding[] = [];
    const headingField = headingTargetField(input.entityType);
    const bodyField = bodyTargetField(input.entityType);

    if (!input.heading.trim()) {
      findings.push({
        ruleId: 'common.required.heading',
        severity: 'error',
        targetField: headingField,
        message: 'Title is required.',
        hint: 'Add a clear, descriptive title before publishing.',
      });
    } else {
      findings.push({
        ruleId: 'common.required.heading',
        severity: 'pass',
        targetField: headingField,
        message: 'Title is filled in.',
      });
    }

    if (input.entityMeta && 'slug' in input.entityMeta) {
      const slug = input.entityMeta.slug?.trim() ?? '';
      if (!slug) {
        findings.push({
          ruleId: 'common.required.slug',
          severity: 'error',
          targetField: 'slug',
          message: 'URL slug is required.',
          hint: 'Set a URL-friendly slug under SEO settings.',
        });
      } else {
        findings.push({
          ruleId: 'common.required.slug',
          severity: 'pass',
          targetField: 'slug',
          message: 'URL slug is filled in.',
        });
      }
    }

    if (countWords(input.bodyText) === 0) {
      findings.push({
        ruleId: 'common.required.body',
        severity: 'error',
        targetField: bodyField,
        message: 'Body content is empty.',
        hint: 'Write the main content before publishing.',
      });
    } else {
      findings.push({
        ruleId: 'common.required.body',
        severity: 'pass',
        targetField: bodyField,
        message: 'Body content is present.',
      });
    }

    return findings;
  },
};

export const readabilityRule: AssistantRule = {
  id: 'common.readability',
  run(input: AssistantInput, htmlData: ParsedHtmlData): AssistantFinding {
    const targetField = bodyTargetField(input.entityType);
    const source = htmlData.readabilityText || input.bodyText;

    if (!isLikelyEnglishText(source)) {
      return {
        ruleId: 'common.readability',
        severity: 'skipped',
        targetField,
        message: 'Readability is not evaluated for non-English text.',
      };
    }

    const result = computeFleschReadingEase(source);

    if (!result) {
      const wordCount = countWords(source);
      return {
        ruleId: 'common.readability',
        severity: 'skipped',
        targetField,
        message: `Add at least ${READABILITY_MIN_WORDS} words to evaluate readability (${wordCount}/${READABILITY_MIN_WORDS}).`,
      };
    }

    if (result.score < 30) {
      return {
        ruleId: 'common.readability',
        severity: 'warning',
        targetField,
        message: `Readability is very difficult (score ${result.score}/100, avg ${result.avgSentenceWords} words/sentence).`,
        hint: 'Shorten long sentences and replace dense jargon with plain phrasing.',
      };
    }

    if (result.score < 50) {
      return {
        ruleId: 'common.readability',
        severity: 'warning',
        targetField,
        message: `Readability is fairly dense (score ${result.score}/100, avg ${result.avgSentenceWords} words/sentence).`,
        hint: 'Break up complex sentences to improve scannability.',
      };
    }

    return {
      ruleId: 'common.readability',
      severity: 'pass',
      targetField,
      message: `Readability looks good (score ${result.score}/100, avg ${result.avgSentenceWords} words/sentence).`,
    };
  },
};

export const seoMetaRule: AssistantRule = {
  id: 'seo.meta',
  run(input: AssistantInput): AssistantFinding[] {
    if (input.seo === null) return [];

    const findings: AssistantFinding[] = [];
    const metaTitle = input.seo.metaTitle?.trim() ?? '';
    const effectiveTitle = metaTitle || input.heading.trim();
    const titleField = metaTitle ? 'metaTitle' : headingTargetField(input.entityType);

    if (!effectiveTitle) {
      findings.push({
        ruleId: 'seo.title.length',
        severity: 'skipped',
        targetField: 'metaTitle',
        message: 'Add a title or meta title to check SEO title length.',
      });
    } else if (effectiveTitle.length < SEO_TITLE_MIN) {
      findings.push({
        ruleId: 'seo.title.length',
        severity: 'warning',
        targetField: titleField,
        message: `SEO title is ${effectiveTitle.length} chars (aim for ${SEO_TITLE_MIN}–${SEO_TITLE_MAX}).`,
        hint: 'Make the title more descriptive so readers know what the page covers.',
      });
    } else if (effectiveTitle.length > SEO_TITLE_MAX) {
      findings.push({
        ruleId: 'seo.title.length',
        severity: 'warning',
        targetField: titleField,
        message: `SEO title is ${effectiveTitle.length} chars (aim for ${SEO_TITLE_MIN}–${SEO_TITLE_MAX}).`,
        hint: 'Trim to stay within typical search result title limits.',
      });
    } else {
      findings.push({
        ruleId: 'seo.title.length',
        severity: 'pass',
        targetField: titleField,
        message: `SEO title length looks good (${effectiveTitle.length} chars).`,
      });
    }

    const metaDescription = input.seo.metaDescription?.trim() ?? '';
    if (!metaDescription) {
      findings.push({
        ruleId: 'seo.meta_description.length',
        severity: 'warning',
        targetField: 'metaDescription',
        message: `Meta description is empty (aim for ${META_DESC_MIN}–${META_DESC_MAX} chars).`,
        hint: 'Add a short summary for the search result snippet.',
      });
    } else if (metaDescription.length < META_DESC_MIN) {
      findings.push({
        ruleId: 'seo.meta_description.length',
        severity: 'warning',
        targetField: 'metaDescription',
        message: `Meta description is ${metaDescription.length} chars (aim for ${META_DESC_MIN}–${META_DESC_MAX}).`,
        hint: 'Expand slightly to give readers enough context.',
      });
    } else if (metaDescription.length > META_DESC_MAX) {
      findings.push({
        ruleId: 'seo.meta_description.length',
        severity: 'warning',
        targetField: 'metaDescription',
        message: `Meta description is ${metaDescription.length} chars (aim for ${META_DESC_MIN}–${META_DESC_MAX}).`,
        hint: 'Shorten it so key details are not cut off in search snippets.',
      });
    } else {
      findings.push({
        ruleId: 'seo.meta_description.length',
        severity: 'pass',
        targetField: 'metaDescription',
        message: `Meta description length looks good (${metaDescription.length} chars).`,
      });
    }

    return findings;
  },
};

export const commonRules: AssistantRule[] = [requiredFieldsRule, readabilityRule, seoMetaRule];
