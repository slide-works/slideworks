import type { ReactNode } from 'react';
import type { CaptionsState } from '../../captions/types';
import { CAPTIONS_TEST_IDS as IDS } from '../../captions/testIds';

// What the strip says while subtitles aren't running: the speaker paused them, the phone left the app or control moved
// (both read "Subtitles paused", D41), or the speaker's phone is reconnecting. Nothing while live or off.
export function CaptionStatus({ state }: { state: CaptionsState }): ReactNode {
  if (state.state === 'reconnecting')
    return (
      <p data-testid={IDS.guestReconnecting} role="status">
        {`${state.speakerName ?? 'The speaker'}'s phone is reconnecting`}
      </p>
    );
  if (state.state !== 'paused') return null;
  if (state.pausedBy === 'leftApp')
    return (
      <p data-testid={IDS.guestLeftApp} role="status">
        Subtitles paused
      </p>
    );
  if (state.pausedBy === 'handedOver')
    return (
      <p data-testid={IDS.guestHandedOver} role="status">
        Subtitles paused
      </p>
    );
  return (
    <p data-testid={IDS.guestPaused} role="status">
      {`${state.speakerName ?? 'The speaker'} paused subtitles`}
    </p>
  );
}
