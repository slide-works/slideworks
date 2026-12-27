import type { TFunction } from '@slideworks/core/i18n';
import { useT } from '../../i18n/useT';
import { SlideHeading } from '../../slides/blocks/SlideHeading';
import type { QuizScoring } from '../types';
import { PlayedCount } from './QuizCounts';
import type { RoomPodium, RoomRow } from './roomQuiz';
import type { WinnersStageProps } from './stage';
import { QUIZ_SLIDE_TEST_IDS as IDS } from './testIds';
import {
  andMore,
  andTheWinners,
  nobodyScored,
  oneWinner,
  podiumEmpty,
  podiumHidden,
  podiumPoints,
  podiumTimed,
  pointsTotal,
  rightInTime,
  shareFirstPlace,
  twoWinners,
  winnersKicker,
} from './texts';
import styles from './WinnersStage.module.css';

// The podium's blocks as they stand, left to right.
const BLOCKS = [2, 1, 3];

// The winners (dark): a podium, one place for each press. A block's number is its row's position in the list until all
// three places show, and then the row's place, which people who are level share. A place that isn't revealed is `?`,
// and a block nobody stands on is `–`. Without live data nobody is named, whatever the step has revealed. When nobody
// scored there is no podium.
export function WinnersStage({ slots, revealed, live }: WinnersStageProps) {
  const t = useT();
  const podium = live?.quiz.podium ?? null;
  const nobody = live !== null && podium === null;
  const kicker = winnersKicker(t);
  return (
    <>
      <SlideHeading
        layout="quiz"
        kicker={kicker}
        headline={nobody ? slots.title : heading(t, podium)}
      />
      {nobody ? (
        <div className={`sw-body ${styles.body}`}>
          <p data-testid={IDS.nobodyScored} className={styles.nobody}>
            {nobodyScored(t)}
          </p>
        </div>
      ) : (
        <div data-revealed={revealed} className={`sw-body ${styles.podium}`}>
          {BLOCKS.map((block) => (
            <Block
              key={block}
              block={block}
              row={podium?.rows[block - 1] ?? null}
              empty={podium !== null && block > podium.rows.length}
              more={block === 3 ? (podium?.tiedMore ?? 0) : 0}
              scoring={live?.quiz.scoring ?? 'speed'}
            />
          ))}
        </div>
      )}
      {live === null ? null : (
        <div className={styles.foot}>
          <span data-testid={IDS.people} className={styles.people}>
            <PlayedCount count={live.quiz.playing} />
          </span>
        </div>
      )}
    </>
  );
}

// A name in a sentence keeps its own direction, so its punctuation stays at its own end.
const isolated = (name: string) => `\u2068${name}\u2069`;

// Who won, once all three places show: until then `sharedFirst` is 0.
function heading(t: TFunction, podium: RoomPodium | null): string {
  const [first, second] = podium?.rows ?? [];
  const shared = podium?.sharedFirst ?? 0;
  if (shared >= 3) return shareFirstPlace(t, shared);
  if (shared === 2 && first && second)
    return twoWinners(t, isolated(first.name), isolated(second.name));
  if (shared === 1 && first) return oneWinner(t, isolated(first.name));
  return andTheWinners(t);
}

// The name and what is under it mount with the row, so only a place that is newly there rises.
function Block({
  block,
  row,
  empty,
  more,
  scoring,
}: {
  block: number;
  row: RoomRow | null;
  empty: boolean;
  more: number;
  scoring: QuizScoring;
}) {
  const t = useT();
  const number = row?.place ?? block;
  const seconds = (row?.timeMs ?? 0) / 1000;
  const place =
    row === null
      ? empty
        ? podiumEmpty(t, block)
        : podiumHidden(t, block)
      : scoring === 'accuracy'
        ? podiumTimed(t, number, row.name, row.right, seconds)
        : podiumPoints(t, number, row.name, row.points);
  // The label stands for the whole block, so it says what is under the name too.
  const label = more > 0 ? `${place}, ${andMore(t, more)}` : place;
  return (
    <div
      role="img"
      aria-label={label}
      data-testid={IDS.podiumBlock}
      data-place={block}
      data-first={number === 1 ? '' : undefined}
      className={styles.step}
    >
      {row === null ? (
        <span key="hidden" className={`${styles.who} ${styles.unnamed}`}>
          {empty ? '–' : '?'}
        </span>
      ) : (
        <div key="named" className={styles.named}>
          <span data-testid={IDS.podiumName} dir="auto" className={styles.who}>
            {row.name}
          </span>
          <span data-testid={IDS.podiumPoints} className={styles.points}>
            {scoring === 'accuracy'
              ? rightInTime(t, row.right, seconds)
              : pointsTotal(t, row.points)}
          </span>
          {more > 0 ? (
            <span data-testid={IDS.podiumMore} className={styles.points}>
              {andMore(t, more)}
            </span>
          ) : null}
        </div>
      )}
      <span className={styles.block}>{number}</span>
    </div>
  );
}
