import { act, createElement, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WHEEL_FAILED } from '../wheel/presenter/useWheelCommands';
import type { PresentationConnection } from '../presentation/types';
import type { Presentation } from '../presentation/usePresentation';
import { presentationState } from '../test-support/fixtures/presenting';
import { deckPlay } from '../test-support/fixtures/screens';
import type { Wheel } from '../wheel/types';
import { AudienceFollower } from './AudienceFollower';
import type { AudienceControl } from './Player';

// The follower's two sides by hand: the presentation it reads and the control it gives the player.
const fake = vi.hoisted(() => ({ presentation: null as unknown, audience: undefined as unknown }));
vi.mock('../presentation/usePresentation', () => ({
  usePresentation: () => fake.presentation,
}));
vi.mock('./Player', () => ({
  Player: ({ audience, notice }: { audience: unknown; notice: ReactNode }) => {
    fake.audience = audience;
    return notice;
  },
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const setWheel = vi.fn<Presentation['setWheel']>();
const wheel: Wheel = { key: 'wheel-key', total: 3, on: 3, off: [], before: [] };
let root: Root;
let container: HTMLElement;

const control = () => fake.audience as AudienceControl | undefined;
const show = (over: Partial<Presentation> = {}) => {
  fake.presentation = {
    status: 'live',
    state: presentationState({ wheel }),
    update: vi.fn(),
    setWheel,
    ...over,
  };
  return act(async () => root.render(createElement(AudienceFollower, { deck: deckPlay })));
};
const problem = () => container.querySelector('[data-testid="audience-error"]')?.textContent;
const connection = (role: PresentationConnection['role']): PresentationConnection => ({
  clientId: role,
  role,
  label: role,
});

beforeEach(() => {
  vi.clearAllMocks();
  container = document.createElement('div');
  root = createRoot(container);
});

afterEach(() => act(() => root.unmount()));

describe('AudienceFollower wheel', () => {
  it('gives no wheel before the join, then the state’s, then null', async () => {
    await show({ status: 'connecting', state: null });
    expect(control()?.wheel).toBeUndefined();
    expect(control()?.alone).toBeUndefined();

    await show();
    expect(control()?.wheel).toEqual(wheel);

    await show({ state: presentationState({ seq: 43 }) });
    expect(control()?.wheel).toBeNull();
  });

  it.each([
    ['other big screens', [connection('audience')], true],
    ['a presenter window', [connection('audience'), connection('presenter')], false],
    ['a phone', [connection('audience'), connection('phone')], false],
  ])('says whether it is alone with %s', async (_, connected, alone) => {
    await show({ state: presentationState({ connected }) });

    expect(control()?.alone).toBe(alone);
  });

  it('shows a failed command, and clears it after one that succeeds', async () => {
    setWheel.mockRejectedValueOnce(new Error('gone')).mockResolvedValueOnce(undefined);
    await show();

    await act(async () => control()!.setWheel!('spin', 'wheel-key'));
    expect(problem()).toBe(WHEEL_FAILED);

    await act(async () => control()!.setWheel!('spin', 'wheel-key'));
    expect(problem()).toBeUndefined();
    expect(setWheel).toHaveBeenLastCalledWith('spin', 'wheel-key', undefined);
  });
});
