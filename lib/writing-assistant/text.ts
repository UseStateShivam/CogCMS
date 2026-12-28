import { parse, type HTMLElement } from 'node-html-parser';

export interface ExtractedParagraph {
  text: string;
  wordCount: number;
}

export interface ExtractedHeading {
  level: number;
  text: string;
}

export interface ExtractedImage {
  src: string;
  hasAltAttr: boolean;
  alt: string;
}

export interface ExtractedLink {
  href: string;
  text: string;
}

export interface ParsedHtmlData {
  plainText: string;
  nonHeadingText: string;
  readabilityText: string;
  paragraphs: ExtractedParagraph[];
  headings: ExtractedHeading[];
  images: ExtractedImage[];
  links: ExtractedLink[];
}

export interface ReadabilityResult {
  score: number;
  wordCount: number;
  sentenceCount: number;
  avgSentenceWords: number;
}

const STOPWORDS = new Set([
  'the',
  'an',
  'in',
  'on',
  'at',
  'to',
  'for',
  'of',
  'is',
  'are',
  'was',
  'were',
  'be',
  'been',
  'being',
  'by',
  'from',
  'with',
  'without',
  'as',
  'and',
  'or',
  'but',
  'if',
  'then',
  'than',
  'vs',
  'how',
  'why',
  'what',
  'when',
  'where',
  'who',
  'which',
  'can',
  'could',
  'do',
  'does',
  'did',
  'will',
  'would',
  'should',
  'may',
  'might',
  'your',
  'our',
  'their',
  'this',
  'that',
  'these',
  'those',
  'it',
  'its',
  'into',
  'about',
  'over',
  'under',
  'up',
  'down',
  'out',
  'not',
  'no',
  'via',
  'using',
]);

const ENGLISH_FUNCTION_WORDS = new Set([
  'the',
  'and',
  'of',
  'to',
  'in',
  'is',
  'are',
  'was',
  'were',
  'be',
  'that',
  'this',
  'with',
  'for',
  'from',
  'not',
  'it',
  'its',
  'on',
  'have',
  'has',
  'you',
  'your',
  'our',
  'we',
  'they',
  'can',
  'will',
  'would',
  'should',
  'about',
  'when',
  'which',
  'how',
  'their',
  'as',
  'at',
  'by',
  'or',
  'an',
  'but',
  'if',
  'all',
  'more',
  'each',
]);

export const READABILITY_MIN_WORDS = 50;

function normalizeWhitespace(value: string): string {
  return value.replace(/\s+/g, ' ').trim();
}

