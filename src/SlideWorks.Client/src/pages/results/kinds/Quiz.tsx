import { Link } from 'react-router-dom';
import { RESULTS_TEST_IDS as IDS } from '../testIds';
import type { KindProps } from '../types';

export function Quiz({ round, deckId }: KindProps<'quiz'>) {
  // TODO: the first three places and the questions' totals are drawn above the link.
  const run = `/decks/${encodeURIComponent(deckId)}/quiz-results?run=${encodeURIComponent(round.id)}`;
  return (
    <div data-testid={IDS.quiz}>
      <Link
        to={run}
        className="inline-flex min-h-11 items-center text-accent underline"
        data-testid={IDS.quizLink}
      >
        See who picked what
      </Link>
    </div>
  );
}
