import { useContext, useLayoutEffect, useRef } from 'react';
import { DeepDiveMark } from '../chrome/DeepDiveMark';
import { DeepDiveKickerContext } from '../chrome/deepDiveKicker';
import { useFitText, type FitBudget } from '../useFitText';
import styles from './Kicker.module.css';

type KickerProps = {
  // Its test id, such as `bullets-kicker` or `quote-kicker`.
  testId: string;
  // Nothing is drawn when there is no kicker.
  text: string | undefined;
};

// Set at 32 px and shrunk to keep one row, never below 20 px: the size the
// server's one-row check (HeadingRules) measures at. One row is at most 32 px
// tall, with or without the deep-dive pill.
const KICKER_FIT: FitBudget = {
  start: 32,
  floor: 20,
  maxHeight: () => 32,
};

// The kicker a content slide opens with, over its headline (SlideHeading) or
// over a quote. Light slides only: the title slide's kicker is its own. On a
// deep dive the pill stands before it, on its line.
export function Kicker({ testId, text }: KickerProps) {
  const claimPill = useContext(DeepDiveKickerContext);
  const pill = claimPill !== null && text !== undefined;
  useLayoutEffect(() => (pill ? claimPill?.() : undefined), [pill, claimPill]);
  const ref = useRef<HTMLParagraphElement>(null);
  useFitText(ref, KICKER_FIT, `${pill ? 'pill:' : ''}${text ?? ''}`);
  if (text === undefined) return null;
  return (
    <p ref={ref} data-testid={testId} className={styles.kicker}>
      {pill ? <DeepDiveMark /> : null}
      {text}
    </p>
  );
}
