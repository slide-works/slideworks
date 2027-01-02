import { useRef, useState } from 'react';
import { RESULTS_TEST_IDS as IDS } from '../testIds';
import type { KindProps } from '../types';
import { hiddenLine } from '../words';
import { useFocusRescue } from './useFocusRescue';

const FIRST = 40;

// The mock-up's sizes, in px: 13 and 2.4 more for each time a word was sent. Its sample's most is 9; a larger most
// is scaled down to that, so that the biggest word stays at about 35 px however many sent it.
const SIZE = { least: 13, step: 2.4, most: 9 };

export function Words({ answers, round }: KindProps<'words'>) {
  // The round whose whole list was asked for.
  const [openRound, setOpenRound] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const rescue = useFocusRescue(() => box.current);
  const open = openRound === round.id;
  const { words, hidden } = answers;
  const scale = Math.min(1, SIZE.most / Math.max(1, ...words.map((word) => word.count)));

  return (
    <div ref={box} tabIndex={-1} className="text-meta" data-testid={IDS.words}>
      {words.length > 0 && (
        <ul className="flex flex-wrap items-baseline gap-x-4 gap-y-1 font-head font-bold text-accent">
          {(open ? words : words.slice(0, FIRST)).map((word) => (
            <li
              key={word.text}
              className="max-w-full leading-tight wrap-anywhere"
              // In rem, so that the words grow with the reader's text size.
              style={{ fontSize: `${(SIZE.least + SIZE.step * scale * word.count) / 16}rem` }}
              data-testid={IDS.word}
            >
              <span dir="auto">{word.text}</span>{' '}
              <small className="font-sans text-xs font-medium text-ink-muted tabular-nums">
                {word.count}
              </small>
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
