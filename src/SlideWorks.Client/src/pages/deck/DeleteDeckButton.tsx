import { useEffect, useState } from 'react';
import type { DeckInsideRow } from '../../api/types';
import { DeleteDeckDialog } from './DeleteDeckDialog';

type DeleteDeckButtonProps = {
  id: string;
  title: string;
  decksInside: readonly DeckInsideRow[];
  // The deck page's view, which decksInside came from.
  source: object;
  reread(): Promise<void>;
  onDeleted(): void;
  // The dialog closed, or went with the button.
  onClosed?(): void;
};

export function DeleteDeckButton({
  id,
  title,
  decksInside,
  source,
  reread,
  onDeleted,
  onClosed,
}: DeleteDeckButtonProps) {
  const [open, setOpen] = useState(false);

  useEffect(() => (open ? onClosed : undefined), [open, onClosed]);

  return (
    <>
      <button
        type="button"
        data-testid="deck-delete"
        className="btn-ghost text-bad"
        aria-label={`Delete deck "${title}"`}
        onClick={() => setOpen(true)}
      >
        Delete deck
      </button>
      {open && (
        <DeleteDeckDialog
          id={id}
          title={title}
          inside={decksInside.filter((deck) => deck.mine)}
          others={decksInside.filter((deck) => !deck.mine).length}
          source={source}
          reread={reread}
          onDeleted={onDeleted}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}
