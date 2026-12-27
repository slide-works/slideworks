import { useContext } from 'react';
import { BoardStage } from '../../quiz/slides/BoardStage';
import { QuestionStage } from '../../quiz/slides/QuestionStage';
import styles from '../../quiz/slides/QuizStages.module.css';
import { quizStepAt, type QuizLive } from '../../quiz/slides/stage';
import { StartStage } from '../../quiz/slides/StartStage';
import { StillQuizContext } from '../../quiz/slides/StillQuizContext';
import { WinnersStage } from '../../quiz/slides/WinnersStage';
import { SlideHeading } from '../blocks/SlideHeading';
import { useJoin } from '../JoinContext';
import { useMarkPollSlide } from '../PollScreenLive';
import type { LayoutProps, QuizSlots } from '../slots';

// The quiz slide: the stage of the step it is on, and the join pill while the deck is live. It draws what it can of
// any slots: a slide made on a template's own `quiz` layout may have no title and no questions of ours.
export function QuizLayout({ slots, step }: LayoutProps<'quiz'>) {
  const joined = useJoin();
  useMarkPollSlide();
  const at = quizStepAt(slots, step);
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
        (inPlace ?? <Stage slots={slots} at={at} />)
      )}
    </div>
  );
}

function Stage({
  slots,
  at,
}: {
  slots: QuizSlots;
  at: NonNullable<ReturnType<typeof quizStepAt>>;
}) {
  // TODO: the live quiz, once the big screen is wired to it; until then every step is drawn without live data.
  const live: QuizLive | null = null;
  // TODO: true while the deck is live and the quiz's step isn't this one, once the frame knows it.
  const arriving = false;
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
