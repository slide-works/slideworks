import { beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import { ApiError } from '../../api/client';
import type { AudiencePolls, AudienceStatus } from '../../guest/useAudience';
import type {
  GuestQuestionView,
  QuestionAnswer,
  QuestionAnswerOutcome,
  QuestionAnswerRequest,
  QuestionTally,
} from '../../polls/guest/pollApi';
import type { PollActivity, PollTally } from '../../polls/types';
import {
  QuestionAnswerSession,
  type Later,
  type QuestionInputRules,
} from './questionAnswerSession';

const api = vi.hoisted(() => ({ getGuestQuestion: vi.fn(), putQuestionAnswer: vi.fn() }));
vi.mock('../../polls/guest/pollApi', () => api);

// Three values, all of them needed.
const rules: QuestionInputRules = {
  start: () => [null, null, null],
  ready: (draft) => draft.every((v) => v !== null),
};

const activity = (overrides: Partial<PollActivity> = {}): PollActivity => ({
  type: 'poll',
  round: 'r1',
  number: 1,
  phase: 'open',
  question: 'What should we fix first?',
  options: ['Builds', 'Tests', 'Docs'],
  pick: 'one',
  max: null,
  results: 'live',
  roomSeesCounts: true,
  correct: null,
  ...overrides,
});

const answer = (values: number[], revision = 1): QuestionAnswer => ({
  picks: [],
  values,
  revision,
});

const view = (overrides: Partial<GuestQuestionView> = {}): GuestQuestionView => ({
  activity: activity(),
  mine: null,
  tally: null,
  joinedLate: false,
  ...overrides,
});

const accepted = (values: number[], revision: number): QuestionAnswerOutcome => ({
  type: 'accepted',
  answer: answer(values, revision),
});

const stale = (overrides: Partial<GuestQuestionView> = {}): QuestionAnswerOutcome => ({
  type: 'stale',
  current: view(overrides),
});

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}

const settle = () => new Promise((done) => setTimeout(done));
const puts = () => api.putQuestionAnswer.mock.calls.map((call) => call[1] as QuestionAnswerRequest);

// The server: what a read gets, and every PUT accepted at the next revision.
let server: GuestQuestionView;
let tallies: (tally: PollTally) => void;
const watchPoll = vi.fn(() => Promise.resolve());
const polls: AudiencePolls = {
  onTally: (listener) => {
    tallies = listener;
    return () => undefined;
  },
  watchPoll,
};

let random: MockInstance<() => number>;

beforeEach(() => {
  // The middle of the jitter: a wait is exactly its step.
  random = vi.spyOn(Math, 'random').mockReturnValue(0.5);
  waits = [];
  server = view();
  watchPoll.mockClear();
  api.getGuestQuestion.mockReset().mockImplementation(() => Promise.resolve(server));
  api.putQuestionAnswer
    .mockReset()
    .mockImplementation((_code: string, body: QuestionAnswerRequest) =>
      Promise.resolve(accepted(body.values, body.revision + 1)),
    );
});

// The session's waits, run by hand.
let waits: { run: () => void; ms: number }[];
const later: Later = (run, ms) => {
  const wait = { run, ms };
  waits.push(wait);
  return () => void (waits = waits.filter((w) => w !== wait));
};

async function wake() {
  const [wait] = waits.splice(0, 1);
  wait!.run();
  await settle();
}

// A session on the phone, connected, after its first read.
async function open(
  start: PollActivity = activity(),
  input = rules,
  from: AudienceStatus = 'live',
) {
  const session = new QuestionAnswerSession('482913', polls, 3, start, from, input, later);
  const disconnect = session.connect();
  await settle();
  return {
    session,
    disconnect,
    get now() {
      return session.snapshot();
    },
    follow(next: Partial<PollActivity> = {}, status: AudienceStatus = 'live') {
      session.follow(3, activity({ ...start, ...next }), status, input);
    },
  };
}

async function sent(values = [1, 2, 3]) {
  const card = await open();
  card.session.change(values);
  card.session.send();
  await settle();
  return card;
}

describe('the values', () => {
  it('keeps the order of values', async () => {
    const card = await sent([2, 0, 1]);

    expect(puts()).toEqual([{ round: 'r1', values: [2, 0, 1], revision: 0 }]);
    expect(card.now).toMatchObject({ state: 'sent', draft: [2, 0, 1], locked: true });
  });

  it('does not send a draft that is not ready', async () => {
    const card = await open();
    card.session.change([1, null, null]);
    card.session.send();

    expect(card.now).toMatchObject({ state: 'choosing', ready: false, draft: [1, null, null] });
    expect(puts()).toEqual([]);
  });

  it('starts from the rules it was last given', async () => {
    const card = await open();

    card.session.follow(3, activity(), 'live', { start: () => [], ready: () => false });

    expect(card.now.draft).toEqual([]);
  });

  it('tells its subscribers only when what is shown changes', async () => {
    const card = await open();
    let told = 0;
    card.session.subscribe(() => (told += 1));
    const same = card.now.activity;

    card.session.follow(3, same, 'live', rules);
    card.session.follow(3, same, 'live', rules);
    expect(told).toBe(0);
    card.session.change([1, null, null]);
    expect(told).toBe(1);
  });
});

