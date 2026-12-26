import { act, createElement, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nextProvider } from 'react-i18next';
import { createI18n } from '@slideworks/core/i18n';
import { ApiError } from '../../api/client';
import { useAppLanguage } from '../../i18n/AppLanguage';
import { FixedAppLanguage } from '../../test-support/FixedAppLanguage';
import { GuestLanguageContext } from '../../guest/language/GuestLanguageContext';
import {
  SLOW_JITTER_MS,
  THROTTLED_RETRY_MS,
  type AudiencePolls,
  type AudienceStatus,
} from '../../guest/useAudience';
import { guestPoll, pollActivity, pollTally } from '../../test-support/fixtures/pollStates';
import type { AnswerRequest, GuestPollView, PollActivity, PollTally } from '../types';
import { PollAnswerLive } from './PollAnswerLive';
import { usePollAnswer, type PollAnswer } from './usePollAnswer';
import type { AnswerOutcome } from './pollApi';

const api = vi.hoisted(() => ({ getGuestPoll: vi.fn(), putPollAnswer: vi.fn() }));
vi.mock('./pollApi', () => api);

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const CODE = '482913';
const ROUND = '0b7c6a52-1f0e-4f43-9d3a-5a1c2e8b7d10';
const NETWORK = 'Your phone couldn’t reach the talk. Check your connection, then try again.';
const NOT_ANSWERED = new Error(
  "Failed to invoke 'WatchPoll' due to an error on the server. HubException: not_answered",
);

// A call the test answers when it chooses.
type Pending<T> = { resolve(value: T): void; reject(error: unknown): void };
function deferred<T>() {
  let pending!: Pending<T>;
  const promise = new Promise<T>((resolve, reject) => (pending = { resolve, reject }));
  return { promise, ...pending };
}

