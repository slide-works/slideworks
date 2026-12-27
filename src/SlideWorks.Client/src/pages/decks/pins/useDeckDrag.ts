import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react';
import { libraryRows, type DecksLibraryView } from '../../../api/types';
import type { Moves } from '../useMoves';

// The drag's own data type: a dropped file, link or piece of text doesn't carry it.
const DECK_TYPE = 'application/x-slideworks-deck';

const ROW = 'tr[data-deck-id][draggable="true"]';
const TARGET = '[data-folder-drop], [data-deck-drop]';

type Page = { library: DecksLibraryView | null; moves: Moves };

// What dropping the deck on the element would do, or null when the element doesn't take it. Read at the moment it is
// asked, so that a re-read in the middle of a drag counts.
function moveOnto(target: HTMLElement, deckId: string, { library, moves }: Page) {
  const deck = library && libraryRows(library).find((row) => row.own && row.id === deckId);
  if (!library || !deck || !deck.own || moves.busy) return null;

  const { folderDrop, deckId: parentId } = target.dataset;
  if (folderDrop !== undefined) {
    const folderId = folderDrop === 'none' ? null : folderDrop;
    // Where it already is: no move, which would also put away the notice an Undo is offered from.
    if (deck.parentId === null && deck.folderId === folderId) return null;
    // A deck under a parent its owner can't see (hiddenParentId) is only filed: taking it out couldn't be undone.
    return () =>
      deck.parentId === null ? moves.moveToFolder(deck, folderId) : moves.takeOut(deck, folderId);
  }

  const holdsDecks = [...library.decks, ...library.sharedWithMe].some(
    (row) => row.parentId === deckId,
  );
  if (holdsDecks || parentId === undefined || parentId === deckId) return null;
  if (parentId === (deck.parentId ?? deck.hiddenParentId)) return null;
  return () => moves.putInside(deck, parentId);
}

function mark(target: HTMLElement) {
  target.dataset.dropOver = 'true';
  // An outline as well as a tint, so that it isn't said by colour alone.
  target.style.outline = '2px dashed var(--color-accent)';
  target.style.outlineOffset = '-2px';
  if (target instanceof HTMLTableRowElement)
    target.style.backgroundColor = 'var(--color-accent-soft)';
}

function unmark(target: HTMLElement) {
  delete target.dataset.dropOver;
  target.style.outline = '';
  target.style.outlineOffset = '';
  target.style.backgroundColor = '';
}

// Dragging a row onto a folder or a deck, with the browser's own drag events, listened for on the page's root. library
// is null until it has been read.
export function useDeckDrag(
  rootRef: RefObject<HTMLElement | null>,
  library: DecksLibraryView | null,
  moves: Moves,
): void {
  const page = useRef<Page>({ library, moves });
  useLayoutEffect(() => {
    page.current = { library, moves };
  });

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    let dragged: string | null = null;
    let marked: HTMLElement | null = null;

    const show = (target: HTMLElement | null) => {
      if (marked && marked !== target) unmark(marked);
      marked = target;
      if (target) mark(target);
    };
    const end = () => {
      dragged = null;
      show(null);
    };
    const targetOf = (event: DragEvent) => {
      const node = event.target as Node;
      const element = node instanceof Element ? node : node.parentElement;
      return element?.closest<HTMLElement>(TARGET) ?? null;
    };

    const onStart = (event: DragEvent) => {
      // A row itself: a piece of text dragged out of one has a text node here.
      const row = event.target;
      if (!(row instanceof HTMLElement) || !row.matches(ROW) || !event.dataTransfer) return;
      dragged = row.dataset.deckId!;
      event.dataTransfer.setData(DECK_TYPE, dragged);
      event.dataTransfer.effectAllowed = 'move';
      // On the row, not the root: a re-read may take the row out of the page before the drag ends.
      row.addEventListener('dragend', end, { once: true });
    };
    const onOver = (event: DragEvent) => {
      const target = targetOf(event);
      const takes =
        dragged !== null &&
        event.dataTransfer?.types.includes(DECK_TYPE) &&
        target &&
        moveOnto(target, dragged, page.current);
      show(takes ? target : null);
      if (!takes) return;
      event.preventDefault();
      event.dataTransfer!.dropEffect = 'move';
    };
    // Leaving for outside the page, the window's edge included.
    const onLeave = (event: DragEvent) => {
      if (!root.contains(event.relatedTarget as Node | null)) show(null);
    };
    const onDrop = (event: DragEvent) => {
      const deckId = event.dataTransfer?.getData(DECK_TYPE);
      const target = targetOf(event);
      // Only the drag that began here: another page's carries the same type and may name a deck listed here.
      const ours = target && deckId && deckId === dragged;
      const move = ours ? moveOnto(target, deckId, page.current) : null;
      end();
      if (!move) return;
      event.preventDefault();
      void move();
    };

    root.addEventListener('dragstart', onStart);
    root.addEventListener('dragover', onOver);
    root.addEventListener('dragleave', onLeave);
    root.addEventListener('drop', onDrop);
    return () => {
      root.removeEventListener('dragstart', onStart);
      root.removeEventListener('dragover', onOver);
      root.removeEventListener('dragleave', onLeave);
      root.removeEventListener('drop', onDrop);
      end();
    };
  }, [rootRef]);
}
