import { useEffect } from 'react';
import { Dimensions, useWindowDimensions } from 'react-native';

// The part of the screen's navigation this needs.
export type ScreenOptionsTarget = {
  setOptions(options: {
    orientation: 'default';
    statusBarHidden: boolean;
    navigationBarHidden: boolean;
    autoHideHomeIndicator: boolean;
  }): void;
};

// The guest page fills the screen with the slide only when it is sideways and at most this tall (GuestFollowing's
// `(orientation: landscape) and (max-height: 500px)`; a dp is a CSS pixel in the WebView). A taller screen held sideways,
// such as a foldable's inner screen or a tablet, keeps the page's column, with the slide over the subtitles and Listen.
export const FULL_SCREEN_SLIDE_MAX_HEIGHT = 500;

// The guest screen is the only one that may rotate (D26): it unlocks rotation by option, never by lockAsync. While the
// page shows the slide full screen it is immersive: no status or navigation bar, and the home indicator hides itself. A
// swipe from the edge brings the bars back. The root layout keeps every other screen upright.
// Short is the whole screen's short side, not the window's height, so neither rotating nor hiding the bars (which makes
// the window taller) can flip it.
export function useGuestImmersion(screen: ScreenOptionsTarget): boolean {
  const { width, height } = useWindowDimensions();
  const sideways = width > height;
  const display = Dimensions.get('screen');
  const short = Math.min(display.width, display.height) <= FULL_SCREEN_SLIDE_MAX_HEIGHT;
  const immersive = sideways && short;
  useEffect(() => {
    screen.setOptions({
      orientation: 'default',
      statusBarHidden: immersive,
      navigationBarHidden: immersive,
      autoHideHomeIndicator: immersive,
    });
  }, [screen, immersive]);
  return immersive;
}
