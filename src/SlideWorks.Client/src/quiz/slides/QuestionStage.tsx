import { useRef } from 'react';
import { useT } from '../../i18n/useT';
import { Kicker } from '../../slides/blocks/Kicker';
import { useFitText, type FitBudget } from '../../slides/useFitText';
import styles from './QuizStages.module.css';
import type { QuestionStageProps } from './stage';
import { falseAnswer, pickOneKicker, trueAnswer, trueFalseKicker } from './texts';

// Up to 120 characters, on two lines where they fit and never under the poll question's 40 px.
const QUESTION_FIT: FitBudget = { start: 60, floor: 40, lines: 2, lineHeight: 1.12 };

const LETTERS = ['A', 'B', 'C', 'D'];

// One question (light): its tiles, two to a row. While the live question is arriving, waiting or getting ready it
// stands alone, as it has not opened.
// TODO: the big-screen tasks redraw it with the live quiz: getting ready, the clock, the counts and the answer.
export function QuestionStage({ question, live, arriving }: QuestionStageProps) {
  const t = useT();
  const ref = useRef<HTMLHeadingElement>(null);
  useFitText(ref, QUESTION_FIT, question.question);
  const unopened = arriving || live?.quiz.phase === 'waiting' || live?.quiz.phase === 'ready';
  const trueFalse = question.kind === 'true-false';
  const options = trueFalse ? [trueAnswer(t), falseAnswer(t)] : (question.options ?? []);
  return (
    <>
      <Kicker testId="quiz-kicker" text={(trueFalse ? trueFalseKicker : pickOneKicker)(t)} />
      <h2 ref={ref} dir="auto" data-testid="quiz-question" className={styles.question}>
        {question.question}
      </h2>
      <div className={`sw-body ${styles.body}`}>
        {unopened ? null : (
          <ol className={styles.tiles}>
            {options.map((option, position) => (
              <li key={position} data-testid="quiz-tile" className={styles.tile}>
                <b className={styles.letter}>{LETTERS[position]}</b>
                <span dir="auto" className={styles.option}>
                  {option}
                </span>
              </li>
            ))}
          </ol>
        )}
      </div>
    </>
  );
}
