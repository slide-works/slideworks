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
