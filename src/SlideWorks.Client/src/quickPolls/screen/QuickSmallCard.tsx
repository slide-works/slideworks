import type { PollScreen } from '../../slides/PollContext';
import styles from './QuickOverlay.module.css';
import { leadOf } from './leadOf';
import { QUICK_SCREEN_TEST_IDS as IDS } from './testIds';
import { answersWord, written } from './words';

// The corner card: the state, what leads and how many answered. It stands above the join bar and right of the
// subtitles.
export function QuickSmallCard({
  screen,
  quick,
}: {
  screen: PollScreen;
  quick: NonNullable<PollScreen['quick']>;
}) {
  const { name, share } = leadOf(screen, quick);
  return (
    <section data-testid={IDS.small} className={styles.small} aria-label="Quick poll">
      <p data-testid={IDS.kind} className={styles.smallKind}>
        Quick poll · {screen.phase === 'open' ? 'Open' : 'Closed'}
      </p>
      {quick.question === '' ? null : <p className="sr-only">{quick.question}</p>}
      <p data-testid={IDS.lead} className={styles.lead} aria-hidden="true">
        <span dir="auto" className={styles.leadName}>
          {name}
        </span>{' '}
        {share === undefined ? null : <span>{share}</span>}
      </p>
      <p data-testid={IDS.answered} className={styles.smallAnswered}>
        {written(screen.answered)} {answersWord(screen.answered)}
      </p>
    </section>
  );
}
