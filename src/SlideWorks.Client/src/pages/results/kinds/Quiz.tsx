import { Link } from 'react-router-dom';
import { RESULTS_TEST_IDS as IDS } from '../testIds';
import type { KindProps } from '../types';

// As the quiz results page writes points.
const POINTS = new Intl.NumberFormat('en');

export function Quiz({ answers, round, deckId }: KindProps<'quiz'>) {
  const run = `/decks/${encodeURIComponent(deckId)}/quiz-results?run=${encodeURIComponent(round.id)}`;
  return (
    <div className="text-meta" data-testid={IDS.quiz}>
      {answers.places.length === 0 ? (
        <p className="py-2 text-ink-muted">Nobody scored.</p>
      ) : (
        <ol className="divide-y divide-edge">
          {answers.places.map((row, index) => (
            <li
              // Two players can share a place and a name.
              key={index}
              className="flex items-baseline gap-3 py-2 text-ink"
              data-testid={IDS.quizPlace}
            >
              <b className="shrink-0 tabular-nums">{row.place}.</b>
              <span dir="auto" className="min-w-0 flex-1 text-left wrap-anywhere">
                {row.name}
              </span>
              <b className="shrink-0 tabular-nums">{POINTS.format(row.points)}</b>
            </li>
          ))}
        </ol>
      )}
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
