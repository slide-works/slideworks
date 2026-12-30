// The countdown of the owner's player while the deck isn't live and it follows nothing (SW-614 C7, D11): the player
// counts by itself and sends nothing. Only this page knows it, so a reload starts it afresh, and the same deck open in
// two tabs counts in each on its own, which is accepted.
import { useCallback, useLayoutEffect, useMemo, useReducer, useRef } from 'react';
import type { CountdownSource } from '../CountdownSource';
import { countdownKey } from '../countdownKey';
import { phaseOf } from '../phase';
import type { Countdown, CountdownRequest, SlideTimer } from '../types';

type Slide = { number: number; timer?: SlideTimer };

// countdown is the one as of slide at (at is null before the first arrival, and where there is nothing to remember: no
// countdown, so arriving there again is harmless). used holds the keys of the slides whose timer
// has run. handedOver: the room's countdown has had its turn, so the next own one waits for C.
export type OwnState = {
  at: number | null;
  countdown: Countdown | null;
  used: ReadonlySet<string>;
  handedOver: boolean;
};

// now is a performance.now() value.
export type OwnAction =
  | { type: 'arrive'; slide: Slide; now: number }
  | { type: 'press'; slides: readonly Slide[]; slide: number; now: number }
  // toRoom: stopped because the room's countdown takes over, not because the player is still finding out.
  | { type: 'stop'; toRoom: boolean };

export const NOTHING_OWN: OwnState = {
  at: null,
  countdown: null,
  used: new Set(),
  handedOver: false,
};

function leftAt({ clock, leftMs }: Countdown, now: number): number {
  if (!clock) return leftMs!;
  return Math.max(0, clock.closesAt - clock.now - Math.max(0, now - clock.receivedAt));
}

// What C sends for this countdown at this moment, by the same rule as the presenter's screens (C6). The player asks
// at the press, so it doesn't have to draw itself again ten times a second.
export function countdownKeyAt(
  countdown: Countdown | null | undefined,
  slides: readonly Slide[],
  slide: number,
  now: number,
): CountdownRequest | null {
  const leftMs = countdown ? leftAt(countdown, now) : null;
  const phase = countdown ? phaseOf(countdown, leftMs!) : null;
  return countdownKey({ countdown, phase, leftMs, slides, slide });
}

// A countdown counted on this page's own clock: any base does for the clock's now, so performance.now() is it.
function running(countdown: Countdown, leftMs: number, now: number): Countdown {
  const next: Countdown = {
    ...countdown,
    state: 'running',
    clock: { closesAt: now + leftMs, limitMs: countdown.limitMs, now, receivedAt: now },
  };
  delete next.leftMs;
  return next;
}

function paused(countdown: Countdown, leftMs: number): Countdown {
  const next: Countdown = { ...countdown, state: 'paused', leftMs };
  delete next.clock;
  return next;
}

function ready({ key, limitMs, warnMs, label, chime }: SlideTimer): Countdown {
  return { key, state: 'ready', limitMs, setMs: limitMs, warnMs, label, chime, leftMs: limitMs };
}

// C4's arrival list.
function arrive(state: OwnState, { number, timer }: Slide, now: number): OwnState {
  if (state.at === number) return state;
  if (state.handedOver)
    return { ...NOTHING_OWN, at: timer ? number : null, countdown: timer ? ready(timer) : null };

  let { countdown, used } = state;
  if (countdown && countdown.key !== timer?.key && leftAt(countdown, now) <= 0) countdown = null;
  const held =
    countdown && (countdown.key === timer?.key || countdown.state !== 'ready') ? countdown : null;
  if (timer?.key && !held) {
    countdown = ready(timer);
    if (timer.start !== 'manual' && !used.has(timer.key)) {
      countdown = running(countdown, timer.limitMs, now);
      used = new Set(used).add(timer.key);
    }
  }
  return { ...state, at: countdown ? number : null, countdown, used };
}

function press(state: OwnState, slides: readonly Slide[], slide: number, now: number): OwnState {
  const request = countdownKeyAt(state.countdown, slides, slide, now);
  if (!request) return state;
  const { command, key } = request;
  // A key that isn't the countdown's is the slide on screen's, which gets a new one.
  const countdown =
    state.countdown?.key === key
      ? state.countdown
      : ready(slides.find((s) => s.timer?.key === key)!.timer!);
  const leftMs = leftAt(countdown, now);
  if (command === 'pause') return { ...state, countdown: paused(countdown, leftMs) };
  return {
    ...state,
    countdown: running(countdown, leftMs, now),
    used: new Set(state.used).add(key),
  };
}

export function ownCountdownReducer(state: OwnState, action: OwnAction): OwnState {
  switch (action.type) {
    case 'arrive':
      return arrive(state, action.slide, action.now);
    case 'press':
      return press(state, action.slides, action.slide, action.now);
    case 'stop': {
      const handedOver = state.handedOver || action.toRoom;
      const nothing = state.countdown === null && state.used.size === 0;
      if (nothing && state.handedOver === handedOver) return state;
      return { ...NOTHING_OWN, handedOver };
    }
  }
}

export type OwnCountdown = { source: CountdownSource; press(): void };

// Undefined while not enabled. position is the slide on screen: coming to it is arriving, the page's first one too.
// toRoom says a disabled player has a live session or a presentation it follows.
export function useOwnCountdown(
  slides: readonly Slide[],
  position: { slide: number },
  enabled: boolean,
  toRoom: boolean,
): OwnCountdown | undefined {
  const [state, dispatch] = useReducer(ownCountdownReducer, NOTHING_OWN);
  const number = position.slide;
  const shown = slides[number - 1];
  // Layout effects, so a slide never paints with the last one's answer. They ask the reducer only when the countdown can
  // change, so a move in a deck without a timer draws the player once.
  const at = useRef<number | null>(null);
  const counting = state.countdown !== null || state.handedOver;
  useLayoutEffect(() => {
    if (enabled) return;
    at.current = null;
    dispatch({ type: 'stop', toRoom });
  }, [enabled, toRoom]);
  useLayoutEffect(() => {
    if (!enabled || !shown || at.current === number) return;
    at.current = number;
    if (shown.timer || counting) dispatch({ type: 'arrive', slide: shown, now: performance.now() });
  }, [enabled, number, shown, counting]);

  const pressed = useCallback(
    () => dispatch({ type: 'press', slides, slide: number, now: performance.now() }),
    [slides, number],
  );
  const { countdown } = state;
  // Alone nothing can be cleared, so no countdown never means that (C5): a timer an edit has just given the slide on
  // screen stands at its full time.
  return useMemo(
    () =>
      enabled ? { source: { countdown, settled: countdown !== null }, press: pressed } : undefined,
    [enabled, countdown, pressed],
  );
}
