import { useState } from 'react';
import { useT } from '../../i18n/useT';
import { useCountdownPhase } from '../phase';
import { timesUp, warnAloud } from '../texts';
import type { Countdown, CountdownPhase } from '../types';

// How near to a moment the page must have been watching to have seen it happen, and how far a late state can put the
// clock back. A clock ticks at least once a second.
const NEAR_MS = 2000;

const MOMENTS = ['warning', 'zero'] as const;
type Moment = (typeof MOMENTS)[number];

export type AnnouncementReading = { phase: CountdownPhase; leftMs: number; warnMs: number };

// The last reading, which of the two moments can still be said, and the words on the page.
export type Announcement = {
  reading: AnnouncementReading;
  armed: Record<Moment, boolean>;
  said: { moment: Moment; words: string } | null;
};

export const firstAnnouncement = (reading: AnnouncementReading): Announcement => ({
  reading,
  armed: { warning: true, zero: true },
  said: null,
});

// One reading further. Every reading counts, a paused one too.
// - A moment is said when the page sees the countdown cross it while running: it turns last close under the warning, or
//   up with little left the reading before. Saying it disarms it.
// - Passing a moment unseen says nothing and takes away older words.
// - A moment is armed again, and its words taken away, when the clock is clearly above it, has jumped up, or the
//   countdown is ready. A smaller step back is a late state and changes nothing.
// words is what each moment would be said as now. They are kept as said, so a language switch doesn't repeat them.
export function announcementStep(
  { reading: before, armed: wasArmed, said: wasSaid }: Announcement,
  reading: AnnouncementReading,
  words: Record<Moment, string>,
): Announcement {
  const at = { warning: reading.warnMs, zero: 0 };
  const jumped = reading.leftMs - before.leftMs > NEAR_MS;
  const turned = reading.phase !== before.phase;
  const seen = {
    warning: turned && reading.phase === 'last' && reading.leftMs > reading.warnMs - NEAR_MS,
    zero: turned && reading.phase === 'up' && before.leftMs <= NEAR_MS,
  };
  const armed = { ...wasArmed };
  let said = wasSaid;
  for (const moment of MOMENTS) {
    if (reading.phase === 'ready' || jumped || reading.leftMs > at[moment] + NEAR_MS) {
      armed[moment] = true;
      if (said?.moment === moment) said = null;
    }
    if (!seen[moment]) {
      if (before.leftMs > at[moment] && reading.leftMs <= at[moment]) said = null;
    } else if (armed[moment]) {
      armed[moment] = false;
      said = { moment, words: words[moment] };
    }
  }
  return { reading, armed, said };
}

// What a screen reader is told as this page sees the countdown turn last or up (C8), '' until then and on arrival.
export function useCountdownAnnouncement(countdown: Countdown): string {
  const t = useT();
  const { phase, leftMs } = useCountdownPhase(countdown)!;
  const reading = { phase, leftMs, warnMs: countdown.warnMs };
  const [kept, setKept] = useState(() => firstAnnouncement(reading));
  // Object.is: a comparison that is never settled would render forever.
  if (
    phase !== kept.reading.phase ||
    !Object.is(leftMs, kept.reading.leftMs) ||
    !Object.is(countdown.warnMs, kept.reading.warnMs)
  )
    setKept(
      announcementStep(kept, reading, {
        warning: warnAloud(t, countdown.warnMs),
        zero: timesUp(t),
      }),
    );
  return kept.said?.words ?? '';
}
