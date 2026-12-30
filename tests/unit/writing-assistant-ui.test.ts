import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const EDITORS = [
  {
    name: 'Blogs',
    pagePath: '../../app/admin/dashboard/blogs/new/page.tsx',
    adapterImport: "import { blogToAssistantInput } from '@/lib/writing-assistant/adapters/blog';",
    extraCheck: 'setIsSeoOpen(true)',
  },
  {
    name: 'Whitepapers',
    pagePath: '../../app/admin/dashboard/whitepapers/new/page.tsx',
    adapterImport:
      "import { whitepaperToAssistantInput } from '@/lib/writing-assistant/adapters/whitepaper';",
  },
  {
    name: 'FAQs',
    pagePath: '../../app/admin/dashboard/faqs/new/page.tsx',
    adapterImport: "import { faqToAssistantInput } from '@/lib/writing-assistant/adapters/faq';",
  },
  {
    name: 'Events',
    pagePath: '../../app/admin/dashboard/events/new/page.tsx',
    adapterImport: "import { eventToAssistantInput } from '@/lib/writing-assistant/adapters/event';",
  },
  {
    name: 'Release Notes',
    pagePath: '../../app/admin/dashboard/release-notes/new/page.tsx',
    adapterImport:
      "import { releaseNoteToAssistantInput } from '@/lib/writing-assistant/adapters/release-note';",
  },
];

describe('Phase 1 writing assistant wiring (all editors)', () => {
  it.each(EDITORS)(
    'mounts shared WritingAssistantPanel in the $name editor',
    ({ pagePath, adapterImport, extraCheck }) => {
      const source = readFileSync(new URL(pagePath, import.meta.url), 'utf8');

      expect(source).toContain(
        "import { WritingAssistantPanel } from '@/components/admin/WritingAssistantPanel';",
      );
      expect(source).toContain(adapterImport);
      expect(source).toContain('<WritingAssistantPanel');
      expect(source).toContain('aria-pressed={showAssistant}');
      expect(source).toContain('onClick={() => setShowAssistant((open) => !open)}');
      expect(source).toContain("window.matchMedia('(max-width: 1023px)').matches");
      if (extraCheck) {
        expect(source).toContain(extraCheck);
      }
    },
  );

  it('keeps WritingAssistantPanel purely client-side, non-modal, and debounced with labels for all fields', () => {
    const panel = readFileSync(
      new URL('../../components/admin/WritingAssistantPanel.tsx', import.meta.url),
      'utf8',
    );

    expect(panel).toContain('ASSISTANT_DEBOUNCE_MS = 300');
    expect(panel).toContain('role="complementary"');
    expect(panel).not.toContain('bg-black/25');
    expect(panel).toContain('saving and publishing are never blocked');
    expect(panel).toContain('Not Evaluated');
    expect(panel).not.toContain('fetch(');
    for (const field of [
      'question:',
      'answer:',
      'version:',
      'date:',
      'summary:',
      'startAt:',
      'endAt:',
      'timeZone:',
      'location:',
      'onlineUrl:',
    ]) {
      expect(panel).toContain(field);
    }
  });
});
