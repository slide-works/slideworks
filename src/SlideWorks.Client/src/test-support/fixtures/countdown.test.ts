import countdownJson from '@contracts/screens/countdown.json' with { type: 'json' };
import { parseRelayedEvent } from '@slideworks/core/realtime/relayedEvent';
import { describe, expect, it } from 'vitest';
import type { Countdown, CountdownResume, SlideTimer } from '../../countdown/types';
import { runningHere } from './countdown';
import { audienceState } from './guestStates';

// The run-time half of the countdown fixtures' check: `satisfies` in countdown.ts checks field names and value kinds.
const keys = <T>(table: Record<keyof T, true>) => Object.keys(table).sort();
const sorted = (value: object) => Object.keys(value).sort();

const PRESENTER: (keyof Countdown)[] = [
  'key',
  'state',
  'limitMs',
  'setMs',
  'warnMs',
  'label',
  'chime',
];

describe('countdown.json', () => {
  it('holds a slide’s timer with every field', () => {
    expect(sorted(countdownJson.slide)).toEqual(
      keys<SlideTimer>({
        key: true,
        limitMs: true,
        warnMs: true,
        label: true,
        chime: true,
        start: true,
      }),
    );
  });

  it.each(Object.entries(countdownJson.presentation))(
    'gives a %s countdown a clock while it runs, else its time left',
    (_, countdown) => {
      const timed = countdown.state === 'running' ? 'clock' : 'leftMs';
      expect(sorted(countdown)).toEqual([...PRESENTER, timed].sort());
    },
  );

  it('resumes with leftMs and no clock', () => {
    expect(sorted(countdownJson.resume.countdown)).toEqual(
      keys<Omit<CountdownResume, 'soundBlocked'>>({
        key: true,
        state: true,
        limitMs: true,
        setMs: true,
        warnMs: true,
        label: true,
        chime: true,
        leftMs: true,
      }),
    );
  });

  it('gives a guest no key, chime or length set', () => {
    for (const countdown of Object.values(countdownJson.audience)) {
      expect(countdown).not.toHaveProperty('key');
      expect(countdown).not.toHaveProperty('chime');
      expect(countdown).not.toHaveProperty('setMs');
    }
  });

  it('is taken by the app’s relay on a guest’s state', () => {
    const state = audienceState({ countdown: runningHere() });

    expect(parseRelayedEvent(state)).toBe(state);
  });
});
