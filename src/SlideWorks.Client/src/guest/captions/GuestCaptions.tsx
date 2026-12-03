import type { ReactNode } from 'react';
import type { CaptionSource } from '../../captions/captionFeed';
import { useLandscape } from '../language/useLandscape';
import { LandscapeCaptions } from './LandscapeCaptions';
import { SubtitleStrip } from './SubtitleStrip';
import { ListenSheet } from '../listen/ListenSheet';
import { useGuestCaptions } from './useGuestCaptions';

// The guest page's subtitles: the strip under the slide, or two lines over the slide when the phone is sideways. One of
// them is mounted at a time, so a test id names one element.
export function GuestCaptions({
  code,
  source,
}: {
  code: string;
  source: CaptionSource;
}): ReactNode {
  const { feed, hidden, hide, show } = useGuestCaptions(code, source);
  const landscape = useLandscape();
  return (
    <>
      {landscape ? (
        <LandscapeCaptions feed={feed} hidden={hidden} />
      ) : (
        <SubtitleStrip feed={feed} hidden={hidden} onHide={hide} onShow={show} />
      )}
      <ListenSheet placement={landscape ? 'side' : 'bottom'} />
    </>
  );
}
