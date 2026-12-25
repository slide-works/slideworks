import { useId, useLayoutEffect, useRef, useState } from 'react';
import { useT } from '../../../i18n/useT';
import type { RankingAsk } from '../../types';
import type { QuestionBodyProps } from '../inputs';
import { notRankedLabel, rankedLabel, roomPlace } from '../texts';
import { tapItem } from './places';
import { RANKING_INPUT_TEST_IDS as IDS } from './testIds';

// A ranking on a guest's phone: a button per item, in written order, that shows the item's place. The room's place sits
// at the end of the row, in room that is kept for it, so nothing moves when it shows.
export function RankingBody({
  texts,
  draft,
  onChange,
  locked,
  room,
}: QuestionBodyProps<RankingAsk>) {
  const t = useT();
  const id = useId();
  // A ranking's draft has no nulls: it holds only the items ranked so far.
  const order = draft as readonly number[];
  // The newest order sent or given, so two taps before a render both count.
  const latest = useRef(order);
  useLayoutEffect(() => {
    latest.current = order;
  });
  // The last tap's words. The count makes new nodes each time, so words that repeat are heard again.
  const [said, setSaid] = useState<{ tap: number; lines: string[] }>({ tap: 0, lines: [] });

  const tap = (item: number) => {
    if (locked) return;
    const next = tapItem(latest.current, item, texts.length);
    latest.current = next.order;
    onChange(next.order);
    const lines =
      next.placed.length > 0
        ? next.placed.map((i) => rankedLabel(t, texts[i]!, next.order.indexOf(i) + 1))
        : [notRankedLabel(t, texts[item]!)];
    setSaid(({ tap }) => ({ tap: tap + 1, lines }));
  };

  return (
    <>
      <ul data-testid={IDS.list} className="flex flex-col gap-1.5">
        {texts.map((text, i) => {
          const place = order.indexOf(i) + 1;
          const roomed = room?.[i] ?? null;
          const roomId = `${id}-room-${i}`;
          return (
            <li key={i}>
              <button
                type="button"
                data-testid={IDS.item}
                aria-label={place ? rankedLabel(t, text, place) : notRankedLabel(t, text)}
                aria-describedby={roomed === null ? undefined : roomId}
                aria-disabled={locked}
                onClick={() => tap(i)}
                className={`flex min-h-[2.875rem] w-full flex-wrap items-center gap-x-[10px] gap-y-1 rounded-[10px] border-[1.5px] px-[11px] py-[7px] text-start text-[0.84rem] font-medium focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-(--sw-accent) aria-disabled:cursor-default ${place ? 'border-(--sw-accent) bg-[color-mix(in_srgb,var(--sw-accent)_5%,var(--sw-card))]' : 'border-(--sw-grid) bg-(--sw-card)'}`}
              >
                <span
                  data-testid={IDS.place}
                  className={`grid size-[1.6875rem] shrink-0 place-items-center rounded-full border-2 text-[0.8125rem] font-extrabold ${place ? 'border-solid border-(--sw-accent) bg-(--sw-accent) text-(--sw-on-accent)' : 'border-dashed border-(--color-ink-faint)'}`}
                >
                  {place || null}
                </span>
                {/* With large text on a narrow phone the words go under the circle, and the room's place under them. */}
                <span className="flex min-w-[min(7rem,100%)] flex-1 flex-wrap items-center justify-end gap-x-[10px]">
                  <span data-item-text dir="auto" className="min-w-[min(7rem,100%)] flex-1">
                    {text}
                  </span>
                  {/* The room's place has its room before it arrives. The last place holds it, drawn by CSS so that it
                      is in no one's text. */}
                  <small
                    data-widest={roomPlace(t, texts.length)}
                    className="grid shrink-0 justify-items-end text-[0.75rem] whitespace-nowrap text-(--sw-muted) tabular-nums before:invisible before:content-[attr(data-widest)] before:[grid-area:1/1]"
                  >
                    {roomed !== null && (
                      <span id={roomId} data-testid={IDS.room} className="[grid-area:1/1]">
                        {roomPlace(t, roomed)}
                      </span>
                    )}
                  </small>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <p role="status" data-testid={IDS.announce} className="sr-only">
        {said.lines.map((line, i) => (
          <span key={`${said.tap}-${i}`} className="block">
            {line}
          </span>
        ))}
      </p>
    </>
  );
}
