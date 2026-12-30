import { useT } from '../../i18n/useT';
import { clockText } from '../clockText';
import { useCountdownPhase } from '../phase';
import { timesUp } from '../texts';
import type { Countdown } from '../types';
import { phaseWords } from './countdownWords';
import { GUEST_COUNTDOWN_TEST_IDS as IDS } from './testIds';

// The strip over the full-screen slide of a phone held sideways (C8), where the slide's own ring can't be seen: another
// slide's countdown, or its own while the screen is black or its timer is gone. It opens nothing. The caller mounts it
// only in landscape, at the end of the row the poll chip is in. The label gives way first, then the state, never the time: the
// chip takes what the poll chip leaves, and a long label stops at a fifth of the screen.
export function CountdownChip({ countdown }: { countdown: Countdown }) {
  const t = useT();
  const { phase, seconds } = useCountdownPhase(countdown)!;
  const up = phase === 'up';
  return (
    <div
      data-testid={IDS.chip}
      data-phase={phase}
      className={`ml-auto inline-flex min-w-0 items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-semibold whitespace-nowrap forced-colors:border forced-colors:border-[CanvasText] ${up ? 'bg-(--sw-time-up) text-(--sw-on-time-up)' : 'bg-(--sw-card) text-(--sw-ink)'}`}
    >
      {countdown.label && (
        <span data-testid={IDS.label} className="max-w-[20vw] min-w-0 shrink-[1000000] truncate">
          {countdown.label}
        </span>
      )}
      <b data-testid={IDS.time} className="shrink-0 font-bold tabular-nums">
        {up ? timesUp(t) : clockText(seconds)}
      </b>
      {(phase === 'paused' || phase === 'last') && (
        <span
          data-testid={IDS.state}
          className={`min-w-0 truncate ${phase === 'last' ? 'text-(--sw-warn-ink)' : 'text-(--sw-muted)'}`}
        >
          {phaseWords(t, phase, countdown.warnMs)}
        </span>
      )}
    </div>
  );
}
