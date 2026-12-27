import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ApiError, api } from '../../api/client';
import { libraryLists, type DecksLibraryView } from '../../api/types';

type Read = { view: DecksLibraryView | null; failure: string | null; reading: boolean };

export function failureWords(error: unknown): string {
  return error instanceof ApiError ? error.message : "Can't reach SlideWorks.";
}

// The one place the library is read. During a rolling upgrade the answer can come from a server without folders, pins
// and parents: the missing fields are filled in, and the page works as a plain list.
export function readLibrary(): Promise<DecksLibraryView> {
  const plain = { parentId: null, folderId: null, pinned: false, updatedAt: '' };
  return api.get<DecksLibraryView>('/api/decks').then((view) => ({
    ...view,
    folders: view.folders ?? [],
    decks: view.decks.map((row) => Object.assign({ ...plain, hiddenParentId: null }, row)),
    sharedWithMe: view.sharedWithMe.map((row) =>
      Object.assign({ ...plain, canTakeOut: false }, row),
    ),
  }));
}

// An unchanged row keeps its object: DeckThumb caches a cover by it, so a new object reads the cover again.
function keep<T extends { id: string }>(before: readonly T[], next: T[]): T[] {
  const rows = new Map(before.map((row) => [row.id, row]));
  return next.map((row) => {
    const was = rows.get(row.id);
    return was && JSON.stringify(was) === JSON.stringify(row) ? was : row;
  });
}

// The decks library. A re-read never blanks what is shown, the newest read wins, and reload() resolves once an answer
// at least as new as its own is in: true when that read worked.
export function useLibrary() {
  const [read, setRead] = useState<Read>({ view: null, failure: null, reading: true });
  const started = useRef(0);
  const settled = useRef(0);
  const waiting = useRef<{ read: number; done(read: boolean): void }[]>([]);

  const fetchLibrary = useCallback(() => {
    const mine = ++started.current;
    return new Promise<boolean>((done) => {
      waiting.current.push({ read: mine, done });
      const settle = (worked: boolean, next: (was: Read) => Pick<Read, 'view' | 'failure'>) => {
        if (mine < settled.current) return;
        settled.current = mine;
        setRead((was) => ({ ...next(was), reading: mine < started.current }));
        waiting.current = waiting.current.filter((waiter) => {
          if (waiter.read > mine) return true;
          waiter.done(worked);
          return false;
        });
      };
      readLibrary().then(
        (view) =>
          settle(true, (was) => ({
            view: {
              ...view,
              decks: keep(was.view?.decks ?? [], view.decks),
              sharedWithMe: keep(was.view?.sharedWithMe ?? [], view.sharedWithMe),
            },
            failure: null,
          })),
        (error: unknown) =>
          settle(false, (was) => ({ view: was.view, failure: failureWords(error) })),
      );
    });
  }, []);

  const reload = useCallback(() => {
    setRead((was) => ({ ...was, reading: true }));
    return fetchLibrary();
  }, [fetchLibrary]);

  // The first read: the state starts as reading.
  useEffect(() => {
    void fetchLibrary();
  }, [fetchLibrary]);

  // The same rows as `view`, each saying whose it is.
  const rows = useMemo(() => libraryLists(read.view), [read.view]);

  return { ...read, rows, reload };
}
