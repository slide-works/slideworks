import { useState } from 'react';
import { DeleteDeckDialog } from './DeleteDeckDialog';

type DeleteDeckButtonProps = { id: string; title: string; onDeleted(): void };

export function DeleteDeckButton({ id, title, onDeleted }: DeleteDeckButtonProps) {
  const [open, setOpen] = useState(false);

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
          onDeleted={onDeleted}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}
