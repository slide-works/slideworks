import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../api/client';
import { talk } from '../../test-support/fixtures/talkResults';
import { useTalk } from './useTalk';

const api = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock('../../api/client', async (original) => ({
  ...(await original<typeof import('../../api/client')>()),
  api,
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let seen: ReturnType<typeof useTalk>;

function Probe({ id, onEnded = () => undefined }: { id: string | null; onEnded?: () => void }) {
  const result = useTalk('d1', id, onEnded);
  // eslint-disable-next-line react-hooks/globals
  seen = result;
  return null;
}

it('asks for nothing without a talk, then counts each answer accepted', async () => {
  api.get.mockImplementation(() => Promise.resolve({ ...talk }));
  const root = createRoot(document.createElement('div'));

  await act(async () => root.render(<Probe id={null} />));
  expect(api.get).not.toHaveBeenCalled();
  expect(seen).toMatchObject({ state: 'loading', readAt: 0 });

  await act(async () => root.render(<Probe id="t1" />));
  expect(api.get).toHaveBeenCalledExactlyOnceWith('/api/decks/d1/results/t1');
  expect(seen).toMatchObject({ state: 'loaded', readAt: 1 });

  await act(async () => seen.retry());
  expect(seen).toMatchObject({ state: 'loaded', readAt: 2 });

  api.get.mockImplementation(() => Promise.reject(new TypeError('offline')));
  await act(async () => seen.retry());
  expect(api.get).toHaveBeenCalledTimes(3);
  expect(seen).toMatchObject({ state: 'loaded', readAt: 2 });
  await act(() => root.unmount());
});

describe('a running talk', () => {
  const running = () => ({ ...talk, live: true });
  const ended = () => ({ ...talk, live: false });
  let root: ReturnType<typeof createRoot>;
  const onEnded = vi.fn();

  const show = (id = 't1') => act(async () => root.render(<Probe id={id} onEnded={onEnded} />));
  const pass = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
  let visibility: 'visible' | 'hidden' = 'visible';
  const turn = (to: typeof visibility) => {
    visibility = to;
    return act(async () => void document.dispatchEvent(new Event('visibilitychange')));
  };
  // The next read is answered when the test says so.
  function hold() {
    let resolve: (value: unknown) => void = () => undefined;
    api.get.mockImplementationOnce(() => new Promise((done) => (resolve = done)));
    return (value: unknown) => act(async () => resolve(value));
  }

  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibility);
    visibility = 'visible';
    onEnded.mockReset();
    api.get.mockReset();
    api.get.mockImplementation(() => Promise.resolve(running()));
    root = createRoot(document.createElement('div'));
  });

  afterEach(async () => {
    await act(() => root.unmount());
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('useTalk_WhenLive_ShouldReadAgainAfterTenSeconds', async () => {
    await show();

    await pass(9_999);
    expect(api.get).toHaveBeenCalledTimes(1);
    const answer = hold();
    await pass(1);
    expect(api.get).toHaveBeenCalledTimes(2);

    // Never two at once: a slow answer is waited for, and the 10 seconds start when it is there.
    await pass(60_000);
    expect(api.get).toHaveBeenCalledTimes(2);
    await answer(running());
    expect(seen).toMatchObject({ readAt: 2 });
    await pass(9_999);
    expect(api.get).toHaveBeenCalledTimes(2);
    await pass(1);
    expect(api.get).toHaveBeenCalledTimes(3);
  });

  it('useTalk_WhenTheTalkHasEnded_ShouldReadItOnce', async () => {
    api.get.mockImplementation(() => Promise.resolve(ended()));
    await show();

    await pass(60_000);
    await turn('hidden');
    await turn('visible');

    expect(api.get).toHaveBeenCalledTimes(1);
    expect(onEnded).not.toHaveBeenCalled();
  });

  it('useTalk_WhenTheTabIsHidden_ShouldWait', async () => {
    await show();
    await turn('hidden');

    await pass(60_000);
    expect(api.get).toHaveBeenCalledTimes(1);

    const answer = hold();
    await turn('visible');
    expect(api.get).toHaveBeenCalledTimes(2);

    // Hidden and shown with a request on its way: nothing is started.
    await turn('hidden');
    await turn('visible');
    await pass(60_000);
    expect(api.get).toHaveBeenCalledTimes(2);
    await answer(running());
    await pass(10_000);
    expect(api.get).toHaveBeenCalledTimes(3);
  });

  it('useTalk_WhenTheAnswerComesToAHiddenTab_ShouldReadOnceItShows', async () => {
    await show();
    const answer = hold();
    await pass(10_000);
    await turn('hidden');
    await answer(running());
    await pass(60_000);
    expect(api.get).toHaveBeenCalledTimes(2);

    await turn('visible');

    expect(api.get).toHaveBeenCalledTimes(3);
  });

  it('useTalk_WhenShownWithTheTimerRunning_ShouldReadAtOnceAndKeepOneTimer', async () => {
    await show();
    await pass(5_000);

    await turn('visible');
    expect(api.get).toHaveBeenCalledTimes(2);

    await pass(9_999);
    expect(api.get).toHaveBeenCalledTimes(2);
    await pass(1);
    expect(api.get).toHaveBeenCalledTimes(3);
  });

  it.each([401, 403, 404])(
    'useTalk_WhenAccessIsTakenAway_ShouldClearTheAnswers (%i)',
    async (status) => {
      await show();
      api.get.mockImplementation(() => Promise.reject(new ApiError('No', status)));

      await pass(10_000);

      expect(seen).toMatchObject({ state: 'failed', status });
      expect(seen).not.toHaveProperty('value');
      await pass(60_000);
      await turn('visible');
      expect(api.get).toHaveBeenCalledTimes(2);
    },
  );

  it('useTalk_WhenARefreshFailsTwice_ShouldKeepTheAnswersAndTryAgain', async () => {
    await show();
    api.get
      .mockImplementationOnce(() => Promise.reject(new ApiError('Broken', 500)))
      .mockImplementationOnce(() => Promise.reject(new TypeError('offline')));

    for (const calls of [2, 3]) {
      await pass(10_000);
      expect(api.get).toHaveBeenCalledTimes(calls);
      expect(seen).toMatchObject({ state: 'loaded', readAt: 1 });
    }
    await pass(10_000);

    expect(seen).toMatchObject({ state: 'loaded', readAt: 2 });
  });

  it('useTalk_WhenTheTalkEnds_ShouldSayItOnce', async () => {
    await show();
    expect(onEnded).not.toHaveBeenCalled();
    api.get.mockImplementation(() => Promise.resolve(ended()));

    await pass(10_000);
    await pass(60_000);
    await turn('visible');
    await act(async () => seen.retry());

    expect(onEnded).toHaveBeenCalledTimes(1);
    // The one above is the retry; the timer and the tab started nothing.
    expect(api.get).toHaveBeenCalledTimes(3);
  });

  it('useTalk_WhenLeft_ShouldStopTheTimer', async () => {
    await show();

    await act(() => root.unmount());
    await pass(60_000);
    await turn('visible');

    expect(api.get).toHaveBeenCalledTimes(1);
  });

  it('useTalk_WhenTheTalkChangesDuringARefresh_ShouldDropTheLateAnswer', async () => {
    await show();
    const late = hold();
    await pass(10_000);
    const other = hold();
    await show('t2');
    await late(ended());

    expect(seen.state).toBe('loading');
    expect(onEnded).not.toHaveBeenCalled();
    // The late answer doesn't free the way for a second request beside the new talk's.
    await turn('visible');
    await pass(60_000);
    expect(api.get).toHaveBeenCalledTimes(3);
    await other({ ...running(), id: 't2' });
    await pass(10_000);
    expect(api.get.mock.calls.slice(2)).toEqual([
      ['/api/decks/d1/results/t2'],
      ['/api/decks/d1/results/t2'],
    ]);
  });
});
