import { useState } from 'react';
import { useT } from '../../i18n/useT';
import { useCountdownPhase } from '../phase';
import { timesUp, warnAloud } from '../texts';
import type { Countdown } from '../types';

// How near to a moment the page must have been watching to have seen it happen. A clock ticks at least once a second.
const NEAR_MS = 2000;

// What a screen reader is told as this page sees the countdown turn last or up (C8), '' until then. Nothing is said on
// arrival, nor after a state that jumped past the moment. The words are kept as said, so a language switch doesn't
// repeat them, and at is the time left of the moment they were said at. They are cleared, to be read again the next
// time, only when the clock is really back above that moment: a state that travelled longer than the one before puts it
// back a little, and more time puts it back far.
export function useCountdownAnnouncement(countdown: Countdown): string {
  const t = useT();
  const time = useCountdownPhase(countdown)!;
  const [seen, setSeen] = useState(time);
  const [said, setSaid] = useState<{ words: string; at: number } | null>(null);
  // Object.is: a comparison that is never settled would render forever.
  if (time.phase !== seen.phase || !Object.is(time.leftMs, seen.leftMs)) {
    setSeen(time);
    const turned = time.phase !== seen.phase;
    if (turned && time.phase === 'last' && time.leftMs > countdown.warnMs - NEAR_MS)
      setSaid({ words: warnAloud(t, countdown.warnMs), at: countdown.warnMs });
    else if (turned && time.phase === 'up' && seen.leftMs <= NEAR_MS)
      setSaid({ words: timesUp(t), at: 0 });
    else if (
      said &&
      time.phase !== 'paused' &&
      (time.phase === 'ready' ||
        time.leftMs > said.at + NEAR_MS ||
        (time.leftMs > said.at && time.leftMs - seen.leftMs > NEAR_MS))
    )
      setSaid(null);
  }
  return said?.words ?? '';
}
