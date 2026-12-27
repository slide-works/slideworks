import { useState } from 'react';
import { StripFoldButton, StripRow, useStripFold } from '../remote/speaker/StripFold';

// Component tests only: two strips that fold, in the remote's row. "Fail" and "Clear" raise and clear an error on the
// first one, as a strip does with forceOpen.
export function StripFoldHarness() {
  const [failed, setFailed] = useState(false);
  return (
    <div className="bg-slate-950 text-slate-100">
      <StripRow disabled={false}>
        <Strip id="poll" summary="Poll open · 12 answers" forceOpen={failed} />
        <Strip id="qa" summary="Questions · 3 open · 1 to review" forceOpen={false} />
      </StripRow>
      <button type="button" data-testid="harness-fail" onClick={() => setFailed(true)}>
        Fail
      </button>
      <button type="button" data-testid="harness-clear" onClick={() => setFailed(false)}>
        Clear
      </button>
    </div>
  );
}

function Strip({ id, summary, forceOpen }: { id: string; summary: string; forceOpen: boolean }) {
  const { open, toggle, rootClass } = useStripFold({ forceOpen });
  return (
    <section
      data-testid={`${id}-strip`}
      className={`${rootClass} rounded-xl border border-gray-800`}
    >
      <StripFoldButton testId={`${id}-strip-fold`} label={summary} open={open} onToggle={toggle}>
        {summary}
      </StripFoldButton>
      {open && <p data-testid={`${id}-strip-body`}>Close, Reveal and the rest</p>}
    </section>
  );
}
