import { useEffectEvent, useLayoutEffect, type RefObject } from 'react';
import { SPIN_MS, turnFrames } from './slices';

type Turn = {
  // Which spin is turning, or undefined when none is.
  spinId: number | undefined;
  elapsedMs: number;
  // Where the wheel stood before this spin, in degrees.
  from: number;
  // The picked slice's place, or -1 when the wheel doesn't have it.
  position: number;
  count: number;
  land: number;
};

// Turns the wheel once for each spin, from where it stands, and in step with a spin that is already under way. Only
// the spin's id starts it: a re-render or a corrected clock leaves a turn alone. With less motion nothing turns. The
// animation holds its end until the spin is over, when the wheel's own style takes it: until then the DOM has only
// where the wheel stood, and says nothing of the pick.
export function useWheelTurn(ref: RefObject<HTMLElement | null>, turn: Turn) {
  const start = useEffectEvent(() => {
    const element = ref.current;
    const { elapsedMs, from, position, count, land } = turn;
    if (!element || position < 0) return undefined;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;
    const animation = element.animate(turnFrames(from, position, count, land), {
      duration: SPIN_MS,
      fill: 'forwards',
    });
    animation.currentTime = elapsedMs;
    return animation;
  });

  useLayoutEffect(() => {
    if (turn.spinId === undefined) return;
    const animation = start();
    return () => animation?.cancel();
  }, [turn.spinId]);
}
