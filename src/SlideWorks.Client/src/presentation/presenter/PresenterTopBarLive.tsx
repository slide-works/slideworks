import { ContainedCaptionsChip, useCaptionsChipVisible } from '../../live/CaptionsChip';
import {
  LiveChip,
  LiveControls,
  LiveError,
  LiveStatus,
  useCaptionsChoice,
} from '../../live/LiveChip';
import { useLiveSessionContext } from '../../live/LiveSessionProvider';
import { ReadingIn } from '../../live/ReadingIn';
import { PresenterTopBar } from './PresenterTopBar';

// The presenter window's top bar with the owner's live chip, the Reading in counter (SW-886 K11, it draws nothing while
// translations are off) and, only while the room has something to say, the
// subtitles chip. Under the live session's provider, so the chip's slot is gated on the same state the chip reads.
export function PresenterTopBarLive({
  deckTitle,
  joinBar,
  captions,
  lookRead,
  ...bar
}: {
  deckTitle: string;
  joinBar: boolean;
  captions: boolean;
  // The look as last read (a new object on every read of the deck), so the toggle follows each refresh.
  lookRead: object;
} & Omit<
  React.ComponentProps<typeof PresenterTopBar>,
  'liveChip' | 'captionsChip' | 'readingIn' | 'liveControls' | 'liveError'
>) {
  const showCaptionsChip = useCaptionsChipVisible();
  // Kept here, above the More panel, so a change just made is still shown when the panel is opened again.
  const captionsChoice = useCaptionsChoice(captions, lookRead);
  const { error } = useLiveSessionContext();

  // On a tablet the status is in the bar and the controls are in the More panel, which shows the error while open.
  if (bar.tablet) {
    return (
      <PresenterTopBar
        {...bar}
        readingIn={<ReadingIn />}
        captionsChip={showCaptionsChip ? <ContainedCaptionsChip /> : null}
        liveChip={<LiveStatus deckTitle={deckTitle} compact hideError />}
        liveControls={
          <LiveControls
            deckTitle={deckTitle}
            joinBar={joinBar}
            captionsChoice={captionsChoice}
            compact
          />
        }
        liveError={error && <LiveError message={error} />}
      />
    );
  }

  return (
    <PresenterTopBar
      {...bar}
      readingIn={<ReadingIn />}
      captionsChip={showCaptionsChip ? <ContainedCaptionsChip /> : null}
      liveChip={
        <LiveChip
          deckTitle={deckTitle}
          joinBar={joinBar}
          captions={captions}
          captionsRead={lookRead}
          compact
        />
      }
    />
  );
}
