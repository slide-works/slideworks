import { QuizButtons } from '../QuizButtons';
import type { QuizStripStageProps } from '../stageProps';
import { QUIZ_STRIP_TEST_IDS } from '../testIds';

// The winners, place by place.
// TODO: the phone remote's task draws this stage as the design has it.
export function WinnersStrip({ buttons, busy, onPress }: QuizStripStageProps) {
  return (
    <>
      <QuizButtons buttons={buttons} testIds={QUIZ_STRIP_TEST_IDS} busy={busy} onPress={onPress} />
    </>
  );
}
