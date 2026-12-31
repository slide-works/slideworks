import type { ReactNode } from 'react';
import { quickScreenOf, screenOfControl } from '../openResponses/OpenResponseScreenLive';
import type { OpenResponseControlView } from '../openResponses/types';
import { PollScreenProvider } from '../slides/PollContext';

// Component tests only (SW-619): a quick word cloud or short text over `slide`, as OpenResponseScreenLive gives it.
export function QuickWordsFixture({
  slide,
  view,
  children,
}: {
  slide: number;
  view: OpenResponseControlView;
  children: ReactNode;
}) {
  return (
    <PollScreenProvider source={quickScreenOf(screenOfControl(slide, view))}>
      {children}
    </PollScreenProvider>
  );
}
