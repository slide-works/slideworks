import { useT } from '../../../i18n/useT';
import type { PointsAsk } from '../../types';
import type { QuestionBodyProps } from '../inputs';
import { allPointsUsed, pointsLeft, roomPoints } from '../texts';

// TODO: a stub until the points' input: the options, and buttons that use some of the points or all of them.
export function PointsBody({
  ask,
  texts,
  draft,
  onChange,
  locked,
  room,
}: QuestionBodyProps<PointsAsk>) {
  const t = useT();
  // Half of the 100 and all of it; in quadratic voting one vote and ten.
  const [some, all] = ask.voting === 'quadratic' ? [1, 10] : [50, 100];
  return (
    <div data-testid="question-stub" data-draft={JSON.stringify(draft)} className="grid gap-2">
      <ul className="grid gap-2 text-[0.84rem]">
        {texts.map((text, i) => (
          <li key={i} className="flex justify-between gap-2">
            <span className="min-w-0">{text}</span>
            {room?.[i] != null && <small>{roomPoints(t, room[i])}</small>}
          </li>
        ))}
      </ul>
      <button
        type="button"
        data-testid="question-stub-part"
        aria-disabled={locked}
        onClick={() => !locked && onChange(texts.map((_, i) => (i === 0 ? some : 0)))}
        className="min-h-11 rounded-lg border border-(--sw-grid) aria-disabled:opacity-60"
      >
        {pointsLeft(t, 50)}
      </button>
      <button
        type="button"
        data-testid="question-stub-full"
        aria-disabled={locked}
        onClick={() => !locked && onChange(texts.map((_, i) => (i === 0 ? all : 0)))}
        className="min-h-11 rounded-lg border border-(--sw-grid) aria-disabled:opacity-60"
      >
        {allPointsUsed(t)}
      </button>
    </div>
  );
}
