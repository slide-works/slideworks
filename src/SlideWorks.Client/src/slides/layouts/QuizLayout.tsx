import { useContext } from 'react';
import { BoardStage } from '../../quiz/slides/BoardStage';
import { QuestionStage } from '../../quiz/slides/QuestionStage';
import styles from '../../quiz/slides/QuizStages.module.css';
import { quizSteps, type QuizStep } from '../../quiz/quizSteps';
import { quizStepAt, type QuizLive } from '../../quiz/slides/stage';
import { StartStage } from '../../quiz/slides/StartStage';
import { StillQuizContext } from '../../quiz/slides/StillQuizContext';
import { WinnersStage } from '../../quiz/slides/WinnersStage';
import { SlideHeading } from '../blocks/SlideHeading';
import { useJoin } from '../JoinContext';
import { usePollScreen, type PollScreen } from '../PollContext';
import { useMarkPollSlide } from '../PollScreenLive';
import type { LayoutProps, QuizSlots } from '../slots';

// The quiz slide: the stage of the step it is on, and the join pill while the deck is live. It draws what it can of
// any slots: a slide made on a template's own `quiz` layout may have no title and no questions of ours.
export function QuizLayout({ slots, step }: LayoutProps<'quiz'>) {
  const joined = useJoin();
  useMarkPollSlide();
  const at = quizStepAt(slots, step);
  const screen = usePollScreen();
  // The step being drawn, held within the quiz's steps as quizStepAt holds it.
  const drawn = Math.min(Math.max(step, 0), quizSteps(slots).length - 1);
  const live = at === null ? null : liveAt(screen, at, drawn);
  // Live, without the quiz at this step: a reload, a lost connection, or a view that hasn't caught up with a move.
  const arriving = live === null && (screen?.quiz !== undefined || joined?.live === true);
  // A still's replacement for the start screen; SlideRenderer gives null unless this is that still.
  const inPlace = useContext(StillQuizContext);
  return (
    <div data-testid="layout-quiz" data-stage={at?.stage} className={`sw-layout ${styles.quiz}`}>
      {joined?.live ? (
        <p data-testid="quiz-join" className={styles.join}>
          {joined.join.hostLabel} · <b>{joined.join.codeLabel}</b>
        </p>
      ) : null}
      {at === null ? (
        typeof slots.title === 'string' ? (
          <SlideHeading layout="quiz" headline={slots.title} />
        ) : null
      ) : (
        (inPlace ?? <Stage slots={slots} at={at} live={live} arriving={arriving} />)
      )}
    </div>
  );
}

// The live quiz for the step being drawn, or null: only the step the quiz's own run is on gets it, so a mounted step
// that isn't on screen, and a view from before or after a move, give a stage nothing.
function liveAt(screen: PollScreen | null, at: QuizStep, drawn: number): QuizLive | null {
  const quiz = screen?.quiz;
  if (screen === null || quiz === undefined) return null;
  if (quiz.step !== drawn || quiz.stage !== at.stage) return null;
  if (at.stage === 'question' && quiz.question !== at.question) return null;
  return { quiz, answered: screen.answered, counts: screen.counts, clock: screen.clock };
}

function Stage({
  slots,
  at,
  live,
  arriving,
}: {
  slots: QuizSlots;
  at: QuizStep;
  live: QuizLive | null;
  arriving: boolean;
}) {
  const shared = { slots, live, arriving };
  const { stage, question: number, revealed } = at;
  if (stage === 'start') return <StartStage {...shared} />;
  if (stage === 'winners') return <WinnersStage {...shared} revealed={revealed} />;
  const question = number === null ? undefined : slots.questions[number - 1];
  if (number === null || question === undefined) return null;
  if (stage === 'board') return <BoardStage {...shared} after={number} />;
  // Keyed, so each question is fitted from the start size.
  return <QuestionStage key={number} {...shared} number={number} question={question} />;
}
