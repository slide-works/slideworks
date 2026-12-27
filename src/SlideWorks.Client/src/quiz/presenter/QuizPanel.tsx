import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { usePresenterTablet } from '../../presentation/presenter/presenterLayout';
import { usePresenterPollKeys } from '../../presentation/presenter/usePresenterKeys';
import { TimeLeft } from '../../time/presenter/TimeLeft';
import { BoardPanel } from './panel/BoardPanel';
import { NamesToggle } from './panel/NamesToggle';
import { QuestionPanel } from './panel/QuestionPanel';
import { StartPanel } from './panel/StartPanel';
import { QUIZ_PANEL_STAGE_TEST_IDS } from './panel/testIds';
import { WinnersPanel } from './panel/WinnersPanel';
import { QuizConfirm } from './QuizConfirm';
import { QuizFootContext } from './QuizFootContext';
import { QuizHeldContext } from './QuizHeldContext';
import { QuizKeyHint } from './QuizKeyHint';
import { quizSettingsWords, quizStateWord, QUIZ_IDLE } from './quizWords';
import type { QuizPanelStageProps } from './stageProps';
import { QUIZ_PANEL_TEST_IDS as IDS } from './testIds';
import { useQuizControl } from './useQuizControl';

const STAGES = {
  start: StartPanel,
  question: QuestionPanel,
  board: BoardPanel,
  winners: WinnersPanel,
} satisfies Record<string, (props: QuizPanelStageProps) => unknown>;

// On a tablet the panel's controls are a finger's size, and stop short of the foot when focus scrolls to them.
const TABLET_CONTROLS =
  '[&_a]:min-h-11 [&_a]:scroll-mb-(--quiz-foot) [&_button]:min-h-11 [&_button]:min-w-11 [&_button]:scroll-mb-(--quiz-foot)';

// The least a focused control needs above the foot.
const ROOM_ABOVE = 44;

// Whether the foot of a tablet's panel sticks, and how high it then stands. It doesn't in a box too low to have
// anything above it, so that all of it can be scrolled to.
function useStickyFoot(tablet: boolean) {
  const [foot, setFoot] = useState<HTMLDivElement | null>(null);
  const [height, setHeight] = useState(0);
  useLayoutEffect(() => {
    const box = foot?.closest('section')?.parentElement;
    if (!tablet || !foot || !box) return;
    const measure = () =>
      setHeight(foot.offsetHeight + ROOM_ABOVE <= box.clientHeight ? foot.offsetHeight : 0);
    const resized = new ResizeObserver(measure);
    resized.observe(foot);
    resized.observe(box);
    return () => resized.disconnect();
  }, [tablet, foot]);
  return { setFoot, height };
}

// The quiz panel in the presenter window (SW-11 C13), where PollPanel is on a poll: the state and the time left, the
// settings, the stage of the step the quiz is on (which places the key hint) and a refused call's message. The keys are
// P to start or close and A to show the answer; → is the window's own.
export function QuizPanel({
  deckId,
  overlayOpen = false,
}: {
  deckId: string;
  overlayOpen?: boolean;
}) {
  const control = useQuizControl(deckId);
  const { view, quiz, buttons, busy, pending, error } = control;
  const { togglePoll, showAnswer } = control.keys;
  const tablet = usePresenterTablet() !== null;
  const { setFoot, height } = useStickyFoot(tablet);
  const [target, setTarget] = useState<HTMLDivElement | null>(null);
  usePresenterPollKeys(
    {
      togglePoll: togglePoll && (() => control.run(togglePoll)),
      showAnswer: showAnswer && (() => control.run(showAnswer)),
    },
    overlayOpen,
  );

  // A button that had focus goes when the quiz moves on: focus stays in the panel, not on the page.
  const root = useRef<HTMLElement>(null);
  const focusInside = useRef(false);
  const at = quiz === null ? '' : `${quiz.step}:${quiz.phase}`;
  useEffect(() => {
    if (focusInside.current && document.activeElement === document.body) root.current?.focus();
  }, [at]);

  if (view === null) return null;
  const Stage = quiz === null ? null : STAGES[quiz.stage];
  const footed = tablet && (control.buttons.length > 0 || error !== null);

  return (
    <section
      ref={root}
      data-testid={IDS.panel}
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
      className="grid min-w-0 content-start gap-2 outline-none"
    >
      <h2 className="text-[11px] font-semibold tracking-[0.12em] text-[#94a3b8] uppercase">Quiz</h2>
      <div
        className={`grid gap-3 rounded-lg border border-[#1f2937] bg-[#111827] px-4 py-3 ${tablet ? TABLET_CONTROLS : ''}`}
        style={tablet ? ({ '--quiz-foot': `${height}px` } as CSSProperties) : undefined}
      >
        {quiz === null || Stage === null ? (
          <p data-testid={IDS.idle} className="text-[#94a3b8] italic">
            {QUIZ_IDLE}
          </p>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span
                data-testid={IDS.state}
                data-phase={quiz.phase ?? quiz.stage}
                className="rounded-full bg-white/5 px-2 py-0.5 text-[11px] font-semibold tracking-[0.08em] uppercase forced-colors:border forced-colors:border-[CanvasText]"
              >
                {quizStateWord(quiz)}
              </span>
              {view.clock && <TimeLeft clock={view.clock} />}
              <span data-testid={IDS.settings} className="ml-auto text-xs text-[#94a3b8]">
                {quizSettingsWords(quiz)}
              </span>
            </div>
            <QuizHeldContext value={control.held}>
              <QuizFootContext value={tablet ? target : undefined}>
                <Stage
                  deckId={deckId}
                  slide={view.slide}
                  view={view}
                  quiz={quiz}
                  buttons={buttons}
                  busy={busy}
                  pending={pending}
                  onPress={control.press}
                  onRename={control.rename}
                  keyHint={<QuizKeyHint keys={control.keys} waiting={quiz.phase === 'waiting'} />}
                />
              </QuizFootContext>
            </QuizHeldContext>
            {/* The start screen lists the names itself. */}
            {quiz.stage !== 'start' && (
              <NamesToggle
                key={view.slide}
                deckId={deckId}
                slide={view.slide}
                count={quiz.ready}
                wall={quiz.wall}
                busy={busy}
                onRename={control.rename}
                testIds={QUIZ_PANEL_STAGE_TEST_IDS}
                toggleTestId={QUIZ_PANEL_STAGE_TEST_IDS.namesToggle}
              />
            )}
          </>
        )}
        {/* On a tablet what runs the quiz, and why a call was refused, stay at the foot of the box the panel scrolls
            in. With a mouse the wrapper takes no part in the layout. */}
        <div
          ref={setFoot}
          className={
            footed
              ? `-mx-4 grid gap-2 border-t border-[#1f2937] bg-[#111827] px-4 py-2 **:scroll-mb-0! ${height > 0 ? 'sticky bottom-0' : ''}`
              : 'contents'
          }
        >
          {tablet && <div ref={setTarget} className="contents" />}
          {error !== null && (
            <p
              data-testid={IDS.error}
              role="alert"
              className="rounded-md bg-[#c0362c]/25 px-3 py-2 text-sm text-[#fca5a5]"
            >
              {error}
            </p>
          )}
        </div>
      </div>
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
