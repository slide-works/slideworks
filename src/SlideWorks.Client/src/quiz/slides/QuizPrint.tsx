import type { DeckPrintQuiz } from '../../api/types';
import { useT } from '../../i18n/useT';
import { SlideHeading } from '../../slides/blocks/SlideHeading';
import styles from './QuizPrint.module.css';
import { QUIZ_SLIDE_TEST_IDS as IDS } from './testIds';
import { andMore, leaderboardKicker, nobodyScored, secondsTaken, wholeNumber } from './texts';

// A printed quiz that was played: its final leaderboard, in place of the still start screen (SW-11 C14). The bars are
// each row's points against the leader's, and accuracy scoring adds the time. When nobody scored it says so instead.
export function QuizPrint({ title, quiz }: { title: string; quiz: DeckPrintQuiz }) {
  const t = useT();
  const most = Math.max(1, ...quiz.rows.map((row) => row.points));
  const heading = <SlideHeading layout="quiz" kicker={leaderboardKicker(t)} headline={title} />;
  // With no points at all everyone would be first, so the page says so instead (D19).
  if (quiz.rows.every((row) => row.points === 0)) {
    return (
      <>
        {heading}
        <div className={`sw-body ${styles.body}`}>
          <p data-testid={IDS.nobodyScored} className={styles.nobody}>
            {nobodyScored(t)}
          </p>
        </div>
      </>
    );
  }
  return (
    <>
      {heading}
      <div className={`sw-body ${styles.body}`}>
        <ol className={styles.rows}>
          {quiz.rows.map((row, position) => (
            // Names can't be the key: a player who was renamed can share one with a later player.
            <li key={position} data-testid={IDS.boardRow} className={styles.row}>
              <b data-testid={IDS.boardPlace} className={styles.place}>
                {row.place}
              </b>
              <span data-testid={IDS.boardName} dir="auto" className={styles.name}>
                {row.name}
              </span>
              <span className={styles.track}>
                <i style={{ width: `${(row.points / most) * 100}%` }} />
              </span>
              <span data-testid={IDS.boardPoints} className={styles.points}>
                <b>{wholeNumber(t, row.points)}</b>
                {quiz.scoring === 'accuracy' ? (
                  <small>{secondsTaken(t, row.timeMs / 1000)}</small>
                ) : null}
              </span>
            </li>
          ))}
        </ol>
        {quiz.more > 0 ? <p className={styles.more}>{andMore(t, quiz.more)}</p> : null}
      </div>
    </>
  );
}
