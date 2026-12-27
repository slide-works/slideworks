import { afterEach, describe, expect, it, vi } from 'vitest';
import { stubFetch } from '../test-support/stubFetch';
import {
  createFolder,
  deleteFolder,
  moveDeck,
  renameFolder,
  setDeckFolder,
  setDeckPinned,
} from './deckGroups';

const move = { parentId: 'P1', folderId: null, fromParentId: null };

// An id that would change the path if it were put in unescaped.
const odd = 'a/b?c#d e';
const escaped = 'a%2Fb%3Fc%23d%20e';

describe('deckGroups', () => {
  afterEach(() => vi.unstubAllGlobals());

  it.each([
    ['createFolder', () => createFolder('Talks'), 'POST', '/api/folders', { name: 'Talks' }],
    [
      'renameFolder',
      () => renameFolder('fld_1', 'Talks'),
      'PUT',
      '/api/folders/fld_1',
      { name: 'Talks' },
    ],
    ['deleteFolder', () => deleteFolder('fld_1'), 'DELETE', '/api/folders/fld_1', undefined],
    [
      'setDeckFolder',
      () => setDeckFolder('D1', 'fld_1'),
      'PUT',
      '/api/decks/D1/folder',
      { folderId: 'fld_1' },
    ],
    [
      'setDeckFolder, to no folder',
      () => setDeckFolder('D1', null),
      'PUT',
      '/api/decks/D1/folder',
      { folderId: null },
    ],
    [
      'setDeckPinned',
      () => setDeckPinned('D1', false),
      'PUT',
      '/api/decks/D1/pin',
      { pinned: false },
    ],
    ['moveDeck', () => moveDeck('D1', move), 'PUT', '/api/decks/D1/parent', move],
  ])('%s sends the method, path and body', async (_, call, method, path, body) => {
    const fetchMock = stubFetch(200, {});

    await call();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect([init.method, url]).toEqual([method, path]);
    expect(init.body === undefined ? undefined : JSON.parse(init.body)).toEqual(body);
  });

  it.each([
    ['renameFolder', () => renameFolder(odd, 'Talks'), `/api/folders/${escaped}`],
    ['deleteFolder', () => deleteFolder(odd), `/api/folders/${escaped}`],
    ['setDeckFolder', () => setDeckFolder(odd, null), `/api/decks/${escaped}/folder`],
    ['setDeckPinned', () => setDeckPinned(odd, true), `/api/decks/${escaped}/pin`],
    ['moveDeck', () => moveDeck(odd, move), `/api/decks/${escaped}/parent`],
  ])('%s escapes the id in the path', async (_, call, path) => {
    const fetchMock = stubFetch(200, {});

    await call();

    expect(fetchMock.mock.calls[0][0]).toBe(path);
  });
});
