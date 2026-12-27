import { QuizButtons } from '../QuizButtons';
import type { QuizPanelStageProps } from '../stageProps';
import { QUIZ_PANEL_TEST_IDS } from '../testIds';

// The winners, place by place.
// TODO: the presenter tasks draw this stage as the design has it.
export function WinnersPanel({ buttons, busy, onPress, keyHint }: QuizPanelStageProps) {
  return (
    <>
      <QuizButtons buttons={buttons} testIds={QUIZ_PANEL_TEST_IDS} busy={busy} onPress={onPress} />
      {keyHint}
    </>
  );
}
