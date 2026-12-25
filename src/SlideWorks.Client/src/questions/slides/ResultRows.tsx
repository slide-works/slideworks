import {
  Children,
  isValidElement,
  useCallback,
  useLayoutEffect,
  useRef,
  type ReactNode,
  type RefObject,
} from 'react';
import { usePollScreen } from '../../slides/PollContext';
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

// The sizes are in ResultRows.module.css, one set per step. Fewer than six rows start at the design's sizes, six or
// more at the dense ones. The last step is the smallest text (20 px) in a wider label column.
const DENSE_FROM = 6;
const DENSE_STEP = 3;
const LAST_STEP = 6;

// The height the frame's footer takes from the body once there is live data.
const FOOTER = 70;

// Each row's index among the rows and its place in layout px, for its next move.
export type Places = WeakMap<Element, { index: number; top: number }>;

function recordPlaces(list: HTMLOListElement | null, places: Places) {
  Array.from(list?.children ?? []).forEach((row, index) => {
    places.set(row, { index, top: (row as HTMLElement).offsetTop });
  });
}

// Steps the sizes down until the block is no taller than its parent, the slide's body, less `reserve`. It measures in layout px, so
// the slide's scale (the player, a thumbnail) changes nothing. The same texts in the same room are not fitted again,
// so a tally that reorders the rows or changes their numbers leaves the sizes alone. `resized` is told after a fit
// that no render asked for.
function useFitRows(reserve: number, resized: () => void) {
  const box = useRef<HTMLDivElement>(null);
  const fitted = useRef('');

  const fit = useCallback(() => {
    const block = box.current;
    const body = block?.parentElement?.clientHeight ?? 0;
    // Not laid out yet: the observer asks again once the body has a size.
    if (block === null || body === 0) return;
    const room = body - reserve;
    const rows = Array.from(block.querySelectorAll('li'));
    const texts = rows.map((row) => row.querySelector('[dir="auto"]')?.textContent ?? '').sort();
    const drawn = block.querySelectorAll('[data-custom]').length;
    const below = block.querySelector('[data-below]')?.textContent ?? null;
    const key = JSON.stringify([room, texts, drawn, below]);
    if (key === fitted.current) return;
    fitted.current = key;
    let step = rows.length >= DENSE_FROM ? DENSE_STEP : 0;
    block.dataset.step = String(step);
    while (step < LAST_STEP && block.offsetHeight > room) block.dataset.step = String(++step);
  }, [reserve]);

  // Before the first paint and after every render.
  useLayoutEffect(() => fit());

  // Two things change the sizes without a render: the body's height, as when the question above shrinks to its two
  // lines, and a font that arrives, such as a template's own, which changes how wide the same texts are.
  useLayoutEffect(() => {
    const room = box.current?.parentElement;
    if (!room) return;
    const resize = () => {
      fit();
      resized();
    };
    const fontsArrived = () => {
      fitted.current = '';
      resize();
    };
    const observer = new ResizeObserver(resize);
    observer.observe(room);
    document.fonts.addEventListener('loadingdone', fontsArrived);
    return () => {
      observer.disconnect();
      document.fonts.removeEventListener('loadingdone', fontsArrived);
    };
  }, [fit, resized]);

  return box;
}

// Moves a row from where it is seen to its new place when its place among the rows changes.
export function useMovingRows(list: RefObject<HTMLOListElement | null>, places: RefObject<Places>) {
  // After every render, since new results reorder the rows. offsetTop is in layout px, so the slide's scale is not in it.
  useLayoutEffect(() => {
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    Array.from(list.current?.children ?? []).forEach((row, index) => {
      const top = (row as HTMLElement).offsetTop;
      const before = places.current.get(row);
      places.current.set(row, { index, top });
      if (before === undefined || before.index === index) return;
      // A row still moving is drawn away from its place: the next move starts from there.
      const offset = new DOMMatrixReadOnly(getComputedStyle(row).transform).m42;
      row.getAnimations().forEach((animation) => animation.cancel());
      if (still) return;
      row.animate(
        [
          { transform: `translateY(${before.top + offset - top}px)` },
          { transform: 'translateY(0)' },
        ],
        MOVE,
      );
    });
  });
}

