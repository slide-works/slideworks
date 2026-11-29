import type { ReactNode } from 'react';
import type { CaptionFeed } from '../../captions/captionFeed';
import { CAPTIONS_TEST_IDS as IDS } from '../../captions/testIds';
import { CaptionStatus } from './CaptionStatus';

// Two caption lines over the bottom of the full-screen slide (D17), for a phone turned sideways. They sit above the tap
// layer (fixed inset-0 z-10) and let every tap through. Nothing while the guest hid the subtitles or the speaker has
// them off.
export function LandscapeCaptions({
  feed,
  hidden,
}: {
  feed: CaptionFeed;
  hidden: boolean;
}): ReactNode {
  const { state, lines } = feed;
  if (hidden || !state || state.state === 'off') return null;
  const running = state.state === 'live';
  if (running && lines.length === 0) return null;
  return (
    <div
      data-testid={IDS.guestStrip}
      className="pointer-events-none fixed inset-x-0 bottom-3 z-[15] flex flex-col items-center gap-1 px-6 text-center text-sm leading-snug text-(--sw-night-ink)"
    >
      {running ? (
        lines.map((line) => (
          <p
            key={line.seq}
            data-testid={IDS.guestLine}
            lang={line.lang}
            className="max-w-[90%] rounded-md bg-black/70 px-3 py-1"
          >
            {line.text}
          </p>
        ))
      ) : (
        <div className="rounded-md bg-black/70 px-3 py-1">
          <CaptionStatus state={state} />
        </div>
      )}
    </div>
  );
}
