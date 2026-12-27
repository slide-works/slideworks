import { useT } from '../../i18n/useT';
import { SlideHeading } from '../../slides/blocks/SlideHeading';
import type { QuizRow, QuizScoring } from '../types';
import styles from './BoardStage.module.css';
import { PlayingCount } from './QuizCounts';
import type { BoardStageProps } from './stage';
import { QUIZ_SLIDE_TEST_IDS as IDS } from './testIds';
import {
  afterQuestion,
  biggestClimb,
  leaderboardKicker,
  nobodyScored,
  ownPlaceOnPhone,
  secondsTaken,
  wholeNumber,
} from './texts';

const PLACES = [1, 2, 3];

// The leaderboard after a question (light): the top three, and under them the biggest climb when there is one. The
// bars are each row's points against the leader's, and accuracy scoring adds the time. With no points at all everyone
// would be first, so it says nobody scored, as the printed leaderboard does. Without live data its three rows are
// empty.
export function BoardStage({ slots, after, live }: BoardStageProps) {
  const t = useT();
  const board = live?.quiz.board ?? null;
  const most = Math.max(1, ...(board?.rows.map((row) => row.points) ?? []));
  const climber = board?.climber ?? null;
  return (
    <>
      <SlideHeading
        layout="quiz"
        kicker={leaderboardKicker(t)}
        headline={afterQuestion(t, after, slots.questions.length)}
      />
      <div className={`sw-body ${styles.body}`}>
        {board === null ? (
          <ol className={styles.rows}>
            {PLACES.map((place) => (
              <li key={place} data-testid={IDS.boardRow} className={styles.row}>
                <b className={styles.place}>{place}</b>
                <span>–</span>
                <span className={styles.track} />
              </li>
            ))}
          </ol>
        ) : board.rows.every((row) => row.points === 0) ? (
          <p data-testid={IDS.nobodyScored} className={styles.nobody}>
            {nobodyScored(t)}
          </p>
        ) : (
          <>
            <ol className={styles.rows}>
              {board.rows.map((row) => (
                <li key={row.player} data-testid={IDS.boardRow} className={styles.row}>
                  <Row row={row} most={most} scoring={live!.quiz.scoring} />
                </li>
              ))}
            </ol>
            {climber === null ? null : (
              <>
                <p className={styles.climb}>{biggestClimb(t)}</p>
                <div data-testid={IDS.climber} className={styles.row}>
                  <Row row={climber} most={most} scoring={live!.quiz.scoring} climbed />
                </div>
              </>
            )}
          </>
        )}
      </div>
      <div className={styles.foot}>
        {live === null ? null : (
          <span data-testid={IDS.people} className={styles.people}>
            <PlayingCount count={live.quiz.playing} />
          </span>
        )}
        <span data-testid={IDS.ownPlace} className={styles.own}>
          {ownPlaceOnPhone(t)}
        </span>
      </div>
    </>
  );
}

// `moved` is null after the first question: there is no place to have moved from, so the column stays empty.
function Row({
  row,
  most,
  scoring,
  climbed = false,
}: {
  row: QuizRow;
  most: number;
  scoring: QuizScoring;
  climbed?: boolean;
}) {
  const t = useT();
  const { moved } = row;
  return (
    <>
      <b data-testid={IDS.boardPlace} className={styles.place}>
        {row.place}
      </b>
      <span data-testid={IDS.boardName} dir="auto" className={styles.name}>
        {row.name}
      </span>
      <span className={styles.track} aria-hidden="true">
        <i style={{ width: `${(row.points / most) * 100}%` }} />
      </span>
      <span data-testid={IDS.boardPoints} className={styles.points}>
        <b>{wholeNumber(t, row.points)}</b>
        {scoring === 'accuracy' ? <small>{secondsTaken(t, row.timeMs / 1000)}</small> : null}
      </span>
      <span
        data-testid={climbed ? IDS.climberMoved : undefined}
        data-up={moved !== null && moved > 0 ? '' : undefined}
        className={styles.moved}
      >
        {moved === null
          ? null
          : moved === 0
            ? '–'
            : `${moved > 0 ? '▲' : '▼'} ${wholeNumber(t, Math.abs(moved))}`}
      </span>
    </>
  );
}
