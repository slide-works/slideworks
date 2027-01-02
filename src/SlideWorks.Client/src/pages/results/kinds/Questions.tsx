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
              className="flex items-baseline gap-3 py-2"
              data-testid={IDS.question}
            >
              <b className="shrink-0 tabular-nums text-ink">▲ {item.votes}</b>
              <span dir="auto" className="min-w-0 flex-1 text-left wrap-anywhere text-ink">
                {item.text}
              </span>
              <span className={`pill ${item.answered ? 'pill-ok' : 'pill-neutral'}`}>
                {item.answered ? 'Answered' : 'Open'}
              </span>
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
