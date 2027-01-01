// The wheels of the owner's player while the deck isn't live and it follows nothing (C10): the server picks (C6), and
// only this page holds each wheel's state, so a reload starts them all afresh.
import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { spinWheel } from '../api';
import { receivedWheel } from '../received';
import type { SlideWheel, Wheel } from '../types';

// slots has entries on a slide with a wheel.
type Slide = { wheel?: SlideWheel; slots?: object };

// Slides are numbered from 1.
export type OwnWheel = {
  // The step a wheel slide is come to at (C4): 1 with a last pick, else 0. Undefined for any other slide.
  entryStep(slide: number): number | undefined;
  // The slide's wheel, spun or not, as a presentation's state has it (C3). Null for a slide that isn't a wheel.
  wheelAt(slide: number): Wheel | null;
  // Next from step 0. Null where it is an ordinary step, and 'leave' after a failed spin: Next then goes on past the
  // slide, so a wheel that can't be spun doesn't hold the talk. Otherwise the step is to be taken when this answers
  // true: it answers false for a press while an answer is on its way, and for a call that failed or was forgotten.
  next(slide: number): Promise<boolean> | 'leave' | null;
  // W or a click. Nothing while the wheel turns or an answer is on its way. Answers true when the wheel was spun.
  spin(slide: number): Promise<boolean>;
  // The player is on another slide: a failure is forgotten, so Next there or back here tries the spin again.
  moved(): void;
};

type Wheels = ReadonlyMap<string, Wheel>;

const NONE: Wheels = new Map();

// A spin with no answer by then has failed. The API client has no time limit of its own.
const ANSWER_MS = 10_000;

// The call's answer, or a failure once the time is up; an answer that comes later reaches nobody.
function inTime<T>(call: Promise<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('No answer to the spin')), ANSWER_MS);
    call.then(resolve, reject).finally(() => clearTimeout(timer));
  });
}

// Every entry on it and no pick: a wheel nothing has happened to.
function unspun(key: string, slots: object | undefined): Wheel {
  const { length } = (slots as { entries: string[] }).entries;
  return { key, total: length, on: length, off: [], before: [] };
}

function turning({ spin }: Wheel): boolean {
  if (!spin) return false;
  const { closesAt, now, receivedAt } = spin.clock;
  return closesAt - now > performance.now() - receivedAt;
}

export function useOwnWheel(
  deckId: string,
  slides: readonly Slide[],
  enabled: boolean,
  // Called for a spin that failed.
  onFailed: () => void,
  // Called for a spin that was answered, whether or not the wheel could turn.
  onAnswered: () => void,
): OwnWheel | undefined {
  const [wheels, setWheels] = useState(NONE);
  // Going live forgets what was spun alone.
  if (!enabled && wheels !== NONE) setWheels(NONE);
  // The same as wheels, and the keys with a call on its way, read by a press before the next render.
  const held = useRef(NONE);
  const asking = useRef(new Set<string>());
  // The keys whose last spin failed, until one is answered or the player changes slide.
  const failed = useRef(new Set<string>());
  // Moves on each time the wheels are forgotten, so that a late answer is dropped.
  const round = useRef(0);
  useLayoutEffect(() => {
    if (enabled) return;
    round.current += 1;
    held.current = NONE;
    asking.current = new Set();
    failed.current = new Set();
  }, [enabled]);

  const keyAt = useCallback((slide: number) => slides[slide - 1]?.wheel?.key, [slides]);

  // Null when the call failed or its answer is no longer wanted.
  const ask = useCallback(
    async (key: string): Promise<Wheel | null> => {
      const asked = round.current;
      const last = held.current.get(key);
      asking.current.add(key);
      try {
        const answer = await inTime(
          spinWheel(deckId, key, {
            off: last?.off ?? [],
            picked: last?.picked ?? [],
            last: last?.last ?? null,
            before: last?.before ?? [],
          }),
        );
        if (asked !== round.current) return null;
        const { wheel } = receivedWheel({ wheel: answer });
        held.current = new Map(held.current).set(key, wheel);
        setWheels(held.current);
        failed.current.delete(key);
        onAnswered();
        return wheel;
      } catch {
        if (asked === round.current) {
          failed.current.add(key);
          onFailed();
        }
        return null;
      } finally {
        if (asked === round.current) asking.current.delete(key);
      }
    },
    [deckId, onFailed, onAnswered],
  );

  const entryStep = useCallback(
    (slide: number) => {
      const key = keyAt(slide);
      if (!enabled || key === undefined) return undefined;
      return wheels.get(key)?.last ? 1 : 0;
    },
    [enabled, keyAt, wheels],
  );
  const wheelAt = useCallback(
    (slide: number) => {
      const key = keyAt(slide);
      if (key === undefined) return null;
      return wheels.get(key) ?? unspun(key, slides[slide - 1].slots);
    },
    [keyAt, slides, wheels],
  );
  const next = useCallback(
    (slide: number) => {
      const key = keyAt(slide);
      if (key === undefined) return null;
      if (asking.current.has(key)) return Promise.resolve(false);
      if (failed.current.has(key)) return 'leave';
      if (held.current.get(key)?.last) return null;
      return ask(key).then((wheel) => wheel !== null);
    },
    [keyAt, ask],
  );
  const spin = useCallback(
    (slide: number) => {
      const key = keyAt(slide);
      const wheel = held.current.get(key ?? '');
      if (key === undefined || asking.current.has(key) || (wheel && turning(wheel)))
        return Promise.resolve(false);
      return ask(key).then((answer) => answer?.spin !== undefined);
    },
    [keyAt, ask],
  );

  const moved = useCallback(() => failed.current.clear(), []);

  return useMemo(
    () => (enabled ? { entryStep, wheelAt, next, spin, moved } : undefined),
    [enabled, entryStep, wheelAt, next, spin, moved],
  );
}
