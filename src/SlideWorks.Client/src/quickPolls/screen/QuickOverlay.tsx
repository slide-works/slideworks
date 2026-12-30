import type { PollScreen } from '../../slides/PollContext';

// The quick poll over the slide, on the big screen and the Now previews (SW-619 C6). Drawn inside the slide's frame,
// just under the join bar.
// TODO: shows nothing yet; the overlay and its small corner card replace this.
export function QuickOverlay({
  quick,
}: {
  screen: PollScreen;
  quick: NonNullable<PollScreen['quick']>;
}) {
  return <span hidden data-preset={quick.preset} />;
}