// The audience connection's poll channel, driven by hand: push hands a tally to every subscriber.
function fakePolls() {
  const listeners = new Set<(tally: PollTally) => void>();
  const order: string[] = [];
  const polls: AudiencePolls = {
    onTally: (listener) => {
      order.push('onTally');
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    watchPoll: vi.fn(() => {
      order.push('watchPoll');
      return Promise.resolve();
    }),
  };
  return {
    polls,
    order,
    get subscribers() {
      return listeners.size;
    },
    push: (tally: PollTally) => act(async () => listeners.forEach((listener) => listener(tally))),
  };
}

let root: Root;
let channel: ReturnType<typeof fakePolls>;
const seen: { answers: PollAnswer[] } = { answers: [] };
const latest = () => seen.answers[seen.answers.length - 1];

function Probe() {
  const answer = usePollAnswer();
  useEffect(() => {
    seen.answers.push(answer);
  });
  return null;
}

const view = (overrides: Partial<GuestPollView> = {}, activity?: Partial<PollActivity>) => {
  const base = guestPoll('notAnswered');
  return {
    ...base,
    tally: null,
    ...overrides,
    activity: { ...base.activity!, ...activity },
  } as GuestPollView;
};

const pickOne = (overrides: Partial<PollActivity> = {}) =>
  pollActivity('open', {
    pick: 'one',
    max: null,
    results: 'live',
    roomSeesCounts: true,
    ...overrides,
  });
const pickSeveral = (overrides: Partial<PollActivity> = {}) =>
  pollActivity('open', {
    pick: 'upTo',
    max: 2,
    results: 'live',
    roomSeesCounts: true,
    ...overrides,
  });

const accepted = (picks: number[], revision: number): AnswerOutcome => ({
  type: 'accepted',
  answer: { picks, revision },
});

// Answers each PUT as the server would for a guest with no other client: revision + 1.
const acceptEveryPut = () =>
  api.putPollAnswer.mockImplementation(async (_code: string, body: AnswerRequest) =>
    accepted(
      [...body.picks].sort((a, b) => a - b),
      body.revision + 1,
    ),
  );

const render = (
  activity: PollActivity,
  status: AudienceStatus = 'live',
  language: string | null = null,
) =>
  act(async () =>
    root.render(
      createElement(
        GuestLanguageContext,
        { value: language },
        createElement(PollAnswerLive, {
          code: CODE,
          activity,
          status,
          polls: channel.polls,
          children: createElement(Probe),
        }),
      ),
    ),
  );

const settle = () => act(async () => undefined);
const puts = () => api.putPollAnswer.mock.calls.map((call) => call[1] as AnswerRequest);

beforeEach(() => {
  vi.clearAllMocks();
  seen.answers = [];
  channel = fakePolls();
  api.getGuestPoll.mockResolvedValue(view());
  acceptEveryPut();
  root = createRoot(document.createElement('div'));
});

afterEach(async () => {
  await act(() => root.unmount());
});

describe('PollAnswerLive reads', () => {
  it('reads the poll and sends the answer in the phone language from the context', async () => {
    await render(pickOne(), 'live', 'th');
    expect(api.getGuestPoll).toHaveBeenCalledWith(CODE, 'th');

    await act(async () => latest().toggle(2));

    expect(api.putPollAnswer).toHaveBeenCalledWith(CODE, expect.anything(), 'th');
  });

  it('is loading from mount until the first read lands, then holds its mine, tally and joinedLate', async () => {
    const read = deferred<GuestPollView>();
    api.getGuestPoll.mockReturnValueOnce(read.promise);
    const activity = pickOne();

    await render(activity);
    expect(latest().state).toBe('loading');
    expect(api.getGuestPoll).toHaveBeenCalledWith(CODE, null);

    await act(async () =>
      read.resolve(
        view(
          {
            mine: { picks: [2], revision: 3 },
            tally: pollTally({ round: ROUND, answered: 9, counts: [1, 2, 5, 1] }),
          },
          activity,
        ),
      ),
    );

    expect(latest()).toMatchObject({
      state: 'idle',
      mine: { picks: [2], revision: 3 },
      picks: [2],
      tally: { round: ROUND, answered: 9, counts: [1, 2, 5, 1] },
      joinedLate: false,
      error: null,
    });
  });

  it('subscribes to tallies before the first read', async () => {
    const order: string[] = channel.order;
    api.getGuestPoll.mockImplementation(async () => {
      order.push('get');
      return view();
    });

    await render(pickOne());

    expect(order).toEqual(['onTally', 'get']);
  });

  it('reads again when the round, the phase or roomSeesCounts changes, and not for any other change', async () => {
    const activity = pickOne({ roomSeesCounts: false, results: 'afterClose' });
    await render(activity);
    expect(api.getGuestPoll).toHaveBeenCalledTimes(1);

    await render({ ...activity, question: 'Same poll, new object' });
    expect(api.getGuestPoll).toHaveBeenCalledTimes(1);

    await render({ ...activity, roomSeesCounts: true });
    expect(api.getGuestPoll).toHaveBeenCalledTimes(2);

    await render({ ...activity, roomSeesCounts: true, phase: 'closed' });
    expect(api.getGuestPoll).toHaveBeenCalledTimes(3);

    await render({ ...activity, round: 'round-2', number: 2 });
    expect(api.getGuestPoll).toHaveBeenCalledTimes(4);
  });

  it('a new round starts with no picks, no answer and no tally until its read lands', async () => {
    const activity = pickOne();
    api.getGuestPoll.mockResolvedValueOnce(
      view(
        {
          mine: { picks: [1], revision: 1 },
          tally: pollTally({ round: ROUND, counts: [1, 1, 0, 0] }),
        },
        activity,
      ),
    );
    await render(activity);
    expect(latest().mine).not.toBeNull();
    const next = deferred<GuestPollView>();
    api.getGuestPoll.mockReturnValueOnce(next.promise);

    await render({ ...activity, round: 'round-2', number: 2 });

    expect(latest()).toMatchObject({ picks: [], mine: null, tally: null, joinedLate: false });
  });

  it('reads again after a reconnect and is loading until that read lands', async () => {
    const activity = pickOne();
    await render(activity);
    await render(activity, 'reconnecting');
    expect(api.getGuestPoll).toHaveBeenCalledTimes(1);
    const reread = deferred<GuestPollView>();
    api.getGuestPoll.mockReturnValueOnce(reread.promise);

    await render(activity, 'live');

    expect(api.getGuestPoll).toHaveBeenCalledTimes(2);
    expect(latest().state).toBe('loading');
    await act(async () => reread.resolve(view({ mine: { picks: [3], revision: 2 } }, activity)));
    expect(latest()).toMatchObject({ state: 'idle', mine: { picks: [3], revision: 2 } });
  });

  it('applies only the newest read when two are out', async () => {
    const first = deferred<GuestPollView>();
    const second = deferred<GuestPollView>();
    api.getGuestPoll.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    const activity = pickOne({ roomSeesCounts: false });
    await render(activity);
    await render({ ...activity, roomSeesCounts: true });

    await act(async () => second.resolve(view({ mine: { picks: [1], revision: 2 } }, activity)));
    await act(async () => first.resolve(view({ mine: { picks: [0], revision: 1 } }, activity)));

    expect(latest().mine).toEqual({ picks: [1], revision: 2 });
  });

  it('a failed read is failed with a sentence for its code, or the network sentence when it never reached the server', async () => {
    api.getGuestPoll.mockRejectedValueOnce(new ApiError('too_many_attempts', 429));
    const activity = pickOne({ roomSeesCounts: false });
    await render(activity);
    expect(latest()).toMatchObject({
      state: 'failed',
      error: 'Too many tries from this network right now. Wait a moment, then try again.',
    });

    api.getGuestPoll.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    await render({ ...activity, roomSeesCounts: true });
    expect(latest()).toMatchObject({
      state: 'failed',
      error: 'Your phone couldn’t reach the talk. Check your connection, then try again.',
    });
  });
});

describe('PollAnswerLive pick one', () => {
  it('toggle sends at once with the current revision, and a second toggle replaces it with the next', async () => {
    const activity = pickOne();
    await render(activity);

    await act(async () => latest().toggle(2));
    expect(puts()).toEqual([{ round: ROUND, picks: [2], revision: 0 }]);
    expect(latest()).toMatchObject({
      state: 'idle',
      picks: [2],
      mine: { picks: [2], revision: 1 },
    });

    await act(async () => latest().toggle(0));
    expect(puts()).toEqual([
      { round: ROUND, picks: [2], revision: 0 },
      { round: ROUND, picks: [0], revision: 1 },
    ]);
    expect(latest()).toMatchObject({
      state: 'idle',
      picks: [0],
      mine: { picks: [0], revision: 2 },
    });
  });

  it('is sending while the PUT is out, and a tap meanwhile goes after it with the revision it returns', async () => {
    const out = deferred<AnswerOutcome>();
    api.putPollAnswer.mockReturnValueOnce(out.promise);
    await render(pickOne());

    await act(async () => latest().toggle(1));
    expect(latest()).toMatchObject({ state: 'sending', picks: [1] });
    await act(async () => latest().toggle(3));
    expect(puts()).toHaveLength(1);
    expect(latest().picks).toEqual([3]);

    await act(async () => out.resolve(accepted([1], 1)));

    expect(puts()).toEqual([
      { round: ROUND, picks: [1], revision: 0 },
      { round: ROUND, picks: [3], revision: 1 },
    ]);
    expect(latest()).toMatchObject({
      state: 'idle',
      picks: [3],
      mine: { picks: [3], revision: 2 },
    });
  });

  it('nothing is sent while loading or when the poll is not open', async () => {
    const read = deferred<GuestPollView>();
    api.getGuestPoll.mockReturnValueOnce(read.promise);
    const activity = pickOne();
    await render(activity);
    await act(async () => latest().toggle(1));
    await act(async () => read.resolve(view({}, activity)));

    await render({ ...activity, phase: 'closed' });
    await act(async () => latest().toggle(1));
    await act(async () => latest().send());

    expect(api.putPollAnswer).not.toHaveBeenCalled();
    expect(latest().picks).toEqual([]);
  });
});

describe('PollAnswerLive pick several', () => {
  it('toggle only selects, up to max, and send sends once', async () => {
    await render(pickSeveral());

    await act(async () => latest().toggle(3));
    await act(async () => latest().toggle(0));
    await act(async () => latest().toggle(1));
    expect(latest().picks).toEqual([0, 3]);
    await act(async () => latest().toggle(3));
    await act(async () => latest().toggle(1));
    expect(latest().picks).toEqual([0, 1]);
    expect(api.putPollAnswer).not.toHaveBeenCalled();

    await act(async () => latest().send());

    expect(puts()).toEqual([{ round: ROUND, picks: [0, 1], revision: 0 }]);
    expect(latest()).toMatchObject({
      state: 'idle',
      picks: [0, 1],
      mine: { picks: [0, 1], revision: 1 },
    });
  });

  it('a read that lands while picking keeps the picks on the phone', async () => {
    const activity = pickSeveral({ roomSeesCounts: false });
    await render(activity);
    await act(async () => latest().toggle(2));

    await render({ ...activity, roomSeesCounts: true });

    expect(latest().picks).toEqual([2]);
  });
});

describe('PollAnswerLive conflicts and failures', () => {
  it('a 409 keeps the picks and is conflict; send then uses the revision from current, and clear drops the unsent picks for what the server holds', async () => {
    const activity = pickSeveral();
    await render(activity);
    await act(async () => latest().toggle(1));
    await act(async () => latest().toggle(2));
    api.putPollAnswer.mockResolvedValueOnce({
      type: 'stale',
      current: view({ mine: { picks: [0], revision: 4 } }, activity),
    } satisfies AnswerOutcome);

    await act(async () => latest().send());
    expect(latest()).toMatchObject({
      state: 'conflict',
      picks: [1, 2],
      mine: { picks: [0], revision: 4 },
    });

    await act(async () => latest().send());
    expect(puts()[1]).toEqual({ round: ROUND, picks: [1, 2], revision: 4 });
    expect(latest()).toMatchObject({ state: 'idle', mine: { picks: [1, 2], revision: 5 } });

    api.putPollAnswer.mockResolvedValueOnce({
      type: 'stale',
      current: view({ mine: { picks: [3], revision: 6 } }, activity),
    } satisfies AnswerOutcome);
    await act(async () => latest().toggle(1));
    await act(async () => latest().send());
    expect(latest().state).toBe('conflict');

    await act(async () => latest().clear());

    expect(latest()).toMatchObject({
      state: 'idle',
      picks: [3],
      mine: { picks: [3], revision: 6 },
    });
    expect(api.putPollAnswer).toHaveBeenCalledTimes(3);
  });

  it('a refusal that is not a 409 is failed with a sentence for its code', async () => {
    api.putPollAnswer.mockRejectedValueOnce(new ApiError('too_many_answers', 429));
    await render(pickOne());

    await act(async () => latest().toggle(1));

    expect(latest()).toMatchObject({
      state: 'failed',
      error:
        'You’ve changed your answer a lot in the last minute. Wait a moment, then send it again.',
      picks: [1],
      mine: null,
    });
  });

  it('a 400 with no error field is failed with the generic sentence', async () => {
    api.putPollAnswer.mockRejectedValueOnce(new ApiError('Request failed (400)', 400));
    await render(pickOne());

    await act(async () => latest().toggle(1));

    expect(latest()).toMatchObject({
      state: 'failed',
      error: 'Something went wrong on our side. Try again in a moment.',
    });
  });
});

describe('PollAnswerLive offline', () => {
  it('a pick made while reconnecting is queued, and sent after the re-read when the round is still open', async () => {
    const activity = pickOne();
    await render(activity);
    await render(activity, 'reconnecting');

    await act(async () => latest().toggle(2));
    expect(latest()).toMatchObject({ state: 'queued', picks: [2] });
    expect(api.putPollAnswer).not.toHaveBeenCalled();

    api.getGuestPoll.mockResolvedValueOnce(view({}, activity));
    await render(activity, 'live');

    expect(api.getGuestPoll).toHaveBeenCalledTimes(2);
    expect(puts()).toEqual([{ round: ROUND, picks: [2], revision: 0 }]);
    expect(latest()).toMatchObject({ state: 'idle', mine: { picks: [2], revision: 1 } });
  });

  it('a queued pick is dropped as failed when the round closed while the phone was away', async () => {
    const activity = pickOne();
    await render(activity);
    await render(activity, 'reconnecting');
    await act(async () => latest().toggle(2));

    const closed = { ...activity, phase: 'closed' as const };
    api.getGuestPoll.mockResolvedValueOnce(view({}, closed));
    await render(closed, 'live');

    expect(api.putPollAnswer).not.toHaveBeenCalled();
    expect(latest()).toMatchObject({
      state: 'failed',
      error: 'The poll closed before your answer could be sent.',
      picks: [],
    });
  });

  it('a queued pick is never sent into a new round that started while the phone was away', async () => {
    const activity = pickOne();
    await render(activity, 'offline');
    await act(async () => latest().toggle(0));
    expect(latest().state).toBe('queued');

    const next = { ...activity, round: 'round-2', number: 2 };
    api.getGuestPoll.mockResolvedValueOnce(view({}, next));
    await render(next, 'live');

    expect(api.putPollAnswer).not.toHaveBeenCalled();
    expect(latest()).toMatchObject({ state: 'idle', error: null, picks: [] });
  });

  it('a send that fails because the connection went is queued and goes when it is back', async () => {
    const out = deferred<AnswerOutcome>();
    api.putPollAnswer.mockReturnValueOnce(out.promise);
    const activity = pickOne();
    await render(activity);
    await act(async () => latest().toggle(3));
    await render(activity, 'reconnecting');

    await act(async () => out.reject(new TypeError('Failed to fetch')));
    expect(latest()).toMatchObject({ state: 'queued', picks: [3] });

    await render(activity, 'live');
    expect(puts()).toEqual([
      { round: ROUND, picks: [3], revision: 0 },
      { round: ROUND, picks: [3], revision: 0 },
    ]);
    expect(latest()).toMatchObject({ state: 'idle', mine: { picks: [3], revision: 1 } });
  });
});

describe('PollAnswerLive tallies', () => {
  it('keeps the latest tally for the round; one with null counts never clears the counts held for it', async () => {
    await render(pickOne());

    await channel.push(pollTally({ round: ROUND, answered: 4, counts: [1, 1, 1, 1] }));
    await channel.push(pollTally({ round: ROUND, answered: 5, counts: null }));
    expect(latest().tally).toEqual({
      type: 'pollTally',
      round: ROUND,
      answered: 5,
      counts: [1, 1, 1, 1],
    });

    await channel.push(pollTally({ round: ROUND, answered: 6, counts: [2, 1, 2, 1] }));
    expect(latest().tally).toEqual({
      type: 'pollTally',
      round: ROUND,
      answered: 6,
      counts: [2, 1, 2, 1],
    });
  });

  it('a tally with null counts and no counts held stays null, and is never made up', async () => {
    await render(pickOne({ roomSeesCounts: false, results: 'afterClose' }));

    await channel.push(pollTally({ round: ROUND, answered: 7, counts: null }));

    expect(latest().tally).toEqual({ type: 'pollTally', round: ROUND, answered: 7, counts: null });
  });

  it('a tally for another round is dropped', async () => {
    await render(pickOne());

    await channel.push(
      pollTally({ round: 'another-round', answered: 40, counts: [10, 10, 10, 10] }),
    );

    expect(latest().tally).toBeNull();
  });

  it('a read whose tally has null counts keeps the counts held for the round', async () => {
    const activity = pickOne({ roomSeesCounts: true });
    await render(activity);
    await channel.push(pollTally({ round: ROUND, answered: 4, counts: [1, 1, 1, 1] }));
    api.getGuestPoll.mockResolvedValueOnce(
      view({ tally: pollTally({ round: ROUND, answered: 5, counts: null }) }, activity),
    );

    await render({ ...activity, roomSeesCounts: false });

    expect(latest().tally).toEqual({
      type: 'pollTally',
      round: ROUND,
      answered: 5,
      counts: [1, 1, 1, 1],
    });
  });

  it('unsubscribes from tallies when unmounted', async () => {
    await render(pickOne());
    expect(channel.subscribers).toBe(1);

    await act(async () => root.render(null));

    expect(channel.subscribers).toBe(0);
  });
});

describe('PollAnswerLive results group', () => {
  const afterAnswer = (overrides: Partial<PollActivity> = {}) =>
    pickOne({ results: 'afterAnswer', roomSeesCounts: false, ...overrides });

  it('after an answer on an afterAnswer poll it calls WatchPoll once', async () => {
    await render(afterAnswer());
    expect(channel.polls.watchPoll).not.toHaveBeenCalled();

    await act(async () => latest().toggle(1));
    await act(async () => latest().toggle(2));

    expect(channel.polls.watchPoll).toHaveBeenCalledTimes(1);
  });

  it('watches once the first read says this guest has answered', async () => {
    const activity = afterAnswer();
    api.getGuestPoll.mockResolvedValueOnce(view({ mine: { picks: [1], revision: 1 } }, activity));

    await render(activity);

    expect(channel.polls.watchPoll).toHaveBeenCalledTimes(1);
  });

  it('watches again after a reconnect, before the re-read', async () => {
    const activity = afterAnswer();
    await render(activity);
    await act(async () => latest().toggle(1));
    expect(channel.order).toEqual(['onTally', 'watchPoll']);
    await render(activity, 'reconnecting');
    api.getGuestPoll.mockImplementationOnce(async () => {
      channel.order.push('get');
      return view({ mine: { picks: [1], revision: 1 } }, activity);
    });

    await render(activity, 'live');

    expect(channel.order).toEqual(['onTally', 'watchPoll', 'watchPoll', 'get']);
  });

  it('does not watch a live, afterClose or closed poll', async () => {
    await render(pickOne({ results: 'live' }));
    await act(async () => latest().toggle(1));
    await render(pickOne({ results: 'afterClose', roomSeesCounts: false }));
    await act(async () => latest().toggle(2));
    const closed = afterAnswer({ phase: 'closed', roomSeesCounts: true });
    api.getGuestPoll.mockResolvedValueOnce(view({ mine: { picks: [1], revision: 1 } }, closed));
    await render(closed);

    expect(channel.polls.watchPoll).not.toHaveBeenCalled();
  });

  it('a new round needs a new watch', async () => {
    const activity = afterAnswer();
    await render(activity);
    await act(async () => latest().toggle(1));
    expect(channel.polls.watchPoll).toHaveBeenCalledTimes(1);

    await render({ ...activity, round: 'round-2', number: 2 });
    await act(async () => latest().toggle(0));

    expect(channel.polls.watchPoll).toHaveBeenCalledTimes(2);
  });

  it('a not_answered refusal leaves the card as it is and a later answer watches again', async () => {
    const activity = afterAnswer();
    vi.mocked(channel.polls.watchPoll).mockRejectedValueOnce(NOT_ANSWERED);
    api.getGuestPoll.mockResolvedValueOnce(view({ mine: { picks: [1], revision: 1 } }, activity));
    await render(activity);
    await settle();
    expect(latest()).toMatchObject({ state: 'idle', error: null });

    await act(async () => latest().toggle(2));

    expect(channel.polls.watchPoll).toHaveBeenCalledTimes(2);
  });
});

describe('PollAnswerLive error sentences', () => {
  // One row per entry of the card's sentence table: what the call failed with, and what the guest reads.
  it.each([
    [
      new ApiError('too_many_answers', 429),
      'You’ve changed your answer a lot in the last minute. Wait a moment, then send it again.',
    ],
    [
      new ApiError('too_many_attempts', 429),
      'Too many tries from this network right now. Wait a moment, then try again.',
    ],
    [new ApiError('no_session', 404), 'This talk isn’t live any more.'],
    [
      new ApiError('no_guest', 400),
      'Your browser isn’t keeping this site’s cookie. Allow cookies for this site, then reload the page.',
    ],
    [new ApiError('picks: required', 400), 'Pick an answer first.'],
    [new ApiError('picks: pick one', 400), 'Pick just one answer.'],
    [new ApiError('picks: duplicate', 400), 'Each answer can be picked only once.'],
    [new ApiError('picks: at most 2', 400), 'Pick up to 2 answers.'],
    [
      new ApiError('picks: unknown option 7', 400),
      'That option isn’t on this poll any more. Pick again.',
    ],
    [
      new ApiError('Request failed (500)', 500),
      'Something went wrong on our side. Try again in a moment.',
    ],
    [
      new ApiError('some_new_code', 409),
      'Something went wrong on our side. Try again in a moment.',
    ],
  ])('a send that fails with %s reads as one plain sentence', async (error, sentence) => {
    api.putPollAnswer.mockRejectedValueOnce(error);
    await render(pickOne());

    await act(async () => latest().toggle(1));

    expect(latest()).toMatchObject({ state: 'failed', error: sentence });
  });
});

describe('PollAnswerLive coalesces pick-one sends', () => {
  it('three quick toggles send at most two PUTs and end on the last pick with the right revision', async () => {
    const first = deferred<AnswerOutcome>();
    api.putPollAnswer.mockReturnValueOnce(first.promise);
    await render(pickOne());

    await act(async () => latest().toggle(0));
    await act(async () => latest().toggle(1));
    await act(async () => latest().toggle(2));
    expect(puts()).toEqual([{ round: ROUND, picks: [0], revision: 0 }]);

    await act(async () => first.resolve(accepted([0], 1)));

    expect(puts()).toEqual([
      { round: ROUND, picks: [0], revision: 0 },
      { round: ROUND, picks: [2], revision: 1 },
    ]);
    expect(latest()).toMatchObject({
      state: 'idle',
      picks: [2],
      mine: { picks: [2], revision: 2 },
    });
  });

  it('a conflict on the first PUT keeps the latest pick, and sending it uses the revision from current', async () => {
    const first = deferred<AnswerOutcome>();
    api.putPollAnswer.mockReturnValueOnce(first.promise);
    const activity = pickOne();
    await render(activity);

    await act(async () => latest().toggle(0));
    await act(async () => latest().toggle(3));
    await act(async () =>
      first.resolve({
        type: 'stale',
        current: view({ mine: { picks: [1], revision: 5 } }, activity),
      }),
    );
    expect(latest()).toMatchObject({
      state: 'conflict',
      picks: [3],
      mine: { picks: [1], revision: 5 },
    });
    expect(puts()).toHaveLength(1);

    await act(async () => latest().send());

    expect(puts()[1]).toEqual({ round: ROUND, picks: [3], revision: 5 });
    expect(latest()).toMatchObject({ state: 'idle', mine: { picks: [3], revision: 6 } });
  });

  it('walking back to the pick the server holds sends nothing more', async () => {
    const first = deferred<AnswerOutcome>();
    api.putPollAnswer.mockReturnValueOnce(first.promise);
    await render(pickOne());

    await act(async () => latest().toggle(0));
    await act(async () => latest().toggle(1));
    await act(async () => latest().toggle(0));
    await act(async () => first.resolve(accepted([0], 1)));

    expect(puts()).toHaveLength(1);
    expect(latest()).toMatchObject({
      state: 'idle',
      picks: [0],
      mine: { picks: [0], revision: 1 },
    });
  });

  it('tapping the pick the server already holds sends nothing', async () => {
    const activity = pickOne();
    api.getGuestPoll.mockResolvedValueOnce(view({ mine: { picks: [2], revision: 1 } }, activity));
    await render(activity);

    await act(async () => latest().toggle(2));

    expect(api.putPollAnswer).not.toHaveBeenCalled();
    expect(latest()).toMatchObject({ state: 'idle', picks: [2] });
  });

  it('the first tap is sent at once, with no wait before it', async () => {
    api.putPollAnswer.mockReturnValueOnce(new Promise(() => {}));
    await render(pickOne());

    act(() => latest().toggle(1));

    expect(api.putPollAnswer).toHaveBeenCalledTimes(1);
  });
});

describe('PollAnswerLive clear', () => {
  it('after a conflict with no answer held, Clear leaves nothing picked and is idle', async () => {
    const activity = pickOne();
    api.putPollAnswer.mockResolvedValueOnce({
      type: 'stale',
      current: view({ mine: null }, activity),
    } satisfies AnswerOutcome);
    await render(activity);
    await act(async () => latest().toggle(2));
    expect(latest()).toMatchObject({ state: 'conflict', picks: [2] });

    await act(async () => latest().clear());

    expect(latest()).toMatchObject({ state: 'idle', picks: [], mine: null, error: null });
    expect(api.putPollAnswer).toHaveBeenCalledTimes(1);
  });

  it('after a send, Change my answer keeps the sent picks ticked, and Send goes again once they differ', async () => {
    await render(pickSeveral());
    await act(async () => latest().toggle(0));
    await act(async () => latest().toggle(2));
    await act(async () => latest().send());
    expect(latest()).toMatchObject({
      state: 'idle',
      picks: [0, 2],
      mine: { picks: [0, 2], revision: 1 },
    });

    await act(async () => latest().clear());
    expect(latest()).toMatchObject({
      state: 'idle',
      picks: [0, 2],
      mine: { picks: [0, 2], revision: 1 },
    });

    await act(async () => latest().toggle(2));
    await act(async () => latest().toggle(3));
    await act(async () => latest().send());
    expect(puts()[1]).toEqual({ round: ROUND, picks: [0, 3], revision: 1 });
    expect(latest()).toMatchObject({ state: 'idle', mine: { picks: [0, 3], revision: 2 } });
  });

  it('after a failure, Clear drops the unsent picks for the answer the server holds', async () => {
    const activity = pickSeveral();
    api.getGuestPoll.mockResolvedValueOnce(view({ mine: { picks: [1], revision: 1 } }, activity));
    api.putPollAnswer.mockRejectedValueOnce(new ApiError('too_many_answers', 429));
    await render(activity);
    await act(async () => latest().toggle(3));
    await act(async () => latest().send());
    expect(latest()).toMatchObject({ state: 'failed', picks: [1, 3] });

    await act(async () => latest().clear());

    expect(latest()).toMatchObject({ state: 'idle', picks: [1], error: null });
  });

  it('while queued, Clear drops the queued pick so nothing goes when the connection is back', async () => {
    const activity = pickOne();
    await render(activity);
    await render(activity, 'reconnecting');
    await act(async () => latest().toggle(2));
    expect(latest().state).toBe('queued');

    await act(async () => latest().clear());
    expect(latest()).toMatchObject({ state: 'idle', picks: [] });
    await render(activity, 'live');

    expect(api.putPollAnswer).not.toHaveBeenCalled();
  });
});

describe('PollAnswerLive send races (review round 1)', () => {
  it('a pick in a new round is sent at once in that round, whatever the old round’s PUT does when it returns', async () => {
    const old = deferred<AnswerOutcome>();
    api.putPollAnswer.mockReturnValueOnce(old.promise);
    const activity = pickOne();
    await render(activity);
    await act(async () => latest().toggle(1));
    const next = { ...activity, round: 'round-2', number: 2 };
    await render(next);

    await act(async () => latest().toggle(2));
    expect(puts()).toEqual([
      { round: ROUND, picks: [1], revision: 0 },
      { round: 'round-2', picks: [2], revision: 0 },
    ]);
    await act(async () => old.resolve(accepted([1], 1)));

    expect(latest()).toMatchObject({
      state: 'idle',
      picks: [2],
      mine: { picks: [2], revision: 1 },
    });
    expect(puts()).toHaveLength(2);
  });

  it('a newer pick queued while the first PUT is out survives that PUT failing for the network', async () => {
    const first = deferred<AnswerOutcome>();
    api.putPollAnswer.mockReturnValueOnce(first.promise);
    const activity = pickOne();
    await render(activity);
    await act(async () => latest().toggle(0));
    await render(activity, 'reconnecting');
    await act(async () => latest().toggle(3));

    await act(async () => first.reject(new TypeError('Failed to fetch')));
    expect(latest()).toMatchObject({ state: 'queued', picks: [3] });
    await render(activity, 'live');

    expect(puts()).toEqual([
      { round: ROUND, picks: [0], revision: 0 },
      { round: ROUND, picks: [3], revision: 0 },
    ]);
    expect(latest()).toMatchObject({
      state: 'idle',
      picks: [3],
      mine: { picks: [3], revision: 1 },
    });
  });

  it('after a reconnect a queued pick waits for the PUT still out, then goes with the revision it returned', async () => {
    const first = deferred<AnswerOutcome>();
    api.putPollAnswer.mockReturnValueOnce(first.promise);
    const activity = pickOne();
    await render(activity);
    await act(async () => latest().toggle(0));
    await render(activity, 'reconnecting');
    await act(async () => latest().toggle(3));

    await render(activity, 'live');
    expect(puts()).toHaveLength(1);
    await act(async () => first.resolve(accepted([0], 1)));

    expect(puts()).toEqual([
      { round: ROUND, picks: [0], revision: 0 },
      { round: ROUND, picks: [3], revision: 1 },
    ]);
    expect(latest()).toMatchObject({
      state: 'idle',
      picks: [3],
      mine: { picks: [3], revision: 2 },
    });
  });

  it('a read that was out when a PUT was accepted never moves mine back', async () => {
    const activity = pickOne({ roomSeesCounts: false });
    api.getGuestPoll.mockResolvedValueOnce(view({ mine: { picks: [2], revision: 1 } }, activity));
    await render(activity);
    const read = deferred<GuestPollView>();
    api.getGuestPoll.mockReturnValueOnce(read.promise);
    await render({ ...activity, roomSeesCounts: true });

    await act(async () => latest().toggle(1));
    expect(latest().mine).toEqual({ picks: [1], revision: 2 });
    await act(async () => read.resolve(view({ mine: { picks: [2], revision: 1 } }, activity)));
    expect(latest().mine).toEqual({ picks: [1], revision: 2 });

    await act(async () => latest().toggle(2));
    expect(puts()[1]).toEqual({ round: ROUND, picks: [2], revision: 2 });
  });

  it('a conflict or failure from one round does not show on the next', async () => {
    const activity = pickOne();
    api.putPollAnswer.mockRejectedValueOnce(new ApiError('too_many_answers', 429));
    await render(activity);
    await act(async () => latest().toggle(1));
    expect(latest().state).toBe('failed');

    await render({ ...activity, round: 'round-2', number: 2 });

    expect(latest()).toMatchObject({ state: 'idle', error: null, picks: [] });
  });

  it('a failed re-read does not hide a conflict', async () => {
    const activity = pickOne({ roomSeesCounts: false });
    api.putPollAnswer.mockResolvedValueOnce({
      type: 'stale',
      current: view({ mine: { picks: [0], revision: 2 } }, activity),
    } satisfies AnswerOutcome);
    await render(activity);
    await act(async () => latest().toggle(1));
    api.getGuestPoll.mockRejectedValueOnce(new TypeError('Failed to fetch'));

    await render({ ...activity, roomSeesCounts: true });

    expect(latest()).toMatchObject({ state: 'conflict', picks: [1] });
  });
});

describe('PollAnswerLive watch decisions (D5, D6)', () => {
  const afterAnswer = () => pickOne({ results: 'afterAnswer', roomSeesCounts: false });

  it('reads once more after the first watch resolves, so a quiet room still gets the counts', async () => {
    const activity = afterAnswer();
    await render(activity);
    expect(api.getGuestPoll).toHaveBeenCalledTimes(1);

    await act(async () => latest().toggle(1));
    await settle();

    expect(channel.polls.watchPoll).toHaveBeenCalledTimes(1);
    expect(api.getGuestPoll).toHaveBeenCalledTimes(2);
  });

  it('a WatchPoll refusal shows nothing, keeps the answer, and is tried again only at the next accepted answer', async () => {
    const activity = afterAnswer();
    vi.mocked(channel.polls.watchPoll).mockRejectedValueOnce(
      new Error(
        "Failed to invoke 'WatchPoll' due to an error on the server. HubException: no_session",
      ),
    );
    await render(activity);
    await act(async () => latest().toggle(2));
    await settle();
    expect(latest()).toMatchObject({
      state: 'idle',
      error: null,
      mine: { picks: [2], revision: 1 },
    });

    await render({ ...activity, question: 'The same poll again' });
    expect(channel.polls.watchPoll).toHaveBeenCalledTimes(1);

    await act(async () => latest().toggle(3));
    expect(channel.polls.watchPoll).toHaveBeenCalledTimes(2);
  });
});

describe('PollAnswerLive language', () => {
  const THAI_NETWORK = 'ลองเชื่อมต่ออีกครั้ง';
  const thai = createI18n('th', { en: {}, th: { [NETWORK]: THAI_NETWORK } });
  const english = createI18n('en');

  const renderIn = (i18n: typeof thai, activity: PollActivity) =>
    act(async () =>
      root.render(
        createElement(
          I18nextProvider,
          { i18n },
          createElement(PollAnswerLive, {
            code: CODE,
            activity,
            status: 'live',
            polls: channel.polls,
            children: createElement(Probe),
          }),
        ),
      ),
    );

  it('PollAnswerLive_WhenAppLanguageChangesAfterAFailedRead_ShouldWordTheFailureAgain', async () => {
    const activity = pickOne();
    api.getGuestPoll.mockRejectedValue(new TypeError('Failed to fetch'));
    await renderIn(english, activity);
    expect(latest()).toMatchObject({ state: 'failed', error: NETWORK });

    await renderIn(thai, activity);

    expect(latest()).toMatchObject({ state: 'failed', error: THAI_NETWORK });
  });

  it('PollAnswerLive_WhenAppAndGuestLanguageChangeDuringASend_ShouldResolveOnceAndKeepPicks', async () => {
    const activity = pickOne();
    const put = deferred<AnswerOutcome>();
    api.putPollAnswer.mockReturnValue(put.promise);
    const app: { setLanguage: (code: string) => void } = { setLanguage: () => undefined };
    const Switch = () => {
      const { setLanguage } = useAppLanguage();
      useEffect(() => {
        app.setLanguage = setLanguage;
      });
      return null;
    };
    const renderApp = (appLanguage: string, guestLanguage: string | null) =>
      act(async () =>
        root.render(
          createElement(FixedAppLanguage, {
            language: appLanguage,
            children: createElement(
              GuestLanguageContext,
              { value: guestLanguage },
              createElement(Switch),
              createElement(PollAnswerLive, {
                code: CODE,
                activity,
                status: 'live',
                polls: channel.polls,
                children: createElement(Probe),
              }),
            ),
          }),
        ),
      );
    await renderApp('en', null);
    await act(async () => latest().toggle(1));
    expect(latest()).toMatchObject({ state: 'sending', picks: [1] });

    await act(async () => app.setLanguage('x-pseudo'));
    await renderApp('en', 'th');
    await act(async () => put.reject(new ApiError('no_session', 404)));

    expect(api.putPollAnswer).toHaveBeenCalledTimes(1);
    expect(puts()).toEqual([{ round: ROUND, picks: [1], revision: 0 }]);
    const failed = latest();
    expect(failed).toMatchObject({ state: 'failed', picks: [1] });
    expect(failed.error).toBeTruthy();
    expect(failed.error).not.toBe('This talk isn’t live any more.');
  });
});

// A call that never reached the server while the hub still says live: the pick waits, a read and then a send.
describe('PollAnswerLive network failure while live', () => {
  const lost = () => new TypeError('Failed to fetch');
  const wait = () => act(() => vi.advanceTimersByTimeAsync(1000));
  const holds = (picks: number[], revision = 1) =>
    api.getGuestPoll.mockResolvedValue(view({ mine: { picks, revision } }));

  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  // Picks option 1 and loses the call.
  async function loseOne(activity: PollActivity = pickOne()) {
    api.putPollAnswer.mockRejectedValueOnce(lost());
    await render(activity);
    await act(async () => latest().toggle(1));
    expect(latest()).toMatchObject({ state: 'queued', error: null, picks: [1] });
    return activity;
  }

  it('waits, reads and sends it again by itself', async () => {
    await loseOne();
    expect(puts()).toHaveLength(1);

    await wait();

    expect(puts()[1]).toEqual({ round: ROUND, picks: [1], revision: 0 });
    expect(latest()).toMatchObject({ state: 'idle', mine: { picks: [1], revision: 1 } });
  });

  it('is not sent twice when only the response was lost', async () => {
    await loseOne();
    holds([1]);

    await wait();

    expect(puts()).toHaveLength(1);
    expect(latest()).toMatchObject({ state: 'idle', mine: { picks: [1], revision: 1 } });
  });

  it('is counted once when the first try lands between the read and the second', async () => {
    await loseOne();
    api.putPollAnswer.mockResolvedValueOnce({
      type: 'stale',
      current: view({ mine: { picks: [1], revision: 1 } }),
    });

    await wait();

    expect(latest()).toMatchObject({ state: 'idle', mine: { picks: [1], revision: 1 } });
  });

  it('keeps waiting, longer each time, while the read fails too', async () => {
    await loseOne();
    api.getGuestPoll.mockRejectedValueOnce(lost());

    await wait();
    expect(latest()).toMatchObject({ state: 'queued', error: null });
    await act(() => vi.advanceTimersByTimeAsync(2000));

    expect(puts()).toHaveLength(2);
    expect(latest().state).toBe('idle');
  });

  it.each([
    ['closed', { phase: 'closed' as const }],
    ['closed and open again', { phase: 'open' as const }],
  ])('is not sent when the round %s before it got through', async (_name, after) => {
    const activity = await loseOne();
    api.getGuestPoll.mockRejectedValueOnce(lost());
    await render({ ...activity, phase: 'closed' });
    api.getGuestPoll.mockResolvedValue(view({}, after));
    await render({ ...activity, ...after });
    await wait();
    await wait();

    expect(puts()).toHaveLength(1);
    expect(latest()).toMatchObject({
      state: 'failed',
      error: 'The poll closed before your answer could be sent.',
    });
  });

  it('is not sent into a new round', async () => {
    const activity = await loseOne();

    await render({ ...activity, round: 'round-2', number: 2 });
    await wait();

    expect(puts()).toHaveLength(1);
    expect(latest()).toMatchObject({ state: 'idle', picks: [] });
  });

  it('sends the pick made meanwhile, over its own first try that had arrived', async () => {
    await loseOne();
    holds([1]);

    await act(async () => latest().toggle(2));

    expect(puts()[1]).toEqual({ round: ROUND, picks: [2], revision: 1 });
    await wait();
    expect(puts()).toHaveLength(2);
    expect(latest()).toMatchObject({ state: 'idle', picks: [2] });
  });

  it('keeps the ticks changed while it waited when the server turns out to have the first try', async () => {
    api.putPollAnswer.mockRejectedValueOnce(lost());
    await render(pickSeveral());
    await act(async () => latest().toggle(0));
    await act(async () => latest().send());
    await act(async () => latest().toggle(2));
    holds([0]);

    await wait();

    expect(puts()).toHaveLength(1);
    expect(latest()).toMatchObject({ state: 'idle', picks: [0, 2], mine: { picks: [0] } });
  });

  it('sends a changed pick over its own first try, which a 409 turns up, without asking', async () => {
    await loseOne();
    api.putPollAnswer.mockResolvedValueOnce({
      type: 'stale',
      current: view({ mine: { picks: [1], revision: 1 } }),
    });

    await act(async () => latest().toggle(2));

    expect(puts()[2]).toEqual({ round: ROUND, picks: [2], revision: 1 });
    expect(latest()).toMatchObject({ state: 'idle', mine: { picks: [2], revision: 2 } });
  });

  it('keeps one waiting state while the reads work and the send never does', async () => {
    api.putPollAnswer.mockRejectedValue(lost());
    await render(pickOne());
    await act(async () => latest().toggle(1));
    const after = seen.answers.length;

    for (let i = 0; i < 4; i++) await act(() => vi.advanceTimersByTimeAsync(10_000));

    expect(puts().length).toBeGreaterThan(2);
    expect(new Set(seen.answers.slice(after - 1).map((a) => a.state))).toEqual(new Set(['queued']));
  });

  it('waits longer after a read refused with too_many_attempts', async () => {
    await loseOne();
    api.getGuestPoll.mockRejectedValueOnce(new ApiError('too_many_attempts', 429));
    await wait();
    const reads = api.getGuestPoll.mock.calls.length;

    await act(() => vi.advanceTimersByTimeAsync(THROTTLED_RETRY_MS - 1));
    expect(api.getGuestPoll).toHaveBeenCalledTimes(reads);
    await act(() => vi.advanceTimersByTimeAsync(SLOW_JITTER_MS));

    expect(api.getGuestPoll).toHaveBeenCalledTimes(reads + 1);
    expect(latest().state).toBe('idle');
  });

  it('says an answer from elsewhere is why it asks, not a changed poll', async () => {
    await loseOne();
    holds([3], 2);

    await wait();

    expect(latest()).toMatchObject({ state: 'conflict', elsewhere: true });
  });

  it('does not call its own first try an answer from elsewhere once closed', async () => {
    await loseOne();
    api.putPollAnswer.mockResolvedValueOnce({
      type: 'stale',
      current: view({ mine: { picks: [1], revision: 1 } }, { phase: 'closed' }),
    });

    await act(async () => latest().toggle(2));
    await wait();

    expect(latest()).toMatchObject({ state: 'failed', picks: [1], mine: { picks: [1] } });
    expect(latest().elsewhere).toBeFalsy();
  });

  it('never writes over a newer answer given elsewhere', async () => {
    await loseOne();
    holds([3], 2);

    await wait();

    expect(puts()).toHaveLength(1);
    expect(latest()).toMatchObject({ state: 'conflict', picks: [1], mine: { picks: [3] } });
  });

  it('goes once when the hub drops and comes back before the wait is over', async () => {
    const activity = await loseOne();

    await render(activity, 'reconnecting');
    await wait();
    expect(puts()).toHaveLength(1);
    await render(activity, 'live');
    await wait();

    expect(puts()).toHaveLength(2);
    expect(latest().state).toBe('idle');
  });

  it('is not sent again by a reconnect after it got through', async () => {
    const activity = await loseOne();
    await wait();
    holds([1]);

    await render(activity, 'reconnecting');
    await render(activity, 'live');

    expect(puts()).toHaveLength(2);
    expect(latest().state).toBe('idle');
  });

  it('waits and goes when the call fails after the hub is already back', async () => {
    const out = deferred<AnswerOutcome>();
    api.putPollAnswer.mockReturnValueOnce(out.promise);
    const activity = pickOne();
    await render(activity);
    await act(async () => latest().toggle(1));
    await render(activity, 'reconnecting');
    await render(activity, 'live');

    await act(async () => out.reject(lost()));
    expect(latest().state).toBe('queued');
    await wait();

    expect(puts()).toHaveLength(2);
    expect(latest().state).toBe('idle');
  });
});
