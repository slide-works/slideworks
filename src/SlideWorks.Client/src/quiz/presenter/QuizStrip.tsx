import { useEffect, useRef } from 'react';
import { TimeLeft } from '../../time/presenter/TimeLeft';
import { remoteQuizOf } from '../slides/roomQuiz';
import { QuizConfirm } from './QuizConfirm';
import { quizStateWord, QUIZ_IDLE } from './quizWords';
import { BoardStrip } from './remote/BoardStrip';
import { QuestionStrip } from './remote/QuestionStrip';
import { StartStrip } from './remote/StartStrip';
import { WinnersStrip } from './remote/WinnersStrip';
import type { QuizStripStageProps } from './stageProps';
import { QUIZ_STRIP_TEST_IDS as IDS } from './testIds';
import { useQuizControl } from './useQuizControl';

const STAGES = {
  start: StartStrip,
  question: QuestionStrip,
  board: BoardStrip,
  winners: WinnersStrip,
} satisfies Record<string, (props: QuizStripStageProps) => unknown>;

// The quiz strip on the presenter's phone remote (SW-11 C13), where PollStrip is on a poll.
export function QuizStrip({ deckId }: { deckId: string }) {
  const control = useQuizControl(deckId);
  const { view, quiz, buttons, busy, pending, error } = control;

  // A button that had focus goes when the quiz moves on: focus stays in the strip, not on the page, where a second
  // Enter would press the talk's Next.
  const root = useRef<HTMLElement>(null);
  const focusInside = useRef(false);
  const at = quiz === null ? '' : `${quiz.step}:${quiz.phase}`;
  useEffect(() => {
    if (focusInside.current && document.activeElement === document.body) root.current?.focus();
  }, [at]);

  if (view === null) return null;
  const Stage = quiz === null ? null : STAGES[quiz.stage];
  const safe = quiz === null ? null : remoteQuizOf(quiz);

  return (
    <section
      ref={root}
      data-testid={IDS.strip}
      aria-label="Quiz"
      tabIndex={-1}
      onFocus={() => {
        focusInside.current = true;
      }}
      onBlur={(event) => {
        if (
          (event.relatedTarget === null ? event.target.isConnected : true) &&
          !(
            event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget)
          )
        )
          focusInside.current = false;
      }}
      className="outline-none mx-4 mt-3 grid gap-2.5 rounded-xl border border-gray-800 bg-[#111827] p-2.5 text-sm [@media(max-height:600px)]:mt-1 [@media(max-height:600px)]:gap-1 [@media(max-height:600px)]:p-1.5"
    >
      {safe === null || Stage === null ? (
        <p data-testid={IDS.idle} className="text-slate-400 italic">
          {QUIZ_IDLE}
        </p>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span
              data-testid={IDS.state}
              data-phase={safe.phase ?? safe.stage}
              className="rounded-full border border-white/25 px-2 py-0.5 text-xs font-semibold text-slate-100 forced-colors:border-2"
            >
              {quizStateWord(safe)}
            </span>
            {view.clock && <TimeLeft clock={view.clock} />}
          </div>
          <Stage
            deckId={deckId}
            slide={view.slide}
            quiz={safe}
            question={view.question}
            options={view.options}
            answered={view.answered}
            buttons={buttons}
            busy={busy}
            pending={pending}
            onPress={control.press}
            onRename={control.rename}
          />
        </>
      )}
      {error !== null && (
        <p data-testid={IDS.error} role="alert" className="text-sm text-red-200">
          {error}
        </p>
      )}
      {control.asking !== null && (
        <QuizConfirm
          asking={control.asking}
          onConfirm={control.confirm}
          onCancel={control.cancel}
        />
      )}
    </section>
  );
}
