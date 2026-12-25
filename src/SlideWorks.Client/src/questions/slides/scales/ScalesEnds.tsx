import { useT } from '../../../i18n/useT';
import { wholeNumber } from '../texts';
import { SCALES_SLIDE_TEST_IDS as IDS } from './testIds';

type Props = { min: number; max: number; minLabel?: string | null; maxLabel?: string | null };

// Under the tracks: each end's number and, when it has one, its name, on the tracks' own left and right edges.
export function ScalesEnds({ min, max, minLabel, maxLabel }: Props) {
  const t = useT();
  return (
    <div data-testid={IDS.ends} className="flex justify-between gap-8">
      <span className="min-w-0 [overflow-wrap:anywhere]">
        {wholeNumber(t, min)}
        {minLabel ? (
          <>
            {' · '}
            <span dir="auto">{minLabel}</span>
          </>
        ) : null}
      </span>
      <span className="min-w-0 text-right [overflow-wrap:anywhere]">
        {maxLabel ? (
          <>
            <span dir="auto">{maxLabel}</span>
            {' · '}
          </>
        ) : null}
        {wholeNumber(t, max)}
      </span>
    </div>
  );
}
