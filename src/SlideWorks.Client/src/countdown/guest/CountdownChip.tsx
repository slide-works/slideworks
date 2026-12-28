import { useT } from '../../i18n/useT';
import { clockText } from '../clockText';
import { useCountdownPhase } from '../phase';
import { timesUp } from '../texts';
import type { Countdown } from '../types';
import { phaseWords } from './countdownWords';
import { GUEST_COUNTDOWN_TEST_IDS as IDS } from './testIds';

// The strip over the full-screen slide of a phone held sideways (C8), where the slide's own ring can't be seen: another
// slide's countdown, or any while the screen is black. It opens nothing. The caller mounts it only in landscape.
export function CountdownChip({ countdown }: { countdown: Countdown }) {
  const t = useT();
  const { phase, seconds } = useCountdownPhase(countdown)!;
  const up = phase === 'up';
  return (
    <div
      data-testid={IDS.chip}
      data-phase={phase}
      className={`pointer-events-none fixed top-2 right-2 z-10 hidden max-w-[30vw] items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-semibold whitespace-nowrap forced-colors:border forced-colors:border-[CanvasText] [@media(orientation:landscape)_and_(max-height:500px)]:inline-flex ${up ? 'bg-(--sw-time-up) text-(--sw-on-time-up)' : 'bg-(--sw-card) text-(--sw-ink)'}`}
    >
      {countdown.label && (
        <span data-testid={IDS.label} className="min-w-0 truncate">
          {countdown.label}
        </span>
      )}
      <b data-testid={IDS.time} className="font-bold tabular-nums">
        {up ? timesUp(t) : clockText(seconds)}
      </b>
      {(phase === 'paused' || phase === 'last') && (
        <span
          data-testid={IDS.state}
          className={phase === 'last' ? 'text-(--sw-warn-ink)' : 'text-(--sw-muted)'}
        >
          {phaseWords(t, phase, countdown.warnMs)}
        </span>
      )}
    </div>
  );
}
