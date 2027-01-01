import { createContext, useMemo, type ReactNode } from 'react';
import type { SlideWheel, Wheel } from './types';

// The live wheel under a screen (C7): wheel is null when the slide on screen isn't one. spin is there only where a click
// on the wheel spins it.
export type WheelSource = { wheel: Wheel | null; spin?: () => void };

// Undefined where there is nothing live: the deck page, the PDF, previews, thumbnails and a screen not joined yet.
export const WheelSourceContext = createContext<WheelSource | undefined>(undefined);

export function WheelSourceProvider({
  source,
  children,
}: {
  source: WheelSource | undefined;
  children: ReactNode;
}) {
  return <WheelSourceContext value={source}>{children}</WheelSourceContext>;
}

// The wheel of the slide being drawn, and whether it is drawn as a still picture, which no spin moves.
export const SlideWheelContext = createContext<{ wheel?: SlideWheel; still: boolean }>({
  still: false,
});

export function SlideWheelProvider({
  wheel,
  still,
  children,
}: {
  wheel: SlideWheel | undefined;
  still: boolean;
  children: ReactNode;
}) {
  const value = useMemo(() => ({ wheel, still }), [wheel, still]);
  return <SlideWheelContext value={value}>{children}</SlideWheelContext>;
}
