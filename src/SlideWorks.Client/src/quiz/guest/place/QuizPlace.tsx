import { useRef } from 'react';
import { useT } from '../../../i18n/useT';
import { nobodyScored } from '../../slides/texts';
import type { QuizActivity, QuizGuest } from '../../types';
import { useFocusHandOn } from '../question/useFocusHandOn';
import { useSaidOnce } from '../question/useSaidOnce';
import type { QuizPlaceRow } from '../quizState';
import {
  changeMyName,
  finalResultHeading,
  leaderboardHeading,
  lookUp,
  movedDown,
  movedUp,
  ofPlayersWithPoints,
  ordinalPlace,
  quizName,
  revealingWinners,
  rightOf,
  rightOfInTime,
  samePlace,
  secondsTaken,
  youWon,
} from '../texts';
import { QUIZ_PLACE_TEST_IDS as IDS } from './testIds';

export type QuizPlaceProps = {
  row: QuizPlaceRow;
  // Its scoring and number of questions.
  quiz: QuizActivity;
  presenter: string;
  // The guest's points and place as read for this state, or null until that read lands.
  standing: QuizGuest | null;
  onChangeName(): void;
};

// C10: the standing's fields arrive together, so one that is there has its right answers and time too.
type Standing = QuizGuest & { points: number; place: number; right: number; timeMs: number };

// The standing once the guest may know it, or null.
function knownOf(standing: QuizGuest | null): Standing | null {
  if (standing === null || standing.place === null || standing.points === null) return null;
  return standing as Standing;
}

// Level on no points at all, everyone is first: nobody is told a place or that they won, as on the big screen.
const nobodyHas = ({ place, points }: Standing) => place === 1 && points === 0;

const MUTED = 'text-[0.84375rem] text-(--sw-muted)';

// A guest's own place on the leaderboard and at the end (C11). While the winners are revealed it shows none.
export function QuizPlace({ row, quiz, presenter, standing, onChangeName }: QuizPlaceProps) {
  const t = useT();
  const known = row === 'revealing' ? null : knownOf(standing);

  function line() {
    if (known === null) return null;
    let words = nobodyScored(t);
    if (!nobodyHas(known)) {
      words = t('{said} {rest}', {
        said: ordinalPlace(t, known.place),
        rest: ofPlayersWithPoints(t, known.of, known.points),
      });
      if (row === 'final' && known.place === 1)
        words = t('{said} {rest}', { said: words, rest: youWon(t) });
    }
    // The total time grows with each question, so the next board is read out though the place is the same.
    const key = `${quiz.run}/${row}/${known.timeMs}/${known.place}/${known.points}`;
    return { key, words };
  }
  const said = useSaidOnce(line());
  // The next question takes the card: focus on the button goes to its heading.
  const change = useRef<HTMLButtonElement>(null);
  useFocusHandOn(change);

  function body() {
    if (row === 'revealing')
      return (
        <>
          <p
            data-testid={IDS.lookUp}
            className="font-head text-[min(1.875rem,13cqw)] leading-tight font-extrabold text-(--sw-accent-dark)"
          >
            {lookUp(t)}
          </p>
          <p data-testid={IDS.revealing} className={MUTED}>
            {revealingWinners(t, presenter)}
          </p>
        </>
      );
    if (known === null)
      return (
        <p data-testid={IDS.waiting} className={MUTED}>
          {t('Loading')}
        </p>
      );
    const name = (
      <p data-testid={IDS.name} dir="auto" className="max-w-full font-bold">
        {known.name}
      </p>
    );
    if (nobodyHas(known))
      return (
        <>
          {name}
          <p data-testid={IDS.nobody} className={MUTED}>
            {nobodyScored(t)}
          </p>
        </>
      );
    const { moved } = known;
    return (
      <>
        {name}
        {/* A place past a thousand, in large text, shrinks to the card rather than breaking. */}
        <p
          data-testid={IDS.place}
          className="font-head text-[min(3.25rem,18cqw)] leading-none font-extrabold text-(--sw-accent-dark)"
        >
          {ordinalPlace(t, known.place)}
        </p>
        <p data-testid={IDS.points} className={MUTED}>
          {ofPlayersWithPoints(t, known.of, known.points)}
        </p>
        {row === 'board' ? (
          <>
            {quiz.scoring === 'accuracy' && (
              <p data-testid={IDS.time} className={MUTED}>
                {secondsTaken(t, known.timeMs / 1000)}
              </p>
            )}
            {moved !== null && (
              <p data-testid={IDS.moved} className={MUTED}>
                {moved > 0 ? movedUp(t, moved) : moved < 0 ? movedDown(t, -moved) : samePlace(t)}
              </p>
            )}
          </>
        ) : (
          <>
            <p data-testid={IDS.right} className={MUTED}>
              {quiz.scoring === 'accuracy'
                ? rightOfInTime(t, known.right, quiz.of, known.timeMs / 1000)
                : rightOf(t, known.right, quiz.of)}
            </p>
            {known.place === 1 && (
              <p
                data-testid={IDS.won}
                className="rounded-[10px] bg-(--sw-good-soft) px-[0.6875rem] py-[0.5625rem] text-[0.8125rem] font-semibold text-(--sw-good-ink)"
              >
                {youWon(t)}
              </p>
            )}
          </>
        )}
      </>
    );
  }

  return (
    <div data-testid={IDS.root} data-state={row} className="flex flex-1 flex-col gap-[0.5625rem]">
      <p
        data-testid={IDS.kicker}
        className="self-start rounded-[4px] bg-[#eef2ff] px-1.5 py-0.5 text-[0.625rem] font-bold tracking-[.08em] text-[#3730a3] uppercase"
      >
        {row === 'board'
          ? leaderboardHeading(t)
          : row === 'final'
            ? finalResultHeading(t)
            : quizName(t)}
      </p>
      <div className="[container-type:inline-size] flex flex-1 flex-col items-center justify-center gap-1.5 text-center">
        {body()}
      </div>
      <button
        ref={change}
        type="button"
        data-testid={IDS.change}
        onClick={onChangeName}
        className="min-h-11 rounded-xl border-[1.5px] border-(--sw-grid) bg-(--sw-paper) px-3 text-[0.84375rem] font-bold"
      >
        {changeMyName(t)}
      </button>
      <p aria-live="polite" data-testid={IDS.announce} className="sr-only">
        {said}
      </p>
    </div>
  );
}
