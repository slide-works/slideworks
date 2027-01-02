import { useRef, useState } from 'react';
import { RESULTS_TEST_IDS as IDS } from '../testIds';
import type { KindProps } from '../types';
import { hiddenLine } from '../words';
import { useFocusRescue } from './useFocusRescue';

const FIRST = 40;

export function Words({ answers, round }: KindProps<'words'>) {
  // The round whose whole list was asked for.
  const [openRound, setOpenRound] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const rescue = useFocusRescue(() => box.current);
  const open = openRound === round.id;
  const { words, hidden } = answers;
  const most = Math.max(1, ...words.map((word) => word.count));

  return (
    <div ref={box} tabIndex={-1} className="text-meta" data-testid={IDS.words}>
      {words.length > 0 && (
        <ul className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
          {(open ? words : words.slice(0, FIRST)).map((word) => (
            <li
              key={word.text}
              className="max-w-full leading-tight wrap-anywhere text-ink"
              // From the text's own size to well over twice it, by how often against the most often.
              style={{ fontSize: `${0.875 + (1.25 * word.count) / most}rem` }}
              data-testid={IDS.word}
            >
              <span dir="auto">{word.text}</span>{' '}
              <small className="text-xs text-ink-muted tabular-nums">{word.count}</small>
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 pt-2 empty:hidden">
        {words.length > FIRST && (
          <button
            ref={rescue}
            type="button"
            className="btn-ghost"
            aria-expanded={open}
            data-testid={IDS.wordsToggle}
            onClick={() => setOpenRound(open ? null : round.id)}
          >
            {open ? 'Show fewer' : `Show all ${words.length} words`}
          </button>
        )}
        {hidden > 0 && (
          <p className="text-ink-muted" data-testid={IDS.hidden}>
            {hiddenLine(hidden, 'words')}
          </p>
        )}
      </div>
    </div>
  );
}
