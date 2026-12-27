import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api/client';
import type { DeckPlayView } from '../api/types';

// A talk someone else opened from its remote link: only its own presenter can drive it (SW-4 D3). Says so, with the
// way to the deck when this person may open it, and to their own talks.
export function NotYours({
  deckId,
  testId,
  className,
}: {
  deckId: string;
  testId: string;
  className?: string;
}) {
  const [deck, setDeck] = useState<DeckPlayView | null>(null);
  useEffect(() => {
    let gone = false;
    api.get<DeckPlayView>(`/api/play/${encodeURIComponent(deckId)}`).then(
      (view) => !gone && setDeck(view),
      // Not theirs to open (or no such deck): there is nothing to link to.
      () => undefined,
    );
    return () => {
      gone = true;
    };
  }, [deckId]);
  return (
    <div className={`grid justify-items-center gap-3 text-center ${className ?? ''}`}>
      <p data-testid={testId} role="alert">
        {deck
          ? "This presentation isn't yours."
          : "This presentation isn't yours, or it doesn't exist"}
      </p>
      {deck && (
        <Link
          data-testid="remote-view-deck"
          to={`/d/${deck.id}/${deck.slug}`}
          className="rounded-[10px] bg-[#3b5bdb] px-4 py-3 text-sm font-semibold text-white"
        >
          View the deck
        </Link>
      )}
      <Link data-testid="remote-own-talks" to="/remote" className="py-2 text-sm underline">
        Your talks
      </Link>
    </div>
  );
}
