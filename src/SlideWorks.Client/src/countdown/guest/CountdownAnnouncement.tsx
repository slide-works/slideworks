import type { Countdown } from '../types';
import { GUEST_COUNTDOWN_TEST_IDS as IDS } from './testIds';
import { useCountdownAnnouncement } from './useCountdownAnnouncement';

// Read politely, never each second. Mount it outside anything a tab can hide, and only while there is a countdown.
export function CountdownAnnouncement({ countdown }: { countdown: Countdown }) {
  return (
    <p role="status" data-testid={IDS.announce} className="sr-only">
      {useCountdownAnnouncement(countdown)}
    </p>
  );
}
