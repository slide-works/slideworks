import { useT } from '../../../i18n/useT';
import type { RankingAsk } from '../../types';
import type { QuestionBodyProps } from '../inputs';
import { rankedProgress, roomPlace } from '../texts';

// TODO: a stub until the ranking's input: the items, and buttons that rank one of them or all of them.
export function RankingBody({
  texts,
  draft,
  onChange,
  locked,
  room,
}: QuestionBodyProps<RankingAsk>) {
  const t = useT();
  return (
    <div data-testid="question-stub" data-draft={JSON.stringify(draft)} className="grid gap-2">
      <ul className="grid gap-2 text-[0.84rem]">
        {texts.map((text, i) => (
          <li key={i} className="flex justify-between gap-2">
            <span className="min-w-0">{text}</span>
            {room?.[i] != null && <small>{roomPlace(t, room[i])}</small>}
          </li>
        ))}
      </ul>
      <button
        type="button"
        data-testid="question-stub-part"
        aria-disabled={locked}
        onClick={() => !locked && onChange([0])}
        className="min-h-11 rounded-lg border border-(--sw-grid) aria-disabled:opacity-60"
      >
        {rankedProgress(t, 1, texts.length)}
      </button>
      <button
        type="button"
        data-testid="question-stub-full"
        aria-disabled={locked}
        onClick={() => !locked && onChange(texts.map((_, i) => i))}
        className="min-h-11 rounded-lg border border-(--sw-grid) aria-disabled:opacity-60"
      >
        {rankedProgress(t, texts.length, texts.length)}
      </button>
    </div>
  );
}
