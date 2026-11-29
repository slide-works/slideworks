import { CaptionsChip, useCaptionsChipVisible } from '../../live/CaptionsChip';
import { LiveChip } from '../../live/LiveChip';
import { PresenterTopBar } from './PresenterTopBar';

// The presenter window's top bar with the owner's live chip and, only while the room has something to say, the
// subtitles chip. Under the live session's provider, so the chip's slot is gated on the same state the chip reads.
export function PresenterTopBarLive({
  deckTitle,
  joinBar,
  captions,
  ...bar
}: { deckTitle: string; joinBar: boolean; captions: boolean } & Omit<
  React.ComponentProps<typeof PresenterTopBar>,
  'liveChip' | 'captionsChip'
>) {
  const showCaptionsChip = useCaptionsChipVisible();
  return (
    <PresenterTopBar
      {...bar}
      captionsChip={showCaptionsChip ? <CaptionsChip /> : null}
      liveChip={<LiveChip deckTitle={deckTitle} joinBar={joinBar} captions={captions} compact />}
    />
  );
}
