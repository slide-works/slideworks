import { Children, useLayoutEffect, useRef, type ReactNode } from 'react';
import styles from './ResultRows.module.css';
import {
  QUESTION_SLIDE_TEST_IDS,
  questionBarTestId,
  questionPlaceTestId,
  questionRowTestId,
  questionTrackTestId,
  questionValueTestId,
} from './testIds';

const MOVE: KeyframeAnimationOptions = { duration: 600, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' };

// The rows of a question slide, dense from six. A row whose place among them changes moves there from where it was,
// except with reduced motion, so give each row its written position as its React key.
export function ResultRows({ children }: { children: ReactNode }) {
  const list = useRef<HTMLOListElement>(null);
  const places = useRef(new WeakMap<Element, { index: number; top: number }>());

  // After every render, since new results reorder the rows. offsetTop is in layout px, so the slide's scale is not in it.
  useLayoutEffect(() => {
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    Array.from(list.current?.children ?? []).forEach((row, index) => {
      const top = (row as HTMLElement).offsetTop;
      const before = places.current.get(row);
      places.current.set(row, { index, top });
      if (still || before === undefined || before.index === index) return;
      row.animate(
        [{ transform: `translateY(${before.top - top}px)` }, { transform: 'translateY(0)' }],
        MOVE,
      );
    });
  });

  return (
    <ol
      ref={list}
      data-testid={QUESTION_SLIDE_TEST_IDS.rows}
      data-density={Children.count(children) >= 6 ? 'dense' : 'roomy'}
      className={styles.rows}
    >
      {children}
    </ol>
  );
}

export type ResultRowProps = {
  // The text's 0-based written position.
  position: number;
  // The row's place in a ranked list, drawn before the text; null keeps the column empty. Left out, there is no column.
  place?: number | null;
  label: string;
  // What fills the track: a bar this share of it wide, from 0 to 1.
  share?: number;
  // What fills the track instead of a bar, on no background of its own.
  children?: ReactNode;
  // Already written in the reader's language (slides/texts.ts), or null for none.
  value: string | null;
  // The results are hidden from the room: the track is hatched, and nothing of `share` or `children` is drawn.
  hatched?: boolean;
};

// One row: its text, its track and its number.
export function ResultRow(props: ResultRowProps) {
  const { position, place, label, share, children, value, hatched = false } = props;
  const bare = !hatched && children !== undefined;
  return (
    <li
      data-testid={questionRowTestId(position)}
      data-ranked={place === undefined ? undefined : ''}
      className={styles.row}
    >
      {place === undefined ? null : (
        <span data-testid={questionPlaceTestId(position)} className={styles.place}>
          {place}
        </span>
      )}
      <span dir="auto" className={styles.label}>
        {label}
      </span>
      <span
        data-testid={questionTrackTestId(position)}
        data-hatched={hatched ? '' : undefined}
        className={[styles.track, hatched ? styles.hatched : '', bare ? styles.bare : ''].join(' ')}
        aria-hidden="true"
      >
        {hatched ? null : children}
        {hatched || share === undefined ? null : (
          <i
            data-testid={questionBarTestId(position)}
            className={styles.bar}
            style={{ width: `${Math.min(share, 1) * 100}%` }}
          />
        )}
      </span>
      <span data-testid={questionValueTestId(position)} className={styles.value}>
        {hatched ? null : value}
      </span>
    </li>
  );
}

// Every text in written order with an empty track and no number: hatched while the results are hidden. `ranked` keeps
// the empty place column of a ranked list.
export function EmptyRows({
  texts,
  hidden,
  ranked = false,
}: {
  texts: string[];
  hidden: boolean;
  ranked?: boolean;
}) {
  return (
    <ResultRows>
      {texts.map((text, position) => (
        <ResultRow
          key={position}
          position={position}
          place={ranked ? null : undefined}
          label={text}
          value={null}
          hatched={hidden}
        />
      ))}
    </ResultRows>
  );
}
