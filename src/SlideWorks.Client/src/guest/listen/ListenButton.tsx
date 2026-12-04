import type { ReactNode } from 'react';
import { HeadphonesIcon } from './HeadphonesIcon';
import { LISTEN_TEST_IDS as IDS } from './testIds';
import { useListen } from './useListen';

// The Listen button in the subtitle strip's header, before Hide subtitles (D10). Shown only when C4 says the guest
// reads a translation. While listening or paused the strip's own Stop and Resume take its place.
export function ListenButton(): ReactNode {
  const { shown, status, open } = useListen();
  if (!shown || (status !== 'off' && status !== 'noVoice')) return null;
  return (
    <button
      type="button"
      data-testid={IDS.listenButton}
      onClick={open}
      className="inline-flex items-center gap-1 rounded-full bg-(--sw-accent) px-2.5 py-0.5 text-[11px] font-semibold text-white"
    >
      <HeadphonesIcon />
      Listen
    </button>
  );
}
