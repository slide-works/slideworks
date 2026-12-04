import type { ReactNode } from 'react';
import { HeadphonesIcon } from './HeadphonesIcon';
import { LISTEN_TEST_IDS as IDS } from './testIds';
import { useListen } from './useListen';

const BUTTON =
  'pointer-events-auto inline-flex items-center gap-1 rounded-full bg-white/15 px-3 py-1 text-xs font-semibold';

// Listen or Stop in the landscape overlay bar. While listening it is Stop; while paused or waiting for a tap it
// resumes; it is not there when the guest reads the speaker's language.
export function OverlayListenButton(): ReactNode {
  const { shown, status, open, stop, resume } = useListen();
  if (!shown) return null;
  if (status === 'listening') {
    return (
      <button type="button" data-testid={IDS.overlayStop} onClick={stop} className={BUTTON}>
        ■ Stop
      </button>
    );
  }
  const idle = status === 'off' || status === 'noVoice';
  return (
    <button
      type="button"
      data-testid={IDS.overlayListen}
      onClick={idle ? open : resume}
      className={BUTTON}
    >
      <HeadphonesIcon />
      Listen
    </button>
  );
}
