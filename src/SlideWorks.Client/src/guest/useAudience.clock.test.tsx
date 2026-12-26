import { act, createElement, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '../api/client';
import { audienceState, guestView } from '../test-support/fixtures/guestStates';
import { pollActivity } from '../test-support/fixtures/pollStates';
import { useAudience, type Audience } from './useAudience';

// A hub connection the test drives by hand, as in useAudience.test.tsx.
const fake = vi.hoisted(() => {
  const handlers: Record<string, (...args: unknown[]) => void> = {};
  const connection = {
    start: vi.fn(async () => undefined),
    stop: vi.fn(async () => undefined),
    state: 'Connected' as string,
    invoke: vi.fn(),
    on: vi.fn((name: string, handler: (...args: unknown[]) => void) => (handlers[name] = handler)),
    onreconnecting: vi.fn(),
    onreconnected: vi.fn(),
    onclose: vi.fn(),
  };
  return { connection, handlers };
});

vi.mock('../realtime/audienceConnection', () => ({
  createAudienceConnection: () => fake.connection,
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
const seen: { audiences: Audience[] } = { audiences: [] };
const latest = () => seen.audiences[seen.audiences.length - 1]!;
const initial = guestView('live');
// receivedAt is stamped over by the hook as the state arrives.
const clock = { closesAt: 1_030_000, limitMs: 60_000, now: 1_000_000, receivedAt: -1 };
const timed = pollActivity('open', { clock });

function Probe() {
  const audience = useAudience('482913', initial, () => 0);
  useEffect(() => {
    seen.audiences.push(audience);
  });
  return null;
}

const show = () => act(async () => void document.dispatchEvent(new Event('visibilitychange')));
const push = (value: unknown) => act(async () => void fake.handlers.audienceEvent!(value));

beforeEach(async () => {
  vi.clearAllMocks();
  seen.audiences = [];
  fake.connection.invoke.mockResolvedValue(audienceState({ seq: 50 }));
  root = createRoot(document.createElement('div'));
  await act(async () => root.render(createElement(Probe)));
});

afterEach(async () => {
  await act(() => root.unmount());
  vi.restoreAllMocks();
});

describe('useAudience clock', () => {
  it('reads the state again when the page shows again while a clock runs', async () => {
    await push(audienceState({ seq: 60, activity: timed }));
    const get = vi.spyOn(api, 'get').mockResolvedValue({
      ...initial,
      state: audienceState({
        seq: 61,
        activity: { ...timed, clock: { ...clock, now: 1_020_000 } },
      }),
    });

    await show();

    expect(get).toHaveBeenCalledExactlyOnceWith('/api/join/482913');
    expect(latest().state.activity?.clock).toMatchObject({ now: 1_020_000 });
    expect(latest().state.activity?.clock?.receivedAt).toEqual(expect.any(Number));
  });

  it('drops a read made in the language the guest has left, and reads again', async () => {
    await push(audienceState({ seq: 60, activity: timed }));
    let answer!: (view: unknown) => void;
    const get = vi
      .spyOn(api, 'get')
      .mockReturnValueOnce(new Promise((resolve) => (answer = resolve)))
      .mockReturnValue(new Promise(() => {}));
    await show();
    fake.connection.invoke.mockResolvedValue(audienceState({ seq: 61, activity: timed }));
    await act(() => latest().setLanguage('th'));

    // Newer by its seq, so only the language tells that it must not be applied.
    await act(async () => answer({ ...initial, state: audienceState({ seq: 99 }) }));

    expect(latest().state.seq).toBe(61);
    expect(get.mock.calls).toEqual([['/api/join/482913'], ['/th/api/join/482913']]);
  });

  it('reads nothing without a clock, or while the page is hidden', async () => {
    const get = vi.spyOn(api, 'get').mockResolvedValue(initial);
    await push(audienceState({ seq: 60, activity: pollActivity('open') }));
    await show();
    expect(get).not.toHaveBeenCalled();

    await push(audienceState({ seq: 61, activity: timed }));
    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    await show();
    expect(get).not.toHaveBeenCalled();

    // The same page showing is read, so the two above were not missed calls.
    visibility.mockReturnValue('visible');
    await show();
    expect(get).toHaveBeenCalledOnce();
  });
});
