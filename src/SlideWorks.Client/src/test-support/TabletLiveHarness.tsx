import { useState } from 'react';
import { ContainedCaptionsChip } from '../live/CaptionsChip';
import { LiveControls, LiveStatus, useCaptionsChoice } from '../live/LiveChip';
import { ReadingIn } from '../live/ReadingIn';

// The More panel's own width (PresenterMoreMenu.tsx).
const PANEL_WIDTH = 'min(20rem, calc(100% - 1rem))';

// Component tests only: the tablet forms of the live parts, each in a box like the one the presenter window gives it:
// the status and the subtitles chip in a bar named `topbar`, the controls and Reading in in a box as wide as the More
// panel. It counts the onEnded calls.
export function TabletLiveHarness({
  deckTitle,
  barWidth,
}: {
  deckTitle: string;
  barWidth: number;
}) {
  const captionsChoice = useCaptionsChoice();
  const [ended, setEnded] = useState(0);
  return (
    <div className="bg-slate-950 text-[13px] text-slate-100">
      <div
        data-testid="harness-bar"
        className="@container/topbar flex items-center justify-end gap-2 px-3 whitespace-nowrap"
        style={{ width: barWidth }}
      >
        <ContainedCaptionsChip tablet />
        <LiveStatus deckTitle={deckTitle} tablet compact hideError />
      </div>
      <div data-testid="harness-panel" className="grid gap-3 p-3" style={{ width: PANEL_WIDTH }}>
        <LiveControls
          deckTitle={deckTitle}
          captionsChoice={captionsChoice}
          tablet
          onEnded={() => setEnded((count) => count + 1)}
        />
        <div>
          <ReadingIn tablet />
        </div>
      </div>
      <output data-testid="harness-ended">{ended}</output>
    </div>
  );
}
