import { useRef } from 'react';
import type { PollScreen } from '../../slides/PollContext';
import { QuickBars } from './QuickBars';
import { QuickNumber } from './QuickNumber';
import styles from './QuickOverlay.module.css';
import { QuickRating } from './QuickRating';
import { QUICK_SCREEN_TEST_IDS as IDS } from './testIds';
import { useFitCard } from './useFitCard';
import { answersWord, percentOf, written } from './words';

// Past this many characters a label takes the wider column and the smaller text.
const LONG_LABEL = 28;

const KINDS = { rating: 'Rate it', number: 'Your number' } as const;

function ChoiceBars({
  screen,
  quick,
}: {
  screen: PollScreen;
  quick: NonNullable<PollScreen['quick']>;
}) {
  const { counts, answered } = screen;
  const { preset, typed, options } = quick;
  const long = options.some((option) => option.length > LONG_LABEL);
  return (
    <QuickBars
      size={preset === 'abcd' && !typed ? 'letters' : long ? 'long' : 'words'}
      rows={options.map((label, position) => ({
        label,
        percent: counts === null ? null : percentOf(counts[position] ?? 0, answered),
      }))}
    />
  );
}

// The big form, over the slide: what is asked, the results and the state.
export function QuickCard({
  screen,
  quick,
}: {
  screen: PollScreen;
  quick: NonNullable<PollScreen['quick']>;
}) {
  const { preset, question } = quick;
  const open = screen.phase === 'open';
  const kind = preset === 'rating' || preset === 'number' ? KINDS[preset] : 'Pick one';
  const card = useRef<HTMLElement>(null);
  useFitCard(card);
  return (
    <>
      <div className={styles.scrim} />
      <section ref={card} data-testid={IDS.card} className={styles.card} aria-label="Quick poll">
        <p data-testid={IDS.kind} className={styles.kind}>
          Quick poll · {kind}
        </p>
        {question === '' ? null : (
          <h2 dir="auto" data-testid={IDS.question} className={styles.question}>
            {question}
          </h2>
        )}
        {/* A screen reader gets the question and the state, not every count. */}
        {/* Keyed, so that a new round or poll draws its own bars and the old ones don't drain into it. */}
        <div
          key={JSON.stringify([screen.number, preset, question, quick.options])}
          data-results=""
          data-empty={screen.answered === 0 ? '' : undefined}
          className={styles.results}
          aria-hidden="true"
        >
          {preset === 'rating' ? (
            <QuickRating screen={screen} />
          ) : preset === 'number' ? (
            <QuickNumber screen={screen} />
          ) : (
            <ChoiceBars screen={screen} quick={quick} />
          )}
        </div>
        <div className={styles.foot}>
          <p data-testid={IDS.state} data-phase={screen.phase} className={styles.state}>
            {open ? 'Open' : 'Closed · final result'}
          </p>
          <p data-testid={IDS.answered}>
            <b>{written(screen.answered)}</b> {answersWord(screen.answered)}
          </p>
          {/* A number's body says it itself. */}
          {screen.counts === null && preset !== 'number' && preset !== 'rating' ? (
            <p data-testid={IDS.hiddenNote}>Results show when the poll closes</p>
          ) : null}
          {open ? (
            <p data-testid={IDS.prompt} className={styles.prompt}>
              Answer on your phone
            </p>
          ) : null}
        </div>
      </section>
    </>
  );
}
