import { BoardStage } from '../../quiz/slides/BoardStage';
import { QuestionStage } from '../../quiz/slides/QuestionStage';
import styles from '../../quiz/slides/QuizStages.module.css';
import { quizStepAt, type QuizLive } from '../../quiz/slides/stage';
import { StartStage } from '../../quiz/slides/StartStage';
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
        <Stage slots={slots} at={at} />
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
  const { stage, question: number, revealed } = at;
  if (stage === 'start') return <StartStage slots={slots} live={live} />;
  if (stage === 'winners') return <WinnersStage slots={slots} revealed={revealed} live={live} />;
  const question = number === null ? undefined : slots.questions[number - 1];
  if (number === null || question === undefined) return null;
  if (stage === 'board') return <BoardStage slots={slots} after={number} live={live} />;
  // Keyed, so each question is fitted from the start size.
  return (
    <QuestionStage key={number} slots={slots} number={number} question={question} live={live} />
  );
}
