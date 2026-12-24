import { describe, expect, it } from 'vitest';
import { pageEditor, pageVisibility, pages } from './pages';

describe('the Pages samples', () => {
  it('parses pages.json into a PagesView with the exact row keys', () => {
    expect(Object.keys(pages).sort()).toEqual(['nextCursor', 'pages']);
    expect(pages.pages.length).toBeGreaterThan(0);
    for (const row of pages.pages) {
      expect(Object.keys(row).sort()).toEqual([
        'canEdit',
        'files',
        'id',
        'length',
        'name',
        'owner',
        'purpose',
        'shared',
        'shortName',
        'source',
        'through',
        'updated',
        'usedIn',
        'visibility',
      ]);
      expect(['private', 'public', 'named']).toContain(row.visibility);
      expect(['yours', 'shared', 'public']).toContain(row.source);
      if (row.shared !== null) expect(Object.keys(row.shared).sort()).toEqual(['people', 'teams']);
      expect(Object.keys(row.usedIn).sort()).toEqual(['playbooks', 'yours']);
    }
  });

  it('has the actor own page as the one row with a null owner, and groups by owner', () => {
    const yours = pages.pages.filter((row) => row.owner === null);
    expect(yours.length).toBeGreaterThan(0);
    expect(pages.pages.some((row) => row.owner !== null)).toBe(true);
    expect(yours.map((row) => row.id)).toContain(pageEditor.id);
  });

  it('parses page-editor.json into a PageEditorView whose usedIn and url agree', () => {
    expect(Object.keys(pageEditor).sort()).toEqual([
      'canEdit',
      'created',
      'files',
      'id',
      'isOwner',
      'lastEdit',
      'name',
      'owner',
      'purpose',
      'revision',
      'server',
      'shared',
      'shortName',
      'source',
      'text',
      'through',
      'url',
      'usedIn',
      'visibility',
    ]);
    expect(['yours', 'shared', 'public']).toContain(pageEditor.source);
    expect(Object.keys(pageEditor.shared ?? {}).sort()).toEqual(['people', 'teams']);
    expect(typeof pageEditor.revision).toBe('number');
    expect(pageEditor.url).toBe(`https://${pageEditor.server}/playbooks/pages/${pageEditor.id}`);
    expect(Object.keys(pageEditor.usedIn).sort()).toEqual(['others', 'yours']);
  });

  it("agrees between the row's length and the editor's text for the same page", () => {
    const row = pages.pages.find((candidate) => candidate.id === pageEditor.id);
    expect(row?.length).toBe(pageEditor.text.length);
  });

  it('parses page-visibility.json into a PageVisibilityView', () => {
    expect(Object.keys(pageVisibility).sort()).toEqual([
      'applied',
      'othersLosing',
      'playbooksMadePrivate',
      'visibility',
    ]);
    expect(pageVisibility.playbooksMadePrivate[0]).toEqual({
      id: 'pbk_7Hq2xVm4Tn8K',
      name: 'Sprint review',
    });
  });
});
