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

  // On a tablet the status and the subtitles chip are in the bar and the controls are in the More panel, which shows the
  // error while open.
  if (bar.tablet) {
    return (
      <PresenterTopBar
        {...bar}
        readingIn={<ReadingIn tablet />}
        captionsChip={showCaptionsChip ? <ContainedCaptionsChip tablet /> : null}
        liveChip={<LiveStatus deckTitle={deckTitle} tablet hideError />}
        liveControls={(onEnded) => (
          <LiveControls
            deckTitle={deckTitle}
            joinBar={joinBar}
            captionsChoice={captionsChoice}
            tablet
            hideError
            onEnded={onEnded}
          />
        )}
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
          // A change made in the More panel still shows when the screen folds to a phone size before the look is read
          // again.
          captions={captionsChoice.pressed}
          captionsRead={lookRead}
          compact
        />
      }
    />
  );
}
