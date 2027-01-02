import { useRef, type ReactNode } from 'react';
import { useHandOnFocus } from './useHandOnFocus';

// useHandOnFocus for a control that goes while what holds it stays. `back` must be the same function at each render.
export function HandOnFocus({ back, children }: { back(): void; children: ReactNode }) {
  const own = useRef<HTMLSpanElement>(null);
  useHandOnFocus(own, back);
  return (
    <span ref={own} className="contents">
      {children}
    </span>
  );
}