describe('loading and restoring', () => {
  it('is loading and locked until the first read lands', async () => {
    const first = deferred<GuestQuestionView>();
    api.getGuestQuestion.mockReturnValueOnce(first.promise);
    const card = await open();
    card.session.change([1, 2, 3]);
    card.session.send();

    expect(card.now).toMatchObject({ state: 'loading', locked: true, draft: [null, null, null] });
    first.resolve(view());
    await settle();
    expect(card.now).toMatchObject({ state: 'choosing', locked: false });
    expect(puts()).toEqual([]);
  });

  it('restores a sent answer', async () => {
    server = view({ mine: answer([3, 1, 2], 4) });

    const card = await open();

    expect(card.now).toMatchObject({ state: 'sent', draft: [3, 1, 2], locked: true });
    card.session.change([1, 1, 1]);
    expect(card.now.draft).toEqual([3, 1, 2]);
  });

  it('is not open in a draft round', async () => {
    server = view({ activity: activity({ phase: 'draft', round: null }) });

    const card = await open(activity({ phase: 'draft', round: null }));

    expect(card.now).toMatchObject({ state: 'notOpen', locked: true });
  });
});

describe('a first read that fails', () => {
  const offline = () => new TypeError('Failed to fetch');

  it.each([
    ['open', new TypeError('Failed to fetch')],
    ['closed', new ApiError('no_guest', 400)],
  ] as const)('stays loading and locked in a %s round', async (phase, error) => {
    api.getGuestQuestion.mockRejectedValueOnce(error);

    const card = await open(activity({ phase }));

    expect(card.now).toMatchObject({ state: 'loading', locked: true, failure: null });
  });

  it('is not open in a draft round', async () => {
    api.getGuestQuestion.mockRejectedValueOnce(offline());

    const card = await open(activity({ phase: 'draft', round: null }));

    expect(card.now).toMatchObject({ state: 'notOpen', locked: true, failure: null });
  });

  it('reads again by itself, waiting longer each time, until a read lands', async () => {
    server = view({ mine: answer([3, 1, 2]) });
    for (let i = 0; i < 3; i += 1) api.getGuestQuestion.mockRejectedValueOnce(offline());
    const card = await open();

    const waited = [];
    while (waits.length > 0) {
      waited.push(waits[0]!.ms);
      await wake();
    }

    expect(waited).toEqual([1000, 2000, 5000]);
    expect(card.now).toMatchObject({ state: 'sent', draft: [3, 1, 2] });
  });

  it('waits out the backoff, whatever the card calls meanwhile', async () => {
    api.getGuestQuestion.mockRejectedValueOnce(offline());
    const card = await open();

    for (let i = 0; i < 20; i += 1) {
      tallies({
        type: 'pollTally',
        round: 'r1',
        answered: i,
        counts: null,
      });
      // As a card passing its rules inline does on each render.
      card.session.follow(3, card.now.activity, 'live', { ...rules });
      card.follow();
    }
    await settle();

    expect(api.getGuestQuestion).toHaveBeenCalledTimes(1);
    expect(waits).toHaveLength(1);
  });

  it('reads again when the connection comes back', async () => {
    api.getGuestQuestion.mockRejectedValueOnce(offline());
    const card = await open();
    card.follow({}, 'reconnecting');
    await settle();

    card.follow();
    await settle();

    expect(card.now.state).toBe('choosing');
  });

  it('does not take a read about another round for this one', async () => {
    server = view({ activity: activity({ round: 'r0' }) });
    const card = await open();
    expect(card.now.state).toBe('loading');

    server = view();
    await wake();

    expect(card.now.state).toBe('choosing');
  });
});

