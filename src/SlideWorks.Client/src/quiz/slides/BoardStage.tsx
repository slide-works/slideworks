import { useT } from '../../i18n/useT';
import { SlideHeading } from '../../slides/blocks/SlideHeading';
import styles from './QuizStages.module.css';
import type { BoardStageProps } from './stage';
import { afterQuestion, leaderboardKicker, ownPlaceOnPhone } from './texts';

const PLACES = [1, 2, 3];

// The leaderboard after a question (light). Without live data its three rows are empty.
// TODO: the big-screen tasks redraw it with the live quiz's board.
export function BoardStage({ slots, after }: BoardStageProps) {
  const t = useT();
  return (
    <>
      <SlideHeading
        layout="quiz"
        kicker={leaderboardKicker(t)}
        headline={afterQuestion(t, after, slots.questions.length)}
      />
      <div className={`sw-body ${styles.body}`}>
        <ol className={styles.rows}>
          {PLACES.map((place) => (
            <li key={place} data-testid="quiz-board-row" className={styles.row}>
              <b className={styles.place}>{place}</b>
              <span>–</span>
              <span className={styles.track} />
            </li>
          ))}
        </ol>
        <p className={styles.note}>{ownPlaceOnPhone(t)}</p>
      </div>
    </>
  );
}
