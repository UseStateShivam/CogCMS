import type { AssistantInput } from '../types';

export interface EventEditorDraftState {
  title: string;
  slug: string;
  summary: string;
  content: string;
  imageUrl: string;
  imageAlt: string;
  startAt: string;
  endAt: string;
  timeZone: string;
  format: string;
  location: string;
  onlineUrl: string;
  metaTitle: string;
  metaDescription: string;
}

export function eventToAssistantInput({
  formData,
  sitePrimaryDomain,
}: {
  formData: EventEditorDraftState;
  sitePrimaryDomain?: string | null;
}): AssistantInput {
  return {
    entityType: 'event',
    sitePrimaryDomain: sitePrimaryDomain?.trim() ?? '',
    heading: formData.title ?? '',
    seo: {
      metaTitle: formData.metaTitle ?? '',
      metaDescription: formData.metaDescription ?? '',
    },
    summary: formData.summary ?? '',
    bodyHtml: formData.content ?? '',
    // Derived inside evaluateAssistantInput so typing does not parse HTML synchronously.
    bodyText: '',
    media: {
      coverUrl: formData.imageUrl ?? '',
      coverAlt: formData.imageAlt ?? '',
    },
    entityMeta: {
      slug: formData.slug ?? '',
      format: formData.format ?? 'online',
      startAt: formData.startAt ?? '',
      endAt: formData.endAt ?? '',
      timeZone: formData.timeZone ?? '',
      location: formData.location ?? '',
      onlineUrl: formData.onlineUrl ?? '',
    },
  };
}
