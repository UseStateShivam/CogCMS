import { describe, expect, it } from 'vitest';
import { blogToAssistantInput } from './adapters/blog';
import { eventToAssistantInput } from './adapters/event';
import { faqToAssistantInput } from './adapters/faq';
import { releaseNoteToAssistantInput } from './adapters/release-note';
import { whitepaperToAssistantInput } from './adapters/whitepaper';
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

  it('validates title, meta title, and meta description independently and omits them when seo is null', () => {
    const valid = makeBlogInput();
    expect(findRule(valid, 'title.length')?.severity).toBe('pass');
    expect(findRule(valid, 'seo.title.length')?.severity).toBe('pass');
    expect(findRule(valid, 'seo.meta_description.length')?.severity).toBe('pass');

    const emptyMetaTitle = makeBlogInput({
      seo: { metaTitle: '', metaDescription: valid.seo!.metaDescription },
    });
    expect(findRule(emptyMetaTitle, 'title.length')?.severity).toBe('pass');
    expect(findRule(emptyMetaTitle, 'title.length')?.targetField).toBe('title');
    expect(findRule(emptyMetaTitle, 'seo.title.length')?.severity).toBe('warning');
    expect(findRule(emptyMetaTitle, 'seo.title.length')?.targetField).toBe('metaTitle');

    const badSeo = makeBlogInput({
      seo: { metaTitle: 'Short', metaDescription: 'Too short summary.' },
    });
    expect(findRule(badSeo, 'title.length')?.severity).toBe('pass');
    expect(findRule(badSeo, 'seo.title.length')?.severity).toBe('warning');
    expect(findRule(badSeo, 'seo.meta_description.length')?.severity).toBe('warning');

    const noSeo = makeBlogInput({ seo: null });
    expect(findRule(noSeo, 'title.length')).toBeUndefined();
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

describe('writing assistant rules (Whitepapers)', () => {
  it('reuses long-form and SEO checks while omitting cover alt when media is undefined', () => {
    const input = whitepaperToAssistantInput({
      formData: {
        title: 'AI Search Benchmarks for B2B Teams',
        slug: 'ai-search-benchmarks',
        description: 'Research summary of citation patterns across major answer engines.',
        metaTitle: 'AI Search Benchmarks for B2B Teams',
        metaDescription:
          'Explore how B2B engineering teams measure AI search citations with clear methodology, structured headings, and practical recommendations.',
        content: `<p>AI search benchmarks help B2B teams measure how often answer engines cite their guides. ${repeatWords(60)}</p><h2>Methodology</h2><p>Read our <a href="/blogs/aeo-basics">AEO basics guide</a> and review this chart <img src="/chart.png"> ${repeatWords(60)}</p>`,
      },
      sitePrimaryDomain: 'https://example.com',
    });

    const report = evaluateAssistantInput(input);
    const byId = (id: string) => report.findings.find((f) => f.ruleId === id);

    expect(input.entityType).toBe('whitepaper');
    expect(input.summary).toContain('Research summary');
    expect(input.media).toBeUndefined();
    expect(byId('long_form.cover_image_alt')).toBeUndefined();
    expect(byId('long_form.inline_image_alt')?.severity).toBe('warning');
    expect(byId('seo.meta_description.length')?.severity).toBe('pass');
    expect(byId('long_form.headings')?.severity).toBe('pass');
    expect(byId('long_form.internal_links')?.severity).toBe('pass');
    expect(byId('long_form.early_answer')?.severity).toBe('pass');
  });
});

describe('writing assistant rules (FAQs)', () => {
  it('omits SEO checks and uses FAQ-specific required labels', () => {
    const blank = evaluateAssistantInput(
      faqToAssistantInput({ formData: { question: '', answer: '' } }),
    );
    const byId = (id: string) => blank.findings.find((f) => f.ruleId === id);

    expect(byId('seo.title.length')).toBeUndefined();
    expect(byId('seo.meta_description.length')).toBeUndefined();
    expect(byId('common.required.heading')?.message).toBe('Question is required.');
    expect(byId('common.required.body')?.message).toBe('Answer is empty.');
    expect(byId('faq.question.user_phrasing')?.severity).toBe('skipped');
    expect(byId('faq.answer.brevity')?.severity).toBe('skipped');
  });

  it('validates user-style question phrasing including curly apostrophes', () => {
    const check = (question: string) =>
      evaluateAssistantInput(
        faqToAssistantInput({
          formData: {
            question,
            answer: 'Open Site Settings, select API Keys, and rotate the active key safely.',
          },
        }),
      ).findings.find((f) => f.ruleId === 'faq.question.user_phrasing');

    expect(check('How do I rotate a site API key?')?.severity).toBe('pass');
    expect(check('What’s included in the team plan?')?.severity).toBe('pass');
    expect(check('API Key Rotation')?.severity).toBe('warning');
    expect(check('Pricing?')?.severity).toBe('warning');
    expect(check('क्या यह हिंदी प्रश्न है?')?.severity).toBe('skipped');
  });

  it('flags overly brief, wordy, or multi-sentence FAQ answers', () => {
    const check = (answer: string) =>
      evaluateAssistantInput(
        faqToAssistantInput({
          formData: { question: 'How does billing work?', answer },
        }),
      ).findings.find((f) => f.ruleId === 'faq.answer.brevity');

    expect(check('Yes.')?.message).toBe('Answer is very short (1 word).');
    expect(check('Monthly billing.')?.severity).toBe('warning');
    expect(
      check('Plans are billed monthly with no annual lock-in. You can upgrade or cancel anytime from settings.')?.severity,
    ).toBe('pass');
    expect(check(repeatWords(90))?.severity).toBe('warning');
    expect(
      check('First fact here. Second fact here. Third fact here. Fourth fact here. Fifth fact here.')?.severity,
    ).toBe('warning');
  });
});

describe('writing assistant rules (Events)', () => {
  function makeEvent(overrides: Partial<Parameters<typeof eventToAssistantInput>[0]['formData']> = {}) {
    return eventToAssistantInput({
      formData: {
        title: 'Building Reliable Editorial Workflows',
        slug: 'reliable-editorial-workflows',
        summary: 'Join our live workshop to learn practical habits for structured multi-site publishing.',
        content: `<p>We cover editorial workflows, reviews, and publishing safeguards for teams. ${repeatWords(55)}</p>`,
        imageUrl: '',
        imageAlt: '',
        startAt: '2027-02-10T10:00',
        endAt: '2027-02-10T11:30',
        timeZone: 'Asia/Kolkata',
        format: 'online',
        location: '',
        onlineUrl: 'https://events.example.com/live',
        metaTitle: 'Building Reliable Editorial Workflows',
        metaDescription:
          'Join our live online workshop covering structured publishing workflows, review checklists, and safe multi-site releases for editorial teams.',
        ...overrides,
      },
      sitePrimaryDomain: 'https://example.com',
    });
  }

  it('validates schedule chronology and IANA time zones', () => {
    const byId = (overrides: Parameters<typeof makeEvent>[0], id: string) =>
      evaluateAssistantInput(makeEvent(overrides)).findings.find((f) => f.ruleId === id);

    expect(byId({}, 'event.schedule')?.severity).toBe('pass');
    expect(byId({ startAt: '' }, 'event.schedule')?.severity).toBe('warning');
    expect(byId({ endAt: '' }, 'event.schedule')?.severity).toBe('warning');
    expect(byId({ endAt: '2027-02-10T09:00' }, 'event.schedule')?.severity).toBe('warning');
    expect(byId({ timeZone: 'Mars/Olympus' }, 'event.schedule')?.severity).toBe('warning');
  });

  it('checks location and online URL based on event format', () => {
    const byId = (overrides: Parameters<typeof makeEvent>[0], id: string) =>
      evaluateAssistantInput(makeEvent(overrides)).findings.find((f) => f.ruleId === id);

    expect(byId({ format: 'online', onlineUrl: '' }, 'event.location')?.severity).toBe('warning');
    expect(byId({ format: 'online', onlineUrl: 'meet.example.com' }, 'event.location')?.severity).toBe('warning');
    expect(byId({ format: 'online' }, 'event.location')?.severity).toBe('pass');

    expect(byId({ format: 'in-person', location: '', onlineUrl: '' }, 'event.location')?.severity).toBe('warning');
    expect(byId({ format: 'in-person', location: 'Bengaluru HQ', onlineUrl: '' }, 'event.location')?.severity).toBe('pass');

    expect(byId({ format: 'hybrid', location: 'Bengaluru HQ', onlineUrl: '' }, 'event.location')?.severity).toBe('warning');
    expect(byId({ format: 'hybrid', location: '', onlineUrl: 'https://events.example.com/live' }, 'event.location')?.severity).toBe('warning');
    expect(byId({ format: 'hybrid', location: 'Bengaluru HQ', onlineUrl: 'https://events.example.com/live' }, 'event.location')?.severity).toBe('pass');
  });

  it('validates event summary length and cover image alt when a cover image is set', () => {
    const byId = (overrides: Parameters<typeof makeEvent>[0], id: string) =>
      evaluateAssistantInput(makeEvent(overrides)).findings.find((f) => f.ruleId === id);

    expect(byId({ summary: '' }, 'event.summary')?.severity).toBe('warning');
    expect(byId({ summary: 'Too short.' }, 'event.summary')?.severity).toBe('warning');
    expect(byId({}, 'event.summary')?.severity).toBe('pass');
    expect(byId({ summary: 'x'.repeat(305) }, 'event.summary')?.severity).toBe('warning');

    expect(byId({ imageUrl: '', imageAlt: '' }, 'event.cover_image')?.severity).toBe('warning');
    expect(byId({ imageUrl: '', imageAlt: '' }, 'event.cover_image_alt')).toBeUndefined();
    const missingDesc = byId(
      { imageUrl: 'https://media.example.com/event.png', imageAlt: '' },
      'event.cover_image_alt',
    );
    expect(missingDesc?.severity).toBe('warning');
    expect(missingDesc?.message).toContain('description');
    expect(
      byId({ imageUrl: 'https://media.example.com/event.png', imageAlt: 'IMG_1024.png' }, 'event.cover_image_alt')?.severity,
    ).toBe('warning');
    expect(
      byId(
        { imageUrl: 'https://media.example.com/event.png', imageAlt: 'Workshop speakers presenting on stage' },
        'event.cover_image_alt',
      )?.severity,
    ).toBe('pass');
  });
});

describe('writing assistant rules (Release Notes)', () => {
  it('omits SEO checks, uses Version labels, and keeps empty drafts skipped', () => {
    const blank = evaluateAssistantInput(
      releaseNoteToAssistantInput({
        formData: { version: '', date: '', bodyHtml: '<h2><br></h2>', bodyMarkdown: '' },
      }),
    );
    const byId = (id: string) => blank.findings.find((f) => f.ruleId === id);

    expect(byId('seo.title.length')).toBeUndefined();
    expect(byId('seo.meta_description.length')).toBeUndefined();
    expect(byId('common.required.heading')?.message).toBe('Version is required.');
    expect(byId('common.required.body')?.message).toBe('Release notes body is empty.');
    expect(byId('release_note.date')?.severity).toBe('warning');
    expect(byId('release_note.items')?.severity).toBe('skipped');
  });

  it('validates release date and itemized section structure', () => {
    const check = (date: string, bodyMarkdown: string, bodyHtml = '<p>Release update content.</p>') =>
      evaluateAssistantInput(
        releaseNoteToAssistantInput({
          formData: { version: '2.4', date, bodyHtml, bodyMarkdown },
        }),
      );

    expect(check('2027-01-30', 'Plain release summary with no section headings.').findings.find((f) => f.ruleId === 'release_note.items')?.severity).toBe('warning');
    expect(check('not-a-date', '## Fixes\n\n- Fixed login redirect.').findings.find((f) => f.ruleId === 'release_note.date')?.severity).toBe('warning');
    expect(check('2027-01-30', '## Fixes\n').findings.find((f) => f.ruleId === 'release_note.items')?.severity).toBe('warning');
    expect(check('2027-01-30', '## Fixes\n\nFixed several bugs in one prose paragraph.').findings.find((f) => f.ruleId === 'release_note.items')?.severity).toBe('warning');
    expect(
      check('2027-01-30', '## Fixes\n\n- Fixed login. Updated session cookie. Added retries.').findings.find((f) => f.ruleId === 'release_note.items')?.severity,
    ).toBe('warning');

    const clean = check(
      '2027-01-30',
      '## New Features\n\n- Added writing assistant checks for FAQs.\n- Added writing assistant checks for Events.\n\n## Fixes\n\n- Split list items into separate sentences.',
      '<h2>New Features</h2><ul><li>Added writing assistant checks for FAQs.</li><li>Added writing assistant checks for Events.</li></ul><h2>Fixes</h2><ul><li>Split list items into separate sentences.</li></ul>',
    );
    expect(clean.findings.find((f) => f.ruleId === 'release_note.date')?.severity).toBe('pass');
    expect(clean.findings.find((f) => f.ruleId === 'release_note.items')?.severity).toBe('pass');
  });
});
