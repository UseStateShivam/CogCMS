import {
  countKeywordMatches,
  countWords,
  extractHeadingKeywords,
  isFilenameLikeAlt,
  isInternalHref,
  splitSentences,
  splitWords,
  type ParsedHtmlData,
} from '../text';
import type { AssistantFinding, AssistantInput, AssistantRule } from '../types';

export const MAX_PARAGRAPH_WORDS = 120;
export const SUBHEADING_MIN_BODY_WORDS = 300;
export const INTERNAL_LINKS_MIN_BODY_WORDS = 100;
export const EARLY_ANSWER_MIN_BODY_WORDS = 100;
export const EARLY_ANSWER_WINDOW_WORDS = 150;
export const DIRECT_SENTENCE_MIN_WORDS = 10;

export const headingStructureRule: AssistantRule = {
  id: 'long_form.headings',
  run(input: AssistantInput, htmlData: ParsedHtmlData): AssistantFinding {
    const { headings } = htmlData;
    const bodyWords = countWords(input.bodyText);

    if (headings.length === 0) {
      if (bodyWords < SUBHEADING_MIN_BODY_WORDS) {
        return {
          ruleId: 'long_form.headings',
          severity: 'skipped',
          targetField: 'content',
          message: `Add at least ${SUBHEADING_MIN_BODY_WORDS} words or subheadings to check heading structure (${bodyWords}/${SUBHEADING_MIN_BODY_WORDS}).`,
        };
      }
      return {
        ruleId: 'long_form.headings',
        severity: 'warning',
        targetField: 'content',
        message: `No subheadings found in a ${bodyWords}-word draft.`,
        hint: 'Add H2/H3 subheadings to break the article into scannable sections.',
      };
    }

    const jumps: string[] = [];
    for (let i = 1; i < headings.length; i += 1) {
      const prev = headings[i - 1].level;
      const curr = headings[i].level;
      if (curr > prev + 1) {
        jumps.push(`H${prev} → H${curr}`);
      }
    }

    if (jumps.length > 0) {
      return {
        ruleId: 'long_form.headings',
        severity: 'warning',
        targetField: 'content',
        message: `Skipped heading level detected (${jumps[0]}).`,
        hint: 'Step down one heading level at a time (e.g., H2 → H3) for accessibility and structure.',
      };
    }

    return {
      ruleId: 'long_form.headings',
      severity: 'pass',
      targetField: 'content',
      message: `Heading structure looks clean (${headings.length} heading${headings.length === 1 ? '' : 's'}).`,
    };
  },
};

export function evaluateCoverImageAlt(
  input: AssistantInput,
  ruleId = 'long_form.cover_image_alt',
  options?: {
    noun?: string;
    missingHint?: string;
    filenameHint?: string;
    passMessage?: string;
  },
): AssistantFinding | null {
  const hasCover = Boolean(input.media?.coverUrl?.trim());
  const tracksCoverAlt = input.media?.coverAlt !== undefined;
  if (!hasCover || !tracksCoverAlt) return null;

  const noun = options?.noun ?? 'alt text';
  const coverAlt = input.media!.coverAlt!.trim();
  if (!coverAlt) {
    return {
      ruleId,
      severity: 'warning',
      targetField: 'imageAlt',
      message: `Cover image is missing ${noun}.`,
      hint:
        options?.missingHint ??
        'Describe the cover image concisely for screen readers and image search.',
    };
  }
  if (isFilenameLikeAlt(coverAlt)) {
    return {
      ruleId,
      severity: 'warning',
      targetField: 'imageAlt',
      message: `Cover image ${noun} looks like a filename.`,
      hint:
        options?.filenameHint ?? 'Replace it with a brief description of what the image conveys.',
    };
  }
  return {
    ruleId,
    severity: 'pass',
    targetField: 'imageAlt',
    message: options?.passMessage ?? `Cover image has ${noun}.`,
  };
}