describe('the wait before reading again', () => {
  const offline = () => new TypeError('Failed to fetch');
  const refused = (code: string) => new ApiError(code, code === 'no_guest' ? 400 : 404);
  const refusal = (code: string) => ({ kind: 'refused', code });
  const reads = () => api.getGuestQuestion.mock.calls.length;

  it.each([
    [0, 500],
    [0.999, 1499],
  ])('is from half to one and a half times its step (random %s)', async (roll, ms) => {
    random.mockReturnValue(roll);
    api.getGuestQuestion.mockRejectedValueOnce(offline());

    await open();

    expect(waits.map((w) => w.ms)).toEqual([ms]);
  });

  it.each([
    [0, 5000],
    [0.999, 9995],
  ])('is 5 s plus up to 5 s after too_many_attempts (random %s)', async (roll, ms) => {
    random.mockReturnValue(roll);
    api.getGuestQuestion.mockRejectedValueOnce(new ApiError('too_many_attempts', 429));

    const card = await open();

    expect(waits.map((w) => w.ms)).toEqual([ms]);
    expect(card.now.readRefusal).toBeNull();
  });

  it.each([offline(), new ApiError('Request failed (503)', 503)])(
    'retries %s with no reason shown',
    async (error) => {
      api.getGuestQuestion.mockRejectedValueOnce(error);

      const card = await open();

      expect(card.now).toMatchObject({ state: 'loading', readRefusal: null });
      expect(waits).toHaveLength(1);
    },
  );

  it.each(['no_session', 'no_guest'])(
    'never starts after %s, and the card is told why',
    async (code) => {
      api.getGuestQuestion.mockRejectedValueOnce(refused(code));

      const card = await open();
      card.follow();
      card.follow({ phase: 'closed' });
      card.follow({ phase: 'closed', roomSeesCounts: false });
      await settle();

      expect(card.now).toMatchObject({
        state: 'loading',
        readRefusal: refusal(code),
        failure: null,
      });
      expect(waits).toEqual([]);
      expect(reads()).toBe(1);
    },
  );

  // A no_session can be a moment early: the live state can reach a phone before the server has its roster row.
  it('reads a refused round again when the question opens', async () => {
    api.getGuestQuestion.mockRejectedValueOnce(refused('no_session'));
    const card = await open(activity({ phase: 'closed' }));

    card.follow({ phase: 'open' });
    await settle();

    expect(reads()).toBe(2);
    expect(card.now).toMatchObject({ state: 'choosing', readRefusal: null });
  });

  it('reads once for each opening, with no timer after another refusal', async () => {
    api.getGuestQuestion.mockRejectedValue(refused('no_session'));
    const card = await open(activity({ phase: 'closed' }));

    card.follow({ phase: 'open' });
    await settle();
    card.follow({ phase: 'open' });
    await settle();

    expect(reads()).toBe(2);
    expect(waits).toEqual([]);
    expect(card.now).toMatchObject({ state: 'loading', readRefusal: refusal('no_session') });
  });

  it('tells the card when only the refusal is new', async () => {
    const out = deferred<GuestQuestionView>();
    api.getGuestQuestion.mockReturnValueOnce(out.promise);
    const card = await open();
    let told = 0;
    card.session.subscribe(() => (told += 1));

    out.reject(refused('no_guest'));
    await settle();

    expect(told).toBe(1);
  });

  it('keeps a draft round not open when the read is refused', async () => {
    api.getGuestQuestion.mockRejectedValueOnce(refused('no_guest'));

    const card = await open(activity({ phase: 'draft', round: null }));

    expect(card.now).toMatchObject({ state: 'notOpen', readRefusal: refusal('no_guest') });
  });

  it('shows no refusal for no_session before the phone has joined, and reads once it has', async () => {
    api.getGuestQuestion.mockRejectedValueOnce(refused('no_session'));
    const card = await open(activity(), rules, 'connecting');
    expect(card.now).toMatchObject({ state: 'loading', readRefusal: null });
    expect(waits).toEqual([]);

    card.follow();
    await settle();

    expect(card.now.state).toBe('choosing');
    expect(reads()).toBe(2);
  });

  it('shows no_guest even before the phone has joined', async () => {
    api.getGuestQuestion.mockRejectedValueOnce(refused('no_guest'));

    const card = await open(activity(), rules, 'connecting');

    expect(card.now.readRefusal).toEqual(refusal('no_guest'));
  });

  it('ends when the phone joins: one read, no timer left', async () => {
    api.getGuestQuestion.mockRejectedValueOnce(offline());
    const card = await open(activity(), rules, 'connecting');

    card.follow();
    await settle();

    expect(reads()).toBe(2);
    expect(waits).toEqual([]);
  });

  it('reads a refused round again on a return to live, with the reason cleared', async () => {
    api.getGuestQuestion.mockRejectedValueOnce(refused('no_session'));
    const card = await open();
    card.follow({}, 'reconnecting');
    expect(reads()).toBe(1);

    card.follow();
    expect(card.now).toMatchObject({ state: 'loading', readRefusal: null });
    await settle();

    expect(card.now.state).toBe('choosing');
  });

  it('reads again on a new round, with the reason cleared', async () => {
    api.getGuestQuestion.mockRejectedValueOnce(refused('no_guest'));
    const card = await open();
    server = view({ activity: activity({ round: 'r2' }) });

    card.follow({ round: 'r2' });
    expect(card.now.readRefusal).toBeNull();
    await settle();

    expect(card.now.state).toBe('choosing');
  });

  it.each(['no_session', 'no_guest'])(
    'fails a waiting answer whose re-read meets %s',
    async (code) => {
      const card = await open();
      card.session.change([1, 2, 3]);
      card.follow({}, 'reconnecting');
      card.session.send();
      api.getGuestQuestion.mockRejectedValueOnce(refused(code));

      card.follow();
      await settle();

      expect(card.now).toMatchObject({
        state: 'failed',
        failure: refusal(code),
        readRefusal: null,
        draft: [1, 2, 3],
        locked: false,
      });
      expect(waits).toEqual([]);
    },
  );
});

describe('a later read that fails', () => {
  const offline = () => new TypeError('Failed to fetch');
  const closed = { phase: 'closed' } as const;

  it('leaves a counted answer closed as sent, when a change was open', async () => {
    const card = await sent();
    card.session.edit();
    api.getGuestQuestion.mockRejectedValueOnce(offline());

    card.follow(closed);
    await settle();

    expect(card.now).toMatchObject({ state: 'closedSent', draft: [1, 2, 3], failure: null });
  });

  it('leaves a half-filled draft open to fill in', async () => {
    const card = await open();
    card.session.change([1, null, null]);
    api.getGuestQuestion.mockRejectedValueOnce(offline());

    card.follow({ roomSeesCounts: false });
    await settle();

    expect(card.now).toMatchObject({ state: 'choosing', draft: [1, null, null], locked: false });
  });

  it('leaves a waiting answer waiting, and it goes after another read', async () => {
    const card = await open();
    card.session.change([1, 2, 3]);
    card.follow({}, 'reconnecting');
    card.session.send();
    api.getGuestQuestion.mockRejectedValueOnce(offline());

    card.follow();
    await settle();
    expect(card.now).toMatchObject({ state: 'queued', failure: null });
    await wake();

    expect(puts()).toHaveLength(1);
    expect(card.now.state).toBe('sent');
  });
});

