import { useState } from 'react';
import { useT } from '../../../i18n/useT';
import type { GridAsk } from '../../types';
import type { QuestionBodyProps } from '../inputs';
import { PlacePad } from '../pad/PlacePad';
import {
  axisLabel,
  ideaOfTotal,
  ideaPlaceLabel,
  nextIdeaLabel,
  notPlaced,
  placeItemLabel,
  previousIdeaLabel,
  sliderValue,
  yourIdeas,
} from '../texts';
import { nextUnplaced, outOfHundred, placeOf, withPlace } from './places';
import { GRID_INPUT_TEST_IDS as IDS } from './testIds';

// The pad's width in the design, which leaves room beside it for a thumb to scroll the card.
const PAD_WIDTH = 240;

const BADGE =
  'grid shrink-0 place-items-center rounded-full bg-(--sw-accent) font-extrabold text-(--sw-on-accent)';
// In pixels, so large text leaves the words their room.
const ARROW =
  'grid size-[44px] shrink-0 place-items-center rounded-[10px] border-[1.5px] border-(--sw-grid) bg-(--sw-card) text-[20px] leading-none focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-(--sw-accent) aria-disabled:cursor-default aria-disabled:opacity-40';

// The label of one end of an axis, with an arrow that points to that end and flows with the words. The pad and its labels
// are left to right on every page, so the arrows stay right.
function End({ id, arrow, text, side }: { id: string; arrow: string; text: string; side: string }) {
  const points = <span aria-hidden="true">{arrow}</span>;
  return (
    <p data-testid={id} className={`min-w-0 ${side}`}>
      {arrow !== '→' && <>{points} </>}
      <span dir="auto">{text}</span>
      {arrow === '→' && <> {points}</>}
    </p>
  );
}

