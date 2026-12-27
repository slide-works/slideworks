import { useT } from '../../i18n/useT';
import { SlideHeading } from '../../slides/blocks/SlideHeading';
import styles from './QuizStages.module.css';
import type { WinnersStageProps } from './stage';
import { andTheWinners, podiumHidden, winnersKicker } from './texts';

// The podium's blocks as they stand, left to right.
const BLOCKS = [2, 1, 3];

// The winners (dark). Without live data nobody is named, whatever the step has revealed. A block's number is the row's
// position in the list.
// TODO: the big-screen tasks redraw it with the live quiz's podium.
export function WinnersStage({ revealed, live }: WinnersStageProps) {
  const t = useT();
  return (
    <>
      <SlideHeading layout="quiz" kicker={winnersKicker(t)} headline={andTheWinners(t)} />
      <div data-revealed={revealed} className={`sw-body ${styles.podium}`}>
        {BLOCKS.map((place) => {
          const row = live?.quiz.podium?.rows[place - 1];
          return (
            <div
              key={place}
              role={row ? undefined : 'img'}
              aria-label={row ? undefined : podiumHidden(t, place)}
              data-testid="quiz-podium-block"
              data-place={place}
              className={styles.step}
            >
              {row ? (
                <span data-testid="quiz-podium-name" dir="auto" className={styles.who}>
                  {row.name}
                </span>
              ) : (
                <span className={styles.who}>?</span>
              )}
              <span className={styles.block}>{place}</span>
            </div>
          );
        })}
      </div>
    </>
  );
}
