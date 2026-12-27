import { usePresenterTablet } from '../../presentation/presenter/presenterLayout';
import type { QuizActions } from './quizActions';
import { QUIZ_PANEL_TEST_IDS as IDS } from './testIds';

const KBD = 'rounded border border-[#334155] px-1 font-mono';

// What each of the panel's keys does now (C13). P starts or closes, A shows the answer, and → is the window's own.
export function QuizKeyHint({
  keys,
  waiting,
}: {
  keys: QuizActions['keys'];
  // The question waits for its start: P starts it, where on Get ready it starts the clock.
  waiting: boolean;
}) {
  // A tablet is used by touch: no key is named.
  const tablet = usePresenterTablet() !== null;
  if (tablet) return null;
  const toggle =
    keys.togglePoll === 'close'
      ? 'closes the question'
      : waiting
        ? 'starts the question'
        : 'starts the clock';
  return (
    <p data-testid={IDS.keys} className="text-[11px] text-[#94a3b8]">
      {keys.togglePoll && (
        <>
          <kbd className={KBD}>P</kbd> {toggle} ·{' '}
        </>
      )}
      {keys.showAnswer && (
        <>
          <kbd className={KBD}>A</kbd> shows the answer ·{' '}
        </>
      )}
      <kbd className={KBD}>→</kbd> moves on
    </p>
  );
}
