import type { PollScreen } from '../../slides/PollContext';
import { QuickCard } from './QuickCard';
import { QuickSmallCard } from './QuickSmallCard';

// The quick poll over the slide, on the big screen and the Now previews (SW-619 C6). Drawn inside the slide's frame,
// just under the join bar.
export function QuickOverlay({
  screen,
  quick,
}: {
  screen: PollScreen;
  quick: NonNullable<PollScreen['quick']>;
}) {
  return quick.small ? (
    <QuickSmallCard screen={screen} quick={quick} />
  ) : (
    <QuickCard screen={screen} quick={quick} />
  );
}
