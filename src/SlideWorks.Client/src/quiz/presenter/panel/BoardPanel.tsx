import { QuizButtons } from '../QuizButtons';
import type { QuizPanelStageProps } from '../stageProps';
import { QUIZ_PANEL_TEST_IDS } from '../testIds';
import { LeadSentence } from './LeadSentence';
import { questionsLeft } from './standingsWords';
import { QUIZ_PANEL_STAGE_TEST_IDS as IDS } from './testIds';

// A leaderboard: who leads, what is left to win it with, what the room sees and the way on.
export function BoardPanel({
  quiz,
  buttons,
  busy,
  pending,
  onPress,
  keyHint,
}: QuizPanelStageProps) {
  const { board } = quiz;
  const scored = board?.rows.some((row) => row.points > 0) ?? false;
  return (
    <>
      {board !== null && (
        <>
          <p className="min-w-0 wrap-anywhere">
            <span data-testid={IDS.summary}>
              <LeadSentence board={board} lead={quiz.lead} played={quiz.playing} />
            </span>{' '}
            {questionsLeft(quiz.of - board.after)}
          </p>
          {scored && (
            <p data-testid={IDS.note} className="text-xs text-[#94a3b8]">
              The room sees the top three{board.climber !== null && ' and the biggest climb'}.
            </p>
          )}
        </>
      )}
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
