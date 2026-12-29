import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { pausedWith, readyCountdown, runningWith } from '../../test-support/fixtures/countdown';
import { receivedCountdown } from '../received';
import type { Countdown } from '../types';
import { CountdownSound } from './CountdownSound';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const OTHER_KEY = 'ffffffffffffffffffffffffffffffff';

// What the fake browser lets the page do, and what the page did with it.
const sound = {
  allowed: true,
  contexts: [] as FakeAudioContext[],
  notes: [] as { at: number; stop: number }[],
};

// Two notes make one chime.
const chimes = () => sound.notes.length / 2;

class FakeAudioContext extends EventTarget {
  state = 'suspended';
  currentTime = 0;
  destination = {};
  constructor() {
    super();
    sound.contexts.push(this);
  }
  private refuse?: () => void;
  resume() {
    // A browser that blocks sound leaves the promise unanswered, here until the context closes.
    if (!sound.allowed) return new Promise<void>((_, reject) => (this.refuse = () => reject()));
    this.state = 'running';
    this.dispatchEvent(new Event('statechange'));
    return Promise.resolve();
  }
  close() {
    this.state = 'closed';
    this.refuse?.();
    return Promise.resolve();
  }
  createOscillator() {
    const note = { at: 0, stop: 0 };
    return {
      frequency: { value: 0 },
      connect: () => {},
      start: (at: number) => {
        note.at = at;
        sound.notes.push(note);
      },
      stop: (at: number) => (note.stop = at),
    };
  }
  createGain() {
    const ramp = () => {};
    return {
      gain: {
        setValueAtTime: ramp,
        linearRampToValueAtTime: ramp,
        exponentialRampToValueAtTime: ramp,
      },
      connect: () => {},
    };
  }
}

type Props = Parameters<typeof CountdownSound>[0];

let root: Root;
let container: HTMLElement;
let props: Props;

async function show(over: Partial<Props>) {
  props = { ...props, ...over };
  await act(async () => {
    root.render(createElement(CountdownSound, props));
  });
}

// Tick by tick, so React draws between them as it does in a browser.
async function run(ms: number) {
  for (let gone = 0; gone < ms; gone += 100) {
    await act(async () => void (await vi.advanceTimersByTimeAsync(100)));
  }
}

// A countdown with leftMs to go that has just arrived, chime on.
const arriving = (leftMs: number, over: Partial<Countdown> = {}) =>
  receivedCountdown({ countdown: { ...runningWith(leftMs), chime: true, ...over } }).countdown!;

