import { useCallback, useState } from 'react';
import { useCaptionFeed, type CaptionFeed, type CaptionSource } from '../../captions/captionFeed';

const hiddenKey = (code: string) => `sw-guest-captions-hidden:${code}`;

function readHidden(code: string): boolean {
  try {
    return sessionStorage.getItem(hiddenKey(code)) === '1';
  } catch {
    return false;
  }
}

function writeHidden(code: string, hidden: boolean) {
  try {
    if (hidden) sessionStorage.setItem(hiddenKey(code), '1');
    else sessionStorage.removeItem(hiddenKey(code));
  } catch {
    // Storage is a convenience: without it the choice lasts until the page reloads.
  }
}

export type GuestCaptions = {
  feed: CaptionFeed;
  // The guest hid the subtitles for this session (keyed by join code).
  hidden: boolean;
  hide(): void;
  show(): void;
};

// The guest page's subtitles: the feed of the source, and Hide/Show kept in sessionStorage for the join code (D17).
export function useGuestCaptions(code: string, source: CaptionSource): GuestCaptions {
  const feed = useCaptionFeed(source);
  const [hidden, setHidden] = useState(() => readHidden(code));
  const hide = useCallback(() => {
    writeHidden(code, true);
    setHidden(true);
  }, [code]);
  const show = useCallback(() => {
    writeHidden(code, false);
    setHidden(false);
  }, [code]);
  return { feed, hidden, hide, show };
}
