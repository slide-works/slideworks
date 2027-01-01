import { WHEEL_SLIDE_TEST_IDS as IDS } from '../layouts/wheelTestIds';
import type { WheelSlots } from '../slots/wheel';
import styles from './WheelDrawing.module.css';

export type WheelDrawingProps = {
  slots: WheelSlots;
  // 0 before the spin, 1 after it.
  step: number;
};

// TODO: draw the wheel, its pointer and the result. Until then the entries are listed where the wheel will stand.
export function WheelDrawing({ slots }: WheelDrawingProps) {
  return (
    <ul data-testid={IDS.drawing} className={styles.entries}>
      {/* A slide made on a template's own `wheel` layout may have no entries of ours. */}
      {Array.isArray(slots.entries)
        ? slots.entries.map((entry, i) => <li key={i}>{entry}</li>)
        : null}
    </ul>
  );
}
