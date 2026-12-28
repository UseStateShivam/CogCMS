import { describe, expect, it } from 'vitest';
import { blogToAssistantInput } from './adapters/blog';
import { evaluateAssistantInput } from './engine';
import {
  computeFleschReadingEase,
  countKeywordMatches,
  extractHeadingKeywords,
  extractHtmlDocumentData,
  isFilenameLikeAlt,
  isInternalHref,
  splitSentences,
} from './text';
import type { AssistantInput } from './types';

function repeatWords(count: number, sentence = 'Simple clear prose explains each step well.'): string {
  const words: string[] = [];
  const sample = sentence.split(/\s+/);
  while (words.length < count) {
    words.push(...sample);
  }
  return words.slice(0, count).join(' ');
}

function makeBlogInput(overrides: Partial<AssistantInput> = {}): AssistantInput {
  return {
    entityType: 'blog',
    sitePrimaryDomain: 'https://example.com',
    heading: 'How Zero-Trust Auth Works for Modern Teams',
    seo: {
      metaTitle: 'How Zero-Trust Auth Works for Modern Teams',
      metaDescription:
        'Zero-trust auth verifies every single request before granting access. Learn how modern engineering teams configure policies and audit logs safely.',
    },
    summary: 'Short excerpt about zero-trust authentication.',
    bodyHtml: `<p>Zero-trust auth verifies every request before granting access to internal resources. ${repeatWords(70)}</p><h2>Core Principles</h2><p>Read our <a href="/blogs/security-basics">security basics guide</a> for background. ${repeatWords(60)}</p>`,
    bodyText: '',
    media: {
      coverUrl: 'https://media.example.com/cover.png',
      coverAlt: 'Architecture diagram of zero-trust authentication flow',
    },
    entityMeta: {
      slug: 'how-zero-trust-auth-works',
      relatedSlugs: [],
    },
    ...overrides,
  };
}

function withExtractedBody(input: AssistantInput): AssistantInput {
  if (input.bodyText) return input;
  return {
    ...input,
    bodyText: extractHtmlDocumentData(input.bodyHtml).plainText,
  };
}

function findRule(input: AssistantInput, ruleId: string) {
  return evaluateAssistantInput(withExtractedBody(input)).findings.find((f) => f.ruleId === ruleId);
}

describe('writing assistant text helpers', () => {
  it('keeps short domain terms when extracting heading keywords', () => {
    expect(extractHeadingKeywords('AI in HR')).toEqual(['ai', 'hr']);
    expect(extractHeadingKeywords('SEO vs GEO for API Docs')).toEqual(['seo', 'geo', 'api', 'docs']);
    expect(extractHeadingKeywords('How to Use It')).toEqual(['use']);
    expect(extractHeadingKeywords('Is It Or On In')).toEqual([]);
  });

  it('matches short keywords on word boundaries only', () => {
    expect(countKeywordMatches(['ai'], 'We said email is fast')).toBe(0);
    expect(countKeywordMatches(['ai', 'hr'], 'Modern AI improves HR workflows')).toBe(2);
  });

  it('detects filename-like alt text without flagging real descriptions', () => {
    expect(isFilenameLikeAlt('cover-image.png')).toBe(true);
    expect(isFilenameLikeAlt('IMG_20261225.jpg')).toBe(true);
    expect(isFilenameLikeAlt('Team reviewing analytics dashboard')).toBe(false);
    expect(isFilenameLikeAlt('')).toBe(false);
  });

  it('classifies internal and external links accurately', () => {
    expect(isInternalHref('/blogs/hello', 'https://example.com')).toBe(true);
    expect(isInternalHref('https://www.example.com/docs', 'https://example.com')).toBe(true);
    expect(isInternalHref('https://other.example/docs', 'https://example.com')).toBe(false);
    expect(isInternalHref('//other.example/docs', 'https://example.com')).toBe(false);
    expect(isInternalHref('#section', 'https://example.com')).toBe(false);
    expect(isInternalHref('mailto:hi@example.com', 'https://example.com')).toBe(false);
  });

  it('returns null readability under 50 words and computes scores above threshold', () => {
    expect(computeFleschReadingEase('Short draft text.')).toBeNull();
    const res = computeFleschReadingEase(repeatWords(80));
    expect(res).not.toBeNull();
    expect(res!.score).toBeGreaterThanOrEqual(0);
    expect(res!.score).toBeLessThanOrEqual(100);
  });
});