export type ResultRowsProps = {
  // One ResultRow per text, each keyed by its written position: emptyRows() until there are results, then the body's
  // own. Both in this one component, so that a row stays the same element and moves to its place.
  children: ReactNode;
  // Every row is as tall as a drawing in its track (var(--question-curve)), with or without the drawing.
  curve?: boolean;
  // What the body draws under the rows, in the track's column. Its height counts when the rows are fitted.
  below?: ReactNode;
};

// The rows of a question slide, sized to fit the slide's body: render it as the body's only element. A row whose place
// among them changes moves there, except with reduced motion.
export function ResultRows({ children, curve = false, below }: ResultRowsProps) {
  const list = useRef<HTMLOListElement>(null);
  const places = useRef<Places>(new WeakMap());
  const record = useCallback(() => recordPlaces(list.current, places.current), []);
  // With no live data there is no footer yet. Its height is kept back all the same, so that the sizes are the live
  // slide's and don't change when the data arrives.
  const box = useFitRows(usePollScreen() === null ? FOOTER : 0, record);
  useMovingRows(list, places);
  // Rows with a place have a column more, and the block's columns are theirs.
  const ranked = Children.toArray(children).some(
    (row) => isValidElement<ResultRowProps>(row) && row.props.place !== undefined,
  );
  return (
    <div
      ref={box}
      data-testid={QUESTION_SLIDE_TEST_IDS.block}
      data-ranked={ranked ? '' : undefined}
      className={styles.fit}
    >
      <ol
        ref={list}
        data-testid={QUESTION_SLIDE_TEST_IDS.rows}
        data-curve={curve ? '' : undefined}
        className={styles.rows}
      >
        {children}
      </ol>
      {below === undefined ? null : (
        <div data-below="" className={styles.below}>
          <div>{below}</div>
        </div>
      )}
    </div>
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
  // What fills the track instead of a bar, on no background, as tall as it is (var(--question-curve)).
  children?: ReactNode;
  // Already written in the reader's language (slides/texts.ts), or null for none.
  value: string | null;
  // Said to a screen reader and not drawn, such as the counts behind a curve. It is then said instead of the value, so it
  // names the value too.
  spoken?: string;
  // The results are hidden from the room: the track is hatched, and no place, bar, drawing or number is drawn.
  hatched?: boolean;
};

// One row: its text, its track and its number.
export function ResultRow(props: ResultRowProps) {
  const { position, place, label, share, children, value, spoken, hatched = false } = props;
  const custom = !hatched && children !== undefined;
  return (
    <li
      data-testid={questionRowTestId(position)}
      data-ranked={place === undefined ? undefined : ''}
      className={styles.row}
    >
      {place === undefined ? null : (
        <span data-testid={questionPlaceTestId(position)} className={styles.place}>
          {hatched ? null : place}
        </span>
      )}
      <span dir="auto" className={styles.label}>
        {label}
      </span>
      <span
        data-testid={questionTrackTestId(position)}
        data-hatched={hatched ? '' : undefined}
        data-custom={custom ? '' : undefined}
        className={[styles.track, hatched ? styles.hatched : '', custom ? styles.custom : ''].join(
          ' ',
        )}
        aria-hidden="true"
      >
        {custom ? children : null}
        {hatched || share === undefined ? null : (
          <i
            data-testid={questionBarTestId(position)}
            className={styles.bar}
            style={{ width: `${Math.min(share, 1) * 100}%` }}
          />
        )}
      </span>
      <span
        data-testid={questionValueTestId(position)}
        className={styles.value}
        aria-hidden={spoken === undefined ? undefined : true}
      >
        {hatched ? null : value}
      </span>
      {hatched || spoken === undefined ? null : <span className="sr-only">{spoken}</span>}
    </li>
  );
}
