import type { Page } from 'playwright/test';
import { teamPeople, teamSearch } from './fixtures/screens';

type StubbedResponse = { status?: number; json?: unknown } | 'network-down';
// One answer for every request of a call, or a list answered in order (the last one repeats).
type StubbedResponses = StubbedResponse | readonly StubbedResponse[];

// Every call of src/api/teams.ts.
export type TeamCall = 'search' | 'people' | 'overlap';

// One request the page made: which call, the team it was for (people), the query text (search) and the body (overlap).
export type TeamRequest = {
  call: TeamCall;
  id: string | null;
  query: string | null;
  body: unknown;
};

const CALLS: readonly { call: TeamCall; method: string; path: RegExp }[] = [
  { call: 'search', method: 'GET', path: /^\/api\/teams$/ },
  { call: 'people', method: 'GET', path: /^\/api\/teams\/([^/]+)\/people$/ },
  { call: 'overlap', method: 'POST', path: /^\/api\/teams\/overlap$/ },
];

// What each call answers unless a spec says otherwise: the screen samples, and nobody listed both ways.
const DEFAULTS: { [C in TeamCall]: { status: number; json: unknown } } = {
  search: { status: 200, json: teamSearch },
  people: { status: 200, json: teamPeople },
  overlap: { status: 200, json: { overlap: [] } },
};

const isList = (answers: StubbedResponses): answers is readonly StubbedResponse[] =>
  Array.isArray(answers);

// Answers every teams call at the network boundary in component tests. Each call answers its sample unless `responses`
// names it, and a list answers the call's first request with its first entry, the next with the second, and so on. The
// returned list fills with the requests made. A spec whose answer depends on the team asked for routes it itself.
export async function stubTeamsApi(
  page: Page,
  responses: { [C in TeamCall]?: StubbedResponses } = {},
): Promise<TeamRequest[]> {
  const requests: TeamRequest[] = [];
  const asked = new Map<TeamCall, number>();
  await page.route(/\/api\/teams(\/|\?|$)/, (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const found = CALLS.find(
      ({ method, path }) => method === request.method() && path.test(url.pathname),
    );
    if (!found) return route.fallback();

    const id = found.path.exec(url.pathname)?.[1];
    requests.push({
      call: found.call,
      id: id === undefined ? null : decodeURIComponent(id),
      query: url.searchParams.get('query'),
      body: request.postDataJSON() as unknown,
    });

    const nth = asked.get(found.call) ?? 0;
    asked.set(found.call, nth + 1);
    const answers = responses[found.call] ?? DEFAULTS[found.call];
    const response = isList(answers) ? answers[Math.min(nth, answers.length - 1)] : answers;
    if (response === 'network-down') return route.abort('connectionrefused');
    return route.fulfill({ status: response.status ?? 200, json: response.json ?? {} });
  });
  return requests;
}
