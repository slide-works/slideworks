import type { ReactNode } from 'react';
import type { CaptionFeed } from '../../captions/captionFeed';
import { ScreenCaptionsContext } from './useScreenCaptions';

// Tests only: provides the big screen's captions feed. null is "no provider".
export function ScreenCaptionsFixture({
  feed,
  children,
}: {
  feed: CaptionFeed | null;
  children: ReactNode;
}) {
  return <ScreenCaptionsContext value={feed}>{children}</ScreenCaptionsContext>;
}