describe('changing an answer', () => {
  it('unlocks the sent values and keeps them as the draft', async () => {
    const card = await sent();

    card.session.edit();

    expect(card.now).toMatchObject({ state: 'choosing', draft: [1, 2, 3], locked: false });
    card.session.change([3, 2, 1]);
    card.session.send();
    await settle();
    expect(puts()[1]).toEqual({ round: 'r1', values: [3, 2, 1], revision: 1 });
    expect(card.now).toMatchObject({ state: 'sent', draft: [3, 2, 1] });
  });

  it('sends nothing when the values are the same', async () => {
    const card = await sent();
    card.session.edit();

    card.session.send();

    expect(card.now).toMatchObject({ state: 'sent', locked: true });
    expect(puts()).toHaveLength(1);
  });

  it('is sending and locked while the PUT is out, and sends once', async () => {
    const out = deferred<QuestionAnswerOutcome>();
    api.putQuestionAnswer.mockReturnValueOnce(out.promise);
    const card = await sent();

    card.session.change([3, 3, 3]);
    card.session.send();

    expect(card.now).toMatchObject({ state: 'sending', draft: [1, 2, 3], locked: true });
    expect(puts()).toHaveLength(1);
  });
});

describe('a new round', () => {
  it('drops the draft in a new round', async () => {
    const card = await open();
    card.session.change([1, 2, null]);

    server = view({ activity: activity({ round: 'r2', number: 2 }) });
    card.follow({ round: 'r2', number: 2 });
    await settle();

    expect(card.now).toMatchObject({ state: 'choosing', draft: [null, null, null], mine: null });
  });

  it('forgets a PUT still out, whatever it comes back with', async () => {
    const out = deferred<QuestionAnswerOutcome>();
    api.putQuestionAnswer.mockReturnValueOnce(out.promise);
    const card = await sent();

    server = view({ activity: activity({ round: 'r2', number: 2 }) });
    card.follow({ round: 'r2', number: 2 });
    await settle();
    out.resolve(accepted([1, 2, 3], 1));
    await settle();

    expect(card.now).toMatchObject({ state: 'choosing', draft: [null, null, null], mine: null });
    card.session.change([2, 2, 2]);
    card.session.send();
    await settle();
    expect(puts()[1]).toEqual({ round: 'r2', values: [2, 2, 2], revision: 0 });
    expect(card.now.state).toBe('sent');
  });
});

describe('going to another slide', () => {
  // One value for each of the activity's options.
  const rulesFor = (on: PollActivity): QuestionInputRules => ({
    start: () => on.options.map(() => null),
    ready: (draft) => draft.every((v) => v !== null),
  });

  it.each(['closed', 'open'] as const)(
    'is loading, not unanswered, going back to an answered %s question',
    async (phase) => {
      const card = await sent();
      server = view({ activity: activity({ round: 'r2' }) });
      card.follow({ round: 'r2' });
      await settle();
      const back = deferred<GuestQuestionView>();
      api.getGuestQuestion.mockReturnValueOnce(back.promise);

      card.follow({ phase });
      expect(card.now).toMatchObject({ state: 'loading', locked: true });
      back.resolve(view({ activity: activity({ phase }), mine: answer([1, 2, 3]) }));
      await settle();

      expect(card.now.state).toBe(phase === 'open' ? 'sent' : 'closedSent');
    },
  );

  it('never shows the last question’s draft against the next one’s texts', async () => {
    const card = await sent([2, 0, 1]);
    const before = card.now;
    const next = activity({ round: 'r2', options: ['Coffee', 'Tea'] });
    const seen: unknown[] = [];
    card.session.subscribe(() => seen.push(card.session.snapshot()));

    expect(before).toMatchObject({ draft: [2, 0, 1], activity: { round: 'r1' } });
    card.session.follow(4, next, 'live', rulesFor(next));

    expect(seen).toEqual([card.now]);
    expect(card.now).toMatchObject({ state: 'loading', draft: [null, null] });
    expect(card.now.activity).toBe(next);
  });

  it('tells two draft questions apart by their slide', async () => {
    const draft = activity({ phase: 'draft', round: null });
    server = view({ activity: draft });
    const card = await open(draft, rulesFor(draft));
    const next = activity({ phase: 'draft', round: null, options: ['Coffee', 'Tea'] });
    api.getGuestQuestion.mockClear();

    card.session.follow(4, next, 'live', rulesFor(next));
    expect(card.now).toMatchObject({ state: 'loading', draft: [null, null] });
    await settle();

    expect(api.getGuestQuestion).toHaveBeenCalledTimes(1);
  });

  it('keeps the draft when only the slide’s number changes within a round', async () => {
    const card = await open();
    card.session.change([1, null, null]);

    card.session.follow(4, card.now.activity, 'live', rules);

    expect(card.now).toMatchObject({ state: 'choosing', draft: [1, null, null] });
  });

  it('ignores a read of the last round that lands late', async () => {
    const card = await open();
    const late = deferred<GuestQuestionView>();
    api.getGuestQuestion.mockReturnValueOnce(late.promise);
    card.follow({ roomSeesCounts: false });
    await settle();
    server = view({ activity: activity({ round: 'r2' }) });
    card.follow({ round: 'r2' });
    await settle();

    late.resolve(view({ mine: answer([1, 2, 3]) }));
    await settle();

    expect(card.now).toMatchObject({ state: 'choosing', mine: null });
  });
});

describe('leaving the card', () => {
  it('ignores a PUT that was out', async () => {
    const out = deferred<QuestionAnswerOutcome>();
    api.putQuestionAnswer.mockReturnValueOnce(out.promise);
    const card = await sent();

    card.disconnect();
    out.resolve(accepted([1, 2, 3], 1));
    await settle();

    expect(card.now).toMatchObject({ state: 'sending', mine: null });
  });

  it('ignores a read that was out', async () => {
    const first = deferred<GuestQuestionView>();
    api.getGuestQuestion.mockReturnValueOnce(first.promise);
    const card = await open();

    card.disconnect();
    first.resolve(view({ mine: answer([1, 2, 3]) }));
    await settle();

    expect(card.now).toMatchObject({ state: 'loading', mine: null });
  });

  it('drops the wait for another read', async () => {
    api.getGuestQuestion.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    const card = await open();
    expect(waits).toHaveLength(1);

    card.disconnect();

    expect(waits).toEqual([]);
  });
});

