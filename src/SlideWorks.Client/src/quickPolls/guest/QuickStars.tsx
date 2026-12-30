import { useId } from 'react';
import { useT } from '../../i18n/useT';
import { QUICK_CARD_TEST_IDS, quickStarTestId } from './testIds';
import { quickHigh, quickLow, quickStar } from './texts';

export type QuickStarsProps = {
  // The card's question, which names the group.
  questionId: string;
  min: number;
  max: number;
  // The stars filled in, or null for none.
  value: number | null;
  // A star can't be picked now. The radios stay focusable.
  off: boolean;
  onPick(value: number): void;
};

const STAR = 'M12 2.6l2.9 6 6.5.9-4.7 4.6 1.1 6.5L12 17.5l-5.8 3.1 1.1-6.5L2.6 9.5l6.5-.9z';

// A rating's stars: a radio group with Low and High at its ends, so the arrow keys move the pick.
export function QuickStars({ questionId, min, max, value, off, onPick }: QuickStarsProps) {
  const t = useT();
  const name = useId();
  const endsId = useId();
  const stars = Array.from({ length: max - min + 1 }, (_, i) => min + i);
  return (
    <div className="grid gap-1 pt-2">
      <div
        data-testid={QUICK_CARD_TEST_IDS.options}
        role="radiogroup"
        aria-labelledby={questionId}
        aria-describedby={endsId}
        aria-disabled={off}
        className="grid"
        style={{ gridTemplateColumns: `repeat(${stars.length}, minmax(0, 1fr))` }}
      >
        {stars.map((star) => (
          <label
            key={star}
            data-testid={quickStarTestId(star)}
            className={`relative grid min-h-16 content-center justify-items-center rounded-lg text-[0.75rem] font-semibold text-[#5b6474] has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-(--sw-accent-dark) ${off ? '' : 'cursor-pointer'}`}
          >
            <input
              type="radio"
              name={name}
              aria-label={quickStar(t, star, max)}
              checked={value === star}
              aria-disabled={off}
              onChange={() => onPick(star)}
              className="absolute inset-0 size-full appearance-none rounded-lg outline-none"
            />
            <svg
              aria-hidden
              viewBox="0 0 24 24"
              strokeWidth="1.6"
              className={`pointer-events-none w-full max-w-11 ${value !== null && star <= value ? 'fill-[#2f5bea] stroke-[#2f5bea] forced-colors:fill-[CanvasText]' : 'fill-white stroke-[#9aa3b4] forced-colors:fill-[Canvas] forced-colors:stroke-[CanvasText]'}`}
            >
              <path d={STAR} />
            </svg>
            <span aria-hidden className="pointer-events-none">
              {star}
            </span>
          </label>
        ))}
      </div>
      <p
        id={endsId}
        data-testid={QUICK_CARD_TEST_IDS.ends}
        className="flex justify-between gap-2 text-[0.75rem] text-[#5b6474]"
      >
        <span>{quickLow(t)}</span>
        <span>{quickHigh(t)}</span>
      </p>
    </div>
  );
}
