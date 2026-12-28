import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('Phase 1 writing assistant wiring (Blogs)', () => {
  it('mounts WritingAssistantPanel in the blog editor for both new and existing posts', () => {
    const blogEditor = readFileSync(
      new URL('../../app/admin/dashboard/blogs/new/page.tsx', import.meta.url),
      'utf8',
    );

    expect(blogEditor).toContain(
      "import { WritingAssistantPanel } from '@/components/admin/WritingAssistantPanel';",
    );
    expect(blogEditor).toContain(
      "import { blogToAssistantInput } from '@/lib/writing-assistant/adapters/blog';",
    );
    expect(blogEditor).toContain('<WritingAssistantPanel');
    expect(blogEditor).toContain('onClick={() => setShowAssistant((open) => !open)}');
    expect(blogEditor).toContain("window.matchMedia('(max-width: 1023px)').matches");
    expect(blogEditor).toContain('setIsSeoOpen(true)');
  });

  it('keeps WritingAssistantPanel purely client-side, non-modal, and debounced with skipped support', () => {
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
  });
});
