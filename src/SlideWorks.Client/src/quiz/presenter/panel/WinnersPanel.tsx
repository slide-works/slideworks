import { QuizButtons } from '../QuizButtons';
import type { QuizPanelStageProps } from '../stageProps';
import { QUIZ_PANEL_TEST_IDS } from '../testIds';
import { PlaceEntry } from './PlaceEntry';
import { NOBODY_SCORED, noThirdPlace, sharedFirstWords, wholeNumber } from './standingsWords';
import { QUIZ_PANEL_STAGE_TEST_IDS as IDS } from './testIds';

const PLACES = 3;

// The winners, all of them: only the presenter sees this window. The button names the next place, and after the last
// there is the table of who picked what.
export function WinnersPanel({
  deckId,
  quiz,
  buttons,
  busy,
  pending,
  onPress,
  keyHint,
}: QuizPanelStageProps) {
  const { podium } = quiz;
  const all = quiz.revealed >= PLACES;
  const shared = podium === null ? null : sharedFirstWords(podium);
  return (
    <>
      {podium === null ? (
        <p data-testid={IDS.summary}>{NOBODY_SCORED}</p>
      ) : (
        <>
          {shared !== null && (
            <p data-testid={IDS.summary} className="font-semibold wrap-anywhere">
              {shared}
            </p>
          )}
          <p className="min-w-0 wrap-anywhere">
            {podium.rows.map((row, position) => (
              <span key={row.player}>
                {position > 0 && ' · '}
                <span data-testid={IDS.podiumRow}>
                  <PlaceEntry row={row} scoring={quiz.scoring} />
                </span>
              </span>
            ))}
            {podium.tiedMore > 0 && ` and ${wholeNumber(podium.tiedMore)} more`}
          </p>
          {quiz.playing < PLACES && (
            <p data-testid={IDS.noThird} className="text-xs text-[#94a3b8]">
              {noThirdPlace(quiz.playing)}
            </p>
          )}
          <p data-testid={IDS.note} className="text-xs text-[#94a3b8]">
            {all
              ? 'The room sees everyone on the podium.'
              : 'Only you see this until you reveal it.'}
          </p>
        </>
      )}
      <QuizButtons
        buttons={buttons}
        testIds={QUIZ_PANEL_TEST_IDS}
        busy={busy}
        pending={pending}
        onPress={onPress}
      />
      {(all || podium === null) && (
        // Its own tab: following it here would take the presenter's window off the talk.
        <a
          data-testid={IDS.results}
          href={`/decks/${encodeURIComponent(deckId)}/quiz-results`}
          target="_blank"
          rel="noreferrer"
          className="min-h-8 content-center justify-self-start rounded-md text-xs font-semibold text-[#a5b4fc] underline focus-visible:outline-2 focus-visible:outline-indigo-300"
        >
          Who picked what<span className="sr-only"> (new tab)</span>
        </a>
      )}
      {keyHint}
    </>
  );
}
