import type { Ref } from 'react';
import { RESULTS_TEST_IDS as IDS } from '../testIds';

// Which bar is which talk. `talk` and `other` are the talks' startedOn. It can be given the focus.
export function CompareLegend({
  ref,
  talk,
  other,
}: {
  ref: Ref<HTMLDivElement>;
  talk: string;
  other: string;
}) {
  return (
    <div
      ref={ref}
      tabIndex={-1}
      role="group"
      aria-label="Which bar is which talk"
      data-testid={IDS.compareLegend}
      className="flex flex-wrap items-center gap-x-5 gap-y-1 text-meta text-ink-muted"
    >
      <span className="flex items-center gap-1.5">
        <span aria-hidden="true" className="h-2.5 w-3.5 shrink-0 rounded-sm bg-accent" />
        {talk}
      </span>
      <span className="flex items-center gap-1.5">
        <span aria-hidden="true" className="h-2.5 w-3.5 shrink-0 rounded-sm bg-accent-pale" />
        {other}
      </span>
      <span>The last round of each talk</span>
    </div>
  );
}
