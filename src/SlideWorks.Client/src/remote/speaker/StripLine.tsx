import { TimeLeft } from '../../time/presenter/TimeLeft';
import type { RoundClock } from '../../time/types';
import { useCountdown } from '../../time/useCountdown';
import { StripFoldButton } from './StripFold';

// A strip's one line on the remote: how the round stands and, with a time limit, the time left. It serves the
// poll, open-response and quiz strips. `count` is what was last heard from guests. `stale` (a read or the live watch failed) ends
// the line with "not updating"; with a clock as well, the count, out of date by then, makes room.
export function StripLine({
  testId,
  state,
  count,
  clock,
  stale,
  open,
  onToggle,
}: {
  testId: string;
  state: string;
  count: string;
  clock: RoundClock | null | undefined;
  stale: boolean;
  open: boolean;
  onToggle(): void;
}) {
  const countdown = useCountdown(clock);
  const summary = stale && clock ? state : `${state} · ${count}`;
  const ending = stale ? ' · not updating' : '';
  return (
    <StripFoldButton
      testId={testId}
      label={`${summary}${countdown ? ` · ${countdown.seconds} s left` : ''}${ending}`}
      open={open}
      onToggle={onToggle}
    >
      {summary}
      {clock && (
        <>
          {' · '}
          <TimeLeft clock={clock} />
        </>
      )}
      {ending}
    </StripFoldButton>
  );
}
