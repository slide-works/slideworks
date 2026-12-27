import type { QuizStripStageProps } from '../stageProps';
import { StripStage } from './StripStage';
import { QUIZ_STRIP_STAGE_TEST_IDS as IDS } from './testIds';

// A question: how far it has got, and what can be done with it. The correct answer is named only once the room sees it:
// until then neither it nor the answers are in the page.
export function QuestionStrip(stage: QuizStripStageProps) {
  const { quiz, question, options, answered } = stage;
  const at = quiz.correct === null ? null : quiz.correct - 1;
  // A true-false question's options are two empty strings: each reader has their own words for them.
  const answer =
    at === null ? null : quiz.kind === 'true-false' ? ['True', 'False'][at] : options[at];
  return (
    <StripStage
      stage={stage}
      head={
        <>
          <p data-testid={IDS.question} className="truncate font-semibold" title={question}>
            {question}
          </p>
          <p data-testid={IDS.answered} className="truncate">
            {answered} of {quiz.playing} answered
          </p>
        </>
      }
    >
      {at === null || answer === null ? (
        <p data-testid={IDS.note} className="text-xs text-slate-400">
          The correct answer isn’t shown here, in case someone sees the phone.
        </p>
      ) : (
        <p data-testid={IDS.correct} className="wrap-anywhere text-[#86efac]">
          Correct: {String.fromCharCode(65 + at)} · <bdi>{answer}</bdi>
        </p>
      )}
    </StripStage>
  );
}
