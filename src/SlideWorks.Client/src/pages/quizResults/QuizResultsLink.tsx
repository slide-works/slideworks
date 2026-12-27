import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { getQuizResultsList } from './api';
import { QUIZ_RESULTS_TEST_IDS as IDS } from './testIds';

// The deck page's way to the results, there only once a quiz has been played. A failed read shows no link: the deck
// page is complete without it, and the next visit asks again. Mount it keyed by deck.
export function QuizResultsLink({ deckId }: { deckId: string }) {
  const [played, setPlayed] = useState(false);
  useEffect(() => {
    let live = true;
    getQuizResultsList(deckId).then(
      (list) => {
        if (live) setPlayed(list.sessions.length > 0);
      },
      () => {},
    );
    return () => {
      live = false;
    };
  }, [deckId]);

  if (!played) return null;
  return (
    <div>
      <Link
        data-testid={IDS.link}
        to={`/decks/${encodeURIComponent(deckId)}/quiz-results`}
        className="btn-ghost"
      >
        Quiz results
      </Link>
    </div>
  );
}
