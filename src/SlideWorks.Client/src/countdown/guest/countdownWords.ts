import type { TFunction } from '@slideworks/core/i18n';
import { paused, timeLeft, warnWords } from '../texts';
import type { CountdownPhase } from '../types';

// The words beside a phone's time while the countdown has started and isn't up.
export function phaseWords(t: TFunction, phase: CountdownPhase, warnMs: number): string {
  if (phase === 'paused') return paused(t);
  if (phase === 'last') return warnWords(t, warnMs, false);
  return timeLeft(t);
}
