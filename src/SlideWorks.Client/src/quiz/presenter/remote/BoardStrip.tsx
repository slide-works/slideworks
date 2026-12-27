import { LeadSentence } from '../panel/LeadSentence';
import { questionsLeft } from '../panel/standingsWords';
import type { QuizStripStageProps } from '../stageProps';
import { StripStage } from './StripStage';
import { QUIZ_STRIP_STAGE_TEST_IDS as IDS } from './testIds';

// A leaderboard: the way on, and under it who leads and what is left.
export function BoardStrip(stage: QuizStripStageProps) {
  const { quiz } = stage;
  const { board } = quiz;
  return (
    <StripStage
      stage={stage}
      head={
        board !== null && (
          <p className="font-semibold">
            After question {board.after} of {quiz.of}
          </p>
        )
      }
    >
      {board !== null && (
        <p className="min-w-0 wrap-anywhere">
          <span data-testid={IDS.summary}>
            <LeadSentence board={board} lead={quiz.lead} played={quiz.playing} />
          </span>{' '}
          {questionsLeft(quiz.of - board.after)}
        </p>
      )}
    </StripStage>
  );
}
