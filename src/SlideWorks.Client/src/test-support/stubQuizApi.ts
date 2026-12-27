import actionsJson from '@contracts/screens/quiz-actions.json' with { type: 'json' };
import type { Page, Route } from 'playwright/test';
import type { PollControlView, PollRefusalCode } from '../polls/types';
import type { QuizNameRefusal, QuizPlayerList } from '../quiz/types';
import { quizControlView } from './fixtures/quizStates';

export type QuizCall =
  | 'start'
  | 'close'
  | 'time'
  | 'answer'
  | 'replay'
  | 'again'
  | 'players'
  | 'rename'
  | 'name'
  | 'suggestion';

// One call the page made. `player` is there on a rename, and `body` where the call sends one.
export type StubQuizCall = { call: QuizCall; player?: string; body?: unknown };

// Every code a quiz route refuses with. The presenter's: not_live and wrong_phase (409), forbidden (403, someone who can
// view the deck but not present it), not_a_quiz (404) and seconds (400); forbidden and not_a_quiz are the stub's wording.
// The rest are a guest's.
export type StubQuizRefusal =
  | PollRefusalCode
  | QuizNameRefusal
  | 'name_taken'
  | 'not_a_quiz'
  | 'forbidden'
  | 'seconds: must be 10';

const STATUS: Partial<Record<StubQuizRefusal, number>> = {
  not_live: 409,
  wrong_phase: 409,
  name_taken: 409,
  not_a_quiz: 404,
  forbidden: 403,
  no_session: 404,
  too_many_attempts: 429,
};

export type StubQuizOptions = {
  deckId?: string;
  slide?: number;
  // The join code the guest's page is on.
  code?: string;
  // What every presenter action answers with. Default: quiz.json's "open" state.
  control?: PollControlView;
  players?: QuizPlayerList;
};

// Component tests only: plays the quiz routes (C7, C8) at the network boundary. A presenter action answers with the
// control view the stub holds, after refusing 409 wrong_phase when its run (and question, but for again) isn't that
// view's. It moves no state: a test sets the next view with setControl. A name is accepted as sent. refuse() makes the
// next call of a route fail with a code, and drop() makes it never reach the server. Call it before mount().
export async function stubQuizApi(
  page: Page,
  {
    deckId = 'deck-1',
    slide = 4,
    code = '482913',
    control = quizControlView('open'),
    players = actionsJson.players,
  }: StubQuizOptions = {},
) {
  let current = structuredClone(control);
  const calls: StubQuizCall[] = [];
  const failures = new Map<QuizCall, (StubQuizRefusal | 'network-down')[]>();

  const onScreen = (call: QuizCall, body: { run?: string; question?: number | null }) =>
    body.run === current.quiz?.run &&
    (call === 'again' || body.question === current.quiz?.question);

  const reply = (call: QuizCall, body: unknown): { status?: number; json: unknown } => {
    switch (call) {
      case 'players':
        return { json: players };
      case 'rename':
        return { json: current };
      case 'name':
        return { json: { name: (body as { name: string }).name } };
      case 'suggestion':
        return { json: actionsJson.suggestion };
      default:
        return onScreen(call, body as { run?: string; question?: number | null })
          ? { json: current }
          : { status: 409, json: { error: 'wrong_phase' } };
    }
  };

  const handle = async (route: Route, call: QuizCall, player?: string) => {
    const sends = call !== 'players' && call !== 'rename' && call !== 'suggestion';
    const body: unknown = sends ? route.request().postDataJSON() : undefined;
    calls.push({ call, ...(player && { player }), ...(sends && { body }) });
    const failure = failures.get(call)?.shift();
    if (failure === 'network-down') return route.abort('connectionrefused');
    if (failure !== undefined) {
      const json = failure === 'name_taken' ? actionsJson.nameTaken : { error: failure };
      return route.fulfill({ status: STATUS[failure] ?? 400, json });
    }
    return route.fulfill({ status: 200, ...reply(call, body) });
  };

  const base = `/api/decks/${encodeURIComponent(deckId)}/quiz/${slide}`;
  for (const call of ['start', 'close', 'time', 'answer', 'replay', 'again', 'players'] as const) {
    await page.route(new RegExp(`${base}/${call}$`), (route) => handle(route, call));
  }
  const rename = new RegExp(`${base}/players/([^/]+)/rename$`);
  await page.route(rename, (route) =>
    handle(route, 'rename', decodeURIComponent(rename.exec(route.request().url())![1])),
  );
  // The phone prefixes its calls with its language once it has one: /th/api/join/…
  const join = `/api/join/${encodeURIComponent(code)}/quiz`;
  for (const call of ['name', 'suggestion'] as const) {
    await page.route(new RegExp(`${join}/${call}$`), (route) => handle(route, call));
  }

  return {
    // Each call the page made, in order, refused ones included.
    calls,
    setControl(next: PollControlView) {
      current = structuredClone(next);
    },
    refuse(call: QuizCall, refusal: StubQuizRefusal) {
      failures.set(call, [...(failures.get(call) ?? []), refusal]);
    },
    drop(call: QuizCall) {
      failures.set(call, [...(failures.get(call) ?? []), 'network-down']);
    },
  };
}
