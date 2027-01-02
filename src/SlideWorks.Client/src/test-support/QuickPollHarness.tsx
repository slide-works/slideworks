import { expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import type { PresenterView } from '../api/types';
import type { LiveView } from '../live/liveView';
import type { PollControlView } from '../polls/types';
import type { PresentationState, PresentationUpdate } from '../presentation/types';
import type { StartQuickPoll } from '../quickPolls/types';
import { guestView } from './fixtures/guestStates';
import { pollControlView } from './fixtures/pollStates';
import { presentationState, presenterView } from './fixtures/presenting';
import { quickPollControl, quickPollItem, quickPollList } from './fixtures/quickPollStates';
import { deckPlayWithPoll, me } from './fixtures/screens';
import { stubApi } from './stubApi';
import { stubDeckHub } from './stubDeckHub';
import { pushPollControl, stubPollControlApi } from './stubPollControlApi';

// Component tests only (SW-619): the presenter window or the phone remote over a scripted hub and quick poll API.
//
//   const quick = await quickPollHarness(page, { screen: 'presenter' });
//   await mount(<AppRoutes />, quick.route);
//   await quick.ready();
//
// Give `test.use(PHONE)` for the remote, and a tablet's viewport and touch for the tablet window.

// Where the talk starts: a slide with no question of its own.
export const PLAIN_SLIDE = 8;
// The slide with a poll of its own, open.
export const OWN_POLL_SLIDE = 9;

export type QuickPollAction =
  'list' | 'start' | 'close' | 'reveal' | 'round' | 'back' | 'size' | 'save';

export type QuickPollCall =
  { action: 'read'; slide: number } | { action: QuickPollAction; id?: string; body?: unknown };

export type QuickPollHarnessOptions = {
  screen: 'presenter' | 'remote';
  // The deck is live (GET /live). Default true.
  live?: boolean;
  // The presenter's slide as the window joins. Default PLAIN_SLIDE.
  slide?: number;
  // A quick poll that is already on, as quickPollControl gives it. Its `slide` says where it was asked.
  current?: PollControlView;
  // Leaves each move unanswered until hub.releaseUpdates().
  holdUpdates?: boolean;
  // Changes the presentation state the window joins with, such as a running countdown.
  state?: Partial<PresentationState>;
  // Changes the presenter view before it is served.
  view?(view: PresenterView): void;
};

type Results = PollControlView['results'];

// The results of a round nobody has answered yet, as the server counts one.
function emptied(results: Results): Results {
  if (results?.type === 'scales')
    return {
      ...results,
      rows: results.rows.map((row) => ({ average: null, counts: row.counts.map(() => 0) })),
    };
  if (results?.type === 'guess')
    return { ...results, bins: results.bins.map((bin) => ({ ...bin, count: 0 })), middle: null };
  return results;
}

// A Number's sample moved onto the range it was started with; the other presets are as they are.
function ranged(
  { ask, results }: PollControlView,
  { lowest, highest }: StartQuickPoll,
): Pick<PollControlView, 'ask' | 'results'> {
  if (ask?.type !== 'guess' || results?.type !== 'guess') return { ask, results };
  const to = { lowest: lowest ?? ask.lowest, highest: highest ?? ask.highest };
  const scale = (value: number) =>
    Math.round(
      to.lowest + ((value - ask.lowest) * (to.highest - to.lowest)) / (ask.highest - ask.lowest),
    );
  return {
    ask: { ...ask, ...to },
    results: {
      ...results,
      bins: results.bins.map((bin) => ({ ...bin, from: scale(bin.from), to: scale(bin.to) })),
      middle: results.middle === null ? null : scale(results.middle),
    },
  };
}

const ID = (number: number) => `3f6a1c2e-9b47-4d58-a1f0-7c2e5b90d00${number}`;

export function liveViewOf(view: PresenterView, live: boolean): LiveView {
  return {
    sessionId: live ? 'session-1' : null,
    code: view.join.code,
    codeLabel: view.join.codeLabel,
    joinUrl: view.join.joinUrl,
    hostLabel: view.join.hostLabel,
    live,
    joinedCount: live ? 41 : 0,
    joinBar: false,
    captions: false,
    screenCaptions: { language: null, languages: [] },
    readingIn: null,
  };
}

// The presenter's sample deck, with a poll on OWN_POLL_SLIDE.
function deckView(live: boolean): PresenterView {
  const view = presenterView();
  const poll = deckPlayWithPoll().slides.find((slide) => slide.layout === 'poll')!;
  const at = OWN_POLL_SLIDE - 1;
  view.slides[at] = {
    ...view.slides[at],
    layout: 'poll',
    steps: 0,
    slots: poll.slots,
  } as PresenterView['slides'][number];
  view.join = { ...view.join, live };
  return view;
}

export async function quickPollHarness(
  page: Page,
  {
    screen,
    live = true,
    slide = PLAIN_SLIDE,
    current,
    state: overrides,
    view: change,
    holdUpdates,
  }: QuickPollHarnessOptions,
) {
  const view = deckView(live);
  change?.(view);
  const deckId = view.id;
  const calls: QuickPollCall[] = [];
  const refusals = new Map<QuickPollAction, { status: number; error: string }>();
  const holds = new Map<QuickPollAction, Promise<void>[]>();
  let quick: PollControlView | null = current ? structuredClone(current) : null;
  let seq = Math.max(1000, current?.seq ?? 0);
  let started = current ? 1 : 0;
  const stamp = (next: PollControlView): PollControlView => ({ ...next, seq: ++seq });

  const state: PresentationState = presentationState({
    slide,
    step: 0,
    timer: { state: 'paused', elapsedMs: 760000 },
    connected: [
      { clientId: 'k-1', role: 'presenter', label: 'Laptop' },
      { clientId: 'k-3', role: 'phone', label: 'Phone' },
    ],
    ...overrides,
  });
  const hub = await stubDeckHub(page, {
    presentation: { state, holdUpdates },
    audience: { state: guestView('live').state },
  });
  await page.route(`**${view.look.logo!.url}`, (request) =>
    request.fulfill({
      path: 'src/test-support/fixtures/sample-image.png',
      contentType: 'image/png',
    }),
  );
  await stubApi(page, {
    '/api/me': { json: me },
    [`/api/decks/${deckId}/presenter`]: { json: view },
    [`/api/decks/${deckId}/live`]: { json: liveViewOf(view, live) },
  });
  const polls = await stubPollControlApi(page, deckId, {
    live,
    polls: [pollControlView('open', { slide: OWN_POLL_SLIDE })],
  });
  // Over the slide polls' routes: a quick poll asked on the slide is its view, else theirs.
  await page.route(new RegExp(`/api/decks/${deckId}/polls/(\\d+)$`), async (route) => {
    const at = Number(new URL(route.request().url()).pathname.split('/').pop());
    calls.push({ action: 'read', slide: at });
    if (quick === null || quick.slide !== at) return route.fallback();
    quick = stamp(quick);
    return route.fulfill({ json: quick });
  });

  const refuse = (error: string, status = 409) => ({ status, json: { error } });
  const view200 = (next: PollControlView) => ({ status: 200, json: { poll: next } });

  function answer(action: QuickPollAction, id: string | undefined, body: unknown) {
    const refused = refusals.get(action);
    refusals.delete(action);
    if (refused) return refuse(refused.error, refused.status);
    if (action === 'list') return { status: 200, json: quickPollList('emptyList') };
    if (action === 'start') {
      const start = body as StartQuickPoll;
      if (!live) return refuse('not_live');
      if (quick?.phase === 'open') return refuse('quick_poll_open');
      const sample = quickPollControl(start.preset, start.hideResults ? 'hidden' : 'open');
      started += 1;
      quick = stamp({
        ...sample,
        ...ranged(sample, start),
        slide: start.slide,
        question: start.question ?? '',
        options: start.options?.map((text, i) => text || sample.options[i]) ?? sample.options,
        quick: {
          ...sample.quick!,
          id: ID(started),
          typed: start.options?.some((text) => text !== '') ?? false,
        },
      });
      return view200(quick);
    }
    if (quick === null || quick.quick!.id !== id) return refuse('Quick poll not found', 404);
    if (action === 'back') {
      if (quick.phase !== 'closed') return refuse('wrong_phase');
      const gone = stamp({ ...quick, quick: { ...quick.quick!, dismissed: true } });
      quick = null;
      return view200(gone);
    }
    if (action === 'round') {
      if (quick.phase !== 'closed') return refuse('wrong_phase');
      quick = stamp({
        ...quick,
        phase: 'open',
        number: quick.number + 1,
        round: `round-${quick.number + 1}`,
        answered: 0,
        counts: quick.counts.map(() => 0),
        results: emptied(quick.results),
        revealed: false,
        roomSeesCounts: quick.settings.results === 'live',
      });
      return view200(quick);
    }
    if (action === 'save') {
      if (quick.phase !== 'closed') return refuse('wrong_phase');
      if (quick.quick!.saved !== 'none') return refuse('already_saved');
      quick = stamp({ ...quick, quick: { ...quick.quick!, saved: 'waiting' } });
      return { status: 200, json: { ...quickPollItem('waiting'), id } };
    }
    if (quick.phase !== 'open') return refuse('wrong_phase');
    if (action === 'size') {
      const { small } = body as { small: boolean };
      quick = stamp({ ...quick, quick: { ...quick.quick!, small } });
    } else if (action === 'reveal') {
      if (quick.roomSeesCounts) return refuse('already_visible');
      quick = stamp({ ...quick, revealed: true, roomSeesCounts: true });
    } else {
      // With no answers in any round, a closed poll is dismissed at once (C5).
      const round = { number: quick.number, answered: quick.answered, joined: quick.joined };
      const answered = quick.answered > 0 || quick.rounds.some((other) => other.answered > 0);
      const closed = stamp({
        ...quick,
        phase: 'closed',
        roomSeesCounts: true,
        rounds: [...quick.rounds, round],
        quick: { ...quick.quick!, small: false, dismissed: !answered },
      });
      quick = closed.quick!.dismissed ? null : closed;
      return view200(closed);
    }
    return view200(quick);
  }

  const path = new RegExp(
    `/api/decks/${deckId}/quick-polls(?:/([^/]+)/(close|reveal|round|back|size|save))?$`,
  );
  await page.route(path, async (route) => {
    const request = route.request();
    const [, id, named] = path.exec(new URL(request.url()).pathname)!;
    const action = (named ?? (request.method() === 'POST' ? 'start' : 'list')) as QuickPollAction;
    const body: unknown = request.postData() ? request.postDataJSON() : undefined;
    calls.push({ action, ...(id ? { id } : {}), ...(body === undefined ? {} : { body }) });
    // Worked out as the call arrives, as the server would; a hold only delays its delivery.
    const response = answer(action, id, body);
    const held = holds.get(action)?.shift();
    if (held !== undefined) await held;
    await route.fulfill(response);
  });

  // Sends a pollControl event with the next seq, as the publisher does, and returns what it sent.
  const push = (next: PollControlView) => {
    const sent = stamp(next);
    if (sent.quick) quick = sent.quick.dismissed ? null : sent;
    pushPollControl(hub, sent);
    return sent;
  };

  // Leaving its slide closes a quick poll, keeping the answers, and dismisses it (C5).
  const leave = (to: number) => {
    if (quick === null || quick.slide === to) return;
    const { number, answered, joined, rounds } = quick;
    push({
      ...quick,
      phase: 'closed',
      roomSeesCounts: true,
      rounds: quick.phase === 'open' ? [...rounds, { number, answered, joined }] : rounds,
      quick: { ...quick.quick!, small: false, dismissed: true },
    });
  };
  // This window's own moves reach the server as hub updates, which the hub's stub records before it answers them.
  const record = hub.updates.push.bind(hub.updates);
  Object.defineProperty(hub.updates, 'push', {
    // Not enumerable, so the list still compares as a plain one.
    enumerable: false,
    value: (...updates: PresentationUpdate[]) => {
      for (const update of updates) leave(update.slide);
      return record(...updates);
    },
  });

  return {
    route: {
      hooksConfig: {
        route: screen === 'presenter' ? `/decks/${deckId}/present` : `/remote/${deckId}`,
      },
    },
    deckId,
    view,
    hub,
    // The slide polls' stub, for OWN_POLL_SLIDE.
    polls,
    // Every quick poll call and every read of a slide, in order.
    calls,
    // The quick poll as the server holds it now.
    current: () => quick,
    // Changes it with no event, as another screen would before this one hears of it.
    set(next: PollControlView | null) {
      quick = next;
    },
    push,
    // Dismisses the current quick poll with its event (C3).
    dismiss() {
      if (quick === null) throw new Error('No quick poll to dismiss');
      return push({ ...quick, quick: { ...quick.quick!, dismissed: true } });
    },
    // Moves the presenter's slide, as the laptop's keys or the other phone would.
    // A quick poll asked on another slide is dismissed first.
    moveTo(to: number) {
      leave(to);
      hub.pushState({ ...state, seq: undefined, slide: to });
    },
    // The next call of `action` is refused with this code and writes nothing.
    refuse(action: QuickPollAction, error: string, status = 409) {
      refusals.set(action, { status, error });
    },
    // Holds the answer to the next call of `action` until release().
    hold(action: QuickPollAction) {
      let release!: () => void;
      const released = new Promise<void>((resolve) => (release = resolve));
      holds.set(action, [...(holds.get(action) ?? []), released]);
      return { release };
    },
    // The screen has joined the talk and can be driven. After mount().
    async ready() {
      if (screen === 'presenter') await expect(page.getByTestId('presenter-now')).toBeVisible();
      else await expect(page.getByTestId('speaker-page')).toHaveAttribute('data-status', 'live');
      await expect.poll(() => hub.watches.length).toBeGreaterThan(0);
    },
  };
}
