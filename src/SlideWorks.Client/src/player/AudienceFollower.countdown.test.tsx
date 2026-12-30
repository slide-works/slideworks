import { act, createElement, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Presentation } from '../presentation/usePresentation';
import { runningWith } from '../test-support/fixtures/countdown';
import { presentationState } from '../test-support/fixtures/presenting';
import { deckPlay } from '../test-support/fixtures/screens';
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

const setCountdown = vi.fn<Presentation['setCountdown']>();
let root: Root;
let container: HTMLElement;

const control = () => fake.audience as AudienceControl | undefined;
const show = (over: Partial<Presentation> = {}) => {
  fake.presentation = {
    status: 'live',
    state: presentationState({ countdown: runningWith(90_000) }),
    update: vi.fn(),
    setCountdown,
    ...over,
  };
  return act(async () => root.render(createElement(AudienceFollower, { deck: deckPlay })));
};
const send = () => act(async () => control()!.setCountdown!('pause', 'key'));
const problem = () => container.querySelector('[data-testid="audience-error"]')?.textContent;

beforeEach(() => {
  vi.clearAllMocks();
  container = document.createElement('div');
  root = createRoot(container);
});

afterEach(() => act(() => root.unmount()));

describe('AudienceFollower countdown', () => {
  it('gives no countdown before the join, then the state’s, then null', async () => {
    await show({ status: 'connecting', state: null });
    expect(control()?.countdown).toBeUndefined();

    await show();
    expect(control()?.countdown?.label).toBe('Lab 1');

    await show({ state: presentationState({ seq: 43 }) });
    expect(control()?.countdown).toBeNull();
  });

  it('gives nothing at all once a joined window is refused', async () => {
    await show();

    await show({ status: 'refused' });

    expect(control()).toBeUndefined();
  });

  it('shows the countdown’s words when a command fails, until one succeeds', async () => {
    await show();
    setCountdown.mockRejectedValueOnce(new Error('gone'));

    await send();
    expect(problem()).toBe("Couldn't change the countdown. Check your connection and try again.");

    setCountdown.mockResolvedValueOnce(undefined);
    await send();
    expect(problem()).toBeUndefined();
    expect(setCountdown).toHaveBeenLastCalledWith('pause', 'key');
  });
});
