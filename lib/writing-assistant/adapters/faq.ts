import type { AssistantInput } from '../types';

export interface FaqEditorDraftState {
  question: string;
  answer: string;
}

export function faqToAssistantInput({
  formData,
  sitePrimaryDomain,
}: {
  formData: FaqEditorDraftState;
  sitePrimaryDomain?: string | null;
}): AssistantInput {
  return {
    entityType: 'faq',
    sitePrimaryDomain: sitePrimaryDomain?.trim() ?? '',
    heading: formData.question ?? '',
    seo: null,
    summary: '',
    bodyHtml: '',
    bodyText: formData.answer ?? '',
  };
}
