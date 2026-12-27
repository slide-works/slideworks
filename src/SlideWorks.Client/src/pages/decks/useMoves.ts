import { useRef, useState } from 'react';
import { moveDeck, setDeckFolder, setDeckPinned } from '../../api/deckGroups';
import type { LibraryRow, SharingSummary } from '../../api/types';
import { failureWords } from './useLibrary';

// A move that opened the deck to more people.
export type MoveNotice = {
  deckId: string;
  deckTitle: string;
  parentTitle: string;
  newAccess: SharingSummary;
};

// Every method resolves true once its change is made and the library read again, and false when it failed or another
// change was still out.
export type Moves = {
  putInside(deck: LibraryRow, parentId: string): Promise<boolean>;
  takeOut(deck: LibraryRow, folderId: string | null): Promise<boolean>;
  moveToFolder(deck: LibraryRow, folderId: string | null): Promise<boolean>;
  setPinned(deck: LibraryRow, pinned: boolean): Promise<boolean>;
  undo(): Promise<boolean>;
  dismiss(): void;
  busy: boolean;
  notice: MoveNotice | null;
  error: string | null;
};

// What Undo sends back.
type Back = { parentId: string | null; folderId: string | null; fromParentId: string | null };

type Page = {
  reload(): Promise<void>;
  titleOf(deckId: string): string;
  openFamily(parentId: string): void;
};

const parentOf = (deck: LibraryRow) =>
  deck.parentId ?? (deck.own ? deck.hiddenParentId : null) ?? null;

export function useMoves({ reload, titleOf, openFamily }: Page): Moves {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [moved, setMoved] = useState<{ notice: MoveNotice; back: Back } | null>(null);
  // State is a render behind a second call in the same event.
  const out = useRef(false);

  // What a change returns is done once the list has been read again, as the controls come back: a notice that showed
  // any sooner would offer an Undo that does nothing yet.
  async function run(change: () => Promise<(() => void) | void>): Promise<boolean> {
    if (out.current) return false;
    out.current = true;
    setBusy(true);
    setError(null);
    let made = true;
    let afterwards: (() => void) | void = undefined;
    try {
      afterwards = await change();
    } catch (failed) {
      made = false;
      setError(failureWords(failed));
    }
    await reload();
    afterwards?.();
    out.current = false;
    setBusy(false);
    return made;
  }

  // A move: the next one puts the last one's notice away.
  const move = (change: () => Promise<(() => void) | void>) =>
    run(() => {
      setMoved(null);
      return change();
    });

  return {
    putInside: (deck, parentId) =>
      move(async () => {
        const result = await moveDeck(deck.id, {
          parentId,
          folderId: deck.folderId,
          fromParentId: parentOf(deck),
        });
        openFamily(parentId);
        const { newAccess } = result;
        if (newAccess === null) return;
        const notice = {
          deckId: deck.id,
          deckTitle: deck.title,
          parentTitle: titleOf(parentId),
          newAccess,
        };
        const back = {
          parentId: result.previousParentId,
          folderId: result.previousFolderId,
          fromParentId: result.parentId,
        };
        return () => setMoved({ notice, back });
      }),
    takeOut: (deck, folderId) =>
      move(async () => {
        await moveDeck(deck.id, { parentId: null, folderId, fromParentId: parentOf(deck) });
      }),
    moveToFolder: (deck, folderId) => move(() => setDeckFolder(deck.id, folderId)),
    setPinned: (deck, pinned) => run(() => setDeckPinned(deck.id, pinned)),
    undo: () =>
      moved === null
        ? Promise.resolve(false)
        : run(async () => {
            await moveDeck(moved.notice.deckId, moved.back);
            if (moved.back.parentId !== null) openFamily(moved.back.parentId);
            return () => setMoved(null);
          }),
    dismiss: () => {
      setMoved(null);
      setError(null);
    },
    busy,
    notice: moved?.notice ?? null,
    error,
  };
}
