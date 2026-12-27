import { Link, useParams, useSearchParams } from 'react-router-dom';
import { getQuizResultsList } from './api';
import { QuizRun } from './QuizRun';
import { QUIZ_RESULTS_TEST_IDS as IDS } from './testIds';
import { useRead } from './useRead';

// /decks/:id/quiz-results (SW-11 C14): after the talk, who picked what. The talk is in the address (?run=), the newest
// without one.
export function QuizResultsPage() {
  const { id = '' } = useParams();
  const [search, setSearch] = useSearchParams();
  const list = useRead(id, () => getQuizResultsList(id));
  const talks = list.kind === 'loaded' ? list.value.sessions : [];
  const asked = search.get('run');
  const talk = talks.find((entry) => entry.run === asked) ?? talks[0];

  return (
    <section data-testid={IDS.page} className="grid grid-cols-1 gap-4">
      <div className="grid gap-1">
        <Link data-testid={IDS.back} to={`/decks/${encodeURIComponent(id)}`} className="text-meta">
          Back to the deck
        </Link>
        <h2
          data-testid={IDS.title}
          dir="auto"
          className="text-lg font-bold tracking-tight wrap-anywhere text-ink"
        >
          {talk?.title ?? 'Quiz results'}
        </h2>
      </div>
      {list.kind === 'loading' && (
        <p data-testid={IDS.loading} role="status" className="text-meta text-ink-muted">
          Loading…
        </p>
      )}
      {list.kind === 'failed' && (
        <p data-testid={IDS.failed} role="alert" className="panel px-4 py-3 text-meta text-bad">
          {list.message}
        </p>
      )}
      {list.kind === 'loaded' && !talk && (
        <p data-testid={IDS.empty} className="panel px-4 py-3 text-meta text-ink-muted">
          No quiz in this deck has been played yet.
        </p>
      )}
      {talks.length > 1 && (
        <label className="flex flex-wrap items-center gap-2 text-meta">
          Talk
          <select
            data-testid={IDS.talk}
            className="max-w-full rounded-panel border border-edge-strong bg-panel px-2 py-1"
            value={talk.run}
            onChange={(event) => setSearch({ run: event.target.value }, { replace: true })}
          >
            {talks.map((entry) => (
              <option key={entry.run} value={entry.run}>
                {entry.playedOn} · {entry.title}
              </option>
            ))}
          </select>
        </label>
      )}
      {talk && <QuizRun deckId={id} run={talk.run} />}
    </section>
  );
}
