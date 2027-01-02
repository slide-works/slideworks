import { useEffect, useState } from 'react';
import { RESULTS_TEST_IDS as IDS } from './testIds';

// Says that the talk is still running. A screen reader hears it once: a refresh changes nothing in it.
export function LiveNote({ live }: { live: boolean }) {
  // A status that arrives with its words already in it is often not read, so the words follow it.
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const frame = requestAnimationFrame(() => setReady(true));
    return () => cancelAnimationFrame(frame);
  }, []);
  const shown = live && ready;

  return (
    // Out of the page's flow while it has nothing to say, so it leaves no gap.
    <div role="status" className={shown ? undefined : 'sr-only'}>
      {shown && (
        <div data-testid={IDS.liveNote} className="panel grid gap-1 px-4 py-3">
          <p className="text-meta font-semibold text-ink">This talk is still running</p>
          <p className="text-meta text-ink-muted">
            These are the answers so far. They update by themselves.
          </p>
        </div>
      )}
    </div>
  );
}
