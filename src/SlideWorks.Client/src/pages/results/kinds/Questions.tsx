import { RESULTS_TEST_IDS as IDS } from '../testIds';
import type { KindProps } from '../types';
import { hiddenLine } from '../words';

const TOP = 3;

export function Questions({ answers }: KindProps<'questions'>) {
  const { items, total, hidden } = answers;
  return (
    <div className="text-meta" data-testid={IDS.questions}>
      {items.length > 0 && (
        <ol className="divide-y divide-edge">
          {items.slice(0, TOP).map((item, index) => (
            <li
              // Two questions can have the same words.
              key={index}
              className="flex flex-wrap items-baseline gap-x-3 gap-y-1 py-2"
              data-testid={IDS.question}
            >
              <b className="shrink-0 tabular-nums text-ink">▲ {item.votes}</b>
              {/* The pill goes under the text, and with large text both go under the votes. */}
              <div className="flex min-w-0 flex-1 basis-40 flex-wrap items-baseline gap-x-3 gap-y-1">
                <span dir="auto" className="min-w-0 grow basis-48 text-left wrap-anywhere text-ink">
                  {item.text}
                </span>
                <span className={`pill ${item.answered ? 'pill-ok' : 'pill-neutral'}`}>
                  {item.answered ? 'Answered' : 'Open'}
                </span>
              </div>
            </li>
          ))}
        </ol>
      )}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 pt-2 text-ink-muted empty:hidden">
        {total > TOP && (
          <p data-testid={IDS.questionsTop}>
            Top {TOP} of {total} by votes
          </p>
        )}
        {hidden > 0 && <p data-testid={IDS.hidden}>{hiddenLine(hidden, 'questions')}</p>}
      </div>
    </div>
  );
}
