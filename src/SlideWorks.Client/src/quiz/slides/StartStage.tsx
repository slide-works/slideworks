import { useT } from '../../i18n/useT';
import { SlideHeading } from '../../slides/blocks/SlideHeading';
import styles from './QuizStages.module.css';
import type { StartStageProps } from './stage';
import { namesShowHere, questionsWord, quizName } from './texts';

// The quiz's start screen (dark).
// TODO: the big-screen tasks redraw it with the live quiz: the time limit, the scoring and the names.
export function StartStage({ slots }: StartStageProps) {
  const t = useT();
  const count = slots.questions.length;
  return (
    <>
      <SlideHeading layout="quiz" kicker={quizName(t)} headline={slots.title} />
      <div className={`sw-body ${styles.start}`}>
        <p data-testid="quiz-question-count" className={styles.count}>
          <b>{count}</b> {questionsWord(t, count)}
        </p>
        <p className={styles.wall}>{namesShowHere(t)}</p>
      </div>
    </>
  );
}
