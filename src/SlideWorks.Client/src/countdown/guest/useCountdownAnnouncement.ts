import { useState } from 'react';
import { useT } from '../../i18n/useT';
import { useCountdownPhase } from '../phase';
import { timesUp, warnAloud } from '../texts';
import type { Countdown } from '../types';

// How near to a moment the page must have been watching to have seen it happen. A clock ticks at least once a second.
const NEAR_MS = 2000;

// What a screen reader is told as this page sees the countdown turn last or up (C8), '' until then. Nothing is said on
// arrival, nor after a state that jumped past the moment. The words are kept as said, so a language switch doesn't
// repeat them.
export function useCountdownAnnouncement(countdown: Countdown): string {
  const t = useT();
  const time = useCountdownPhase(countdown)!;
  const [seen, setSeen] = useState(time);
  const [said, setSaid] = useState('');
  // Object.is: a comparison that is never settled would render forever.
  if (time.phase !== seen.phase || !Object.is(time.leftMs, seen.leftMs)) {
    setSeen(time);
    if (time.phase !== seen.phase) {
      if (time.phase === 'last' && time.leftMs > countdown.warnMs - NEAR_MS)
        setSaid(warnAloud(t, countdown.warnMs));
      else if (time.phase === 'up' && seen.leftMs <= NEAR_MS) setSaid(timesUp(t));
      // Running again, so the same words are read again when the moment comes again.
      else if (time.phase !== 'paused') setSaid('');
    }
  }
  return said;
}
