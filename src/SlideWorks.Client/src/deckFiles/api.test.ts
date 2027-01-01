import { afterEach, describe, expect, it, vi } from 'vitest';
import { deckFiles } from '../test-support/fixtures/screens';
import { stubFetch } from '../test-support/stubFetch';
import {
  addDeckFile,
  changeDeckFile,
  deckFileContentUrl,
  deckFileFailure,
  getDeckFile,
  linkDeckFile,
  removeDeckFile,
  replaceDeckFile,
  restoreDeckFile,
  switchDeckFileVersion,
  unlinkDeckFile,
} from './api';

afterEach(() => vi.unstubAllGlobals());

// An XMLHttpRequest that answers every send with one status and body, and keeps what it was asked.
function stubUpload(status: number, responseText: string) {
  const opened: { method: string; url: string }[] = [];
  class FakeRequest {
    upload = { onprogress: null };
    status = status;
    responseText = responseText;
    onload: (() => void) | null = null;
    open(method: string, url: string) {
      opened.push({ method, url });
    }
    setRequestHeader() {}
    send() {
      this.onload?.();
    }
  }
  vi.stubGlobal('XMLHttpRequest', FakeRequest);
  return opened;
}

const noProgress = () => {};
const signal = () => new AbortController().signal;
const add = () => addDeckFile('deck1', 'a b.pdf', new Blob(['x']), noProgress, signal());

describe('deck files api', () => {
  it.each([
    ['getDeckFile', () => getDeckFile('d', 'f'), 'GET', '/api/decks/d/files/f'],
    ['changeDeckFile', () => changeDeckFile('d', 'f', { note: '' }), 'PUT', '/api/decks/d/files/f'],
    ['linkDeckFile', () => linkDeckFile('d', 'f', 's'), 'PUT', '/api/decks/d/files/f/slides/s'],
    [
      'unlinkDeckFile',
      () => unlinkDeckFile('d', 'f', 's'),
      'DELETE',
      '/api/decks/d/files/f/slides/s',
    ],
    [
      'switchDeckFileVersion',
      () => switchDeckFileVersion('d', 'f', 2),
      'POST',
      '/api/decks/d/files/f/versions/2/use',
    ],
    ['removeDeckFile', () => removeDeckFile('d', 'f'), 'DELETE', '/api/decks/d/files/f'],
    ['restoreDeckFile', () => restoreDeckFile('d', 'f'), 'POST', '/api/decks/d/files/f/restore'],
  ])('%s calls its route', async (_name, call, method, path) => {
    const fetchMock = stubFetch(200, deckFiles.file);
    await call();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect([init.method, url]).toEqual([method, path]);
  });

  it('names the content of a version', () => {
    expect(deckFileContentUrl('d', 'f', 2)).toBe('/api/decks/d/files/f/versions/2/content');
  });

  it('adds with the name, and the slide and keepBoth only when given', async () => {
    const opened = stubUpload(201, JSON.stringify(deckFiles.file));
    await expect(add()).resolves.toEqual(deckFiles.file);
    await addDeckFile('deck1', 'a.pdf', new Blob(['x']), noProgress, signal(), {
      slide: 's1',
      keepBoth: true,
    });
    expect(opened).toEqual([
      { method: 'POST', url: '/api/decks/deck1/files?name=a+b.pdf' },
      { method: 'POST', url: '/api/decks/deck1/files?name=a.pdf&slide=s1&keepBoth=true' },
    ]);
  });

  it('replaces at the versions route', async () => {
    const opened = stubUpload(200, JSON.stringify(deckFiles.file));
    await replaceDeckFile('deck1', 'df_1', new Blob(['x']), noProgress, signal());
    expect(opened).toEqual([{ method: 'POST', url: '/api/decks/deck1/files/df_1/versions' }]);
  });

  it('keeps error, message and file of a refused upload', async () => {
    stubUpload(
      409,
      JSON.stringify({ error: 'file_name_taken', message: 'Taken.', file: 'df_other' }),
    );
    const failure = deckFileFailure(await add().catch((error: unknown) => error));
    expect(failure).toEqual({
      status: 409,
      error: 'file_name_taken',
      file: 'df_other',
      message: 'Taken.',
    });
  });

  it('says a fixed sentence when a refused upload has no JSON', async () => {
    stubUpload(413, '<html>Too large</html>');
    const failure = deckFileFailure(await add().catch((error: unknown) => error));
    expect(failure).toEqual({
      status: 413,
      error: null,
      file: null,
      message: "That didn't work. Try again.",
    });
  });

  it('says it cannot reach the server when there was no answer', () => {
    expect(deckFileFailure(new Error('x'))).toMatchObject({
      status: 0,
      message: "Can't reach SlideWorks.",
    });
  });
});