describe('the language', () => {
  it('goes with every read and send', async () => {
    const card = await open();
    card.session.readIn('th');

    card.follow({ roomSeesCounts: false });
    await settle();
    card.session.change([1, 2, 3]);
    card.session.send();
    await settle();

    expect(api.getGuestQuestion).toHaveBeenLastCalledWith('482913', 'th');
    expect(api.putQuestionAnswer.mock.calls[0]![2]).toBe('th');
  });
});

describe('an answer the server already holds', () => {
  it('is sent when sending again after a lost response meets a 409', async () => {
    api.putQuestionAnswer
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce(stale({ mine: answer([1, 2, 3]) }));
    const card = await sent();
    expect(card.now).toMatchObject({ state: 'queued', failure: null });

    await wake();

    expect(card.now).toMatchObject({ state: 'sent', draft: [1, 2, 3], failure: null });
  });

  it('is sent when the PUT fails after a re-read already found it', async () => {
    const out = deferred<QuestionAnswerOutcome>();
    api.putQuestionAnswer.mockReturnValueOnce(out.promise);
    const card = await sent();
    server = view({ mine: answer([1, 2, 3]) });
    card.follow({}, 'reconnecting');
    card.follow();
    await settle();

    out.reject(new TypeError('Failed to fetch'));
    await settle();

    expect(card.now).toMatchObject({ state: 'sent', failure: null });
  });
});

describe('a 409', () => {
  it('asks again after a 409', async () => {
    api.putQuestionAnswer.mockResolvedValueOnce(stale({ mine: answer([5, 5, 5], 2) }));
    const card = await sent();
    expect(card.now).toMatchObject({ state: 'conflict', draft: [1, 2, 3], locked: false });

    card.session.send();
    await settle();

    expect(puts()[1]).toEqual({ round: 'r1', values: [1, 2, 3], revision: 2 });
    expect(card.now.state).toBe('sent');
  });

  it('says whether another answer or a changed question is why', async () => {
    api.putQuestionAnswer.mockResolvedValueOnce(stale({ mine: answer([5, 5, 5], 2) }));
    expect((await sent()).now).toMatchObject({ state: 'conflict', elsewhere: true });

    api.putQuestionAnswer.mockResolvedValueOnce(stale());
    expect((await sent()).now).toMatchObject({ state: 'conflict', elsewhere: false });
  });

  it('clears to the answer another tab sent', async () => {
    api.putQuestionAnswer.mockResolvedValueOnce(stale({ mine: answer([5, 5, 5], 2) }));
    const card = await sent();

    card.session.clear();

    expect(card.now).toMatchObject({ state: 'sent', draft: [5, 5, 5] });
  });

  it('clears to an empty draft when nothing was ever sent', async () => {
    api.putQuestionAnswer.mockResolvedValueOnce(stale());
    const card = await sent();

    card.session.clear();

    expect(card.now).toMatchObject({ state: 'choosing', draft: [null, null, null] });
  });

  it('keeps a 409 through a lost connection and its re-read', async () => {
    const out = deferred<QuestionAnswerOutcome>();
    api.putQuestionAnswer.mockReturnValueOnce(out.promise);
    const card = await sent();
    card.follow({}, 'reconnecting');
    out.resolve(stale());
    await settle();
    expect(card.now.state).toBe('conflict');

    card.follow();
    expect(card.now.state).toBe('loading');
    await settle();

    expect(card.now).toMatchObject({ state: 'conflict', draft: [1, 2, 3] });
    expect(puts()).toHaveLength(1);
  });
});

