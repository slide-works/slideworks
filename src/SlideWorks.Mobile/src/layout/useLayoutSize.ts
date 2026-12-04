import { useWindowDimensions } from 'react-native';
import { SHORT_MAX_HEIGHT, UNFOLDED_MIN_SIDE } from '@slideworks/core/layout/foldLayout';

// The one size signal native layout reads (D15): the window, never the screen, the device model or the orientation.
// Units: dp (Android) / pt (iOS).
export type LayoutSize = {
  width: number;
  height: number;
  // The window's short side is at least UNFOLDED_MIN_SIDE: a foldable's inner screen, a tablet.
  unfolded: boolean;
  wide: boolean;
  short: boolean;
};

// Compact phone parts (D7) use `short && !unfolded`.
export function useLayoutSize(): LayoutSize {
  const { width, height } = useWindowDimensions();
  return {
    width,
    height,
    unfolded: Math.min(width, height) >= UNFOLDED_MIN_SIDE,
    wide: width > height,
    short: height < SHORT_MAX_HEIGHT,
  };
}
