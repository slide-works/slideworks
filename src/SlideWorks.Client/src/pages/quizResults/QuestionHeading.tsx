import type { QuizResults } from '../../quiz/types';
import { QUIZ_RESULTS_TEST_IDS as IDS } from './testIds';
import { letterOf } from './words';

type QuestionHeadingProps = {
  number: number;
  question: QuizResults['questions'][number];
};

// A question's column head: its number, what was asked and the right answer.
export function QuestionHeading({ number, question }: QuestionHeadingProps) {
  // Correct is 1-based on the wire.
  const right = question.correct - 1;
  return (
    <th
      scope="col"
      data-testid={IDS.question}
      className="w-44 min-w-44 px-3 py-2 align-top font-normal"
    >
      <div className="font-bold text-ink">Q{number}</div>
      <div dir="auto" className="wrap-anywhere text-ink">
        {question.question}
      </div>
      <div className="mt-1 wrap-anywhere text-ok">
        ✓ Right answer: {letterOf(right)} · <bdi>{question.options[right]}</bdi>
      </div>
    </th>
  );
}
