import { useId, type FunctionComponent } from 'react';
import { libraryRows, type DecksLibraryView, type LibraryRow } from '../../../api/types';
import { MoveSelect } from '../menu/MoveSelect';
import type { Moves } from '../useMoves';

export type InsideSectionProps = {
  deck: LibraryRow;
  library: DecksLibraryView;
  moves: Moves;
  close(): void;
};

const canHold = (row: LibraryRow) =>
  row.parentId === null && (row.own ? row.hiddenParentId === null : row.access === 'write');

// The "Inside a deck" part of a row's ⋯ popover.
export const InsideSection: FunctionComponent<InsideSectionProps> = ({
  deck,
  library,
  moves,
  close,
}) => {
  const heading = useId();
  const rows = libraryRows(library);
  const parent = rows.find((row) => row.id === deck.parentId);
  const hiddenParentId = deck.own ? deck.hiddenParentId : null;
  // A family's folder is its parent's, so a deck taken out stays where the person sees it.
  const folderId = parent ? parent.folderId : deck.folderId;

  // Closing at once leaves the page to focus the row's ⋯ when the move is over, wherever the row is by then.
  const move = (parentId: string) => {
    void (parentId === '' ? moves.takeOut(deck, folderId) : moves.putInside(deck, parentId));
    close();
  };

  const choice = () => {
    // Someone else's deck inside the caller's own: taking it out is all the caller may do.
    if (!deck.own) {
      return (
        <button
          type="button"
          className="btn-ghost w-full wrap-anywhere max-md:min-h-11"
          disabled={moves.busy}
          onClick={() => move('')}
        >
          Take it out of {parent ? `“${parent.title}”` : 'the deck it is inside'}
        </button>
      );
    }
    if (rows.some((row) => row.parentId === deck.id)) {
      return (
        <p className="m-0 text-ink-muted">This deck holds others, so it can’t go inside one.</p>
      );
    }
    // Newest first. The sort is stable, so own decks stay before shared ones changed at the same time.
    const parents = rows
      .filter((row) => row === parent || (row.id !== deck.id && canHold(row)))
      .sort((a, b) => Number(a.updatedAt < b.updatedAt) - Number(a.updatedAt > b.updatedAt));
    return (
      <MoveSelect
        aria-labelledby={heading}
        current={deck.parentId ?? hiddenParentId ?? ''}
        busy={moves.busy}
        moveName={(chosen) =>
          chosen === ''
            ? `Move ${deck.title} out of the deck`
            : `Move ${deck.title} inside the deck`
        }
        move={move}
      >
        <option value="">Not inside a deck</option>
        {deck.parentId !== null && !parent && (
          <option value={deck.parentId}>The deck it is inside</option>
        )}
        {hiddenParentId !== null && (
          <option value={hiddenParentId}>A deck that is no longer shared with you</option>
        )}
        {parents.map((row) => (
          <option key={row.id} value={row.id}>
            {row.own ? row.title : `${row.title} · ${row.ownerName}`}
          </option>
        ))}
      </MoveSelect>
    );
  };

  return (
    <div className="grid min-w-0 grid-cols-1 gap-1" data-testid="row-inside">
      <p id={heading} className="m-0 font-semibold">
        Inside a deck
      </p>
      {choice()}
    </div>
  );
};
