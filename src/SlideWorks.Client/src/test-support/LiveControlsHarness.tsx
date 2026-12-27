import { useState } from 'react';
import { LiveControls, useCaptionsChoice } from '../live/LiveChip';

// The look stays as first read, so only a change made on this page can turn Captions on.
const LOOK_READ = {};

// Component tests only: the live controls taken off the page and drawn again, as when a panel holding them closes, with
// the captions choice kept above them.
export function LiveControlsHarness({ deckTitle }: { deckTitle: string }) {
  const captionsChoice = useCaptionsChoice(false, LOOK_READ);
  const [drawn, setDrawn] = useState(true);
  return (
    <div className="bg-slate-950 text-slate-100">
      <button type="button" data-testid="harness-toggle" onClick={() => setDrawn(!drawn)}>
        Show or hide
      </button>
      {drawn && <LiveControls deckTitle={deckTitle} captionsChoice={captionsChoice} />}
    </div>
  );
}