const notice = () => container.querySelector('[data-testid="player-chime-blocked"]');

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance', 'Date'] });
  vi.stubGlobal('matchMedia', () => ({
    matches: false,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
  vi.stubGlobal('AudioContext', FakeAudioContext);
  Object.assign(sound, { allowed: true, contexts: [], notes: [] });
  container = document.body.appendChild(document.createElement('div'));
  root = createRoot(container);
  props = { countdown: null, deckHasChime: true, alone: false };
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('CountdownSound', () => {
  it('CountdownSound_WhenTheTimeRunsOut_ShouldChimeOnceInUnderASecondAndAHalf', async () => {
    await show({ countdown: arriving(3000) });
    await run(2900);
    expect(chimes()).toBe(0);

    await run(60_000);

    expect(chimes()).toBe(1);
    expect(Math.max(...sound.notes.map((note) => note.stop))).toBeLessThan(1.5);
  });

  it('CountdownSound_WhenANewStateSaysTheSameZero_ShouldNotChimeAgain', async () => {
    await show({ countdown: arriving(3000) });
    await run(3100);

    await show({ countdown: arriving(0) });
    // A state that was a moment on its way has a little time left.
    await show({ countdown: arriving(300) });
    await run(1000);
    await show({});

    expect(chimes()).toBe(1);
  });

  it('CountdownSound_WhenAMinuteIsAddedAtZeroAndRunsOut_ShouldChimeAgain', async () => {
    await show({ countdown: arriving(3000) });
    await run(3100);

    await show({ countdown: arriving(60_000) });
    await run(60_100);

    expect(chimes()).toBe(2);
  });

  it.each([0, -3000])(
    'CountdownSound_WhenTheCountdownIsAlreadyUpAsItArrives_ShouldNotChime (%s ms)',
    async (leftMs) => {
      await show({ countdown: arriving(leftMs) });
      await run(2000);

      expect(chimes()).toBe(0);
    },
  );

  it('CountdownSound_WhenAnOldClockIsFirstGivenAfterItRanOut_ShouldNotChime', async () => {
    // What is drawn first is a tick from before this clock arrived, with time left.
    const old = arriving(50_000);
    await run(120_000);

    await show({ countdown: old });
    await run(2000);

    expect(chimes()).toBe(0);
  });

  it('CountdownSound_WhenASecondCountdownStarts_ShouldNotChime', async () => {
    await show({ countdown: arriving(3000) });

    await show({ countdown: arriving(60_000, { key: OTHER_KEY }) });
    await run(3100);

    expect(chimes()).toBe(0);
  });

  it('CountdownSound_WhenAnotherSlidesCountdownIsUpInItsPlace_ShouldNotChime', async () => {
    await show({ countdown: arriving(3000) });

    await show({ countdown: arriving(0, { key: OTHER_KEY }) });

    expect(chimes()).toBe(0);
  });

  it.each([
    ['cleared', null],
    ['reset', { ...readyCountdown(), chime: true }],
    ['paused', { ...pausedWith(2000), chime: true }],
  ])('CountdownSound_WhenItIs%sBeforeZero_ShouldNotChime', async (_, countdown) => {
    await show({ countdown: arriving(3000) });
    await run(1000);

    await show({ countdown });
    await run(60_000);

    expect(chimes()).toBe(0);
  });

  it('CountdownSound_WhenAReconnectFindsItRanOutLongBeforeExpected_ShouldNotChime', async () => {
    await show({ countdown: arriving(600_000) });
    await run(30_000);

    await show({ countdown: arriving(0) });

    expect(chimes()).toBe(0);
  });

  it.each([
    [4000, 1],
    [6000, 0],
  ])(
    'CountdownSound_WhenATabsTimersWakeLate_ShouldChimeOnlyWithinFiveSeconds (%s ms late)',
    async (late, expected) => {
      await show({ countdown: arriving(60_000) });
      // The clock jumps without running the timers, as a slowed tab's does; the tab then shows again.
      const now = performance.now();
      const spy = vi.spyOn(performance, 'now').mockReturnValue(now + 60_000 + late);

      await act(async () => void document.dispatchEvent(new Event('visibilitychange')));

      expect(chimes()).toBe(expected);
      spy.mockRestore();
    },
  );

  it('CountdownSound_WhenTheCountdownsChimeIsOff_ShouldNotChime', async () => {
    await show({ countdown: arriving(3000, { chime: false }) });
    await run(4000);

    expect(chimes()).toBe(0);
  });

  it('CountdownSound_WhenNeitherTheDeckNorTheCountdownHasAChime_ShouldAskForNoAudio', async () => {
    const report = vi.fn();
    await show({ deckHasChime: false, countdown: arriving(3000, { chime: false }), report });
    await run(4000);

    expect(sound.contexts).toEqual([]);
    expect(report).not.toHaveBeenCalled();
  });

  it('CountdownSound_WhenOnlyTheRunningCountdownHasAChime_ShouldStillChime', async () => {
    await show({ deckHasChime: false, countdown: arriving(3000) });
    await run(4000);

    expect(chimes()).toBe(1);
  });

  it('CountdownSound_WhenSoundIsAllowed_ShouldReportItOnceAndAgainAfterEachJoin', async () => {
    const report = vi.fn();
    await show({ report });
    await run(2000);
    await show({ countdown: arriving(3000) });
    expect(report.mock.calls).toEqual([[false]]);

    // The connection drops and joins again.
    await show({ report: undefined });
    await show({ report });

    expect(report.mock.calls).toEqual([[false], [false]]);
  });

  it('CountdownSound_WhenSoundIsBlockedThenClicked_ShouldReportBothAndChime', async () => {
    sound.allowed = false;
    const report = vi.fn();
    await show({ report, countdown: arriving(60_000) });
    expect(report).not.toHaveBeenCalled();
    await run(1000);
    expect(report.mock.calls).toEqual([[true]]);
    expect(notice()).toBeNull();

    sound.allowed = true;
    await act(async () => void document.body.click());
    await run(60_000);

    expect(report.mock.calls).toEqual([[true], [false]]);
    expect(chimes()).toBe(1);
  });

  it('CountdownSound_WhenBlockedAtZero_ShouldPlayNothingThenOrLater', async () => {
    sound.allowed = false;
    await show({ countdown: arriving(3000) });
    await run(4000);

    sound.allowed = true;
    await act(async () => void document.body.click());
    await run(4000);

    expect(chimes()).toBe(0);
  });

  it('CountdownSound_WhenAloneAndBlocked_ShouldAskForAClickUntilAKeyAllowsIt', async () => {
    sound.allowed = false;
    await show({ alone: true });
    await run(1000);
    expect(notice()?.textContent).toBe('Click once so the chime can play.');

    sound.allowed = true;
    await act(async () => void window.dispatchEvent(new KeyboardEvent('keydown', { key: 'c' })));

    expect(notice()).toBeNull();
  });

  it('CountdownSound_WhenTheChimeGoesWhileAResumeWaits_ShouldNotAskForAClick', async () => {
    sound.allowed = false;
    await show({ alone: true });
    await run(1000);

    // Closing the context answers the waiting resume().
    await show({ deckHasChime: false });

    expect(notice()).toBeNull();
  });

  it('CountdownSound_WhenTheBrowserHasNoWebAudio_ShouldReportBlockedAndNotThrow', async () => {
    vi.stubGlobal('AudioContext', undefined);
    const report = vi.fn();
    await show({ report, countdown: arriving(3000) });

    await run(4000);
    await act(async () => void document.body.click());

    expect(report.mock.calls).toEqual([[true]]);
  });
});
