import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { getTalkList } from './api';
import { RESULTS_TEST_IDS as IDS } from './testIds';

// The deck page's way to the results (SW-12 K11), there once a talk has an answer. It reads the list again whenever
// `talkChanges` goes up. A failed read shows nothing new: the deck page is complete without the link. Mount it keyed by
// deck, and only for a person who can edit the deck.
export function ResultsLink({
  deckId,
  talkChanges,
}: {
  deckId: string;
  // Goes up when a talk may have ended.
  talkChanges: number;
}) {
  const [hasTalk, setHasTalk] = useState(false);
  useEffect(() => {
    let current = true;
    getTalkList(deckId).then(
      (list) => {
        if (current) setHasTalk(list.talks.length > 0);
      },
      () => {},
    );
    return () => {
      current = false;
    };
  }, [deckId, talkChanges]);

  if (!hasTalk) return null;
  return (
    <Link
      data-testid={IDS.link}
      to={`/decks/${encodeURIComponent(deckId)}/results`}
      className="btn-ghost"
    >
      Results
    </Link>
  );
}
