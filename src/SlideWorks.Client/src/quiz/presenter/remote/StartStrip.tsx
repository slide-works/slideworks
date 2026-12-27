import { QuizButtons } from '../QuizButtons';
import type { QuizStripStageProps } from '../stageProps';
import { QUIZ_STRIP_TEST_IDS } from '../testIds';
import { QUIZ_STRIP_STAGE_TEST_IDS as IDS } from './testIds';

// Before the first question: how many are ready, and the way on.
// TODO: the phone remote's task draws this stage as the design has it.
export function StartStrip({ quiz, buttons, busy, onPress }: QuizStripStageProps) {
  return (
    <>
      <p>
        <span data-testid={IDS.ready}>{quiz.ready} ready</span>{' '}
        <span data-testid={IDS.joined}>of {quiz.joined} joined</span>
      </p>
      <QuizButtons buttons={buttons} testIds={QUIZ_STRIP_TEST_IDS} busy={busy} onPress={onPress} />
    </>
  );
}
