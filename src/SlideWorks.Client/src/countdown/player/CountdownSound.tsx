// The big screen's chime (SW-614 C7, D10): it plays once each time this page sees the countdown reach zero, on whatever
// slide and behind a blackout, and it says when the browser blocks the sound.
import { useEffect, useRef, useState } from 'react';
import { useCountdown } from '../../time/useCountdown';
import type { Countdown } from '../types';
import { createAudio, playChime } from './chime';
import { COUNTDOWN_PLAYER_TEST_IDS as IDS } from './testIds';

// A zero found later than this, as by a tab in the background, plays nothing. It is also how far a zero may be from the
// moment this page expected it: one further off was not watched running out.
const LATE_MS = 5000;
// A browser that allows sound has started it well within this.
const SETTLE_MS = 500;

// The countdown this page has seen with time left: its slide, the moment it runs out on the performance.now() clock,
// and whether it has chimed for it.
type Watched = { key: string | undefined; zeroAt: number; rung: boolean };

type Props = {
  // The countdown the player draws: the presentation's, or its own when it counts alone.
  countdown: Countdown | null | undefined;
  deckHasChime: boolean;
  // Counting by itself, with nothing joined: the player says it itself when the sound is blocked.
  alone: boolean;
  // Tells the presentation whether sound is blocked. Left out while not joined, so every join says it again.
  report?(blocked: boolean): void;
};

export function CountdownSound({ countdown, deckHasChime, alone, report }: Props) {
  // A countdown keeps its chime when an edit takes it from the deck (C4).
  const wanted = deckHasChime || countdown?.chime === true;
  const audio = useRef<AudioContext | null>(null);
  // Null until the browser has shown whether it lets the page play.
  const [blocked, setBlocked] = useState<boolean | null>(null);

  useEffect(() => {
    if (!wanted) return;
    const context = createAudio();
    audio.current = context;
    // A resume() still waiting may be answered after the cleanup, which must have the last word.
    let gone = false;
    const read = () => {
      if (!gone) setBlocked(context?.state !== 'running');
    };
    // Until it is allowed, a context stays suspended and says nothing about it.
    const settle = setTimeout(read, SETTLE_MS);
    // Only a press in the window may start a blocked one.
    const resume = () => {
      if (context && context.state !== 'running') void context.resume().then(read, read);
    };
    context?.addEventListener('statechange', read);
    window.addEventListener('click', resume, true);
    window.addEventListener('keydown', resume, true);
    if (context?.state === 'running') read();
    else resume();
    return () => {
      gone = true;
      clearTimeout(settle);
      context?.removeEventListener('statechange', read);
      window.removeEventListener('click', resume, true);
      window.removeEventListener('keydown', resume, true);
      void context?.close();
      audio.current = null;
      setBlocked(null);
    };
  }, [wanted]);

  useEffect(() => {
    if (blocked !== null) report?.(blocked);
  }, [blocked, report]);

  const clock = countdown?.state === 'running' ? countdown.clock : undefined;
  const ticking = useCountdown(clock);
  const watched = useRef<Watched | null>(null);
  const key = countdown?.key;
  const chime = countdown?.chime === true;
  useEffect(() => {
    if (!clock) {
      watched.current = null;
      return;
    }
    // Worked out here and now: what was last drawn can be a tick old, from before this clock arrived.
    const now = performance.now();
    const zeroAt = clock.receivedAt + clock.closesAt - clock.now;
    const same = watched.current?.key === key ? watched.current : null;
    if (zeroAt > now) {
      // After the chime, a late state a moment short of zero is the same zero.
      if (!(same?.rung && zeroAt - now <= LATE_MS)) watched.current = { key, zeroAt, rung: false };
      return;
    }
    if (!same || same.rung || Math.abs(now - same.zeroAt) > LATE_MS) return;
    watched.current = { ...same, rung: true };
    if (chime) playChime(audio.current);
  }, [clock, key, chime, ticking?.leftMs]);

  if (!alone || !blocked) return null;
  return (
    <p
      data-testid={IDS.chimeBlocked}
      role="status"
      className="absolute inset-x-0 top-0 bg-[#b4580b] px-4 py-2 text-center text-sm text-white print:hidden"
    >
      Click once so the chime can play.
    </p>
  );
}