describe('offline', () => {
  it('lets a waiting answer be changed, and sends nothing until Send is tapped again', async () => {
    const card = await open();
    card.session.change([1, 2, 3]);
    card.follow({}, 'reconnecting');
    card.session.send();

    card.session.edit();
    expect(card.now).toMatchObject({ state: 'choosing', draft: [1, 2, 3], locked: false });
    card.follow();
    await settle();

    expect(card.now).toMatchObject({ state: 'choosing', draft: [1, 2, 3] });
    expect(puts()).toEqual([]);
  });

  it('sends a waiting answer after the reconnect', async () => {
    const card = await open();
    card.session.change([1, 2, 3]);
    card.follow({}, 'reconnecting');
    card.session.send();
    expect(card.now).toMatchObject({ state: 'queued', locked: true });
    expect(puts()).toEqual([]);

    card.follow();
    await settle();

    expect(puts()).toEqual([{ round: 'r1', values: [1, 2, 3], revision: 0 }]);
    expect(card.now.state).toBe('sent');
  });

  it('queues a PUT that failed because the connection went', async () => {
    const out = deferred<QuestionAnswerOutcome>();
    api.putQuestionAnswer.mockReturnValueOnce(out.promise);
    const card = await sent();
    card.follow({}, 'reconnecting');
    out.reject(new TypeError('Failed to fetch'));
    await settle();
    expect(card.now.state).toBe('queued');

    card.follow();
    await settle();

    expect(puts()).toHaveLength(2);
    expect(card.now.state).toBe('sent');
  });

  it('locks without sending again when only the response was lost', async () => {
    const out = deferred<QuestionAnswerOutcome>();
    api.putQuestionAnswer.mockReturnValueOnce(out.promise);
    const card = await sent();
    card.follow({}, 'reconnecting');
    out.reject(new TypeError('Failed to fetch'));
    await settle();

    server = view({ mine: answer([1, 2, 3]) });
    card.follow();
    await settle();

    expect(card.now.state).toBe('sent');
    expect(puts()).toHaveLength(1);
  });

  it('keeps a sent answer through a reconnect', async () => {
    const card = await sent();
    server = view({ mine: answer([1, 2, 3]) });

    card.follow({}, 'reconnecting');
    card.follow();
    expect(card.now).toMatchObject({ state: 'loading', draft: [1, 2, 3], locked: true });
    await settle();

    expect(card.now).toMatchObject({ state: 'sent', draft: [1, 2, 3] });
    expect(puts()).toHaveLength(1);
  });

  it('keeps a half-filled draft when another tab has sent meanwhile', async () => {
    const card = await open();
    card.session.change([4, null, null]);

    server = view({ mine: answer([1, 2, 3]) });
    card.follow({}, 'reconnecting');
    card.follow();
    await settle();

    expect(card.now).toMatchObject({ state: 'choosing', draft: [4, null, null] });
  });

  it('can be cleared while it waits, so nothing goes', async () => {
    const card = await open();
    card.session.change([1, 2, 3]);
    card.follow({}, 'reconnecting');
    card.session.send();

    card.session.clear();
    card.follow();
    await settle();

    expect(card.now).toMatchObject({ state: 'choosing', draft: [null, null, null] });
    expect(puts()).toEqual([]);
  });

  it('keeps waiting when an earlier read fails while offline', async () => {
    const card = await open();
    const late = deferred<GuestQuestionView>();
    api.getGuestQuestion.mockReturnValueOnce(late.promise);
    card.follow({ roomSeesCounts: false });
    await settle();
    card.session.change([1, 2, 3]);
    card.follow({ roomSeesCounts: false }, 'reconnecting');
    card.session.send();

    late.reject(new TypeError('Failed to fetch'));
    await settle();

    expect(card.now.state).toBe('queued');
  });
});

describe('a refusal', () => {
  it('keeps the draft and says which, and send tries again', async () => {
    api.putQuestionAnswer.mockRejectedValueOnce(new ApiError('too_many_answers', 429));
    const card = await sent();
    expect(card.now).toMatchObject({
      state: 'failed',
      draft: [1, 2, 3],
      failure: { kind: 'refused', code: 'too_many_answers' },
    });

    card.session.send();
    await settle();

    expect(card.now).toMatchObject({ state: 'sent', failure: null });
  });
});

describe('closing', () => {
  const closed = { phase: 'closed' } as const;
  const close = async (card: Awaited<ReturnType<typeof open>>, current = {}) => {
    server = view({ activity: activity(closed), ...current });
    card.follow(closed);
    await settle();
  };

  it('shows the sent values, not a change that was never sent', async () => {
    const card = await sent();
    card.session.edit();
    card.session.change([3, 3, 3]);

    await close(card, { mine: answer([1, 2, 3]) });

    expect(card.now).toMatchObject({ state: 'closedSent', draft: [1, 2, 3], locked: true });
  });

  it('keeps a draft that was filled in and never sent', async () => {
    const card = await open();
    card.session.change([1, null, null]);

    await close(card);

    expect(card.now).toMatchObject({ state: 'closedPartDone', draft: [1, null, null] });
  });

  it('says a complete draft was never sent', async () => {
    const card = await open();
    card.session.change([1, 2, 3]);

    await close(card);

    expect(card.now).toMatchObject({ state: 'closedNotSent', draft: [1, 2, 3], locked: true });
  });

  it('is untouched when the draft is still the empty one', async () => {
    const card = await open();
    card.session.change([1, null, null]);
    card.session.change([null, null, null]);

    await close(card);

    expect(card.now.state).toBe('closedUntouched');
  });

  it('knows a guest who joined after it closed', async () => {
    server = view({ activity: activity(closed), joinedLate: true });

    const card = await open(activity(closed));

    expect(card.now).toMatchObject({ state: 'joinedLate', locked: true });
  });

  it('says the answer was not sent when the close beat the PUT', async () => {
    api.putQuestionAnswer.mockResolvedValueOnce(stale({ activity: activity(closed) }));
    const card = await sent();

    await close(card);

    expect(card.now).toMatchObject({
      state: 'failed',
      failure: { kind: 'closedBeforeSent' },
      locked: true,
    });
  });

  it('stays sending until a PUT that beat the close comes back', async () => {
    const out = deferred<QuestionAnswerOutcome>();
    api.putQuestionAnswer.mockReturnValueOnce(out.promise);
    const card = await sent();

    await close(card);
    expect(card.now.state).toBe('sending');
    out.resolve(accepted([1, 2, 3], 1));
    await settle();

    expect(card.now).toMatchObject({ state: 'closedSent', draft: [1, 2, 3] });
  });

  it('never sends a waiting answer into a closed question', async () => {
    const card = await open();
    card.session.change([1, 2, 3]);
    card.follow({}, 'reconnecting');
    card.session.send();

    await close(card);

    expect(card.now).toMatchObject({ state: 'failed', failure: { kind: 'closedBeforeSent' } });
    expect(puts()).toEqual([]);
  });
});

