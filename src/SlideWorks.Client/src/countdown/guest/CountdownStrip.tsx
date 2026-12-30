import { useT } from '../../i18n/useT';
import { clockText } from '../clockText';
import { useCountdownPhase } from '../phase';
import { cardName, timesUp } from '../texts';
import type { Countdown } from '../types';
import { CountdownBar } from './CountdownBar';
import { phaseWords } from './countdownWords';
import { GUEST_COUNTDOWN_TEST_IDS as IDS } from './testIds';

// Another slide's countdown (C8), above the card of the slide on screen: one row, 36 px at the usual text size. The label
// gives way first, then the row wraps. It is a div, not a section: GuestTwoPanes sizes the card's section.
export function CountdownStrip({ countdown }: { countdown: Countdown }) {
  const t = useT();
  const { phase, seconds, share } = useCountdownPhase(countdown)!;
  const up = phase === 'up';
  return (
    <div
      role="group"
      aria-label={cardName(t)}
      data-testid={IDS.strip}
      data-phase={phase}
      className={`relative mb-3 flex min-h-9 shrink-0 flex-wrap items-center gap-x-2 overflow-hidden rounded-[10px] px-3 pb-[3px] text-sm forced-colors:border forced-colors:border-[CanvasText] [@media(orientation:landscape)_and_(max-height:500px)]:hidden ${up ? 'bg-(--sw-time-up) text-(--sw-on-time-up)' : 'bg-(--sw-card) text-(--sw-ink)'}`}
    >
      {countdown.label && (
        <span data-testid={IDS.label} className="min-w-[3ch] flex-1 basis-0 truncate font-bold">
          {countdown.label}
        </span>
      )}
      <span className="ml-auto flex max-w-full flex-wrap items-baseline justify-end gap-x-2">
        {up ? (
          <b data-testid={IDS.time} className="font-head text-base font-extrabold">
            {timesUp(t)}
          </b>
        ) : (
          <>
            <b
              data-testid={IDS.time}
              className="font-head text-base font-extrabold whitespace-nowrap tabular-nums"
            >
              {clockText(seconds)}
            </b>
            <span
              data-testid={IDS.state}
              className={`font-semibold ${phase === 'last' ? 'text-(--sw-warn-ink)' : 'text-(--sw-muted)'}`}
            >
              {phaseWords(t, phase, countdown.warnMs)}
            </span>
          </>
        )}
      </span>
      {!up && (
        <CountdownBar phase={phase} share={share} className="absolute inset-x-0 bottom-0 h-[3px]" />
      )}
    </div>
  );
}
