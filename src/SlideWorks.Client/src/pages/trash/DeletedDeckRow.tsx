import { useState } from 'react';
import type { DeletedDeckRow as DeletedDeck } from '../../api/types';
import { RestoreDeckDialog } from './RestoreDeckDialog';

export function DeletedDeckRow({ deck }: { deck: DeletedDeck }) {
  const [restoreOpen, setRestoreOpen] = useState(false);
  const inside = deck.decksInside.length;

  return (
    <li data-testid="deleted-deck-row" className="flex items-center gap-4 px-4 py-4">
      <div className="min-w-0 flex-1">
        <h2 className="break-words font-semibold text-ink">{deck.title}</h2>
        <p data-testid="deck-deleted-label" className="text-meta text-ink-muted">
          {deck.deletedLabel}
        </p>
        {inside > 0 && (
          <p data-testid="deck-deleted-inside" className="text-meta text-ink-muted">
            with {inside === 1 ? '1 deck' : `${inside} decks`} inside
          </p>
        )}
      </div>
      <button
        type="button"
        data-testid="deck-restore"
        className="btn-ghost shrink-0"
        aria-label={
          inside === 0
            ? `Restore deck "${deck.title}"`
            : `Restore all ${inside + 1}: "${deck.title}" and the decks inside it`
        }
        aria-haspopup="dialog"
        onClick={() => setRestoreOpen(true)}
      >
        {inside === 0 ? 'Restore' : `Restore all ${inside + 1}`}
      </button>
      {restoreOpen && <RestoreDeckDialog deck={deck} onClose={() => setRestoreOpen(false)} />}
    </li>
  );
}
