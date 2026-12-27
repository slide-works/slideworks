import type { FunctionComponent } from 'react';
import type { LibraryRow } from '../../../api/types';
import type { Moves } from '../useMoves';

export type PinButtonProps = {
  deck: LibraryRow;
  moves: Moves;
  // Waits for the re-read, then focuses that control in the deck's row.
  focusRow(deckId: string, control: 'menu' | 'pin'): void;
};

// The star of a row, own or shared: filled when the deck is pinned.
export const PinButton: FunctionComponent<PinButtonProps> = ({ deck, moves, focusRow }) => (
  <button
    type="button"
    data-testid="pin-toggle"
    className={`btn-ghost w-8 border-transparent px-0 py-1 pointer-coarse:w-11 ${deck.pinned ? 'text-accent hover:text-accent-dark' : ''}`}
    aria-label={`Pin ${deck.title}`}
    aria-pressed={deck.pinned}
    disabled={moves.busy}
    // Disabled while the change is out, so the focus has to be put back, on the star wherever the row is by then.
    onClick={() => void moves.setPinned(deck, !deck.pinned).then(() => focusRow(deck.id, 'pin'))}
  >
    <span aria-hidden>{deck.pinned ? '★' : '☆'}</span>
  </button>
);
