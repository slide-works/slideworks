import { QuizButtons } from '../QuizButtons';
import type { QuizStripStageProps } from '../stageProps';
import { QUIZ_STRIP_TEST_IDS } from '../testIds';
import { QUIZ_STRIP_STAGE_TEST_IDS as IDS } from './testIds';

// A question: how far it has got, and what can be done with it.
// TODO: the phone remote's task draws this stage as the design has it.
export function QuestionStrip({
  quiz,
  question,
  answered,
  buttons,
  busy,
  onPress,
}: QuizStripStageProps) {
  return (
    <>
      <p data-testid={IDS.question} className="truncate font-semibold" title={question}>
        {question}
      </p>
      <p data-testid={IDS.answered}>
        {answered} of {quiz.playing} answered
      </p>
      <QuizButtons buttons={buttons} testIds={QUIZ_STRIP_TEST_IDS} busy={busy} onPress={onPress} />
    </>
  );
}
