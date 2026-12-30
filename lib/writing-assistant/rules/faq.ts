import { countWords, isLikelyEnglishText, splitSentences } from '../text';
import type { AssistantFinding, AssistantInput, AssistantRule } from '../types';

export const FAQ_QUESTION_MIN_WORDS = 3;
export const FAQ_ANSWER_MIN_WORDS = 10;
export const FAQ_ANSWER_MAX_WORDS = 80;
export const FAQ_ANSWER_MAX_SENTENCES = 4;

const QUESTION_OPENER_RE =
  /^(?:what|why|how|when|where|who|whose|whom|which|can|could|do|does|did|is|are|was|were|will|would|should|may|must|shall|have|has|what['’]s|why['’]s|how['’]s|when['’]s|where['’]s|who['’]s|can['’]t|couldn['’]t|don['’]t|doesn['’]t|didn['’]t|isn['’]t|aren['’]t|wasn['’]t|weren['’]t|won['’]t|wouldn['’]t|shouldn['’]t|hasn['’]t|haven['’]t)\b/i;

export const faqQuestionPhrasingRule: AssistantRule = {
  id: 'faq.question.user_phrasing',
  run(input: AssistantInput): AssistantFinding {
    const question = input.heading.trim();
    if (!question) {
      return {
        ruleId: 'faq.question.user_phrasing',
        severity: 'skipped',
        targetField: 'question',
        message: 'Add a question to check phrasing.',
      };
    }

    if (!isLikelyEnglishText(question)) {
      return {
        ruleId: 'faq.question.user_phrasing',
        severity: 'skipped',
        targetField: 'question',
        message: 'Question phrasing is not evaluated for non-English text.',
      };
    }

    const endsWithQuestionMark = question.endsWith('?');
    const wordCount = countWords(question);
    const startsWithOpener = QUESTION_OPENER_RE.test(question);

    const issues: string[] = [];
    if (!startsWithOpener) issues.push('start with a question word (e.g., How, What, Can)');
    if (wordCount < FAQ_QUESTION_MIN_WORDS) {
      issues.push(`use at least ${FAQ_QUESTION_MIN_WORDS} words`);
    }
    if (!endsWithQuestionMark) issues.push('end with "?"');

    if (issues.length > 0) {
      return {
        ruleId: 'faq.question.user_phrasing',
        severity: 'warning',
        targetField: 'question',
        message: 'Question is not phrased like a typical reader query.',
        hint: `Try to ${issues.join(', ')}.`,
      };
    }

    return {
      ruleId: 'faq.question.user_phrasing',
      severity: 'pass',
      targetField: 'question',
      message: 'Question is phrased naturally for readers.',
    };
  },
};

export const faqAnswerBrevityRule: AssistantRule = {
  id: 'faq.answer.brevity',
  run(input: AssistantInput): AssistantFinding {
    const answer = input.bodyText.trim();
    const wordCount = countWords(answer);
    if (wordCount === 0) {
      return {
        ruleId: 'faq.answer.brevity',
        severity: 'skipped',
        targetField: 'answer',
        message: 'Add an answer to check length and clarity.',
      };
    }

    if (wordCount < FAQ_ANSWER_MIN_WORDS) {
      return {
        ruleId: 'faq.answer.brevity',
        severity: 'warning',
        targetField: 'answer',
        message: `Answer is very short (${wordCount} word${wordCount === 1 ? '' : 's'}).`,
        hint: `Aim for ${FAQ_ANSWER_MIN_WORDS}–${FAQ_ANSWER_MAX_WORDS} words so the answer is clear on its own.`,
      };
    }

    const sentenceCount = splitSentences(answer).length;
    if (wordCount > FAQ_ANSWER_MAX_WORDS || sentenceCount > FAQ_ANSWER_MAX_SENTENCES) {
      return {
        ruleId: 'faq.answer.brevity',
        severity: 'warning',
        targetField: 'answer',
        message: `Answer is long for an FAQ (${wordCount} words, ${sentenceCount} sentence${sentenceCount === 1 ? '' : 's'}).`,
        hint: `Keep answers concise and direct (${FAQ_ANSWER_MIN_WORDS}–${FAQ_ANSWER_MAX_WORDS} words, up to ${FAQ_ANSWER_MAX_SENTENCES} sentences).`,
      };
    }

    return {
      ruleId: 'faq.answer.brevity',
      severity: 'pass',
      targetField: 'answer',
      message: `Answer length looks concise (${wordCount} words, ${sentenceCount} sentence${sentenceCount === 1 ? '' : 's'}).`,
    };
  },
};

export const faqRules: AssistantRule[] = [faqQuestionPhrasingRule, faqAnswerBrevityRule];
