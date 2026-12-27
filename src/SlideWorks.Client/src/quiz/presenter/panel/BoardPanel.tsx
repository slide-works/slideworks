import { QuizButtons } from '../QuizButtons';
import type { QuizPanelStageProps } from '../stageProps';
import { QUIZ_PANEL_TEST_IDS } from '../testIds';

// A leaderboard.
// TODO: the presenter tasks draw this stage as the design has it.
export function BoardPanel({ buttons, busy, onPress, keyHint }: QuizPanelStageProps) {
  return (
    <>
      <QuizButtons buttons={buttons} testIds={QUIZ_PANEL_TEST_IDS} busy={busy} onPress={onPress} />
      {keyHint}
    </>
  );
}