export const imageAltTextRule: AssistantRule = {
  id: 'long_form.image_alt',
  run(input: AssistantInput, htmlData: ParsedHtmlData): AssistantFinding[] {
    const findings: AssistantFinding[] = [];
    const { images } = htmlData;
    const coverFinding = evaluateCoverImageAlt(input);
    if (coverFinding) {
      findings.push(coverFinding);
    }

    if (images.length > 0) {
      const missingAltCount = images.filter((img) => !img.hasAltAttr).length;
      const filenameAltCount = images.filter(
        (img) => img.hasAltAttr && isFilenameLikeAlt(img.alt),
      ).length;

      if (missingAltCount > 0) {
        findings.push({
          ruleId: 'long_form.inline_image_alt',
          severity: 'warning',
          targetField: 'content',
          message: `${missingAltCount} inline image${missingAltCount === 1 ? ' is' : 's are'} missing an alt attribute.`,
          hint: 'Add descriptive alt text for informative images, or use alt="" for purely decorative images.',
        });
      } else if (filenameAltCount > 0) {
        findings.push({
          ruleId: 'long_form.inline_image_alt',
          severity: 'warning',
          targetField: 'content',
          message: `${filenameAltCount} inline image${filenameAltCount === 1 ? ' uses' : 's use'} filename-like alt text.`,
          hint: 'Describe the meaning of each informative image instead of using its filename.',
        });
      } else {
        findings.push({
          ruleId: 'long_form.inline_image_alt',
          severity: 'pass',
          targetField: 'content',
          message: `All ${images.length} inline image${images.length === 1 ? ' has' : 's have'} valid alt attributes.`,
        });
      }
    }

    if (findings.length === 0) {
      findings.push({
        ruleId: 'long_form.image_alt',
        severity: 'skipped',
        targetField: 'imageAlt',
        message: 'No images added yet to check alt text.',
      });
    }

    return findings;
  },
};

export const paragraphLengthRule: AssistantRule = {
  id: 'long_form.paragraph_length',
  run(_input: AssistantInput, htmlData: ParsedHtmlData): AssistantFinding {
    const { paragraphs } = htmlData;

    if (paragraphs.length === 0) {
      return {
        ruleId: 'long_form.paragraph_length',
        severity: 'skipped',
        targetField: 'content',
        message: 'Add body paragraphs to evaluate paragraph length.',
      };
    }

    const longParagraphs = paragraphs.filter((p) => p.wordCount > MAX_PARAGRAPH_WORDS);
    if (longParagraphs.length > 0) {
      const longest = Math.max(...longParagraphs.map((p) => p.wordCount));
      return {
        ruleId: 'long_form.paragraph_length',
        severity: 'warning',
        targetField: 'content',
        message: `${longParagraphs.length} paragraph${longParagraphs.length === 1 ? ' exceeds' : 's exceed'} ${MAX_PARAGRAPH_WORDS} words (longest: ${longest}).`,
        hint: 'Split long blocks into shorter paragraphs for easier reading.',
      };
    }

    return {
      ruleId: 'long_form.paragraph_length',
      severity: 'pass',
      targetField: 'content',
      message: `All paragraphs are under ${MAX_PARAGRAPH_WORDS} words.`,
    };
  },
};

export const internalLinksRule: AssistantRule = {
  id: 'long_form.internal_links',
  run(input: AssistantInput, htmlData: ParsedHtmlData): AssistantFinding {
    const bodyWords = countWords(input.bodyText);
    if (bodyWords < INTERNAL_LINKS_MIN_BODY_WORDS) {
      return {
        ruleId: 'long_form.internal_links',
        severity: 'skipped',
        targetField: 'content',
        message: `Add at least ${INTERNAL_LINKS_MIN_BODY_WORDS} words to check internal links (${bodyWords}/${INTERNAL_LINKS_MIN_BODY_WORDS}).`,
      };
    }

    const { links } = htmlData;
    const internalLinks = links.filter((link) => isInternalHref(link.href, input.sitePrimaryDomain));

    if (internalLinks.length === 0) {
      const relatedCount =
        input.entityMeta && 'relatedSlugs' in input.entityMeta
          ? input.entityMeta.relatedSlugs?.length ?? 0
          : 0;
      const relatedNote =
        relatedCount > 0 ? ` (${relatedCount} related post${relatedCount === 1 ? '' : 's'} linked separately.)` : '';
      return {
        ruleId: 'long_form.internal_links',
        severity: 'warning',
        targetField: 'content',
        message: `No internal links found in the body${relatedNote}`,
        hint: 'Link to a relevant page on this site using a relative path (e.g., /blogs/...) or the site domain.',
      };
    }

    return {
      ruleId: 'long_form.internal_links',
      severity: 'pass',
      targetField: 'content',
      message: `Found ${internalLinks.length} internal link${internalLinks.length === 1 ? '' : 's'} in the body.`,
    };
  },
};

