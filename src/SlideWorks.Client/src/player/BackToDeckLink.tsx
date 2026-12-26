type BackToDeckLinkProps = {
  deckId: string;
  // The slide on screen, so the deck page opens on it.
  slide: number;
  // Someone who can edit goes back to this deck; someone it is shared with goes to their Decks page.
  to: 'deck' | 'decks';
};

// First in the player's bar: a plain link in this tab, so Ctrl or Cmd click opens a new one. A phone shows the short
// word and keeps the full name for screen readers.
export function BackToDeckLink({ deckId, slide, to }: BackToDeckLinkProps) {
  const name = to === 'deck' ? 'Back to deck' : 'Back to decks';
  const short = to === 'deck' ? 'Deck' : 'Decks';
  return (
    <>
      <a
        data-testid="player-back"
        href={to === 'deck' ? `/decks/${deckId}#${slide}` : '/decks'}
        aria-label={name}
        className="flex h-9 shrink-0 items-center justify-center gap-2 max-md:h-12 max-md:min-w-12 sideways:h-12 sideways:min-w-12 rounded-lg bg-white/10 px-2 text-slate-200 hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-[#93a8ff] sm:px-3 max-[24.375rem]:gap-1 max-[24.375rem]:px-1.5"
      >
        <svg
          viewBox="0 0 24 24"
          className="size-4"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.1"
          aria-hidden="true"
        >
          <path d="M9 14l-5-5 5-5M4 9h10a6 6 0 0 1 0 12h-3" />
        </svg>
        <span className="hidden sm:inline">{name}</span>
        <span className="max-[359px]:hidden sm:hidden">{short}</span>
      </a>
      <span className="hidden h-6 w-px bg-white/15 sm:block" />
    </>
  );
}
