import type { Page } from 'playwright/test';
import type { PresenterView } from '../api/types';
import type { LiveView } from '../live/liveView';
import type { PresentationConnection } from '../presentation/types';
import { guestView } from './fixtures/guestStates';
import { pollControlView } from './fixtures/pollStates';
import { presentationState, presenterView } from './fixtures/presenting';
import { me } from './fixtures/screens';
import { stubApi } from './stubApi';
import { stubDeckHub } from './stubDeckHub';
import { stubPollControlApi } from './stubPollControlApi';

const window1: PresentationConnection = { clientId: 'k-1', role: 'presenter', label: 'Laptop' };
const phone: PresentationConnection = { clientId: 'k-3', role: 'phone', label: 'Phone' };

// What to mount <AppRoutes /> with.
export const presenterWindowRoute = {
  hooksConfig: { route: `/decks/${presenterView().id}/present` },
};

type Options = {
  view?: PresenterView;
  // Every slide gets more notes than any screen holds.
  longNotes?: boolean;
  // true: the talk is live with 7 guests; false: it isn't, so Go live is offered. Left out, /live is not answered.
  live?: boolean;
  // Holds each join until hub.releasePresentationJoins().
  holdJoin?: boolean;
  // Holds each update or countdown command until hub.releaseUpdates() or hub.releaseCountdowns().
  holdUpdates?: boolean;
  holdCountdowns?: boolean;
};

function liveViewOf(view: PresenterView, live: boolean): LiveView {
  return {
    sessionId: live ? 'session-1' : null,
    code: view.join.code,
    codeLabel: view.join.codeLabel,
    joinUrl: view.join.joinUrl,
    hostLabel: view.join.hostLabel,
    live,
    joinedCount: live ? 7 : 0,
    joinBar: false,
    captions: false,
    screenCaptions: { language: null, languages: [] },
    readingIn: null,
  };
}

// Stubs the server for the presenter window on slide 8, the timer paused, with a phone and no audience window
// connected. An open poll sits on slide 9. Mount <AppRoutes /> with presenterWindowRoute after it.
export async function openPresenterWindow(
  page: Page,
  {
    view = presenterView(),
    longNotes = false,
    live,
    holdJoin,
    holdUpdates,
    holdCountdowns,
  }: Options = {},
) {
  const long = 'Say the next point slowly.\n\n'.repeat(60);
  const shown = longNotes
    ? { ...view, slides: view.slides.map((slide) => ({ ...slide, notes: long })) }
    : view;
  const deckId = shown.id;
  await page.route(`**${shown.look.logo!.url}`, (request) =>
    request.fulfill({
      path: 'src/test-support/fixtures/sample-image.png',
      contentType: 'image/png',
    }),
  );
  const state = presentationState({
    slide: 8,
    step: 0,
    timer: { state: 'paused', elapsedMs: 760000 },
    connected: [window1, phone],
  });
  const hub = await stubDeckHub(page, {
    presentation: { state, holdJoin, holdUpdates, holdCountdowns },
    audience: { state: guestView('live').state },
  });
  await stubApi(page, {
    '/api/me': { json: me },
    [`/api/decks/${deckId}/presenter`]: { json: shown },
    ...(live === undefined
      ? {}
      : { [`/api/decks/${deckId}/live`]: { json: liveViewOf(shown, live) } }),
  });
  await stubPollControlApi(page, deckId, { polls: [pollControlView('open', { slide: 9 })] });
  return { hub, state };
}
