import type { AssistantInput } from '../types';

export interface BlogEditorDraftState {
  title: string;
  slug: string;
  excerpt: string;
  imageUrl: string;
  imageAlt: string;
  metaTitle: string;
  metaDescription: string;
  relatedSlugs: string[];
}

export function blogToAssistantInput({
  formData,
  content,
  sitePrimaryDomain,
}: {
  formData: BlogEditorDraftState;
  content: string;
  sitePrimaryDomain?: string | null;
}): AssistantInput {
  return {
    entityType: 'blog',
    sitePrimaryDomain: sitePrimaryDomain?.trim() ?? '',
    heading: formData.title ?? '',
    seo: {
      metaTitle: formData.metaTitle ?? '',
      metaDescription: formData.metaDescription ?? '',
    },
    summary: formData.excerpt ?? '',
    bodyHtml: content ?? '',
    // Derived inside evaluateAssistantInput so typing does not parse HTML synchronously.
    bodyText: '',
    media: {
      coverUrl: formData.imageUrl ?? '',
      coverAlt: formData.imageAlt ?? '',
    },
    entityMeta: {
      slug: formData.slug ?? '',
      relatedSlugs: Array.isArray(formData.relatedSlugs) ? formData.relatedSlugs : [],
    },
  };
}
