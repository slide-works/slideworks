import { useMemo, useRef, type CSSProperties } from 'react';
import type { CloudWord, WallAnswer } from '../../openResponses/types';
import type { RoomEvent } from '../../openResponses/useOpenResponse';
import wall from '../../slides/layouts/OpenTextLayout.module.css';
import { useNewestThatFit } from '../../slides/layouts/useNewestThatFit';
import { useBoxSize, usePackedWords, wordStyle } from '../../slides/layouts/usePackedWords';
import type { PollScreen } from '../../slides/PollContext';
import { QuickShell } from './QuickCard';
import styles from './QuickOverlay.module.css';
import { QUICK_SCREEN_TEST_IDS as IDS } from './testIds';
import { answersWord, written } from './words';

export type QuickOpenResultsProps = {
  // phase, number (the round) and answered (how many guests are in the round).
  screen: PollScreen;
  // preset ('cloud' or 'text'), small and question ('' when none was typed).
  quick: NonNullable<PollScreen['quick']>;
  // The words or answers, hidden ones left out.
  results: RoomEvent;
};

// A quick word cloud or short text over the slide (SW-619 C6, C11): the slides' own cloud and wall on the quick poll's
// card, or the corner card with how many answered.
export function QuickOpenResults({ screen, quick, results }: QuickOpenResultsProps) {
  const open = screen.phase === 'open';
  if (quick.small)
    return (
      <section
        data-testid={IDS.small}
        data-kind={results.type}
        className={styles.small}
        aria-label="Quick poll"
      >
        <p data-testid={IDS.kind} className={styles.smallKind}>
          Quick poll · {open ? 'Open' : 'Closed'}
        </p>
        {quick.question === '' ? null : <p className="sr-only">{quick.question}</p>}
        <p data-testid={IDS.answered} className={styles.lead}>
          {written(screen.answered)} {answersWord(screen.answered)}
        </p>
      </section>
    );
  return (
    <QuickShell
      type={results.type}
      screen={screen}
      kind={results.type === 'wordCloud' ? 'One word or a few' : 'In your own words'}
      question={quick.question}
      drawn={JSON.stringify([screen.number, quick.preset, quick.question])}
      spoken
    >
      {results.type === 'wordCloud' ? (
        <Cloud words={results.words} open={open} />
      ) : (
        <Wall answers={results.answers} open={open} />
      )}
    </QuickShell>
  );
}

const CLOUD_BOX: CSSProperties = { fontFamily: 'var(--sw-font-head)' };

function Cloud({ words: sent, open }: { words: CloudWord[]; open: boolean }) {
  // The same words drawn again are not packed again: the presenter window draws this on every tick.
  const key = JSON.stringify(sent);
  const words = useMemo(() => JSON.parse(key) as CloudWord[], [key]);
  const box = useRef<HTMLDivElement>(null);
  const size = useBoxSize(box);
  const { packed, settled } = usePackedWords(box, size, words, true);
  return (
    <div
      ref={box}
      data-testid={IDS.words}
      data-packed={settled ? 'true' : undefined}
      className={styles.cloud}
      style={CLOUD_BOX}
    >
      {words.length === 0 ? (
        <p className={styles.waiting}>{open ? 'Words show here.' : 'No words to show.'}</p>
      ) : null}
      {words.length > 0 && size !== null && (
        <svg
          role="list"
          aria-label="Words"
          width={size.width}
          height={size.height}
          viewBox={`${-size.width / 2} ${-size.height / 2} ${size.width} ${size.height}`}
        >
          {packed.map((word) => (
            <text
              key={word.text}
              role="listitem"
              data-testid={IDS.word}
              textAnchor="middle"
              transform={`translate(${word.x} ${word.y}) rotate(${word.rotate})`}
              style={wordStyle(word)}
            >
              {word.text}
            </text>
          ))}
        </svg>
      )}
    </div>
  );
}

function Wall({ answers, open }: { answers: WallAnswer[]; open: boolean }) {
  const inOrder = [...answers].sort((left, right) => left.number - right.number);
  const body = useRef<HTMLDivElement>(null);
  const older = useNewestThatFit(body, JSON.stringify(answers));
  return (
    <>
      <div ref={body} data-testid={IDS.answers} className={styles.wallBody}>
        {answers.length === 0 ? (
          <p className={styles.waiting}>{open ? 'Answers show here.' : 'No answers to show.'}</p>
        ) : (
          <ol className={`${wall.wall} ${styles.wall}`} aria-label="Answers">
            {inOrder.map((answer) => (
              <li key={answer.number} data-testid={IDS.answer} className={wall.answer}>
                <span className={wall.number}>{answer.number}</span>
                <p className={wall.text} dir="auto">
                  {answer.text}
                </p>
              </li>
            ))}
          </ol>
        )}
      </div>
      {older > 0 ? (
        <p data-testid={IDS.latest} className={styles.latest}>
          Showing the latest {written(answers.length - older)} of {written(answers.length)}
        </p>
      ) : null}
    </>
  );
}
