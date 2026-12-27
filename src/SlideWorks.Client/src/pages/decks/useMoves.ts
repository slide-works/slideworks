import { useRef, useState } from 'react';
import { moveDeck, setDeckFolder, setDeckPinned } from '../../api/deckGroups';
import type { LibraryRow, SharingSummary } from '../../api/types';
import { failureWords, readLibrary } from './useLibrary';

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

type Change = (later: (then: () => void) => void) => Promise<unknown>;

type Page = {
  reload(): Promise<void>;
  titleOf(deckId: string): string;
  openFamily(parentId: string): void;
  // Told of each failure: the deck it was about, and whether it was Undo's.
  failed(deckId: string, undo: boolean): void;
};

const parentOf = (deck: LibraryRow) =>
  deck.parentId ?? (deck.own ? deck.hiddenParentId : null) ?? null;

// A folder deleted since can't be gone back to, and the server refuses the whole Undo for it: the deck goes to no folder
// instead. Read at each press, so that one deleted a moment ago counts. With a parent the server ignores the folder.
// When the folders can't be read, the move is sent as it was and the server decides: a deck left shared is worse.
async function stillThere(back: Back): Promise<Back> {
  if (back.parentId !== null || back.folderId === null) return back;
  return readLibrary().then(
    ({ folders }) =>
      folders.some((folder) => folder.id === back.folderId) ? back : { ...back, folderId: null },
    () => back,
  );
}

export function useMoves({ reload, titleOf, openFamily, failed }: Page): Moves {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [moved, setMoved] = useState<{ notice: MoveNotice; back: Back } | null>(null);
  // State is a render behind a second call in the same event.
  const out = useRef(false);

  // A change hands `later` what to do once the list has been read again, as the controls come back: a notice that
  // showed any sooner would offer an Undo that does nothing yet.
  async function run(deckId: string, change: Change, undo = false): Promise<boolean> {
    if (out.current) return false;
    out.current = true;
    setBusy(true);
    setError(null);
    let made = true;
    let afterwards = () => {};
    try {
      await change((then) => (afterwards = then));
    } catch (failure) {
      made = false;
      failed(deckId, undo);
      setError(failureWords(failure));
    }
    await reload();
    afterwards();
    out.current = false;
    setBusy(false);
    return made;
  }

  // A move: the next one puts the last one's notice away.
  const move = (deckId: string, change: Change) =>
    run(deckId, (later) => {
      setMoved(null);
      return change(later);
    });

  return {
    putInside: (deck, parentId) =>
      move(deck.id, async (later) => {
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
        later(() => setMoved({ notice, back }));
      }),
    takeOut: (deck, folderId) =>
      move(deck.id, async () => {
        await moveDeck(deck.id, { parentId: null, folderId, fromParentId: parentOf(deck) });
      }),
    moveToFolder: (deck, folderId) => move(deck.id, () => setDeckFolder(deck.id, folderId)),
    setPinned: (deck, pinned) => run(deck.id, () => setDeckPinned(deck.id, pinned)),
    undo: () =>
      moved === null
        ? Promise.resolve(false)
        : run(
            moved.notice.deckId,
            async (later) => {
              await moveDeck(moved.notice.deckId, await stillThere(moved.back));
              if (moved.back.parentId !== null) openFamily(moved.back.parentId);
              later(() => setMoved(null));
            },
            true,
          ),
    dismiss: () => {
      setMoved(null);
      setError(null);
    },
    busy,
    notice: moved?.notice ?? null,
    error,
  };
}
