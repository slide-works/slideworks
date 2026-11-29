import type { ReactNode } from 'react';
import type { CaptionsState } from '../../captions/types';
import { CAPTIONS_TEST_IDS as IDS } from '../../captions/testIds';

// What the strip says while subtitles aren't running (L12): the speaker paused them, the phone left the app or control
// moved (both read "Subtitles paused", D41), or the speaker's phone is reconnecting. Nothing while live or off. The
// speaker's name is always set in these states (L2); lines that need it render nothing without it.
export function CaptionStatus({ state }: { state: CaptionsState }): ReactNode {
  const { speakerName } = state;
  if (state.state === 'reconnecting') {
    if (speakerName === null) return null;
    return (
      <p data-testid={IDS.guestReconnecting} role="status">
        {`${speakerName}'s phone is reconnecting`}
      </p>
    );
  }
  if (state.state !== 'paused') return null;
  switch (state.pausedBy) {
    case 'speaker':
      if (speakerName === null) return null;
      return (
        <p data-testid={IDS.guestPaused} role="status">
          {`${speakerName} paused subtitles`}
        </p>
      );
    case 'leftApp':
      return (
        <p data-testid={IDS.guestLeftApp} role="status">
          Subtitles paused
        </p>
      );
    case 'handedOver':
      return (
        <p data-testid={IDS.guestHandedOver} role="status">
          Subtitles paused
        </p>
      );
    default:
      return null;
  }
}
