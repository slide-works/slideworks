import { useEffect } from 'react';
import { useWindowDimensions } from 'react-native';

// The part of the screen's navigation this needs.
export type ScreenOptionsTarget = {
  setOptions(options: {
    orientation: 'default';
    statusBarHidden: boolean;
    navigationBarHidden: boolean;
    autoHideHomeIndicator: boolean;
  }): void;
};

// The guest screen is the only one that may rotate (D26): it unlocks rotation by option, never by lockAsync, and while
// it is sideways it is immersive: no status or navigation bar, and the home indicator hides itself. A swipe from the
// edge brings the bars back. The root layout keeps every other screen upright.
export function useGuestImmersion(screen: ScreenOptionsTarget): boolean {
  const { width, height } = useWindowDimensions();
  const sideways = width > height;
  useEffect(() => {
    screen.setOptions({
      orientation: 'default',
      statusBarHidden: sideways,
      navigationBarHidden: sideways,
      autoHideHomeIndicator: sideways,
    });
  }, [screen, sideways]);
  return sideways;
}
