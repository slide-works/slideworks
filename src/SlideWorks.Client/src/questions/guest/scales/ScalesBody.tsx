import { useCallback, useId, useState, type CSSProperties } from 'react';
import { useT } from '../../../i18n/useT';
import type { ScalesAsk } from '../../types';
import type { QuestionBodyProps } from '../inputs';
import { roomAverage, scoreLabel } from '../texts';
import {
  SCALES_TEST_IDS as IDS,
  scalesRoomTestId,
  scalesScoreTestId,
  scalesStatementTestId,
} from './testIds';

// One row holds this many scores. A longer scale takes two rows.
const IN_A_ROW = 5;
// A focus ring reaches this far past its button: 2px of outline, 2px away.
const RING = 4;

// The columns for a number of scores: up to five in a row, else two rows. Where that many 44px buttons don't fit (large
// text on a narrow phone), there are fewer columns and more rows.
function columns(scores: number) {
  const wide = scores > IN_A_ROW ? Math.ceil(scores / 2) : scores;
  const share = `(100% - ${wide - 1} * 5px) / ${wide} - 1px`;
  return `repeat(auto-fit, minmax(max(44px, ${share}), 1fr))`;
}

// A score for each statement, from the scale's min to its max, as native radio buttons drawn as buttons. A locked radio
// stays focusable: React puts the draft back when it is tapped or arrowed to.
export function ScalesBody({
  ask,
  texts,
  draft,
  onChange,
  locked,
  room,
}: QuestionBodyProps<ScalesAsk>) {
  const t = useT();
  const id = useId();
  const scores = Array.from({ length: ask.max - ask.min + 1 }, (_, i) => ask.min + i);
  const grid = columns(scores.length);
  const labelled = ask.minLabel !== null || ask.maxLabel !== null;
  const endsId = `${id}-ends`;

  // The end labels stick to the top of the card, so a button brought into view must stop below them, ring and all. Where
  // the input is under 14rem wide, which is large text on a phone, they would cover too much of it and scroll away.
  const [endsHeight, setEndsHeight] = useState(0);
  const measureEnds = useCallback((ends: HTMLDivElement) => {
    const observer = new ResizeObserver(() =>
      setEndsHeight(Math.ceil(ends.getBoundingClientRect().height) + RING),
    );
    observer.observe(ends);
    return () => {
      observer.disconnect();
      setEndsHeight(0);
    };
  }, []);

  const rate = (statement: number, score: number) => {
    if (!locked) onChange(texts.map((_, i) => (i === statement ? score : (draft[i] ?? null))));
  };

  return (
    <div
      data-testid={IDS.input}
      className="@container"
      style={{ '--ends': `${endsHeight}px` } as CSSProperties}
    >
      {labelled && (
        <div
          id={endsId}
          ref={measureEnds}
          data-testid={IDS.ends}
          className="top-(--sticky-top,0px) z-10 @min-[14rem]:sticky flex justify-between gap-3 bg-white py-1 text-[0.71875rem] leading-tight text-(--sw-muted)"
        >
          <span className="min-w-0">
            {ask.min} <span dir="auto">{ask.minLabel}</span>
          </span>
          <span className="min-w-0 text-right">
            <span dir="auto">{ask.maxLabel}</span> {ask.max}
          </span>
        </div>
      )}
      <div>
        {texts.map((text, statement) => {
          const chosen = draft[statement] ?? null;
          const average = room?.[statement] ?? null;
          const textId = `${id}-${statement}`;
          return (
            <div
              key={statement}
              role="radiogroup"
              aria-labelledby={textId}
              aria-describedby={labelled ? endsId : undefined}
              aria-disabled={locked}
              data-testid={scalesStatementTestId(statement)}
              className="@min-[14rem]:scroll-mt-[calc(var(--ends)+var(--sticky-top,0px))] border-t border-(--sw-grid) py-[0.3125rem] first:border-0"
            >
              {/* With large text the number goes under the statement rather than squeeze it. */}
              <div className="mb-[0.3125rem] flex flex-wrap justify-between gap-x-2 text-[0.84375rem] leading-snug font-medium">
                <p id={textId} dir="auto" className="min-w-0 flex-[1_1_8rem]">
                  {text}
                </p>
                {/* The room's number has its place before it arrives, so nothing moves when it does. The widest number
                    holds it, drawn by CSS so that it is in no one's text. */}
                <small
                  data-widest={roomAverage(t, 10)}
                  className="ml-auto grid shrink-0 text-right whitespace-nowrap text-[#1e3a8a] before:invisible before:content-[attr(data-widest)] before:[grid-area:1/1]"
                >
                  {average !== null && (
                    <span data-testid={scalesRoomTestId(statement)} className="[grid-area:1/1]">
                      {roomAverage(t, average)}
                    </span>
                  )}
                </small>
              </div>
              <div className="grid gap-[5px]" style={{ gridTemplateColumns: grid }}>
                {scores.map((score) => (
                  <label key={score} className="relative grid">
                    <input
                      type="radio"
                      name={textId}
                      value={score}
                      checked={chosen === score}
                      onChange={() => rate(statement, score)}
                      // With nothing chosen the group's one tab stop is the first score, from either direction.
                      tabIndex={chosen === null && score !== ask.min ? -1 : 0}
                      aria-label={scoreLabel(t, score, text)}
                      aria-disabled={locked}
                      data-testid={scalesScoreTestId(statement, score)}
                      className="peer absolute inset-0 size-full @min-[14rem]:scroll-mt-[calc(var(--ends)+var(--sticky-top,0px))] cursor-pointer appearance-none aria-disabled:cursor-default"
                    />
                    <span
                      aria-hidden
                      className="pointer-events-none relative grid min-h-11 place-items-center rounded-[9px] border-[1.5px] border-(--sw-grid) text-[0.84375rem] font-semibold peer-checked:border-(--sw-accent) peer-checked:bg-(--sw-accent) peer-checked:text-(--sw-on-accent) peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-(--sw-accent-dark) forced-colors:peer-checked:bg-[Highlight] forced-colors:peer-checked:text-[HighlightText] forced-colors:peer-checked:forced-color-adjust-none"
                    >
                      {score}
                    </span>
                  </label>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
