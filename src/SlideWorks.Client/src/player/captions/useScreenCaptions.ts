import { createContext, useContext } from 'react';
import type { CaptionFeed } from '../../captions/captionFeed';

// The subtitles the owner's big screen holds (SW-884 D18, D31, changed by SW-1260): the feed of finals as heard and the
// line still being spoken, from the deck's watch group.
// null outside a provider (the deck page, RenderPage, thumbnails), for a viewer the live session doesn't confirm and
// while the deck is not live: the captions layer then draws nothing.
export const ScreenCaptionsContext = createContext<CaptionFeed | null>(null);

export function useScreenCaptions(): CaptionFeed | null {
  return useContext(ScreenCaptionsContext);
}
