import { useCallback, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { useT } from '../../../i18n/useT';
import { useCalmAnnouncement } from '../../../polls/guest/useCalmAnnouncement';
import type { PointsAsk } from '../../types';
import type { QuestionBodyProps } from '../inputs';
import {
  fiveFewerLabel,
  fiveMoreLabel,
  oneFewerVoteLabel,
  oneMoreVoteLabel,
  pointsLeft,
  roomPoints,
  voteCost,
} from '../texts';
import { affords, BUDGET, spent, step } from './budget';
import { POINTS_INPUT_TEST_IDS as IDS } from './testIds';

// A focus ring reaches this far past its button: 2px of outline, 2px away.
const RING = 4;
// How long a screen reader is left alone between two taps' words.
const QUIET_MS = 1000;

const BUTTON =
  'min-h-11 w-[44px] scroll-mt-(--left) cursor-pointer rounded-[10px] border-[1.5px] border-(--sw-grid) text-xl leading-none text-[#1e3a8a] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--sw-accent-dark) aria-disabled:cursor-default aria-disabled:text-[#b6bfcd] forced-colors:aria-disabled:text-[GrayText]';

// 100 points, or quadratic votes, on a guest's phone: what is left over its bar, and minus and plus for each option. A
// button that can do nothing stays focusable. The room's number sits under its option, in room that is kept for it, so
// nothing moves when it shows.
export function PointsBody({
  ask,
  texts,
  draft,
  onChange,
  locked,
  room,
}: QuestionBodyProps<PointsAsk>) {
  const t = useT();
  const { voting } = ask;
  const quadratic = voting === 'quadratic';
  const by = step(voting);
  const left = BUDGET - spent(voting, draft);
  // The newest draft sent or given, so two taps before a render both count.
  const latest = useRef(draft);
  useLayoutEffect(() => {
    latest.current = draft;
  });
  const [said, setSaid] = useState('');
  const heard = useCalmAnnouncement(said, QUIET_MS);

  // What is left sticks to the top of the card, so a button brought into view must stop below it, ring and all.
  const [leftHeight, setLeftHeight] = useState(0);
  const measureLeft = useCallback((header: HTMLDivElement) => {
    const observer = new ResizeObserver(() =>
      setLeftHeight(Math.ceil(header.getBoundingClientRect().height) + RING),
    );
    observer.observe(header);
    return () => observer.disconnect();
  }, []);

  const tap = (option: number, by: number) => {
    if (locked) return;
    const values = texts.map((_, i) => latest.current[i] ?? 0);
    const value = values[option]!;
    if (by < 0 ? value === 0 : !affords(voting, value, BUDGET - spent(voting, values))) return;
    values[option] = value + by;
    latest.current = values;
    onChange(values);
    const now = pointsLeft(t, BUDGET - spent(voting, values));
    setSaid([texts[option], value + by, now].join(', '));
  };

  return (
    <div data-testid={IDS.input} style={{ '--left': `${leftHeight}px` } as CSSProperties}>
      <div
        ref={measureLeft}
        // Padding and bar in px, so large text grows only the words and what sticks stays small.
        className="sticky top-0 z-10 grid gap-[4px] bg-white pt-[2px] pb-[6px] text-[0.8125rem] leading-tight font-semibold"
      >
        <span data-testid={IDS.left}>{pointsLeft(t, left)}</span>
        <div
          aria-hidden
          className="h-[8px] overflow-hidden rounded-[9px] bg-[#eef1f6] forced-colors:border forced-colors:border-[CanvasText]"
        >
          <div
            data-testid={IDS.bar}
            className="h-full bg-(--sw-accent) forced-colors:bg-[Highlight] forced-colors:forced-color-adjust-none"
            style={{ width: `${left}%` }}
          />
        </div>
      </div>
      <ul>
        {texts.map((text, i) => {
          const value = draft[i] ?? 0;
          const average = room?.[i] ?? null;
          const noFewer = locked || value === 0;
          const noMore = locked || !affords(voting, value, left);
          return (
            <li
              key={i}
              data-testid={IDS.option}
              className="flex flex-wrap items-center gap-1 border-t border-(--sw-grid) py-1.5 text-[0.84375rem] leading-snug font-medium"
            >
              {/* Below 8rem beside the buttons, they go under the words: large text on a narrow phone. */}
              <div className="min-w-0 flex-[1_1_8rem]">
                <p dir="auto">{text}</p>
                <small className="block text-[0.75rem] font-normal text-(--sw-muted) tabular-nums">
                  {quadratic && (
                    <span data-testid={IDS.cost} className="block">
                      {voteCost(t, value * value)}
                    </span>
                  )}
                  {/* The room's number has its line before it arrives, drawn by CSS so that it is in no one's text. A
                      total of votes has no limit, so its widest is a guess. */}
                  <span
                    data-widest={roomPoints(t, quadratic ? 1000 : BUDGET)}
                    className="grid justify-items-start whitespace-nowrap before:invisible before:content-[attr(data-widest)] before:[grid-area:1/1]"
                  >
                    {average !== null && (
                      <span data-testid={IDS.room} className="[grid-area:1/1]">
                        {roomPoints(t, average)}
                      </span>
                    )}
                  </span>
                </small>
              </div>
              <div className="ml-auto flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  data-testid={IDS.fewer}
                  aria-label={(quadratic ? oneFewerVoteLabel : fiveFewerLabel)(t, text)}
                  aria-disabled={noFewer}
                  onClick={() => tap(i, -by)}
                  className={BUTTON}
                >
                  −
                </button>
                <span
                  data-testid={IDS.value}
                  className="min-w-[2.875rem] text-center font-head text-[1.125rem] font-extrabold tabular-nums"
                >
                  {value}
                </span>
                <button
                  type="button"
                  data-testid={IDS.more}
                  aria-label={(quadratic ? oneMoreVoteLabel : fiveMoreLabel)(t, text)}
                  aria-disabled={noMore}
                  onClick={() => tap(i, by)}
                  className={BUTTON}
                >
                  +
                </button>
              </div>
            </li>
          );
        })}
      </ul>
      <p role="status" dir="auto" data-testid={IDS.announce} className="sr-only">
        {heard}
      </p>
    </div>
  );
}
