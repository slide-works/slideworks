import { useRef } from 'react';
import type { LayoutProps } from '../slots';
import { useFitText, type FitBudget } from '../useFitText';
import { WheelDrawing } from '../wheel/WheelDrawing';
import styles from './WheelLayout.module.css';
import { WHEEL_SLIDE_TEST_IDS as IDS } from './wheelTestIds';

// The headline is set at 60 px and shrinks to keep two lines, never below 48 px, the size the server checks it at
// (HeadingRules).
const HEADLINE_FIT: FitBudget = { start: 60, floor: 48, lines: 2, lineHeight: 1.12 };

// A wheel that picks one entry at random (dark, no chrome): the wheel at the left and the headline beside it.
export function WheelLayout({ slots, step }: LayoutProps<'wheel'>) {
  const ref = useRef<HTMLHeadingElement>(null);
  // A slide made on a template's own `wheel` layout may have a headline that isn't text.
  const headline = typeof slots.headline === 'string' ? slots.headline : '';
  useFitText(ref, HEADLINE_FIT, headline);
  return (
    <div data-testid={IDS.root} className="sw-layout">
      <h2 ref={ref} data-testid={IDS.headline} className={styles.headline}>
        {headline}
      </h2>
      <WheelDrawing slots={slots} step={step} />
    </div>
  );
}
