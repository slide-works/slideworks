import { Link } from 'react-router-dom';
import { DeckTrashList } from './trash/DeckTrashList';

export function DeckTrashPage() {
  return (
    <section data-testid="deck-trash-page" className="grid grid-cols-1 gap-5">
      <header className="grid justify-items-start gap-3">
        <Link to="/decks" data-testid="trash-back" className="btn-ghost">
          ← Back to decks
        </Link>
        <h1 className="text-lg font-bold tracking-tight text-ink">Trash</h1>
        <p className="text-meta text-ink-muted">
          Only you can see decks in Trash. Restoring a deck also restores its previous sharing and
          links.
        </p>
      </header>
      <DeckTrashList />
    </section>
  );
}
