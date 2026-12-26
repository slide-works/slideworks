// The library while its request runs: a loading line over skeleton rows.
export function DecksLoading() {
  return (
    <div role="status" data-testid="decks-loading" className="panel grid gap-3 px-4 py-3">
      <p className="text-meta text-ink-muted">Loading decks…</p>
      {[0, 1, 2].map((row) => (
        <div key={row} aria-hidden className="flex animate-pulse items-center gap-3">
          <div className="aspect-video w-20 shrink-0 rounded-md bg-panel-2" />
          <div className="h-3 w-1/3 rounded bg-panel-2" />
        </div>
      ))}
    </div>
  );
}
