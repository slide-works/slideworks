import { QuizButtons } from '../QuizButtons';
import type { QuizPanelStageProps } from '../stageProps';
import { QUIZ_PANEL_TEST_IDS } from '../testIds';
import { NamesList } from './NamesList';
import { QUIZ_PANEL_STAGE_TEST_IDS as IDS } from './testIds';

// Before the first question: how many are ready, their names, and the way on.
export function StartPanel({
  deckId,
  slide,
  quiz,
  buttons,
  busy,
  pending,
  onPress,
  onRename,
  keyHint,
}: QuizPanelStageProps) {
  return (
    <>
      <p className="flex flex-wrap items-baseline gap-x-2">
        <span data-testid={IDS.ready}>
          <span className="text-2xl font-bold tabular-nums">{quiz.ready}</span> ready
        </span>{' '}
        <span data-testid={IDS.joined} className="text-[#94a3b8]">
          of {quiz.joined} joined
        </span>
      </p>
      <NamesList
        deckId={deckId}
        slide={slide}
        count={quiz.ready}
        wall={quiz.wall}
        busy={busy}
        onRename={onRename}
        testIds={IDS}
      />
      <QuizButtons
        buttons={buttons}
        testIds={QUIZ_PANEL_TEST_IDS}
        busy={busy}
        pending={pending}
        onPress={onPress}
      />
      {keyHint}
    </>
  );
}