describe('the tally', () => {
  const tally = (room: (number | null)[] | null, answered = 1): QuestionTally => ({
    type: 'pollTally',
    round: 'r1',
    answered,
    counts: null,
    room,
  });

  it('keeps the room it holds when a later tally has none', async () => {
    const card = await open();

    tallies(tally([2.5, 4, null]));
    tallies(tally(null, 7));

    expect(card.now.tally).toEqual(tally([2.5, 4, null], 7));
  });

  it('watches an afterAnswer round once this guest has answered', async () => {
    const card = await open(activity({ results: 'afterAnswer' }));
    expect(watchPoll).not.toHaveBeenCalled();

    card.session.change([1, 2, 3]);
    card.session.send();
    await settle();

    expect(watchPoll).toHaveBeenCalledTimes(1);
  });
});

describe('which question the view is about', () => {
  it('stays when a draft round opens', async () => {
    server = view({ activity: activity({ round: null, phase: 'draft' }) });
    const card = await open(activity({ round: null, phase: 'draft' }));
    const before = card.now.question;

    server = view();
    card.follow({ round: 'r1', phase: 'open' });
    await settle();

    expect(card.now).toMatchObject({ state: 'choosing', question: before });
  });

  it('moves on with a new round, and with a draft on another slide', async () => {
    const card = await open();
    const first = card.now.question;

    card.follow({ round: 'r2', number: 2 });
    expect(card.now.question).toBe(first + 1);

    card.follow({ round: null, phase: 'draft' });
    card.session.follow(4, activity({ round: null, phase: 'draft' }), 'live', rules);
    expect(card.now.question).toBe(first + 3);
  });

  it('stays when the slide is renumbered within a round', async () => {
    const card = await open();
    const before = card.now.question;

    card.session.follow(5, activity(), 'live', rules);

    expect(card.now.question).toBe(before);
  });
});

describe('a guess once the real number is shown', () => {
  const closed = activity({ phase: 'closed', options: [] });
  const standing = { others: 37, further: 29 };
  const guess: QuestionInputRules = {
    start: () => [null],
    ready: (draft) => draft[0] !== null,
  };
  // What the server holds once it shows `shown`, for a guest who guessed.
  const shownView = (shown: number) =>
    view({ activity: { ...closed, answer: shown }, mine: answer([150]), guess: standing });
  const reads = () => api.getGuestQuestion.mock.calls.length;

  // A phone on a closed round, then told the number.
  async function onClosed(mine: QuestionAnswer | null = answer([150]), pick = () => 0.5) {
    server = view({ activity: closed, mine });
    const session = new QuestionAnswerSession(
      '482913',
      polls,
      3,
      closed,
      'live',
      guess,
      later,
      pick,
    );
    const disconnect = session.connect();
    await settle();
    const show = (shown?: number) =>
      session.follow(
        3,
        { ...closed, ...(shown !== undefined && { answer: shown }) },
        'live',
        guess,
      );
    return { session, disconnect, show };
  }

  it('reads the guest’s view once more after a wait when the answer is shown', async () => {
    const card = await onClosed();
    server = shownView(137);

    card.show(137);

    expect(waits.map((w) => w.ms)).toEqual([1500]);
    expect(reads()).toBe(1);
    expect(card.session.snapshot().guess).toBeNull();
    await wake();
    expect(reads()).toBe(2);
    expect(card.session.snapshot().guess).toEqual(standing);
    card.show(137);
    expect(waits).toEqual([]);
  });

  it.each([
    [0, 0],
    [0.999999, 2999],
  ])('waits from none to 3 seconds: %f of them is %i ms', async (pick, ms) => {
    const card = await onClosed(answer([150]), () => pick);

    card.show(137);

    expect(waits.map((w) => w.ms)).toEqual([ms]);
  });

  it('reads once for each time the number is shown, and drops the standing when it is hidden', async () => {
    const card = await onClosed();
    server = shownView(137);
    card.show(137);
    await wake();

    card.show();

    expect(card.session.snapshot().guess).toBeNull();
    expect(waits).toEqual([]);
    server = shownView(0);
    card.show(0);
    expect(card.session.snapshot().guess).toBeNull();
    expect(waits).toHaveLength(1);
    await wake();
    expect(reads()).toBe(3);
    expect(card.session.snapshot().guess).toEqual(standing);

    card.show();
    card.show(0);
    expect(waits).toHaveLength(1);
  });

  it.each([
    ['the number is hidden again', (card: Awaited<ReturnType<typeof onClosed>>) => card.show()],
    ['the page is left', (card: Awaited<ReturnType<typeof onClosed>>) => card.disconnect()],
    [
      'a new round starts',
      (card: Awaited<ReturnType<typeof onClosed>>) => {
        server = view({ activity: activity({ round: 'r2', options: [] }) });
        card.session.follow(3, activity({ round: 'r2', options: [] }), 'live', guess);
      },
    ],
  ])('cancels the wait when %s', async (_name, leave) => {
    const card = await onClosed();
    card.show(137);
    expect(waits).toHaveLength(1);

    leave(card);
    await settle();

    expect(waits).toEqual([]);
  });

  it('never reads again for a guest who didn’t answer', async () => {
    const card = await onClosed(null);

    card.show(137);
    await settle();

    expect(waits).toEqual([]);
    expect(reads()).toBe(1);
  });

  it('doesn’t read again when the first read already brought the standing', async () => {
    server = shownView(137);
    const session = new QuestionAnswerSession(
      '482913',
      polls,
      3,
      { ...closed, answer: 137 },
      'live',
      guess,
      later,
    );
    session.connect();
    await settle();

    expect(session.snapshot().guess).toEqual(standing);
    expect(waits).toEqual([]);
    expect(reads()).toBe(1);
  });

  it('reads once more for a guest whose first read was made before the number was shown', async () => {
    server = view({ activity: closed, mine: answer([150]) });
    const session = new QuestionAnswerSession(
      '482913',
      polls,
      3,
      { ...closed, answer: 137 },
      'live',
      guess,
      later,
    );
    session.connect();
    await settle();

    expect(waits).toHaveLength(1);
    server = shownView(137);
    await wake();
    expect(session.snapshot().guess).toEqual(standing);
    expect(waits).toEqual([]);
  });
});

