import { useT } from '../../i18n/useT';
import { clockText } from '../clockText';
import { useCountdownPhase } from '../phase';
import { backTo, cardName, startsWhen, timesUp } from '../texts';
import type { Countdown } from '../types';
import { CountdownBar } from './CountdownBar';
import { phaseWords } from './countdownWords';
import { GUEST_COUNTDOWN_TEST_IDS as IDS } from './testIds';

// A guest's card for the countdown of the slide on screen (C8), where "Nothing to answer yet" stands otherwise. It fills
// that space, and the time is as large as the card's width and the screen's height allow.
export function CountdownCard({
  countdown,
  presenter,
}: {
  countdown: Countdown;
  presenter: string;
}) {
  const t = useT();
  const { phase, seconds, share } = useCountdownPhase(countdown)!;
  const up = phase === 'up';
  const digits = clockText(seconds);
  const tone = up
    ? 'bg-(--sw-time-up) text-(--sw-on-time-up)'
    : `bg-(--sw-card) text-(--sw-ink) ${phase === 'last' ? 'border-4 border-(--sw-warn)' : ''}`;
  const quiet = up ? '' : phase === 'last' ? 'text-(--sw-warn-ink)' : 'text-(--sw-muted)';
  return (
    <section
      data-testid={IDS.card}
      data-phase={phase}
      aria-label={cardName(t)}
      className={`flex min-h-40 flex-1 flex-col items-center justify-center gap-1.5 rounded-[14px] px-4 py-2 text-center [container-type:inline-size] forced-colors:border forced-colors:border-[CanvasText] ${tone}`}
    >
      {countdown.label && (
        <p
          data-testid={IDS.label}
          className={`font-head w-full truncate text-[0.9375rem] font-bold ${up ? '' : 'text-(--sw-muted)'}`}
        >
          {countdown.label}
        </p>
      )}
      <p
        data-testid={IDS.time}
        className={`font-head max-w-full leading-none font-extrabold text-balance tabular-nums ${phase === 'last' ? 'text-(--sw-warn)' : phase === 'paused' ? 'text-(--sw-muted)' : ''}`}
        style={{
          // Digits are sized by their number, words by the card alone.
          fontSize: up ? 'min(13cqw, 10dvh)' : `min(${Math.floor(140 / digits.length)}cqw, 12dvh)`,
        }}
      >
        {up ? timesUp(t) : digits}
      </p>
      {!up && <CountdownBar phase={phase} share={share} className="h-2 w-full rounded-full" />}
      <p data-testid={IDS.state} className={`text-sm font-semibold ${quiet}`}>
        {up
          ? backTo(t, presenter)
          : phase === 'ready'
            ? startsWhen(t, presenter)
            : phaseWords(t, phase, countdown.warnMs)}
      </p>
    </section>
  );
}
