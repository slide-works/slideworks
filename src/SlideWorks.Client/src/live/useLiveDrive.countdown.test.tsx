import { act, createElement, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { COUNTDOWN_FAILED } from '../countdown/CountdownSource';
import type { AudienceControl } from '../player/Player';
import type { Presentation } from '../presentation/usePresentation';
import { runningWith } from '../test-support/fixtures/countdown';
import { presentationState } from '../test-support/fixtures/presenting';
import { useLiveDrive } from './useLiveDrive';

// The presentation is driven by hand, so a test holds a move unanswered for as long as it likes.
const fake = vi.hoisted(() => ({
  presentation: null as unknown,
}));
vi.mock('../presentation/usePresentation', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../presentation/usePresentation')>()),
  usePresentation: () => fake.presentation,
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const update = vi.fn<Presentation['update']>();
const setCountdown = vi.fn<Presentation['setCountdown']>();
const onError = vi.fn();
const isQuiz = () => false;
const seed = { current: { slide: 8, step: 0 } };

let root: Root;
let drive: AudienceControl | undefined;

function Probe({ hasTimer }: { hasTimer: boolean }) {
  const control = useLiveDrive('deck', true, seed, onError, isQuiz, hasTimer);
  useEffect(() => {
    drive = control;
  });
  return null;
}

const present = (over: Partial<Presentation> = {}) => {
  fake.presentation = {
    status: 'live',
    state: presentationState({ slide: 8, step: 0, countdown: runningWith(90_000) }),
    update,
    setCountdown,
    ...over,
  };
};
const show = (hasTimer = true) => act(async () => root.render(createElement(Probe, { hasTimer })));
const to = (slide: number, step = 0) => ({ slide, step, black: false, skipDeepDives: false });

beforeEach(() => {
  vi.clearAllMocks();
  update.mockReturnValue(new Promise(() => {}));
  setCountdown.mockResolvedValue(undefined);
  seed.current = { slide: 8, step: 0 };
  drive = undefined;
  present();
  root = createRoot(document.createElement('div'));
});

afterEach(() => act(() => root.unmount()));

describe('useLiveDrive countdown', () => {
  it('gives the state’s countdown, settled, once joined', async () => {
    await show();

    expect(drive?.countdown?.label).toBe('Lab 1');
    expect(drive?.settled).toBe(true);
  });

  it('gives null when the presentation has no countdown', async () => {
    present({ state: presentationState() });

    await show();

    expect(drive?.countdown).toBeNull();
  });

  it.each([
    ['joining', { status: 'connecting', state: null }],
    ['refused', { status: 'refused' }],
  ] as const)('gives no countdown while %s', async (_, over) => {
    present(over);

    await show();

    expect(drive?.countdown).toBeUndefined();
  });

  it('is not settled while it draws another slide the hub has not answered for', async () => {
    await show();

    await act(async () => drive!.send(to(9)));

    expect(drive?.position).toEqual({ slide: 9, step: 0 });
    expect(drive?.settled).toBe(false);
  });

  it('stays settled while a step of the same slide is unanswered', async () => {
    await show();

    await act(async () => drive!.send(to(8, 1)));

    expect(drive?.position).toEqual({ slide: 8, step: 1 });
    expect(drive?.settled).toBe(true);
  });

  const untouched = () =>
    present({
      state: presentationState({
        slide: 1,
        step: 0,
        timer: { state: 'notStarted', elapsedMs: 0 },
        connected: [],
      }),
    });

  it('says opening on the move that seeds its position, in a deck with a timer only', async () => {
    untouched();
    await show();

    expect(update.mock.calls).toEqual([[expect.objectContaining({ slide: 8, opening: true })]]);
    expect(drive?.settled).toBe(false);

    await act(async () => drive!.send(to(9)));
    expect(update.mock.calls.at(-1)![0]).not.toHaveProperty('opening');
  });

  it('says nothing of the opening in a deck with no timer', async () => {
    untouched();

    await show(false);

    expect(update).toHaveBeenCalledOnce();
    expect(update.mock.calls[0]![0]).not.toHaveProperty('opening');
  });

  it('sends a command and reports nothing when it succeeds', async () => {
    await show();

    await act(async () => drive!.setCountdown!('pause', 'key'));

    expect(setCountdown).toHaveBeenCalledExactlyOnceWith('pause', 'key');
    expect(onError).not.toHaveBeenCalled();
  });

  it('reports a failed command with the countdown’s own words', async () => {
    setCountdown.mockRejectedValue(new Error('gone'));
    await show();

    await act(async () => drive!.setCountdown!('pause', 'key'));

    expect(onError).toHaveBeenCalledExactlyOnceWith(COUNTDOWN_FAILED);
  });
});
