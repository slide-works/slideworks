import { act, createElement, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AudienceControl } from '../player/Player';
import type { PlayerPosition } from '../player/parseHash';
import type { PresentationConnection } from '../presentation/types';
import { clientId, type Presentation } from '../presentation/usePresentation';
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
// The step that spins the wheel of slide 8 is the one move waited for.
const waits = (from: PlayerPosition, to: PlayerPosition) =>
  from.slide === 8 && to.slide === 8 && from.step === 0 && to.step === 1;
const seed = { current: { slide: 8, step: 0 } };
const wheel: Wheel = { key: 'wheel-key', total: 3, on: 3, off: [], before: [] };

let root: Root;
let drive: AudienceControl | undefined;

function Probe() {
  const control = useLiveDrive('deck', true, seed, onError, waits, true);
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

const connection = (
  role: PresentationConnection['role'],
  id: string = role,
): PresentationConnection => ({ clientId: id, role, label: role });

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
    expect(drive?.alone).toBeUndefined();

    present();
    await show();
    expect(drive?.wheel).toEqual(wheel);

    present({ state: presentationState({ slide: 8, step: 0 }) });
    await show();
    expect(drive?.wheel).toBeNull();
  });

  it.each([
    ['this player only', [connection('presenter', clientId())], true],
    ['another big screen', [connection('presenter', clientId()), connection('audience')], true],
    [
      'a second presenter window',
      [connection('presenter', clientId()), connection('presenter')],
      false,
    ],
    ['a phone', [connection('presenter', clientId()), connection('phone')], false],
  ])('says whether it is alone with %s', async (_, connected, alone) => {
    present({ state: presentationState({ slide: 8, step: 0, connected }) });

    await show();

    expect(drive?.alone).toBe(alone);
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