// A 2x2 grid on a guest's phone: one idea at a time on the pad, with a numbered mark for each idea placed. Letting go of
// the pad goes on to the next idea without a place; keys and sliders don't, so those guests use Next.
export function GridBody({
  ask,
  texts,
  draft,
  onChange,
  locked,
  sent,
}: QuestionBodyProps<GridAsk>) {
  const t = useT();
  const [at, setAt] = useState(0);
  // The idea last moved to, for a screen reader. The count makes a new node each time, so it is said again.
  const [said, setSaid] = useState<{ tap: number; idea: number } | null>(null);

  // A finished answer. It shows every mark alike; the sliders stand for the first idea, and Change my answer starts
  // there. `sent` alone isn't enough: it stays true just after Change my answer.
  const done = sent && locked;
  if (done && (at !== 0 || said !== null)) {
    setAt(0);
    setSaid(null);
  }

  const total = texts.length;
  // A locked draft round can be replaced by one with fewer ideas.
  const current = done ? 0 : Math.min(at, total - 1);
  const text = texts[current] ?? '';
  const [xLow, xHigh] = ask.x;
  const [yLow, yHigh] = ask.y;

  const go = (idea: number) => {
    setAt(idea);
    setSaid((last) => ({ tap: (last?.tap ?? 0) + 1, idea }));
  };

  // The pad calls this before the draft it just changed comes back, so it looks only at the other ideas.
  const goOn = () => {
    const next = nextUnplaced(draft, total, current);
    if (next !== null) go(next);
  };

  const number = (idea: number) => (
    <span data-testid={IDS.number} className={`${BADGE} size-6 text-[0.75rem]`}>
      {idea + 1}
    </span>
  );

  const arrow = (id: string, label: string, mark: string, to: number) => {
    const none = to < 0 || to >= total;
    return (
      <button
        type="button"
        data-testid={id}
        aria-label={label}
        aria-disabled={none}
        onClick={() => !none && go(to)}
        className={ARROW}
      >
        <span aria-hidden="true">{mark}</span>
      </button>
    );
  };

  return (
    <div data-testid={IDS.input} className="@container flex flex-col gap-2">
      {/* The words have the card's whole width, so a long one isn't cut; the buttons have a row of their own. */}
      <div className="flex items-center gap-2 text-[0.84rem] leading-tight font-semibold @max-[14rem]:hyphens-auto">
        {!done && number(current)}
        {/* Every idea's words lie on top of each other, unseen, so the pad stays put from one idea to the next. */}
        <div className="grid min-w-0 flex-1">
          {texts.map((each, i) => (
            <p key={i} aria-hidden="true" className="invisible [grid-area:1/1]">
              {each}
            </p>
          ))}
          {done ? (
            <p data-testid={IDS.yours} className="self-center [grid-area:1/1]">
              {yourIdeas(t)}
            </p>
          ) : (
            <p data-testid={IDS.idea} dir="auto" className="self-center [grid-area:1/1]">
              {text}
            </p>
          )}
        </div>
      </div>
      {/* Kept in place on a sent grid, so nothing moves when it is sent or changed. */}
      <div
        dir="ltr"
        className={`flex items-center justify-between gap-2 ${done ? 'invisible' : ''}`}
      >
        {arrow(IDS.previous, previousIdeaLabel(t), '‹', current - 1)}
        <p
          data-testid={IDS.count}
          dir="auto"
          className="min-w-0 text-center text-[0.75rem] font-medium text-(--sw-muted)"
        >
          {ideaOfTotal(t, current + 1, total)}
        </p>
        {arrow(IDS.next, nextIdeaLabel(t), '›', current + 1)}
      </div>

      {/* Long words wrap. With large text, where one is wider than the card, it is hyphenated in the page's language. */}
      <div className="text-[0.75rem] leading-tight font-semibold @max-[14rem]:hyphens-auto">
        <PlacePad
          // Its own name for each idea, even two with the same words: a drag doesn't carry over to the next one.
          label={done ? text : `${placeItemLabel(t, text)}, ${ideaOfTotal(t, current + 1, total)}`}
          width={PAD_WIDTH}
          aspect={1}
          yFrom="bottom"
          value={placeOf(draft, current)}
          onChange={(place) => onChange(withPlace(draft, total, current, place))}
          onDone={goOn}
          locked={locked}
          axes={{
            x: {
              name: axisLabel(t, xLow, xHigh),
              valueText: (value) => sliderValue(t, value),
            },
            y: {
              name: axisLabel(t, yLow, yHigh),
              valueText: (value) => sliderValue(t, value),
            },
          }}
          notPlaced={notPlaced(t)}
          above={<End id={IDS.top} arrow="↑" text={yHigh} side="justify-center text-center" />}
          below={
            <div className="flex flex-col gap-1">
              <End id={IDS.bottom} arrow="↓" text={yLow} side="justify-center text-center" />
              <div className="grid grid-cols-1 gap-x-3 gap-y-1 @min-[14rem]:grid-cols-2">
                <End id={IDS.left} arrow="←" text={xLow} side="justify-start" />
                <End
                  id={IDS.right}
                  arrow="→"
                  text={xHigh}
                  side="@min-[14rem]:justify-end @min-[14rem]:text-right"
                />
              </div>
              {done && (
                <p data-testid={IDS.shown} className="mt-1 flex items-center gap-2">
                  {number(current)}
                  <span dir="auto" className="min-w-0">
                    {text}
                  </span>
                </p>
              )}
            </div>
          }
        >
          <div
            aria-hidden="true"
            className="absolute inset-0 rounded-lg border-2 border-(--sw-grid)"
          >
            <i className="absolute inset-y-0 left-1/2 border-l border-(--sw-grid)" />
            <i className="absolute inset-x-0 top-1/2 border-t border-(--sw-grid)" />
          </div>
          {texts.map((each, i) => {
            const place = placeOf(draft, i);
            if (!place) return null;
            const on = !done && i === current;
            const read = { across: outOfHundred(place.x), up: outOfHundred(place.y) };
            return (
              <span
                key={i}
                role="img"
                aria-label={ideaPlaceLabel(t, each, read, ask.x, ask.y)}
                aria-current={on || undefined}
                data-testid={IDS.mark}
                // The one being placed is larger, and on top of any at the same spot.
                className={`${BADGE} absolute -translate-x-1/2 -translate-y-1/2 border-2 border-(--sw-card) ${on ? 'z-10 size-[32px] text-[15px] outline-2 outline-(--sw-accent-dark)' : 'size-[24px] text-[12px]'}`}
                style={{
                  left: `${place.x / 10}%`,
                  top: `${100 - place.y / 10}%`,
                }}
              >
                {i + 1}
              </span>
            );
          })}
        </PlacePad>
      </div>

      <p role="status" data-testid={IDS.announce} className="sr-only">
        {said && said.idea < total && (
          <span key={said.tap}>
            {ideaOfTotal(t, said.idea + 1, total)} <span dir="auto">{texts[said.idea]}</span>
          </span>
        )}
      </p>
    </div>
  );
}