export function splitWords(text: string): string[] {
  const cleaned = normalizeWhitespace(text);
  if (!cleaned) return [];
  // Include Unicode letters and combining marks so non-Latin drafts are not counted as empty.
  return cleaned.match(/[\p{L}\p{M}\p{N}]+(?:['’-][\p{L}\p{M}\p{N}]+)*/gu) ?? [];
}

export function countWords(text: string): number {
  return splitWords(text).length;
}

export function splitSentences(text: string): string[] {
  if (!text) return [];
  const sentences: string[] = [];
  for (const block of text.split(/\r?\n+/)) {
    const cleaned = normalizeWhitespace(block);
    if (!cleaned) continue;
    for (const segment of cleaned.split(/(?<=[.!?])\s+/)) {
      const trimmed = segment.trim();
      if (countWords(trimmed) > 0) {
        sentences.push(trimmed);
      }
    }
  }
  return sentences;
}

function stripNonContentNodes(root: HTMLElement): void {
  for (const node of root.querySelectorAll('script, style')) {
    node.remove();
  }
}

function extractBlockText(root: HTMLElement): string {
  // Collapse raw HTML source newlines first so wrapped prose stays one sentence,
  // then turn block element boundaries into newlines for sentence splitting.
  const blockBroken = root
    .toString()
    .replace(/\s+/g, ' ')
    .replace(
      /(?:<\/?(?:p|div|br|li|ul|ol|h[1-6]|blockquote|pre|tr|td|th|section|article|hr)\b[^>]*>)+/gi,
      '\n',
    );
  return parse(blockBroken)
    .text.split(/\r?\n+/)
    .map(normalizeWhitespace)
    .filter(Boolean)
    .join('\n');
}

export function extractHtmlDocumentData(html: string): ParsedHtmlData {
  if (!html || !html.trim()) {
    return {
      plainText: '',
      nonHeadingText: '',
      readabilityText: '',
      paragraphs: [],
      headings: [],
      images: [],
      links: [],
    };
  }

  const root = parse(html);
  stripNonContentNodes(root);

  const headingEls = root.querySelectorAll('h1, h2, h3, h4, h5, h6');
  const headings: ExtractedHeading[] = [];
  for (const el of headingEls) {
    const level = Number(el.tagName.slice(1));
    const text = normalizeWhitespace(el.text);
    if (level >= 1 && level <= 6 && text) {
      headings.push({ level, text });
    }
  }

  const paragraphs: ExtractedParagraph[] = [];
  for (const el of root.querySelectorAll('p')) {
    const text = normalizeWhitespace(el.text);
    const wordCount = countWords(text);
    if (wordCount > 0) {
      paragraphs.push({ text, wordCount });
    }
  }

  const images: ExtractedImage[] = root.querySelectorAll('img').map((el) => {
    const altAttr = el.getAttribute('alt');
    return {
      src: el.getAttribute('src')?.trim() ?? '',
      // Preserve presence vs absence so intentional decorative alt="" passes W3C checks.
      hasAltAttr: altAttr !== undefined,
      alt: altAttr ?? '',
    };
  });

  const links: ExtractedLink[] = [];
  for (const el of root.querySelectorAll('a')) {
    const href = el.getAttribute('href')?.trim() ?? '';
    if (href) {
      links.push({ href, text: normalizeWhitespace(el.text) });
    }
  }

  const readabilityText = extractBlockText(root);
  const plainText = normalizeWhitespace(readabilityText);

  // Exclude heading elements so subheadings inside the body cannot satisfy early-answer checks.
  for (const heading of headingEls) {
    heading.remove();
  }
  const nonHeadingText = normalizeWhitespace(extractBlockText(root));

  return {
    plainText,
    nonHeadingText,
    readabilityText,
    paragraphs,
    headings,
    images,
    links,
  };
}

export function isLikelyEnglishText(text: string): boolean {
  const totalLetters = (text.match(/\p{L}/gu) ?? []).length;
  if (totalLetters === 0) return true;

  const asciiLetters = (text.match(/[A-Za-z]/g) ?? []).length;
  if (asciiLetters / totalLetters < 0.85) return false;

  // Catch accented Latin-script languages (e.g., Spanish, French, German) at evaluation length
  // without penalizing English drafts that include occasional loanwords like "café".
  if (asciiLetters < totalLetters) {
    const words = splitWords(text);
    if (words.length >= READABILITY_MIN_WORDS) {
      let englishMatches = 0;
      for (const word of words) {
        if (ENGLISH_FUNCTION_WORDS.has(word.toLowerCase())) englishMatches += 1;
      }
      if (englishMatches / words.length < 0.05) return false;
    }
  }

  return true;
}

export function estimateSyllables(rawWord: string): number {
  const word = rawWord.toLowerCase().replace(/[^a-z]/g, '');
  if (!word) return 0;
  if (word.length <= 3) return 1;

  const trimmed = word.replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, '').replace(/^y/, '');
  const groups = trimmed.match(/[aeiouy]{1,2}/g);
  return Math.max(1, groups ? groups.length : 1);
}

export function computeFleschReadingEase(text: string): ReadabilityResult | null {
  if (!isLikelyEnglishText(text)) return null;

  const words = splitWords(text);
  const wordCount = words.length;
  if (wordCount < READABILITY_MIN_WORDS) return null;

  const sentences = splitSentences(text);
  const sentenceCount = Math.max(1, sentences.length);
  const syllables = words.reduce((sum, word) => sum + estimateSyllables(word), 0);
  const rawScore = 206.835 - 1.015 * (wordCount / sentenceCount) - 84.6 * (syllables / wordCount);
  const score = Math.round(Math.max(0, Math.min(100, rawScore)));

  return {
    score,
    wordCount,
    sentenceCount,
    avgSentenceWords: Math.round((wordCount / sentenceCount) * 10) / 10,
  };
}

/**
 * Extracts normalized heading keywords while keeping 2-3 character domain terms
 * (such as AI, SEO, API, HR, Go, and UX) after stopword filtering.
 */
export function extractHeadingKeywords(heading: string): string[] {
  const cleaned = heading
    .toLowerCase()
    .replace(/['’]s\b/g, '')
    // Treat hyphens as separators so "Zero-Trust" and "Zero trust" produce identical keywords.
    .replace(/[^a-z0-9\s]+/g, ' ');

  const seen = new Set<string>();
  const keywords: string[] = [];
  for (const token of cleaned.split(/\s+/)) {
    if (token.length < 2 || STOPWORDS.has(token) || seen.has(token)) continue;
    seen.add(token);
    keywords.push(token);
  }
  return keywords;
}

export function countKeywordMatches(keywords: string[], windowText: string): number {
  const normalized = windowText.toLowerCase();
  let matches = 0;
  for (const keyword of keywords) {
    const escaped = keyword.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/-/g, '[\\s-]+');
    // Use word boundaries so short terms like "ai" or "hr" do not match inside "said" or "three".
    const pattern = new RegExp(`(?:^|[^a-z0-9])${escaped}(?:$|[^a-z0-9])`, 'i');
    if (pattern.test(normalized)) {
      matches += 1;
    }
  }
  return matches;
}

export function isFilenameLikeAlt(alt: string): boolean {
  const trimmed = alt.trim();
  if (!trimmed) return false;
  return (
    /\.(?:png|jpe?g|webp|gif|svg|avif)$/i.test(trimmed) ||
    /^(?:img|dsc|screenshot)[_\s-]*\d+/i.test(trimmed)
  );
}

function normalizeHost(host: string): string {
  return host.trim().toLowerCase().replace(/^www\./, '');
}

export function isInternalHref(href: string, sitePrimaryDomain: string): boolean {
  const trimmed = href.trim();
  if (!trimmed) return false;
  if (
    trimmed.startsWith('#') ||
    /^(?:mailto|tel|javascript|data):/i.test(trimmed)
  ) {
    return false;
  }
  // Root-relative links stay on the same site; protocol-relative "//host" links can leave it.
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return true;
  }
  if (!sitePrimaryDomain.trim()) return false;

  try {
    const siteUrl = new URL(
      sitePrimaryDomain.includes('://') ? sitePrimaryDomain : `https://${sitePrimaryDomain}`,
    );
    const linkUrl = new URL(trimmed.startsWith('//') ? `https:${trimmed}` : trimmed);
    if (linkUrl.protocol !== 'http:' && linkUrl.protocol !== 'https:') return false;
    return normalizeHost(linkUrl.host) === normalizeHost(siteUrl.host);
  } catch {
    return false;
  }
}
