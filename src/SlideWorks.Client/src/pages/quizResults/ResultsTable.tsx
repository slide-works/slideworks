import { useState } from 'react';
import type { QuizResults } from '../../quiz/types';
import { AnswerCell } from './AnswerCell';
import { QuestionHeading } from './QuestionHeading';
import { QUIZ_RESULTS_TEST_IDS as IDS } from './testIds';
import { secondsOf } from './words';

// The rows drawn at once, so a quiz with a thousand players stays usable.
const PAGE_SIZE = 100;
const NAME = 'Who picked what';

const POINTS = new Intl.NumberFormat('en');

// The first column stays in view while the questions scroll sideways.
const NAME_CELL =
  'sticky left-0 z-10 w-48 max-w-48 min-w-48 border-r border-edge bg-panel px-3 py-2';

// The people in the order of their places, a column per question, then the points and, in accuracy, the time. Mount it
// keyed by run, so another run starts at its first page.
export function ResultsTable({ results }: { results: QuizResults }) {
  const [page, setPage] = useState(0);
  const byTime = results.scoring === 'accuracy';
  const first = page * PAGE_SIZE;
  const shown = results.people.slice(first, first + PAGE_SIZE);
  const last = first + shown.length;
  const lastPage = Math.ceil(results.people.length / PAGE_SIZE) - 1;
  return (
    <div className="grid grid-cols-1 gap-3">
      {results.people.length > PAGE_SIZE && (
        <div className="flex flex-wrap items-center gap-3 text-meta">
          <button
            type="button"
            data-testid={IDS.previous}
            className="btn-ghost"
            aria-disabled={page === 0}
            onClick={() => setPage(Math.max(0, page - 1))}
          >
            Previous
          </button>
          <span data-testid={IDS.range} role="status" className="text-ink-muted">
            {first + 1}–{last} of {results.people.length}
          </span>
          <button
            type="button"
            data-testid={IDS.next}
            className="btn-ghost"
            aria-disabled={last >= results.people.length}
            onClick={() => setPage(Math.min(lastPage, page + 1))}
          >
            Next
          </button>
        </div>
      )}
      {/* isolate: the sticky names stay under the app's sticky header. */}
      <div role="region" aria-label={NAME} tabIndex={0} className="panel isolate overflow-x-auto">
        <table data-testid={IDS.table} className="w-max min-w-full border-collapse text-meta">
          <caption className="sr-only">{NAME}</caption>
          <thead>
            <tr className="text-left text-ink-muted">
              <th scope="col" className={`${NAME_CELL} align-top font-semibold`}>
                Person
              </th>
              {results.questions.map((question) => (
                <QuestionHeading key={question.number} question={question} />
              ))}
              <th scope="col" className="px-3 py-2 align-top font-semibold">
                Points
              </th>
              {byTime && (
                <th scope="col" className="px-3 py-2 align-top font-semibold">
                  Time
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {shown.map((person, row) => (
              <tr key={first + row} data-testid={IDS.person} className="border-t border-edge">
                <th scope="row" className={`${NAME_CELL} text-left align-top font-semibold`}>
                  <span className="flex gap-2">
                    <span className="text-ink-muted tabular-nums">{person.place}.</span>
                    <bdi data-testid={IDS.name} className="min-w-0 wrap-anywhere text-ink">
                      {person.name}
                    </bdi>
                  </span>
                </th>
                {person.answers.map((answer, index) => (
                  <AnswerCell
                    key={index}
                    answer={answer}
                    options={results.questions[index].options}
                  />
                ))}
                <td data-testid={IDS.points} className="px-3 py-2 align-top tabular-nums">
                  {POINTS.format(person.points)}
                </td>
                {byTime && (
                  <td data-testid={IDS.time} className="px-3 py-2 align-top tabular-nums">
                    {secondsOf(person.timeMs)}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
