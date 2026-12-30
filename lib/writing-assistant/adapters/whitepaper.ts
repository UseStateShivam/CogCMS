import type { AssistantInput } from '../types';

export interface WhitepaperEditorDraftState {
  title: string;
  slug: string;
  description: string;
  metaTitle: string;
  metaDescription: string;
  content: string;
}

export function whitepaperToAssistantInput({
  formData,
  sitePrimaryDomain,
}: {
  formData: WhitepaperEditorDraftState;
  sitePrimaryDomain?: string | null;
}): AssistantInput {
  return {
    entityType: 'whitepaper',
    sitePrimaryDomain: sitePrimaryDomain?.trim() ?? '',
    heading: formData.title ?? '',
    seo: {
      metaTitle: formData.metaTitle ?? '',
      metaDescription: formData.metaDescription ?? '',
    },
    summary: formData.description ?? '',
    bodyHtml: formData.content ?? '',
    // Derived inside evaluateAssistantInput so typing does not parse HTML synchronously.
    bodyText: '',
    entityMeta: {
      slug: formData.slug ?? '',
    },
  };
}
