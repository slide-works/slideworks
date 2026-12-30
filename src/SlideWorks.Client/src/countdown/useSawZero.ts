import { useState } from 'react';
import type { SlideClock } from './useSlideClock';

// True once a slide part has seen the time run out: a step from running or last to up. A part first drawn at zero, or
// one that only now learns its countdown is up, has not seen it.
export function useSawZero(phase: SlideClock['phase'] | undefined): boolean {
  const [seen, setSeen] = useState({ phase, sawZero: false });
  if (seen.phase !== phase) {
    const sawZero = phase === 'up' && (seen.phase === 'running' || seen.phase === 'last');
    setSeen({ phase, sawZero });
    return sawZero;
  }
  return seen.sawZero;
}
