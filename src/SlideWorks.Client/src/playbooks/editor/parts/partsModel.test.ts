import { describe, expect, it } from 'vitest';
import { playbookEditor } from '../../../test-support/fixtures/playbooks';
import {
  pageIdsOf,
  draftPartsOf,
  fileCount,
  joinedLength,
  movePart,
  partsSignature,
  placePage,
  writeParts,
  type DraftPart,
  type PagePart,
} from './partsModel';

const parts = draftPartsOf(playbookEditor);
const label = (part: DraftPart) => (part.kind === 'page' ? part.pageId : 'prompt');
const fresh: PagePart = {
  kind: 'page',
  key: 'k_new',
  pageId: 'pg_new',
  shortName: 'new',
  name: 'New page',
  owner: null,
  visibility: 'public',
  revision: null,
  length: 100,
  missing: null,
  files: 1,
  filesChanged: null,
  purpose: null,
};

describe('partsModel', () => {
  it('writes parts in order, pages by id and the own text without one', () => {
    expect(writeParts(parts)).toEqual([
      { kind: 'page', pageId: 'pg_K3m9QaV2xR8t' },
      { kind: 'page', pageId: 'pg_Rb8vJm4Xt6Ne' },
      { kind: 'prompt' },
      { kind: 'page', pageId: 'pg_Wd5nHc7Pz2Lq' },
    ]);
  });

  it('counts the files of every page, one used twice counting twice and a missing one not', () => {
    // The sample: a page with 2 files, one with none, the own text and a missing page.
    expect(fileCount(parts)).toBe(2);
    expect(fileCount([...parts, fresh, fresh])).toBe(4);
  });

  it('joins the length from page lengths and the own text, a missing page adding none', () => {
    expect(joinedLength(parts, 'x'.repeat(306))).toBe(360 + 269 + 306);
  });

  it('missing part shows who and when, and Find another replaces it in place', () => {
    const missing = parts.findIndex((part) => part.kind === 'page' && part.missing !== null);
    const next = placePage(parts, { replace: missing }, fresh);
    expect(next.map(label)).toEqual(['pg_K3m9QaV2xR8t', 'pg_Rb8vJm4Xt6Ne', 'prompt', 'pg_new']);
  });

  it('adds at the end, and a page may be added twice with distinct keys', () => {
    const added = placePage(parts, 'add', fresh);
    expect(added.map(label).at(-1)).toBe('pg_new');
    const twice = placePage(added, 'add', { ...fresh, key: 'k_new2' });
    expect(pageIdsOf(twice).filter((id) => id === 'pg_new')).toHaveLength(2);
    expect(new Set(twice.map((part) => part.key)).size).toBe(twice.length);
  });

  it('moves a part one place and stays put at the ends', () => {
    expect(movePart(parts, 2, -1).map(label)).toEqual([
      'pg_K3m9QaV2xR8t',
      'prompt',
      'pg_Rb8vJm4Xt6Ne',
      'pg_Wd5nHc7Pz2Lq',
    ]);
    expect(movePart(parts, 0, -1)).toBe(parts);
    expect(movePart(parts, 3, 1)).toBe(parts);
  });

  it('tells a changed order from the saved one', () => {
    expect(partsSignature(movePart(parts, 2, -1), 'a')).not.toBe(partsSignature(parts, 'a'));
    expect(partsSignature(parts, 'a')).not.toBe(partsSignature(parts, 'b'));
  });

  it('gives a new playbook with no part rows its own text alone', () => {
    expect(draftPartsOf({ ...playbookEditor, parts: [] })).toEqual([
      { kind: 'prompt', key: expect.any(String) },
    ]);
  });
});