export const earlyAnswerRule: AssistantRule = {
  id: 'long_form.early_answer',
  run(input: AssistantInput, htmlData: ParsedHtmlData): AssistantFinding {
    const totalWords = countWords(input.bodyText);
    if (totalWords < EARLY_ANSWER_MIN_BODY_WORDS) {
      return {
        ruleId: 'long_form.early_answer',
        severity: 'skipped',
        targetField: 'content',
        message: `Add at least ${EARLY_ANSWER_MIN_BODY_WORDS} words to evaluate (${totalWords}/${EARLY_ANSWER_MIN_BODY_WORDS}).`,
      };
    }

    const openingSource = htmlData.nonHeadingText || input.bodyText;
    const openingWords = splitWords(openingSource).slice(0, EARLY_ANSWER_WINDOW_WORDS);
    const openingWindow = openingWords.join(' ');

    const keywords = extractHeadingKeywords(input.heading);
    const requiredMatches = keywords.length === 0 ? 0 : keywords.length >= 3 ? 2 : 1;
    const matchedCount = requiredMatches === 0 ? 0 : countKeywordMatches(keywords, openingWindow);
    const topicOverlapPassed = requiredMatches === 0 || matchedCount >= requiredMatches;

    const firstParagraph = htmlData.paragraphs[0]?.text ?? openingSource;
    const firstParagraphSentences = splitSentences(firstParagraph);
    const directOpeningPassed = firstParagraphSentences.some(
      (sentence) =>
        !sentence.trim().endsWith('?') && countWords(sentence) >= DIRECT_SENTENCE_MIN_WORDS,
    );

    if (topicOverlapPassed && directOpeningPassed) {
      return {
        ruleId: 'long_form.early_answer',
        severity: 'pass',
        targetField: 'content',
        message: `Main topic is addressed directly within the opening ${EARLY_ANSWER_WINDOW_WORDS} words.`,
      };
    }

    if (!topicOverlapPassed && !directOpeningPassed) {
      return {
        ruleId: 'long_form.early_answer',
        severity: 'warning',
        targetField: 'content',
        message: `Opening ${EARLY_ANSWER_WINDOW_WORDS} words lack both key title terms and a direct answer statement.`,
        hint: 'Lead with a concise declarative sentence referencing the main topic in the first paragraph.',
      };
    }

    if (!topicOverlapPassed) {
      return {
        ruleId: 'long_form.early_answer',
        severity: 'warning',
        targetField: 'content',
        message: `Key terms from the title do not appear early enough (found ${matchedCount}/${requiredMatches} in opening ${EARLY_ANSWER_WINDOW_WORDS} words).`,
        hint: `Mention the main topic within the first ${EARLY_ANSWER_WINDOW_WORDS} words.`,
      };
    }

    return {
      ruleId: 'long_form.early_answer',
      severity: 'warning',
      targetField: 'content',
      message: 'Opening paragraph does not include a direct declarative statement.',
      hint: `Open with a direct statement (${DIRECT_SENTENCE_MIN_WORDS}+ words) instead of only questions.`,
    };
  },
};

export const longFormRules: AssistantRule[] = [
  headingStructureRule,
  imageAltTextRule,
  paragraphLengthRule,
  internalLinksRule,
  earlyAnswerRule,
];
