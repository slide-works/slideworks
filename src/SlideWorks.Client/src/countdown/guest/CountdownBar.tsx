import { GUEST_COUNTDOWN_TEST_IDS as IDS } from './testIds';
import type { CountdownPhase } from '../types';

const FILL: Partial<Record<CountdownPhase, string>> = {
  paused: 'bg-(--sw-muted)',
  last: 'bg-(--sw-warn)',
};

// The bar that empties. share is the part of the time still left, 0 to 1.
export function CountdownBar({
  phase,
  share,
  className,
}: {
  phase: CountdownPhase;
  share: number;
  className: string;
}) {
  return (
    <div
      aria-hidden
      data-testid={IDS.bar}
      className={`overflow-hidden bg-(--sw-grid) forced-colors:border forced-colors:border-[CanvasText] ${className}`}
    >
      <div
        className={`h-full forced-colors:bg-[CanvasText] ${FILL[phase] ?? 'bg-(--sw-accent)'}`}
        style={{ width: `${share * 100}%` }}
      />
    </div>
  );
}
