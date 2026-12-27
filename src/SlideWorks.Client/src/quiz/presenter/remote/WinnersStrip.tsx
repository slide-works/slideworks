import { PlaceEntry } from '../panel/PlaceEntry';
import {
  NOBODY_SCORED,
  noThirdPlace,
  sharedFirstWords,
  wholeNumber,
} from '../panel/standingsWords';
import type { QuizStripStageProps } from '../stageProps';
import { StripStage } from './StripStage';
import { QUIZ_STRIP_STAGE_TEST_IDS as IDS } from './testIds';

const PLACES = 3;

// The winners: the button for the next place, and under it only what the room has seen. Nobody is named before that.
export function WinnersStrip(stage: QuizStripStageProps) {
  const { quiz } = stage;
  const { podium } = quiz;
  const shared = podium === null ? null : sharedFirstWords(podium);
  const rows = podium?.rows.filter((row) => row !== null) ?? [];
  return (
    <StripStage stage={stage} head={<p className="font-semibold">{quiz.playing} played</p>}>
      {podium === null ? (
        <p data-testid={IDS.summary}>{NOBODY_SCORED}</p>
      ) : (
        <>
          {shared !== null && (
            <p data-testid={IDS.summary} className="font-semibold wrap-anywhere">
              {shared}
            </p>
          )}
          {rows.length > 0 && (
            <ul aria-label="Places shown" className="grid gap-1">
              {rows.map((row) => (
                <li key={row.player} data-testid={IDS.podiumRow} className="min-w-0 wrap-anywhere">
                  <PlaceEntry row={row} scoring={quiz.scoring} />
                </li>
              ))}
            </ul>
          )}
          {podium.tiedMore > 0 && <p>and {wholeNumber(podium.tiedMore)} more</p>}
          {quiz.playing < PLACES && (
            <p data-testid={IDS.noThird} className="text-xs text-slate-400">
              {noThirdPlace(quiz.playing)}
            </p>
          )}
        </>
      )}
    </StripStage>
  );
}
