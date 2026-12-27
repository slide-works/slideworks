import { QuizButtons } from '../QuizButtons';
import type { QuizPanelStageProps } from '../stageProps';
import { QUIZ_PANEL_TEST_IDS } from '../testIds';
import { QUIZ_PANEL_STAGE_TEST_IDS as IDS } from './testIds';

// A question: how far it has got, and what can be done with it.
// TODO: the presenter tasks draw this stage as the design has it.
export function QuestionPanel({
  view,
  quiz,
  buttons,
  busy,
  onPress,
  keyHint,
}: QuizPanelStageProps) {
  return (
    <>
      <p data-testid={IDS.question} className="truncate font-semibold" title={view.question}>
        {view.question}
      </p>
      <p>
        <span data-testid={IDS.answered}>{view.answered} answers</span>{' '}
        <span data-testid={IDS.playing}>of {quiz.playing} playing</span>
      </p>
      <QuizButtons buttons={buttons} testIds={QUIZ_PANEL_TEST_IDS} busy={busy} onPress={onPress} />
      {keyHint}
    </>
  );
}
