import { useT } from '../../i18n/useT';
import type { RoomEvent } from '../../openResponses/useOpenResponse';
import { AnswersCount } from '../../questions/slides/AnswersCount';
import { useJoin } from '../JoinContext';
import { phaseLabel } from './phaseLabel';
import styles from './PollLayout.module.css';

// What the word-cloud and open-text slides share with the poll and Q&A slides: the join pill while the deck is live, and
// the round's state and count under the body. The root of the layout takes styles.poll, which the pill is placed in.
export function OpenResponseJoin() {
  const joined = useJoin();
  return joined?.live ? (
    <p data-testid="open-response-join" className={styles.join}>
      {joined.join.hostLabel} · <b>{joined.join.codeLabel}</b>
    </p>
  ) : null;
}

export function OpenResponseFoot({
  screen,
  note = null,
}: {
  screen: RoomEvent | null;
  // Said at the right end, such as that the slide doesn't show everything.
  note?: string | null;
}) {
  const t = useT();
  if (screen === null) return null;
  return (
    <div className={styles.foot}>
      <span data-testid="open-response-state" data-phase={screen.phase} className={styles.state}>
        {phaseLabel(screen.phase, t)}
      </span>
      {screen.phase === 'draft' ? null : (
        <span data-testid="open-response-count" className={styles.answered}>
          <AnswersCount count={screen.guests} />
        </span>
      )}
      {note === null ? null : (
        <span data-testid="open-response-note" className={styles.notes}>
          {note}
        </span>
      )}
    </div>
  );
}
