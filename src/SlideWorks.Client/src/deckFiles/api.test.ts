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

type Progress = { lengthComputable: boolean; loaded: number; total: number };

// An XMLHttpRequest that answers every send with one status and body, after the progress events given, and keeps what it
// was asked. With no status it never answers.
function stubUpload(status: number | null, responseText = '', progress: Progress[] = []) {
  const opened: { method: string; url: string }[] = [];
  const calls = { sent: 0, aborted: 0 };
  class FakeRequest {
    upload: { onprogress: ((event: Progress) => void) | null } = { onprogress: null };
    status = status ?? 0;
    responseText = responseText;
    onload: (() => void) | null = null;
    onabort: (() => void) | null = null;
    open(method: string, url: string) {
      opened.push({ method, url });
    }
    setRequestHeader() {}
    send() {
      calls.sent += 1;
      for (const event of progress) this.upload.onprogress?.(event);
      if (status !== null) this.onload?.();
    }
    abort() {
      calls.aborted += 1;
      this.onabort?.();
    }
  }
  vi.stubGlobal('XMLHttpRequest', FakeRequest);
  return { opened, calls };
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
    const { opened } = stubUpload(201, JSON.stringify(deckFiles.file));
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
    const { opened } = stubUpload(200, JSON.stringify(deckFiles.file));
    await replaceDeckFile('deck1', 'df_1', new Blob(['x']), noProgress, signal());
    expect(opened).toEqual([{ method: 'POST', url: '/api/decks/deck1/files/df_1/versions' }]);
  });

  it('says how far an upload is, in whole percent, when the length is known', async () => {
    stubUpload(201, JSON.stringify(deckFiles.file), [
      { lengthComputable: true, loaded: 1, total: 3 },
      { lengthComputable: false, loaded: 2, total: 0 },
      { lengthComputable: true, loaded: 3, total: 3 },
    ]);
    const onProgress = vi.fn();
    await addDeckFile('deck1', 'a.pdf', new Blob(['x']), onProgress, signal());
    expect(onProgress.mock.calls).toEqual([[33], [100]]);
  });

  it('stops an upload that is cancelled', async () => {
    const { calls } = stubUpload(null);
    const controller = new AbortController();
    const upload = addDeckFile('deck1', 'a.pdf', new Blob(['x']), noProgress, controller.signal);
    controller.abort();
    await expect(upload).rejects.toThrow('The upload was cancelled.');
    expect(calls).toEqual({ sent: 1, aborted: 1 });
  });

  it('sends nothing when cancelled before it starts', async () => {
    const { calls } = stubUpload(201, JSON.stringify(deckFiles.file));
    const upload = addDeckFile('deck1', 'a.pdf', new Blob(['x']), noProgress, AbortSignal.abort());
    await expect(upload).rejects.toThrow('The upload was cancelled.');
    expect(calls.sent).toBe(0);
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
