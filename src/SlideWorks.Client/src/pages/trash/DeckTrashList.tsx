import { useEffect, useState } from 'react';
import { ApiError, api } from '../../api/client';
import type { DeckTrashView } from '../../api/types';
import { DeletedDeckRow } from './DeletedDeckRow';

type Trash =
  | { kind: 'loading' }
  | { kind: 'loaded'; view: DeckTrashView }
  | { kind: 'failed'; message: string };

export function DeckTrashList() {
  const [trash, setTrash] = useState<Trash>({ kind: 'loading' });

  useEffect(() => {
    let active = true;
    api.get<DeckTrashView>('/api/decks/trash').then(
      // During a rolling upgrade a server without parents can answer: each deck comes back alone.
      (view) =>
        active &&
        setTrash({
          kind: 'loaded',
          view: { decks: view.decks.map((deck) => Object.assign({ decksInside: [] }, deck)) },
        }),
      (failure: unknown) =>
        active &&
        setTrash({
          kind: 'failed',
          message:
            failure instanceof ApiError
              ? (failure.detail ?? failure.message)
              : "Couldn't load Trash. Check your connection and try again.",
        }),
    );
    return () => {
      active = false;
    };
  }, []);

  if (trash.kind === 'loading') {
    return (
      <p role="status" data-testid="trash-loading" className="text-meta text-ink-muted">
        Loading Trash…
      </p>
    );
  }

  if (trash.kind === 'failed') {
    return (
      <p role="alert" data-testid="trash-error" className="panel px-4 py-3 text-meta text-bad">
        {trash.message}
      </p>
    );
  }

  if (trash.view.decks.length === 0) {
    return (
      <div data-testid="trash-empty" className="panel grid gap-1 px-6 py-10 text-center">
        <p className="font-semibold text-ink">Trash is empty</p>
        <p className="text-meta text-ink-muted">Decks you delete will appear here.</p>
      </div>
    );
  }

  return (
    <ul aria-label="Deleted decks" className="panel divide-y divide-edge">
      {trash.view.decks.map((deck) => (
        <DeletedDeckRow key={deck.id} deck={deck} />
      ))}
    </ul>
  );
}
