import { createContext, useContext, useLayoutEffect, useState } from 'react';

export type SafeAreaInsets = { left: number; right: number };

// A test (or any host that knows better) supplies the insets; null means read the browser's env() values.
export const SafeAreaContext = createContext<SafeAreaInsets | null>(null);

function measure(): SafeAreaInsets {
  const probe = document.createElement('div');
  probe.style.cssText =
    'position:fixed;visibility:hidden;pointer-events:none;' +
    'padding-left:env(safe-area-inset-left,0px);padding-right:env(safe-area-inset-right,0px)';
  document.body.append(probe);
  const style = getComputedStyle(probe);
  const insets = {
    left: Number.parseFloat(style.paddingLeft) || 0,
    right: Number.parseFloat(style.paddingRight) || 0,
  };
  probe.remove();
  return insets;
}

export type RailSide = 'left' | 'right';

// Which side of the slide the rail goes: away from the island or punch hole (D24). The insets say so when the page
// reports them. Without viewport-fit=cover they read 0 on an iPhone, so the screen angle decides: 90 turns the island
// to the left, 270 (-90 in some browsers) to the right. Anything else keeps the right-hand default.
export function railSide(insets: SafeAreaInsets, angle: number | undefined): RailSide {
  if (insets.left !== insets.right) return insets.left > insets.right ? 'right' : 'left';
  if (angle === 270 || angle === -90) return 'left';
  return 'right';
}

const screenAngle = (): number | undefined => window.screen?.orientation?.angle;

// The side for the rail, re-read when the phone turns.
export function useRailSide(): RailSide {
  const insets = useSafeAreaInsets();
  const [angle, setAngle] = useState<number | undefined>(screenAngle);
  useLayoutEffect(() => {
    const read = () => setAngle(screenAngle());
    read();
    window.addEventListener('orientationchange', read);
    const orientation = window.screen?.orientation;
    orientation?.addEventListener?.('change', read);
    return () => {
      window.removeEventListener('orientationchange', read);
      orientation?.removeEventListener?.('change', read);
    };
  }, []);
  return railSide(insets, angle);
}

// The landscape safe-area insets in px: the side with the island or punch hole has the larger one (D24).
export function useSafeAreaInsets(): SafeAreaInsets {
  const given = useContext(SafeAreaContext);
  const [measured, setMeasured] = useState<SafeAreaInsets>({ left: 0, right: 0 });
  useLayoutEffect(() => {
    if (given) return undefined;
    const read = () => setMeasured(measure());
    read();
    window.addEventListener('resize', read);
    window.addEventListener('orientationchange', read);
    return () => {
      window.removeEventListener('resize', read);
      window.removeEventListener('orientationchange', read);
    };
  }, [given]);
  return given ?? measured;
}
