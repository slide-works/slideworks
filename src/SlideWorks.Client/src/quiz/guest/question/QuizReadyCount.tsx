import { useT } from '../../../i18n/useT';
import type { RoundClock } from '../../../time/types';
import { useCountdown } from '../../../time/useCountdown';
import { getReady } from '../texts';
import { QUIZ_QUESTION_TEST_IDS as IDS } from './testIds';

// 3, 2, 1 before the answers. It stays on 1 until the server opens the question. Mount it only while there is a clock.
export function QuizReadyCount({ clock }: { clock: RoundClock }) {
  const t = useT();
  const { seconds } = useCountdown(clock)!;
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-1.5 text-center">
      <p
        data-testid={IDS.count}
        className="font-head text-[5rem] leading-none font-extrabold text-(--sw-accent-dark) tabular-nums"
      >
        {Math.max(1, seconds)}
      </p>
      <p data-testid={IDS.getReady} className="text-[0.84375rem] text-(--sw-muted)">
        {getReady(t)}
      </p>
    </div>
  );
}
