import type { Page } from 'playwright/test';
import { forOneReader } from './fixtures/forOneReader';
import { pageEditor, pageVisibility, pages } from './fixtures/pages';
import { itemSharing } from './fixtures/screens';

type StubbedResponse = { status?: number; json?: unknown } | 'network-down';
// One answer for every request of a call, or a list answered in order (the last one repeats).
type StubbedResponses = StubbedResponse | readonly StubbedResponse[];

// Every call of src/playbooks/pages/api.ts, by the name of its function without "Page" (listPages is `list`).
export type PageCall =
  | 'list'
  | 'create'
  | 'get'
  | 'save'
  | 'visibility'
  | 'getSharing'
  | 'putSharing'
  | 'delete'
  | 'duplicate';

// One request the page made: which call, the page it was for, the query string (list) and the body it sent.
export type PageRequest = {
  call: PageCall;
  id: string | null;
  query: Record<string, string>;
  body: unknown;
};

const ONE = '([^/]+)';
const CALLS: readonly { call: PageCall; method: string; path: RegExp }[] = [
  { call: 'list', method: 'GET', path: /^\/api\/pages$/ },
  { call: 'create', method: 'POST', path: /^\/api\/pages$/ },
  { call: 'get', method: 'GET', path: new RegExp(`^/api/pages/${ONE}$`) },
  { call: 'save', method: 'PUT', path: new RegExp(`^/api/pages/${ONE}$`) },
  { call: 'visibility', method: 'PUT', path: new RegExp(`^/api/pages/${ONE}/visibility$`) },
  { call: 'getSharing', method: 'GET', path: new RegExp(`^/api/pages/${ONE}/sharing$`) },
  { call: 'putSharing', method: 'PUT', path: new RegExp(`^/api/pages/${ONE}/sharing$`) },
  { call: 'delete', method: 'DELETE', path: new RegExp(`^/api/pages/${ONE}$`) },
  { call: 'duplicate', method: 'POST', path: new RegExp(`^/api/pages/${ONE}/duplicate$`) },
];

const editor = forOneReader(pageEditor);
const list = { ...pages, pages: pages.pages.map(forOneReader) };
// The sharing sample is a playbook's: a page has no "everyone" level and no private pages.
const sharing = {
  ...itemSharing,
  everyone: null,
  privatePages: [],
  link: pageEditor.url,
};
const saved = { applied: true, othersLosing: 0, playbooksMadePrivate: [], sharing };

// What each call answers unless a spec says otherwise: the screen samples, in the status the server uses (201 for a new or
// duplicated page, 204 with no body for delete).
const DEFAULTS: { [C in PageCall]: { status: number; json?: unknown } } = {
  list: { status: 200, json: list },
  create: { status: 201, json: editor },
  get: { status: 200, json: editor },
  save: { status: 200, json: editor },
  visibility: { status: 200, json: pageVisibility },
  getSharing: { status: 200, json: sharing },
  putSharing: { status: 200, json: saved },
  delete: { status: 204 },
  duplicate: { status: 201, json: editor },
};

const isList = (answers: StubbedResponses): answers is readonly StubbedResponse[] =>
  Array.isArray(answers);

// Answers every Pages call at the network boundary in component tests, so the page under test makes its real requests. Each
// call answers its sample unless `responses` names it; a refusal is `{ status: 400, json: { error: code, field, message } }`,
// and a list answers the call's first request with its first entry, the next with the second, and so on. The returned list
// fills with the requests made to the page routes.
export async function stubPagesApi(
  page: Page,
  responses: { [C in PageCall]?: StubbedResponses } = {},
): Promise<PageRequest[]> {
  const requests: PageRequest[] = [];
  const asked = new Map<PageCall, number>();
  await page.route(/\/api\/pages(\/|\?|$)/, (route) => {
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
      query: Object.fromEntries(url.searchParams),
      body: request.postDataJSON() as unknown,
    });

    const nth = asked.get(found.call) ?? 0;
    asked.set(found.call, nth + 1);
    const answers = responses[found.call] ?? DEFAULTS[found.call];
    const response = isList(answers) ? answers[Math.min(nth, answers.length - 1)] : answers;
    if (response === 'network-down') return route.abort('connectionrefused');
    const status = response.status ?? 200;
    return response.json === undefined
      ? route.fulfill({ status })
      : route.fulfill({ status, json: response.json });
  });
  return requests;
}
