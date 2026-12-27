import actionsJson from '@contracts/screens/quiz-actions.json' with { type: 'json' };
import type { Page, Route } from 'playwright/test';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../api/client';
import { quizControlView } from '../test-support/fixtures/quizStates';
import { stubQuizApi, type StubQuizRefusal } from '../test-support/stubQuizApi';
import {
  addQuizTime,
  closeQuizQuestion,
  getQuizPlayers,
  getQuizSuggestion,
  playQuizAgain,
  putQuizName,
  renameQuizPlayer,
  replayQuizQuestion,
  showQuizAnswer,
  startQuizQuestion,
} from './api';

const control = quizControlView('open');
const at = { run: control.quiz!.run, question: control.quiz!.question! };

// The stub plays the routes on a Playwright page. Here fetch hands each call to the handlers it registered.
const routes: { url: RegExp; handle: (route: Route) => unknown }[] = [];
const sent: { method: string; url: string }[] = [];
const page = {
  route: async (url: RegExp, handle: (route: Route) => unknown) => {
    routes.push({ url, handle });
  },
} as unknown as Page;

async function fetchThroughStub(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const url = String(input);
  const method = init?.method ?? 'GET';
  sent.push({ method, url });
  const found = routes.find((route) => route.url.test(url));
  if (found === undefined) return new Response(null, { status: 599 });
  return new Promise<Response>((resolve, reject) => {
    found.handle({
      request: () => ({
        url: () => url,
        postDataJSON: () => JSON.parse(String(init?.body)) as unknown,
      }),
      fulfill: async ({ status, json }: { status: number; json: unknown }) =>
        resolve(new Response(JSON.stringify(json), { status })),
      abort: async () => reject(new TypeError('Failed to fetch')),
    } as unknown as Route);
  });
}

beforeEach(() => {
  routes.length = 0;
  sent.length = 0;
  vi.stubGlobal('fetch', vi.fn(fetchThroughStub));
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const refused = (call: Promise<unknown>) => call.then(null, (error: unknown) => error);

const actions = [
  ['start', () => startQuizQuestion('deck-1', 4, at), at],
  ['close', () => closeQuizQuestion('deck-1', 4, at), at],
  ['time', () => addQuizTime('deck-1', 4, at), { ...at, seconds: 10 }],
  ['answer', () => showQuizAnswer('deck-1', 4, at), at],
  ['replay', () => replayQuizQuestion('deck-1', 4, at), at],
  ['again', () => playQuizAgain('deck-1', 4, at.run), { run: at.run }],
] as const;

describe('quiz api, the presenter', () => {
  it.each(actions)(
    'sends POST …/quiz/{slide}/%s and returns the view',
    async (call, send, body) => {
      const stub = await stubQuizApi(page);

      const view = await send();

      expect(view).toMatchObject({ slide: control.slide, quiz: { run: at.run } });
      expect(sent).toEqual([{ method: 'POST', url: `/api/decks/deck-1/quiz/4/${call}` }]);
      expect(stub.calls).toEqual([{ call, body }]);
    },
  );

  const refusals: [StubQuizRefusal, number][] = [
    ['not_live', 409],
    ['wrong_phase', 409],
    ['not_a_quiz', 404],
    ['forbidden', 403],
    ['seconds: must be 10', 400],
  ];

  describe.each(actions)('%s', (call, send) => {
    it.each(refusals)('rejects %s as an ApiError', async (code, status) => {
      const stub = await stubQuizApi(page);
      stub.refuse(call, code);

      const error = await refused(send());

      expect(error).toBeInstanceOf(ApiError);
      expect(error).toMatchObject({ status, message: code });
    });
  });

  it('is refused wrong_phase for a question that is not on screen', async () => {
    await stubQuizApi(page);

    const error = await refused(
      closeQuizQuestion('deck-1', 4, { ...at, question: at.question + 1 }),
    );

    expect(error).toMatchObject({ status: 409, message: 'wrong_phase' });
  });

  it('lists the players', async () => {
    await stubQuizApi(page);

    expect(await getQuizPlayers('deck-1', 4)).toEqual(actionsJson.players);
    expect(sent).toEqual([{ method: 'GET', url: '/api/decks/deck-1/quiz/4/players' }]);
  });

  it('renames a player and returns the view', async () => {
    const stub = await stubQuizApi(page);

    const view = await renameQuizPlayer('deck-1', 4, 'a b');

    expect(view.slide).toBe(control.slide);
    expect(sent).toEqual([
      { method: 'POST', url: '/api/decks/deck-1/quiz/4/players/a%20b/rename' },
    ]);
    expect(stub.calls).toEqual([{ call: 'rename', player: 'a b' }]);
  });

  it.each(['players', 'rename'] as const)('rejects a refused %s', async (call) => {
    const stub = await stubQuizApi(page);
    stub.refuse(call, 'not_live');

    const error = await refused(
      call === 'players' ? getQuizPlayers('deck-1', 4) : renameQuizPlayer('deck-1', 4, 'x'),
    );

    expect(error).toMatchObject({ status: 409, message: 'not_live' });
  });
});

const guestRefusals: [StubQuizRefusal, number][] = [
  ['no_guest', 400],
  ['no_session', 404],
  ['too_many_attempts', 429],
];

describe('quiz api, the guest', () => {
  it('sends the name in the phone’s language', async () => {
    const stub = await stubQuizApi(page);

    const outcome = await putQuizName('482913', 'Ploy', 'th');

    expect(outcome).toEqual({ type: 'accepted', name: 'Ploy' });
    expect(sent).toEqual([{ method: 'PUT', url: '/th/api/join/482913/quiz/name' }]);
    expect(stub.calls).toEqual([{ call: 'name', body: actionsJson.nameRequest }]);
  });

  it('gives a taken name’s suggestion as an outcome', async () => {
    const stub = await stubQuizApi(page);
    stub.refuse('name', 'name_taken');

    expect(await putQuizName('482913', 'Ploy')).toEqual({ type: 'taken', suggestion: 'Ploy 2' });
  });

  it.each([
    ...guestRefusals,
    ['name_required', 400],
    ['name_too_long', 400],
    ['name_refused', 400],
  ] as [StubQuizRefusal, number][])('rejects a name refused with %s', async (code, status) => {
    const stub = await stubQuizApi(page);
    stub.refuse('name', code);

    const error = await refused(putQuizName('482913', 'Ploy'));

    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status, message: code });
  });

  it('reads a suggestion', async () => {
    await stubQuizApi(page);

    expect(await getQuizSuggestion('482913')).toBe('Calm Badger');
    expect(sent).toEqual([{ method: 'GET', url: '/api/join/482913/quiz/suggestion' }]);
  });

  it.each(guestRefusals)('rejects a suggestion refused with %s', async (code, status) => {
    const stub = await stubQuizApi(page);
    stub.refuse('suggestion', code);

    const error = await refused(getQuizSuggestion('482913'));

    expect(error).toMatchObject({ status, message: code });
  });

  it('rejects with fetch’s error when the server is not reached', async () => {
    const stub = await stubQuizApi(page);
    stub.drop('name');

    expect(await refused(putQuizName('482913', 'Ploy'))).toBeInstanceOf(TypeError);
  });
});
