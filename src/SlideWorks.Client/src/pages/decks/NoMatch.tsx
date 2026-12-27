// A search that hides every deck, the person's own and the shared ones.
export function NoMatch({ search, onClear }: { search: string; onClear(): void }) {
  return (
    <div data-testid="decks-no-match" className="panel grid justify-items-center gap-2 px-4 py-8">
      <p role="status" className="max-w-full text-center font-semibold text-ink wrap-anywhere">
        No decks match “{search}”
      </p>
      <button type="button" className="btn-ghost" onClick={onClear}>
        Clear search
      </button>
    </div>
  );
}
