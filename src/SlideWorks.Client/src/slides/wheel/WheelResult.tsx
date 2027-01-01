import { useRef } from 'react';
import { useT } from '../../i18n/useT';
import { before, onTheWheel, picked, spinning as spinningWords } from '../../wheel/texts';
import { useFitText } from '../useFitText';
import { isStacked, resultSize } from './slices';
import { SLIDE_WHEEL_TEST_IDS as IDS } from './testIds';
import { useMeasure } from './useMeasure';
import styles from './Wheel.module.css';

// The column's width, and the height the picked entry has under its label.
const WIDTH = 720;
const NAME_HEIGHT = 210;
const nameHeight = () => NAME_HEIGHT;

// The picked entry in full.
function Picked({ name }: { name: string }) {
  const ref = useRef<HTMLElement>(null);
  const measure = useMeasure(ref);
  const start = resultSize(name, WIDTH, measure);
  useFitText(ref, { start, floor: 36, maxHeight: nameHeight }, name);
  return (
    <strong
      ref={ref}
      data-testid={IDS.picked}
      className={isStacked(name) ? `${styles.name} ${styles.stacked}` : styles.name}
    >
      {name}
    </strong>
  );
}

// A number as a language writes it, with its grouping.
const NUMBER = /(\p{Nd}+(?:[.,'\u00a0\u202f]\p{Nd}+)*)/u;

// The words with their number set apart. The words are one text to translate, so the number is found in them.
function Counted({ text }: { text: string }) {
  const [head, number, ...rest] = text.split(NUMBER);
  return (
    <>
      {head}
      {number !== undefined ? <b className={styles.count}>{number}</b> : null}
      {rest.join('')}
    </>
  );
}

type WheelResultProps = {
  count: number;
  spinning: boolean;
  // The pick, once the wheel has stopped on it.
  name: string | undefined;
  // The earlier picks, newest first.
  earlier: string[];
};

// Beside the wheel: how many are on it, that it is spinning, or the pick; and under that the ones before.
export function WheelResult({ count, spinning, name, earlier }: WheelResultProps) {
  const t = useT();
  return (
    <>
      <div data-testid={IDS.result} className={styles.result}>
        {name !== undefined ? (
          <div className={styles.landed}>
            <p className={styles.label}>{picked(t)}</p>
            <Picked name={name} />
          </div>
        ) : (
          <p className={styles.label}>
            {spinning ? spinningWords(t) : <Counted text={onTheWheel(t, count)} />}
          </p>
        )}
      </div>
      {earlier.length > 0 ? (
        <div data-testid={IDS.before} className={styles.before}>
          <p>{before(t)}</p>
          <ol>
            {earlier.slice(0, 4).map((one, i) => (
              <li key={i}>{one}</li>
            ))}
          </ol>
        </div>
      ) : null}
    </>
  );
}