describe('writing assistant rules (Phase 1 — Blogs)', () => {
  it('handles a completely blank draft without throwing and marks short checks skipped', () => {
    const report = evaluateAssistantInput(
      blogToAssistantInput({
        formData: {
          title: '',
          slug: '',
          excerpt: '',
          imageUrl: '',
          imageAlt: '',
          metaTitle: '',
          metaDescription: '',
          relatedSlugs: [],
        },
        content: '',
        sitePrimaryDomain: 'https://example.com',
      }),
    );

    expect(report.counts.error).toBe(3);
    expect(report.counts.skipped).toBeGreaterThan(0);
    expect(report.findings.find((f) => f.ruleId === 'long_form.early_answer')?.severity).toBe(
      'skipped',
    );
    expect(report.findings.find((f) => f.ruleId === 'common.readability')?.severity).toBe(
      'skipped',
    );
  });

  it('validates SEO title and meta description lengths and omits them when seo is null', () => {
    const valid = makeBlogInput();
    expect(findRule(valid, 'seo.title.length')?.severity).toBe('pass');
    expect(findRule(valid, 'seo.meta_description.length')?.severity).toBe('pass');

    const badSeo = makeBlogInput({
      seo: { metaTitle: 'Short', metaDescription: 'Too short summary.' },
    });
    expect(findRule(badSeo, 'seo.title.length')?.severity).toBe('warning');
    expect(findRule(badSeo, 'seo.meta_description.length')?.severity).toBe('warning');

    const noSeo = makeBlogInput({ seo: null });
    expect(findRule(noSeo, 'seo.title.length')).toBeUndefined();
    expect(findRule(noSeo, 'seo.meta_description.length')).toBeUndefined();
  });

  it('flags skipped heading levels and missing subheadings on long posts', () => {
    const skippedLevel = makeBlogInput({
      bodyHtml: `<h1>Intro</h1><h3>Jumped</h3><p>${repeatWords(120)}</p>`,
    });
    expect(findRule(skippedLevel, 'long_form.headings')?.severity).toBe('warning');
    expect(findRule(skippedLevel, 'long_form.headings')?.message).toContain('H1 → H3');

    const noHeadingsLong = makeBlogInput({
      bodyHtml: `<p>${repeatWords(310)}</p>`,
    });
    expect(findRule(noHeadingsLong, 'long_form.headings')?.severity).toBe('warning');

    const goodHeadings = makeBlogInput({
      bodyHtml: `<h2>First</h2><h3>Child</h3><p>${repeatWords(120)}</p>`,
    });
    expect(findRule(goodHeadings, 'long_form.headings')?.severity).toBe('pass');
  });

  it('respects decorative alt="" while flagging missing alt attributes and cover alt', () => {
    const decorative = makeBlogInput({
      bodyHtml: `<p>Zero-trust auth verifies requests. <img src="/divider.png" alt=""> ${repeatWords(110)}</p>`,
    });
    expect(findRule(decorative, 'long_form.inline_image_alt')?.severity).toBe('pass');

    const missingInline = makeBlogInput({
      bodyHtml: `<p>Zero-trust auth verifies requests. <img src="/chart.png"> ${repeatWords(110)}</p>`,
    });
    expect(findRule(missingInline, 'long_form.inline_image_alt')?.severity).toBe('warning');

    const missingCover = makeBlogInput({
      media: { coverUrl: 'https://media.example.com/a.png', coverAlt: '   ' },
    });
    expect(findRule(missingCover, 'long_form.cover_image_alt')?.severity).toBe('warning');
  });

  it('flags paragraphs exceeding 120 words', () => {
    const longPara = makeBlogInput({
      bodyHtml: `<p>Zero-trust auth verifies requests. ${repeatWords(135)}</p>`,
    });
    expect(findRule(longPara, 'long_form.paragraph_length')?.severity).toBe('warning');
    expect(findRule(makeBlogInput(), 'long_form.paragraph_length')?.severity).toBe('pass');
  });

  it('requires inline internal links and notes relatedSlugs when absent', () => {
    const noLinks = makeBlogInput({
      bodyHtml: `<p>Zero-trust auth verifies every request before granting access. ${repeatWords(120)} <a href="https://external.example/doc">ext</a></p>`,
      entityMeta: { slug: 'post', relatedSlugs: ['other-post'] },
    });
    const finding = findRule(noLinks, 'long_form.internal_links');
    expect(finding?.severity).toBe('warning');
    expect(finding?.message).toContain('1 related post');

    expect(findRule(makeBlogInput(), 'long_form.internal_links')?.severity).toBe('pass');
  });

  it('enforces the v1.1 early-answer AND rule including short domain terms and <100w skip', () => {
    const shortDraft = makeBlogInput({
      bodyHtml: '<p>Short note with only a few words here.</p>',
    });
    expect(findRule(shortDraft, 'long_form.early_answer')?.severity).toBe('skipped');

    expect(findRule(makeBlogInput(), 'long_form.early_answer')?.severity).toBe('pass');

    const shortTerms = makeBlogInput({
      heading: 'AI in HR',
      bodyHtml: `<p>Modern AI improves HR workflows by automating routine screening checks safely. ${repeatWords(110)}</p>`,
    });
    expect(findRule(shortTerms, 'long_form.early_answer')?.severity).toBe('pass');

    const noKeywordsHeading = makeBlogInput({
      heading: 'Is It Or On',
      bodyHtml: `<p>This opening paragraph directly explains the practical outcome in plain language. ${repeatWords(110)}</p>`,
    });
    expect(findRule(noKeywordsHeading, 'long_form.early_answer')?.severity).toBe('pass');

    const lateTopic = makeBlogInput({
      heading: 'How Zero-Trust Auth Works',
      bodyHtml: `<p>${repeatWords(170, 'General engineering teams care about shipping software every single day.')}</p><p>Zero-trust auth verifies every request.</p>`,
    });
    expect(findRule(lateTopic, 'long_form.early_answer')?.severity).toBe('warning');
    expect(findRule(lateTopic, 'long_form.early_answer')?.message).toContain('Key terms');

    const questionOnlyIntro = makeBlogInput({
      heading: 'How Zero-Trust Auth Works',
      bodyHtml: `<p>Why is zero-trust auth everywhere? Should your team care about zero-trust auth?</p><p>${repeatWords(110)}</p>`,
    });
    expect(findRule(questionOnlyIntro, 'long_form.early_answer')?.severity).toBe('warning');
    expect(findRule(questionOnlyIntro, 'long_form.early_answer')?.message).toContain(
      'direct declarative statement',
    );
  });

  it('maps blog editor state via blogToAssistantInput cleanly', () => {
    const input = blogToAssistantInput({
      formData: {
        title: 'AI in HR',
        slug: 'ai-in-hr',
        excerpt: 'Summary',
        imageUrl: 'https://media.example.com/img.png',
        imageAlt: 'AI illustration',
        metaTitle: 'AI in HR Guide',
        metaDescription: 'Short guide',
        relatedSlugs: ['intro'],
      },
      content: '<h2>Heading</h2><p>Hello world</p>',
      sitePrimaryDomain: 'https://example.com',
    });

    expect(input.entityType).toBe('blog');
    expect(input.heading).toBe('AI in HR');
    expect(input.bodyHtml).toBe('<h2>Heading</h2><p>Hello world</p>');
    expect(input.bodyText).toBe('');
    expect(input.media?.coverAlt).toBe('AI illustration');
    expect(input.seo?.metaTitle).toBe('AI in HR Guide');
    const report = evaluateAssistantInput(input);
    expect(report.findings.find((f) => f.ruleId === 'common.required.body')?.severity).toBe('pass');
  });

  it('preserves spacing between adjacent HTML block elements', () => {
    expect(extractHtmlDocumentData('<p>First sentence.</p><p>Second sentence.</p>').plainText).toBe(
      'First sentence. Second sentence.',
    );
    expect(
      extractHtmlDocumentData('<h2>Title</h2><p>Answer starts here.</p>').nonHeadingText,
    ).toBe('Answer starts here.');
  });

  it('treats list items and other block elements as separate sentences for readability', () => {
    const html = [
      '<h2>Checklist</h2>',
      '<ul>',
      '<li>Keep every item short and clear</li>',
      '<li>Use simple words your readers know</li>',
      '<li>Link to one related guide inside the body</li>',
      '</ul>',
      '<blockquote>Short quotes improve scan speed</blockquote>',
      '<div>Break up walls of text with headings</div>',
      '<p>This wrapped line\ncontinues as one single sentence across source newlines.</p>',
    ].join('');
    const parsed = extractHtmlDocumentData(html);
    const sentences = splitSentences(parsed.readabilityText);

    expect(sentences).toEqual([
      'Checklist',
      'Keep every item short and clear',
      'Use simple words your readers know',
      'Link to one related guide inside the body',
      'Short quotes improve scan speed',
      'Break up walls of text with headings',
      'This wrapped line continues as one single sentence across source newlines.',
    ]);

    const listDraft = makeBlogInput({
      bodyHtml: `<ul>${Array.from({ length: 12 }, (_, i) => `<li>Step ${i + 1} keeps each clear note brief</li>`).join('')}</ul>`,
    });
    const listReadability = computeFleschReadingEase(
      extractHtmlDocumentData(listDraft.bodyHtml).readabilityText,
    );
    expect(listReadability).not.toBeNull();
    expect(listReadability!.sentenceCount).toBe(12);
    expect(listReadability!.avgSentenceWords).toBeLessThan(10);
    expect(findRule(listDraft, 'common.readability')?.severity).toBe('pass');
  });

  it('keeps non-English body text non-empty and marks readability as skipped', () => {
    const hindiDraft = makeBlogInput({
      bodyHtml: '<p>नमस्ते दुनिया। यह एक हिंदी लेख का परीक्षण ड्राफ्ट है और इसमें पर्याप्त शब्द हैं।</p>',
    });
    expect(findRule(hindiDraft, 'common.required.body')?.severity).toBe('pass');
    const hindiReadability = findRule(hindiDraft, 'common.readability');
    expect(hindiReadability?.severity).toBe('skipped');
    expect(hindiReadability?.message).toContain('non-English');

    const japaneseDraft = makeBlogInput({
      bodyHtml: '<p>これは日本語のブログ記事のテストです。空として扱われません。</p>',
    });
    expect(findRule(japaneseDraft, 'common.required.body')?.severity).toBe('pass');
    expect(findRule(japaneseDraft, 'common.readability')?.severity).toBe('skipped');

    const spanishBody = Array.from(
      { length: 8 },
      () => 'Este artículo explica cómo escribir guías claras y útiles para cada equipo.',
    ).join(' ');
    const spanishDraft = makeBlogInput({ bodyHtml: `<p>${spanishBody}</p>` });
    expect(findRule(spanishDraft, 'common.required.body')?.severity).toBe('pass');
    const spanishReadability = findRule(spanishDraft, 'common.readability');
    expect(spanishReadability?.severity).toBe('skipped');
    expect(spanishReadability?.message).toContain('non-English');

    const englishWithLoanword = makeBlogInput({
      bodyHtml: `<p>The local café hosts our team every Friday morning. ${repeatWords(60, 'We write simple guides that help our readers solve daily tasks.')}</p>`,
    });
    expect(findRule(englishWithLoanword, 'common.readability')?.severity).toBe('pass');
  });

  it('treats hyphenated and spaced terms like "Zero-Trust" and "Zero trust" identically', () => {
    expect(extractHeadingKeywords('How Zero-Trust Auth Works')).toEqual(
      extractHeadingKeywords('How Zero Trust Auth Works'),
    );
    expect(countKeywordMatches(['zero-trust'], 'Zero trust verifies every request.')).toBe(1);
    expect(countKeywordMatches(['zero-trust'], 'Zero-Trust verifies every request.')).toBe(1);

    const spacedOpener =
      'Zero trust verifies every single user request before granting internal access.';
    const hyphenOpener =
      'Zero-Trust verifies every single user request before granting internal access.';

    const hyphenTitleSpacedBody = makeBlogInput({
      heading: 'Zero-Trust Auth Guide',
      bodyHtml: `<p>${spacedOpener} ${repeatWords(110)}</p>`,
    });
    expect(findRule(hyphenTitleSpacedBody, 'long_form.early_answer')?.severity).toBe('pass');

    const spacedTitleHyphenBody = makeBlogInput({
      heading: 'Zero trust Auth Guide',
      bodyHtml: `<p>${hyphenOpener} ${repeatWords(110)}</p>`,
    });
    expect(countKeywordMatches(extractHeadingKeywords('Zero trust Auth Guide'), hyphenOpener)).toBe(2);
    expect(findRule(spacedTitleHyphenBody, 'long_form.early_answer')?.severity).toBe('pass');
  });
});
