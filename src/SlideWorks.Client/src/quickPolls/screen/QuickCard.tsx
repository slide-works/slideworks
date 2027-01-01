import type { ReactNode } from 'react';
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

// The big form over the slide: what is asked, the results in `children` and the state. `drawn` is what the results are
// of, so that a new round or poll draws its own.
export function QuickShell({
  screen,
  kind,
  question,
  drawn,
  note,
  spoken = false,
  type,
  children,
}: {
  screen: PollScreen;
  kind: string;
  question: string;
  drawn: string;
  note?: ReactNode;
  // The results are read out: words and answers. Counts are not.
  spoken?: boolean;
  // A word cloud's or short text's event type, on the card.
  type?: string;
  children: ReactNode;
}) {
  const open = screen.phase === 'open';
  const card = useFitCard();
  return (
    <>
      <div className={styles.scrim} />
      <section
        ref={card}
        data-testid={IDS.card}
        data-kind={type}
        className={styles.card}
        aria-label="Quick poll"
      >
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
          key={drawn}
          data-results=""
          data-empty={screen.answered === 0 ? '' : undefined}
          className={styles.results}
          aria-hidden={spoken ? undefined : true}
        >
          {children}
        </div>
        <div className={styles.foot}>
          <p data-testid={IDS.state} data-phase={screen.phase} className={styles.state}>
            {open ? 'Open' : 'Closed · final result'}
          </p>
          <p data-testid={IDS.answered}>
            <b>{written(screen.answered)}</b> {answersWord(screen.answered)}
          </p>
          {note}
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

// A preset's big form.
export function QuickCard({
  screen,
  quick,
}: {
  screen: PollScreen;
  quick: NonNullable<PollScreen['quick']>;
}) {
  const { preset, question } = quick;
  return (
    <QuickShell
      screen={screen}
      kind={preset === 'rating' || preset === 'number' ? KINDS[preset] : 'Pick one'}
      question={question}
      drawn={JSON.stringify([screen.number, preset, question, quick.options])}
      // A number's body says it itself.
      note={
        screen.counts === null && preset !== 'number' && preset !== 'rating' ? (
          <p data-testid={IDS.hiddenNote}>Results show when the poll closes</p>
        ) : null
      }
    >
      {preset === 'rating' ? (
        <QuickRating screen={screen} />
      ) : preset === 'number' ? (
        <QuickNumber screen={screen} />
      ) : (
        <ChoiceBars screen={screen} quick={quick} />
      )}
    </QuickShell>
  );
}