// A PUT that never reached the server while the hub still says live: the answer waits, a read and then a send.
describe('a network failure while live', () => {
  async function lost(values = [1, 2, 3]) {
    api.putQuestionAnswer.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    const card = await sent(values);
    expect(card.now).toMatchObject({ state: 'queued', failure: null, locked: true });
    return card;
  }

  it('waits, reads and sends it again by itself', async () => {
    const card = await lost();

    await wake();

    expect(puts()).toHaveLength(2);
    expect(card.now.state).toBe('sent');
  });

  it('keeps one waiting state while the reads work and the send never does', async () => {
    const card = await lost();
    api.putQuestionAnswer.mockRejectedValue(new TypeError('Failed to fetch'));
    const states = new Set<string>();
    card.session.subscribe(() => states.add(card.session.snapshot().state));

    for (let i = 0; i < 4; i++) await wake();

    expect(puts().length).toBeGreaterThan(2);
    expect([...states].filter((state) => state !== 'queued')).toEqual([]);
    expect(card.now.state).toBe('queued');
  });

  it('leaves a change alone when the retry it took back lands late', async () => {
    const card = await lost();
    const out = deferred<QuestionAnswerOutcome>();
    api.putQuestionAnswer.mockReturnValueOnce(out.promise);
    await wake();

    card.session.edit();
    card.session.change([3, 2, 1]);
    out.resolve(accepted([1, 2, 3], 1));
    await settle();

    expect(card.now).toMatchObject({ state: 'choosing', draft: [3, 2, 1] });
  });

  it('is not sent twice when only the response was lost', async () => {
    const card = await lost();
    server = view({ mine: answer([1, 2, 3]) });

    await wake();

    expect(puts()).toHaveLength(1);
    expect(card.now.state).toBe('sent');
  });

  it('is not sent once the question closed, even if it opens again', async () => {
    const card = await lost();

    card.follow({ phase: 'closed' });
    card.follow();
    await settle();

    expect(puts()).toHaveLength(1);
    expect(card.now).toMatchObject({ state: 'failed', failure: { kind: 'closedBeforeSent' } });
  });

  it('is not sent into a new round', async () => {
    const card = await lost();
    server = view({ activity: activity({ round: 'round-2' }) });

    card.follow({ round: 'round-2' });
    await settle();

    expect(puts()).toHaveLength(1);
    expect(card.now.state).toBe('choosing');
  });

  it('sends a changed answer over its own first try, which a 409 turns up, without asking', async () => {
    const card = await lost();
    api.putQuestionAnswer
      .mockResolvedValueOnce(stale({ mine: answer([1, 2, 3]) }))
      .mockResolvedValueOnce(accepted([4, 5, 1], 2));

    card.session.edit();
    card.session.change([4, 5, 1]);
    card.session.send();
    await settle();

    expect(puts()[2]).toEqual({ round: 'r1', values: [4, 5, 1], revision: 1 });
    expect(card.now).toMatchObject({ state: 'sent', draft: [4, 5, 1] });
  });

  it('never writes over a newer answer given elsewhere', async () => {
    const card = await lost();
    server = view({ mine: answer([5, 5, 5], 2) });

    await wake();

    expect(puts()).toHaveLength(1);
    expect(card.now).toMatchObject({ state: 'conflict', draft: [1, 2, 3] });
  });

  it('sends nothing more when a read lands while the retry is out', async () => {
    const card = await lost();
    const out = deferred<QuestionAnswerOutcome>();
    api.putQuestionAnswer.mockReturnValueOnce(out.promise);
    await wake();
    expect(puts()).toHaveLength(2);

    card.follow({ roomSeesCounts: false });
    await settle();

    expect(puts()).toHaveLength(2);
    out.resolve(accepted([1, 2, 3], 1));
    await settle();
    expect(card.now.state).toBe('sent');
  });

  it('does not call its own first try an answer from elsewhere once closed', async () => {
    const card = await lost();
    api.putQuestionAnswer.mockResolvedValueOnce(
      stale({ activity: activity({ phase: 'closed' }), mine: answer([1, 2, 3]) }),
    );

    card.session.edit();
    card.session.change([4, 5, 1]);
    card.session.send();
    await settle();

    expect(card.now).toMatchObject({
      state: 'failed',
      failure: { kind: 'closedBeforeSent' },
      elsewhere: false,
    });
  });

  it('goes once when the hub drops and comes back before the wait is over', async () => {
    const card = await lost();

    card.follow({}, 'reconnecting');
    card.follow();
    await settle();
    while (waits.length > 0) await wake();

    expect(puts()).toHaveLength(2);
    expect(card.now.state).toBe('sent');
  });

  it('sends nothing more once the guest took it back', async () => {
    const card = await lost();

    card.session.edit();
    while (waits.length > 0) await wake();

    expect(puts()).toHaveLength(1);
    expect(card.now).toMatchObject({ state: 'choosing', draft: [1, 2, 3] });
  });
});
