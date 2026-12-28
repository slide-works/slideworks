import { describe, expect, it } from 'vitest';
import { stripLine } from './stripLine';

const MIN = 60_000;

describe('stripLine', () => {
  it('stripLine_WhenReady_ShouldSayReadyWithTheFullTime', () => {
    expect(stripLine('ready', 25 * MIN)).toEqual({
      text: 'Countdown · ready, 25:00',
      spoken: 'Countdown, ready, 25 minutes',
    });
  });

  it('stripLine_WhenRunning_ShouldSayTheTimeLeft', () => {
    expect(stripLine('running', 18 * MIN + 41_200)).toEqual({
      text: 'Countdown · 18:42 left',
      spoken: 'Countdown, 18 minutes 42 seconds left',
    });
  });

  it('stripLine_WhenInTheLastPhase_ShouldSayTheTimeLeft', () => {
    expect(stripLine('last', 47_000)).toEqual({
      text: 'Countdown · 0:47 left',
      spoken: 'Countdown, 47 seconds left',
    });
  });

  it('stripLine_WhenPaused_ShouldSayWhereItStopped', () => {
    expect(stripLine('paused', 12 * MIN + 8_000)).toEqual({
      text: 'Countdown · paused at 12:08',
      spoken: 'Countdown, paused at 12 minutes 8 seconds',
    });
  });

  it('stripLine_WhenUp_ShouldSayTimesUp', () => {
    expect(stripLine('up', 0)).toEqual({
      text: 'Countdown · time’s up',
      spoken: 'Countdown, time’s up',
    });
  });

  it('stripLine_WhenOverAnHourOrOneOfAUnit_ShouldSayTheWordsInTheSingular', () => {
    expect(stripLine('running', 61 * MIN + 1000).spoken).toBe(
      'Countdown, 1 hour 1 minute 1 second left',
    );
  });
});
