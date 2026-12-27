import type { DeckPrintQuiz } from '../../api/types';
import { useT } from '../../i18n/useT';
import { SlideHeading } from '../../slides/blocks/SlideHeading';
import styles from './QuizPrint.module.css';
import { QUIZ_SLIDE_TEST_IDS as IDS } from './testIds';
import { andMore, leaderboardKicker, secondsTaken, wholeNumber } from './texts';

// A printed quiz that was played: its final leaderboard, in place of the still start screen (SW-11 C14). The bars are
// each row's points against the leader's, and accuracy scoring adds the time.
export function QuizPrint({ title, quiz }: { title: string; quiz: DeckPrintQuiz }) {
  const t = useT();
  const most = Math.max(1, ...quiz.rows.map((row) => row.points));
  return (
    <>
      <SlideHeading layout="quiz" kicker={leaderboardKicker(t)} headline={title} />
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
