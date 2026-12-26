import { useContext, useLayoutEffect } from 'react';
import { DeepDiveMark } from '../chrome/DeepDiveMark';
import { DeepDiveKickerContext } from '../chrome/deepDiveKicker';
import styles from './Kicker.module.css';

type KickerProps = {
  // Its test id, such as `bullets-kicker` or `quote-kicker`.
  testId: string;
  // Nothing is drawn when there is no kicker.
  text: string | undefined;
};

// The kicker a content slide opens with, over its headline (SlideHeading) or
// over a quote. Light slides only: the title slide's kicker is its own. On a
// deep dive the pill stands before it, on its line.
export function Kicker({ testId, text }: KickerProps) {
  const claimPill = useContext(DeepDiveKickerContext);
  const pill = claimPill !== null && text !== undefined;
  useLayoutEffect(() => (pill ? claimPill?.() : undefined), [pill, claimPill]);
  if (text === undefined) return null;
  return (
    <p data-testid={testId} className={styles.kicker}>
      {pill ? <DeepDiveMark /> : null}
      {text}
    </p>
  );
}
