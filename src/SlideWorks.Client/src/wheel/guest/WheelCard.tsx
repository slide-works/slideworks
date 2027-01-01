import { splitWords } from '../../captions/rows/splitWords';
import { useT } from '../../i18n/useT';
import { graphemeCount } from '../../slides/wheel/slices';
import {
  beforeNames,
  cardName,
  firstPick,
  notSpunYet,
  picked,
  spinningCard,
  spinsTheWheel,
} from '../texts';
import type { Wheel } from '../types';
import { useSpin } from '../useSpin';
import { GUEST_WHEEL_TEST_IDS as IDS } from './testIds';

// A long entry starts smaller, as it does beside the wheel on the slide.
const LONG_ABOVE = 14;
const LONG_MAX_REM = 1.75;

// The card's large words are as large as the longest of them allows, up to maxRem. A word is what the browser's word
// segmenter finds, as Thai wraps between words it writes no spaces between. The smallest size gives way to the card's
// width, so that at 200% text a word of a dozen letters is still not cut in two.
const sizeFor = (words: string, maxRem: number) => {
  const longest = Math.max(...splitWords(words, 'th').map((word) => graphemeCount(word.text)), 1);
  const max = graphemeCount(words) > LONG_ABOVE ? Math.min(maxRem, LONG_MAX_REM) : maxRem;
  return `clamp(min(1.25rem, 12cqw), ${140 / longest}cqw, ${max}rem)`;
};

// A guest's card for the wheel of the slide on screen (C11), where "Nothing to answer yet" stands otherwise. While the
// wheel turns nothing here names the result, although the state already holds it.
export function WheelCard({
  wheel,
  headline,
  presenter,
}: {
  wheel: Wheel;
  // The slide's headline, in the guest's language.
  headline?: string;
  presenter: string;
}) {
  const t = useT();
  const { spinning } = useSpin(wheel);
  const result = spinning ? undefined : wheel.last;
  const phase = spinning ? 'spinning' : result ? 'landed' : 'ready';
  const main = spinning ? spinningCard(t) : result ? result.name : notSpunYet(t);
  return (
    <section
      data-testid={IDS.card}
      data-phase={phase}
      aria-label={cardName(t)}
      className="flex min-h-40 flex-1 flex-col items-center justify-center gap-2.5 rounded-[14px] bg-(--sw-card) px-4 py-4 text-center [overflow-wrap:anywhere] text-(--sw-ink) [container-type:inline-size] forced-colors:border forced-colors:border-[CanvasText]"
    >
      <p
        data-testid={IDS.label}
        className="font-head w-full text-[0.9375rem] leading-snug font-bold text-(--sw-muted) empty:hidden"
      >
        {result ? picked(t) : headline}
      </p>
      <p
        data-testid={IDS.state}
        className={`font-head w-full font-extrabold text-balance ${result ? 'leading-tight' : 'leading-snug text-(--sw-muted)'}`}
        style={{ fontSize: sizeFor(main, result ? 2.875 : 1.5) }}
      >
        {main}
      </p>
      {!spinning && (
        <p data-testid={IDS.note} className="w-full text-sm text-(--sw-muted)">
          {!result
            ? spinsTheWheel(t, presenter)
            : wheel.before.length > 0
              ? beforeNames(t, wheel.before.join(', '))
              : firstPick(t)}
        </p>
      )}
    </section>
  );
}
