import { useEffect, useRef, useState } from 'react';
import { TimeLeft } from '../../time/presenter/TimeLeft';
import { remoteQuizOf } from '../slides/roomQuiz';
import { QuizConfirm } from './QuizConfirm';
import { QuizHeldContext } from './QuizHeldContext';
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
  // Whether the presenter dismissed the message showing now. The next call clears the error, and so this.
  const [dismissed, setDismissed] = useState(false);
  if (error === null && dismissed) setDismissed(false);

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
      className="relative outline-none mx-4 mt-3 grid gap-2.5 rounded-xl border border-gray-800 bg-[#111827] p-2.5 text-sm [@media(max-height:600px)]:mt-1 [@media(max-height:600px)]:gap-1 [@media(max-height:600px)]:p-1.5"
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
              className="rounded-full border border-white/25 px-2 py-0.5 text-xs font-semibold text-slate-100 forced-colors:border-2 [@media(max-height:600px)]:py-0"
            >
              {quizStateWord(safe)}
            </span>
            {view.clock && <TimeLeft clock={view.clock} />}
          </div>
          <QuizHeldContext value={control.held}>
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
          </QuizHeldContext>
        </>
      )}
      {/* Laid over the slide preview, as on a poll (PollStrip): a row here would be under the fold, or move the buttons. */}
      {error !== null && !dismissed && (
        <div className="absolute inset-x-0 bottom-full z-10 mb-1 flex items-start gap-1 rounded-xl border border-red-300/40 bg-red-950 p-2">
          <p
            data-testid={IDS.error}
            role="alert"
            className="min-w-0 flex-1 py-2.5 text-sm text-red-200"
          >
            {error}
          </p>
          <button
            type="button"
            aria-label="Dismiss this message"
            className="grid size-11 shrink-0 place-items-center rounded-lg border border-white/25 text-lg leading-none text-red-100 focus-visible:outline-2 focus-visible:outline-indigo-300 forced-colors:border-2"
            onClick={() => {
              setDismissed(true);
              // The button is going away: focus goes to the strip, not to the page.
              root.current?.focus();
            }}
          >
            <span aria-hidden>×</span>
          </button>
        </div>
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
