import type { ReactNode, Ref } from 'react';
import { Link } from 'react-router-dom';

type DecksHeaderProps = {
  deckCount: number | null;
  search: string;
  searchRef: Ref<HTMLInputElement>;
  onSearch(search: string): void;
  // The "+ New deck" button, which the page owns because it opens the page's dialog.
  newDeck: ReactNode;
};

// The library's heading row: "Decks" with the count, the title search and
// "+ New deck".
export function DecksHeader({ deckCount, search, searchRef, onSearch, newDeck }: DecksHeaderProps) {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <h1 className="text-lg font-bold tracking-tight text-ink">Decks</h1>
      {deckCount !== null && (
        <span
          data-testid="decks-count"
          className="rounded-full bg-panel-2 px-2 py-0.5 font-mono text-xs text-ink-muted"
        >
          {deckCount}
        </span>
      )}
      <input
        type="search"
        ref={searchRef}
        aria-label="Search decks"
        placeholder="Search decks"
        data-testid="decks-search"
        className="field ml-auto w-full py-1.5 sm:w-56 pointer-coarse:min-h-11"
        value={search}
        onChange={(event) => onSearch(event.target.value)}
      />
      <Link to="/decks/trash" data-testid="decks-trash" className="btn-ghost">
        Trash
      </Link>
      {newDeck}
    </div>
  );
}
