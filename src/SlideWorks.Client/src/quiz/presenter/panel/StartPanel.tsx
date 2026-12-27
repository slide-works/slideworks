import { QuizButtons } from '../QuizButtons';
import type { QuizPanelStageProps } from '../stageProps';
import { QUIZ_PANEL_TEST_IDS } from '../testIds';
import { QUIZ_PANEL_STAGE_TEST_IDS as IDS } from './testIds';

// Before the first question: how many are ready, and the way on.
// TODO: the presenter tasks draw this stage as the design has it.
export function StartPanel({ quiz, buttons, busy, onPress, keyHint }: QuizPanelStageProps) {
  return (
    <>
      <p>
        <span data-testid={IDS.ready}>{quiz.ready} ready</span>{' '}
        <span data-testid={IDS.joined}>of {quiz.joined} joined</span>
      </p>
      <QuizButtons buttons={buttons} testIds={QUIZ_PANEL_TEST_IDS} busy={busy} onPress={onPress} />
      {keyHint}
    </>
  );
}
