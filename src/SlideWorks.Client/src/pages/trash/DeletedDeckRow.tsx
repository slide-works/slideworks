import { useState } from 'react';
import type { DeletedDeckRow as DeletedDeck } from '../../api/types';
import { RestoreDeckDialog } from './RestoreDeckDialog';

export function DeletedDeckRow({ deck }: { deck: DeletedDeck }) {
  const [restoreOpen, setRestoreOpen] = useState(false);

  return (
    <li data-testid="deleted-deck-row" className="flex items-center gap-4 px-4 py-4">
      <div className="min-w-0 flex-1">
        <h2 className="break-words font-semibold text-ink">{deck.title}</h2>
        <p data-testid="deck-deleted-label" className="text-meta text-ink-muted">
          {deck.deletedLabel}
        </p>
      </div>
      <button
        type="button"
        data-testid="deck-restore"
        className="btn-ghost shrink-0"
        aria-label={`Restore deck "${deck.title}"`}
        aria-haspopup="dialog"
        onClick={() => setRestoreOpen(true)}
      >
        Restore
      </button>
      {restoreOpen && <RestoreDeckDialog deck={deck} onClose={() => setRestoreOpen(false)} />}
    </li>
  );
}
