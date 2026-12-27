import type { QuizStripStageProps } from '../stageProps';
import { StripStage } from './StripStage';
import { QUIZ_STRIP_STAGE_TEST_IDS as IDS } from './testIds';

// Before the first question: how many are ready, and the way on.
export function StartStrip(stage: QuizStripStageProps) {
  const { quiz } = stage;
  return (
    <StripStage
      stage={stage}
      head={
        <p>
          <span data-testid={IDS.ready} className="font-semibold">
            {quiz.ready} ready
          </span>{' '}
          <span data-testid={IDS.joined} className="text-slate-400">
            of {quiz.joined} joined
          </span>
        </p>
      }
    />
  );
}
