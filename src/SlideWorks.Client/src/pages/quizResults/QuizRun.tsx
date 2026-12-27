import { getQuizResults, quizResultsCsvHref } from './api';
import { ResultsTable } from './ResultsTable';
import { QUIZ_RESULTS_TEST_IDS as IDS } from './testIds';
import { useRead } from './useRead';

// One played quiz: when it was, its download and who picked what.
export function QuizRun({ deckId, run }: { deckId: string; run: string }) {
  const results = useRead(`${deckId}/${run}`, () => getQuizResults(deckId, run));
  if (results.kind === 'loading') {
    return (
      <p data-testid={IDS.loading} role="status" className="text-meta text-ink-muted">
        Loading…
      </p>
    );
  }
  if (results.kind === 'failed') {
    return (
      <p data-testid={IDS.failed} role="alert" className="panel px-4 py-3 text-meta text-bad">
        {results.message}
      </p>
    );
  }
  const { value } = results;
  const count = value.people.length;
  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <p data-testid={IDS.subline} className="text-meta text-ink-muted">
          {value.playedOn} · {count} {count === 1 ? 'person' : 'people'}
        </p>
        <a
          data-testid={IDS.download}
          href={quizResultsCsvHref(deckId, run)}
          download
          className="btn-ghost"
        >
          Download CSV
        </a>
      </div>
      {count === 0 ? (
        <p data-testid={IDS.nobody} className="panel px-4 py-3 text-meta text-ink-muted">
          Nobody played this time.
        </p>
      ) : (
        <ResultsTable key={run} results={value} />
      )}
    </>
  );
}
