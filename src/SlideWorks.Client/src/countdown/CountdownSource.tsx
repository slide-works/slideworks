import { createContext, useMemo, type ReactNode } from 'react';
import type { Countdown, SlideTimer } from './types';

// What a failed countdown command says on the presenter's screens and the player (C6). English only, as they are.
export const COUNTDOWN_FAILED =
  "Couldn't change the countdown. Check your connection and try again.";

// The live countdown under a screen (C5): countdown is null when the presentation has none. settled is false only in the
// player while it draws a slide the hub hasn't answered for, so the state doesn't say anything about that slide yet.
export type CountdownSource = { countdown: Countdown | null; settled: boolean };

// Undefined where there is nothing live: the deck page, the PDF, previews, thumbnails and a screen not joined yet.
export const CountdownSourceContext = createContext<CountdownSource | undefined>(undefined);

export function CountdownSourceProvider({
  source,
  children,
}: {
  source: CountdownSource | undefined;
  children: ReactNode;
}) {
  return <CountdownSourceContext value={source}>{children}</CountdownSourceContext>;
}

// The timer of the slide being drawn, and whether it is drawn as a still picture, which no countdown moves.
export const SlideTimerContext = createContext<{ timer?: SlideTimer; still: boolean }>({
  still: false,
});

export function SlideTimerProvider({
  timer,
  still,
  children,
}: {
  timer: SlideTimer | undefined;
  still: boolean;
  children: ReactNode;
}) {
  const value = useMemo(() => ({ timer, still }), [timer, still]);
  return <SlideTimerContext value={value}>{children}</SlideTimerContext>;
}
