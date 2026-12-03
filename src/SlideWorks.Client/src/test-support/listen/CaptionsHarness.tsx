import { useState, type ReactNode } from 'react';
import '../../api/client'; // configures the web platform, so choices go to localStorage as on the page
import type { CaptionFeed } from '../../captions/captionFeed';
import { LandscapeCaptions } from '../../guest/captions/LandscapeCaptions';
import { CaptionsMenu } from '../../guest/listen/CaptionsMenu';
import type { ListenControl } from '../../guest/listen/types';
import { ListenContext } from '../../guest/listen/useListen';
import { fakeListen } from './fakeListen';

declare global {
  interface Window {
    // Every setLandscapeCaptions call the captions made, in order.
    __landscapeCaptionCalls?: boolean[];
    // How many times the captions stopped the listening.
    __listenStopCalls?: number;
  }
}

// The captions and their menu over a recording listen control, so a test sees what the captions tell the controller.
// Data only crosses the mount: the control's methods are recorded here.
export function CaptionsHarness({
  listen,
  feed,
}: {
  listen?: Partial<ListenControl>;
  feed: CaptionFeed;
}): ReactNode {
  const [control] = useState<ListenControl>(() => {
    window.__landscapeCaptionCalls = [];
    window.__listenStopCalls = 0;
    return fakeListen({
      ...listen,
      stop: () => {
        window.__listenStopCalls = (window.__listenStopCalls ?? 0) + 1;
      },
      setLandscapeCaptions: (shown) => {
        window.__landscapeCaptionCalls?.push(shown);
      },
    });
  });
  return (
    <ListenContext value={control}>
      <CaptionsMenu />
      <LandscapeCaptions feed={feed} />
    </ListenContext>
  );
}
