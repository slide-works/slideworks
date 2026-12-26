import type { Page } from 'playwright/test';
import { forOneReader } from './fixtures/forOneReader';
import { itemSharing, looks } from './fixtures/screens';
import { playbookEditor, playbookJoined, playbooks } from './fixtures/playbooks';

type StubbedResponse = { status?: number; json?: unknown } | 'network-down';
// One answer for every request of a call, or a list answered in order (the last one repeats).
type StubbedResponses = StubbedResponse | readonly StubbedResponse[];

// Every call of src/playbooks/api.ts, by the name of its function without "Playbook" (listPlaybooks is `list`), plus `looks`:
// GET /api/looks, which the template picker reads.
export type PlaybookCall =
  | 'list'
  | 'create'
  | 'get'
  | 'save'
  | 'delete'
  | 'duplicate'
  | 'joined'
  | 'getSharing'
  | 'putSharing'
  | 'dismissNotice'
  | 'looks'
  | 'counts';

// One request the page made: which call, the playbook it was for, and the body it sent.
export type PlaybookRequest = { call: PlaybookCall; id: string | null; body: unknown };

const ONE = '([^/]+)';
const CALLS: readonly { call: PlaybookCall; method: string; path: RegExp }[] = [
  { call: 'list', method: 'GET', path: /^\/api\/playbooks$/ },
  { call: 'create', method: 'POST', path: /^\/api\/playbooks$/ },
  { call: 'counts', method: 'GET', path: /^\/api\/playbooks\/counts$/ },
  { call: 'get', method: 'GET', path: new RegExp(`^/api/playbooks/${ONE}$`) },
  { call: 'save', method: 'PUT', path: new RegExp(`^/api/playbooks/${ONE}$`) },
  { call: 'delete', method: 'DELETE', path: new RegExp(`^/api/playbooks/${ONE}$`) },
  { call: 'duplicate', method: 'POST', path: new RegExp(`^/api/playbooks/${ONE}/duplicate$`) },
  { call: 'joined', method: 'GET', path: new RegExp(`^/api/playbooks/${ONE}/joined$`) },
  { call: 'getSharing', method: 'GET', path: new RegExp(`^/api/playbooks/${ONE}/sharing$`) },
  { call: 'putSharing', method: 'PUT', path: new RegExp(`^/api/playbooks/${ONE}/sharing$`) },
  { call: 'dismissNotice', method: 'POST', path: /^\/api\/playbooks\/notice\/dismiss$/ },
];

const editor = forOneReader(playbookEditor);
const list = {
  ...playbooks,
  mine: playbooks.mine.map(forOneReader),
  public: playbooks.public.map(forOneReader),
  sharedWithMe: playbooks.sharedWithMe.map(forOneReader),
};
const saved = { applied: true, othersLosing: 0, playbooksMadePrivate: [], sharing: itemSharing };

// What each call answers unless a spec says otherwise: the screen samples, in the status the server uses (201 for a new or
// duplicated playbook, 204 with no body for delete and dismissNotice).
const DEFAULTS: { [C in PlaybookCall]: { status: number; json?: unknown } } = {
  list: { status: 200, json: list },
  create: { status: 201, json: editor },
  get: { status: 200, json: editor },
  save: { status: 200, json: editor },
  delete: { status: 204 },
  duplicate: { status: 201, json: editor },
  joined: { status: 200, json: playbookJoined },
  getSharing: { status: 200, json: itemSharing },
  putSharing: { status: 200, json: saved },
  dismissNotice: { status: 204 },
  looks: { status: 200, json: looks },
  counts: {
    status: 200,
    json: {
      playbooks: playbooks.mine.length + playbooks.sharedWithMe.length + playbooks.public.length,
      pages: 6,
    },
  },
};

const isList = (answers: StubbedResponses): answers is readonly StubbedResponse[] =>
  Array.isArray(answers);

// Answers every Playbooks call, and GET /api/looks, at the network boundary in component tests, so the page under test makes
// its real requests. Each call answers its sample unless `responses` names it; a refusal is
// `{ status: 400, json: { error: code, field, message } }`, and a list answers the call's first request with its first
// entry, the next with the second, and so on. The returned list fills with the requests made to the playbook routes.
export async function stubPlaybooksApi(
  page: Page,
  responses: { [C in PlaybookCall]?: StubbedResponses } = {},
): Promise<PlaybookRequest[]> {
  const requests: PlaybookRequest[] = [];
  const asked = new Map<PlaybookCall, number>();
  await page.route(/\/api\/(playbooks(\/|\?|$)|looks(\?|$))/, (route) => {
    const request = route.request();
    const { pathname } = new URL(request.url());
    const isLooks = pathname === '/api/looks';
    const found = isLooks
      ? request.method() === 'GET'
        ? { call: 'looks' as const, path: /^\/api\/looks$/ }
        : undefined
      : CALLS.find(({ method, path }) => method === request.method() && path.test(pathname));
    if (!found) return route.fallback();

    const id = isLooks ? undefined : found.path.exec(pathname)?.[1];
    // The looks and the tab counts are read on the side of what a spec follows.
    if (!isLooks && found.call !== 'counts') {
      requests.push({
        call: found.call,
        id: id === undefined ? null : decodeURIComponent(id),
        body: request.postDataJSON() as unknown,
      });
    }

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
