import { afterEach, describe, expect, it, vi } from 'vitest';
import { pageEditor } from '../../../test-support/fixtures/pages';
import { runPageSave } from './usePageSave';

const write = { name: 'N', shortName: 'nn', purpose: 'P', text: 'T' };
const answer = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

afterEach(() => vi.unstubAllGlobals());

describe('runPageSave', () => {
  it('posts a new page and puts a saved one with its revision', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(answer(201, pageEditor))
      .mockResolvedValueOnce(answer(201, pageEditor))
      .mockResolvedValueOnce(answer(200, pageEditor));
    vi.stubGlobal('fetch', fetchMock);

    expect(await runPageSave(null, 0, write)).toEqual({ kind: 'saved', view: pageEditor });
    expect(await runPageSave(null, 0, write, 'public')).toEqual({
      kind: 'saved',
      view: pageEditor,
    });
    expect(await runPageSave('pg_1', 4, write)).toEqual({ kind: 'saved', view: pageEditor });
    const [postPrivate, postPublic, put] = fetchMock.mock.calls as [string, RequestInit][];
    expect([postPrivate[1].method, postPublic[1].method, put[1].method]).toEqual([
      'POST',
      'POST',
      'PUT',
    ]);
    expect(JSON.parse(postPrivate[1].body as string)).toEqual({ ...write, visibility: 'private' });
    expect(JSON.parse(postPublic[1].body as string)).toEqual({ ...write, visibility: 'public' });
    expect(JSON.parse(put[1].body as string)).toEqual({ ...write, revision: 4 });
  });

  it('turns a 409 into the conflict with the server sentence and the fresh page', async () => {
    const fresh = { ...pageEditor, revision: 9 };
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(
          answer(409, {
            error: 'revision_stale',
            message: 'This page changed after you opened it.',
          }),
        )
        .mockResolvedValueOnce(answer(200, fresh)),
    );
    expect(await runPageSave('pg_1', 4, write)).toEqual({
      kind: 'conflict',
      conflict: { fresh, message: 'This page changed after you opened it.' },
    });
  });

  it('keeps any other refusal as a failure with its field', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValue(
          answer(400, { error: 'short_name_taken', field: 'shortName', message: 'Taken.' }),
        ),
    );
    expect(await runPageSave('pg_1', 4, write)).toMatchObject({
      kind: 'failed',
      failure: { status: 400, error: 'short_name_taken', field: 'shortName', message: 'Taken.' },
    });
  });
});
