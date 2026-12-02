import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { getRestoreConfirmationCopy } from '../../components/admin/RevisionDrawer';

describe('RevisionDrawer live-unpublish warning', () => {
  it('warns explicitly when restoring a live blog post', () => {
    const copy = getRestoreConfirmationCopy({
      entityType: 'blog',
      version: '1.1',
      isLive: true,
    });

    expect(copy.title).toBe('Restore Version 1.1 as draft?');
    expect(copy.warning).toBe(
      'This post is live. Restoring will unpublish it until you click Publish.',
    );
    expect(copy.confirmLabel).toBe('Unpublish & Restore as Draft');
  });

  it('warns explicitly when restoring a live event', () => {
    const copy = getRestoreConfirmationCopy({
      entityType: 'event',
      version: '2.0',
      isLive: true,
    });

    expect(copy.warning).toBe(
      'This event is live. Restoring will unpublish it until you click Publish.',
    );
    expect(copy.confirmLabel).toBe('Unpublish & Restore as Draft');
  });

  it('uses standard draft copy without unpublish warning when entity is a draft', () => {
    const copy = getRestoreConfirmationCopy({
      entityType: 'blog',
      version: '1.0',
      isLive: false,
    });

    expect(copy.warning).toBeNull();
    expect(copy.confirmLabel).toBe('Restore as Draft');
  });

  it('wires live entity status into RevisionDrawer and resets to draft on restore in both editors', () => {
    const drawerSource = readFileSync(
      new URL('../../components/admin/RevisionDrawer.tsx', import.meta.url),
      'utf8',
    );
    const blogEditor = readFileSync(
      new URL('../../app/admin/dashboard/blogs/new/page.tsx', import.meta.url),
      'utf8',
    );
    const eventEditor = readFileSync(
      new URL('../../app/admin/dashboard/events/new/page.tsx', import.meta.url),
      'utf8',
    );

    expect(drawerSource).toContain('role="alert"');
    expect(drawerSource).toContain("isLive ?? currentDraft?.status === 'publish'");
    for (const source of [blogEditor, eventEditor]) {
      expect(source).toContain("data.status === 'publish' ? 'publish' : 'draft'");
      expect(source).toContain("isLive={entityStatus === 'publish'}");
      expect(source).toContain("setEntityStatus('draft');");
    }
  });
});
