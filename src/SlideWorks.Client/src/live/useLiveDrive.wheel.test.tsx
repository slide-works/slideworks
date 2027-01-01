import { act, createElement, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AudienceControl } from '../player/Player';
import type { PlayerPosition } from '../player/parseHash';
import type { Presentation } from '../presentation/usePresentation';
import { presentationState } from '../test-support/fixtures/presenting';
import type { Wheel } from '../wheel/types';
import { WHEEL_FAILED } from '../wheel/presenter/useWheelCommands';
import { useLiveDrive } from './useLiveDrive';

// The presentation is driven by hand, so a test holds a move unanswered for as long as it likes.
const fake = vi.hoisted(() => ({ presentation: null as unknown }));
vi.mock('../presentation/usePresentation', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../presentation/usePresentation')>()),
  usePresentation: () => fake.presentation,
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const update = vi.fn<Presentation['update']>();
const setWheel = vi.fn<Presentation['setWheel']>();
const onError = vi.fn();
const clearError = vi.fn();
// Slide 4 is a quiz and slide 8 a wheel. Waited for: a move onto either, and the step that spins the wheel.
const waits = (from: PlayerPosition, to: PlayerPosition) =>
  from.slide !== to.slide
    ? to.slide === 4 || to.slide === 8
    : to.slide === 8 && from.step === 0 && to.step === 1;
const seed = { current: { slide: 8, step: 0 } };
const wheel: Wheel = { key: 'wheel-key', total: 3, on: 3, off: [], before: [] };

let root: Root;
let drive: AudienceControl | undefined;

function Probe() {
  const control = useLiveDrive('deck', true, seed, onError, waits, true, clearError);
  useEffect(() => {
    drive = control;
  });
  return null;
}

const present = (over: Partial<Presentation> = {}) => {
  fake.presentation = {
    status: 'live',
    state: presentationState({ slide: 8, step: 0, wheel }),
    update,
    setWheel,
    ...over,
  };
};
const show = () => act(async () => root.render(createElement(Probe)));
const to = (slide: number, step = 0) => ({ slide, step, black: false, skipDeepDives: false });

beforeEach(() => {
  vi.clearAllMocks();
  update.mockReturnValue(new Promise(() => {}));
  setWheel.mockResolvedValue(undefined);
  drive = undefined;
  present();
  root = createRoot(document.createElement('div'));
});

afterEach(() => act(() => root.unmount()));

describe('useLiveDrive wheel', () => {
  it('ends the wait when the connection drops, so the next press after it works', async () => {
    await show();
    await act(async () => drive!.send(to(8, 1)));
    await act(async () => drive!.send(to(9)));
    expect(update).toHaveBeenCalledExactlyOnceWith(to(8, 1));

    present({ status: 'reconnecting' });
    await show();
    present();
    await show();
    await act(async () => drive!.send(to(9)));

    expect(update).toHaveBeenCalledTimes(2);
    expect(update).toHaveBeenLastCalledWith(to(9));
  });

  it('gives the state’s wheel once joined, null when the slide is not one', async () => {
    present({ status: 'connecting', state: null });
    await show();
    expect(drive?.wheel).toBeUndefined();

    present();
    await show();
    expect(drive?.wheel).toEqual(wheel);

    present({ state: presentationState({ slide: 8, step: 0 }) });
    await show();
    expect(drive?.wheel).toBeNull();
  });

  describe.each([
    ['quiz', 4],
    ['wheel', 8],
  ])('going live on a %s', (_, own) => {
    // The state Go live starts: slide 1, which nobody has moved.
    const started = presentationState({
      slide: 1,
      step: 0,
      connected: [],
      timer: { state: 'notStarted', elapsedMs: 0 },
    });
    let answer: { resolve(): void; reject(): void };

    const goLive = async () => {
      update.mockReturnValue(
        new Promise((resolve, reject) => {
          answer = { resolve: () => resolve(), reject: () => reject(new Error('gone')) };
        }),
      );
      seed.current = { slide: own, step: 0 };
      present({ state: started });
      await show();
    };

    afterEach(() => {
      seed.current = { slide: 8, step: 0 };
    });

    it('draws the player’s own slide until the opening move is answered', async () => {
      await goLive();
      expect(update).toHaveBeenCalledExactlyOnceWith({ ...to(own), opening: true });
      expect(drive?.position).toEqual({ slide: own, step: 0 });
      // It is still waited for.
      await act(async () => drive!.send(to(9)));
      expect(update).toHaveBeenCalledTimes(1);

      present({ state: presentationState({ slide: own, step: 1, connected: [] }) });
      await act(async () => answer.resolve());
      await show();

      expect(drive?.position).toEqual({ slide: own, step: 1 });
    });

    it.each(['refused', 'failed'] as const)(
      'draws the state’s once the opening move is %s',
      async (how) => {
        await goLive();

        // A refusal answers with the state as it was.
        await act(async () => (how === 'failed' ? answer.reject() : answer.resolve()));

        expect(drive?.position).toEqual({ slide: 1, step: 0 });
        expect(onError).toHaveBeenCalledTimes(how === 'failed' ? 1 : 0);
      },
    );
  });

  it('takes a failed command’s message away after one that succeeds', async () => {
    setWheel.mockRejectedValueOnce(new Error('gone'));
    await show();
    await act(async () => drive!.setWheel!('spin', 'wheel-key'));
    expect(onError).toHaveBeenCalledExactlyOnceWith(WHEEL_FAILED);
    expect(clearError).not.toHaveBeenCalled();

    await act(async () => drive!.setWheel!('spin', 'wheel-key'));

    expect(clearError).toHaveBeenCalledExactlyOnceWith(WHEEL_FAILED);
  });

  it('sends a command and reports nothing when it succeeds', async () => {
    await show();

    await act(async () => drive!.setWheel!('takeOff', 'wheel-key', 2));

    expect(setWheel).toHaveBeenCalledExactlyOnceWith('takeOff', 'wheel-key', 2);
    expect(onError).not.toHaveBeenCalled();
  });

  it('reports a failed command with the wheel’s own words', async () => {
    setWheel.mockRejectedValue(new Error('gone'));
    await show();

    await act(async () => drive!.setWheel!('spin', 'wheel-key'));

    expect(onError).toHaveBeenCalledExactlyOnceWith(WHEEL_FAILED);
  });
});
