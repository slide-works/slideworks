import countdownJson from '@contracts/screens/countdown.json' with { type: 'json' };
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  countdownResume,
  pausedCountdown,
  readyCountdown,
  runningCountdown,
  runningWith,
  upCountdown,
} from '../test-support/fixtures/countdown';
import { receivedCountdown, resumedCountdown } from './received';

describe('receivedCountdown', () => {
  beforeEach(() => {
    vi.spyOn(performance, 'now').mockReturnValue(5_000);
  });
  afterEach(() => vi.restoreAllMocks());

  it('ReceivedCountdown_WhenRunning_ShouldStampTheClockWithNow', () => {
    const record = { seq: 3, countdown: runningCountdown() };

    const stamped = receivedCountdown(record);

    expect(stamped.countdown.clock).toEqual({ ...record.countdown.clock, receivedAt: 5_000 });
    expect(stamped.seq).toBe(3);
  });

  it.each([
    ['there is no countdown', {}],
    ['it is ready', { countdown: readyCountdown() }],
    ['it is paused', { countdown: pausedCountdown() }],
  ])('ReceivedCountdown_When_%s_ShouldReturnTheSameObject', (_, record) => {
    expect(receivedCountdown(record)).toBe(record);
  });
});

describe('resumedCountdown', () => {
  let now = 0;
  beforeEach(() => {
    vi.spyOn(performance, 'now').mockImplementation(() => now);
  });
  afterEach(() => vi.restoreAllMocks());

  const arrived = (countdown: ReturnType<typeof runningCountdown>) => {
    now = 1_000.25;
    return receivedCountdown({ countdown }).countdown;
  };

  it('ResumedCountdown_WhenRunning_ShouldCarryWhatIsLeftNowInWholeMsAndNoClock', () => {
    const held = arrived(runningWith(90_000));
    now += 30_000.5;

    const resumed = resumedCountdown(held);

    expect(resumed.leftMs).toBe(59_999);
    expect(resumed).not.toHaveProperty('clock');
    expect(Object.keys(resumed).sort()).toEqual(Object.keys(countdownResume()).sort());
  });

  it('ResumedCountdown_WhenTimeIsUp_ShouldCarryZero', () => {
    const held = arrived(upCountdown());

    expect(resumedCountdown(held).leftMs).toBe(0);
  });

  it('ResumedCountdown_WhenPaused_ShouldCarryItsTimeLeft', () => {
    now = 90_000;

    expect(resumedCountdown(pausedCountdown())).toEqual({
      ...pausedCountdown(),
      leftMs: countdownJson.presentation.paused.leftMs,
    });
  });
});
