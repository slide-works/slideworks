import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ApiError, api } from '../../api/client';
import type { DecksLibraryView, DeckRow, LibraryRow, SharedDeckRow } from '../../api/types';

type Read = { view: DecksLibraryView | null; failure: string | null; reading: boolean };

export function failureWords(error: unknown): string {
  return error instanceof ApiError ? error.message : "Can't reach SlideWorks.";
}

// An unchanged row keeps its object: DeckThumb caches a cover by it, so a new object reads the cover again.
function keep<T extends { id: string }>(before: readonly T[], next: T[]): T[] {
  const rows = new Map(before.map((row) => [row.id, row]));
  return next.map((row) => {
    const was = rows.get(row.id);
    return was && JSON.stringify(was) === JSON.stringify(row) ? was : row;
  });
}

const owned = new WeakMap<DeckRow, LibraryRow>();
const sharedOnes = new WeakMap<SharedDeckRow, LibraryRow>();

function once<T extends object>(rows: WeakMap<T, LibraryRow>, row: T, make: () => LibraryRow) {
  let made = rows.get(row);
  if (!made) rows.set(row, (made = make()));
  return made;
}

// The decks library. A re-read never blanks what is shown, the newest read wins, and reload() resolves once an answer
// at least as new as its own is in.
export function useLibrary() {
  const [read, setRead] = useState<Read>({ view: null, failure: null, reading: true });
  const started = useRef(0);
  const settled = useRef(0);
  const waiting = useRef<{ read: number; done(): void }[]>([]);

  const fetchLibrary = useCallback(() => {
    const mine = ++started.current;
    return new Promise<void>((done) => {
      waiting.current.push({ read: mine, done });
      const settle = (next: (was: Read) => Pick<Read, 'view' | 'failure'>) => {
        if (mine < settled.current) return;
        settled.current = mine;
        setRead((was) => ({ ...next(was), reading: mine < started.current }));
        waiting.current = waiting.current.filter((waiter) => {
          if (waiter.read > mine) return true;
          waiter.done();
          return false;
        });
      };
      api.get<DecksLibraryView>('/api/decks').then(
        (view) =>
          settle((was) => ({
            view: {
              ...view,
              decks: keep(was.view?.decks ?? [], view.decks),
              sharedWithMe: keep(was.view?.sharedWithMe ?? [], view.sharedWithMe),
            },
            failure: null,
          })),
        (error: unknown) => settle((was) => ({ view: was.view, failure: failureWords(error) })),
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
  const rows = useMemo(
    () => ({
      own: (read.view?.decks ?? []).map((row) => once(owned, row, () => ({ ...row, own: true }))),
      shared: (read.view?.sharedWithMe ?? []).map((row) =>
        once(sharedOnes, row, () => ({ ...row, own: false })),
      ),
    }),
    [read.view],
  );

  return { ...read, rows, reload };
}
