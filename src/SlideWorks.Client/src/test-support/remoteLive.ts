import { expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import type { LiveView } from '../live/liveView';
import { POLL_STRIP_TEST_IDS as POLL_STRIP } from '../polls/testIds';
import { QA_STRIP_TEST_IDS } from '../qa/testIds';
import { guestView } from './fixtures/guestStates';
import { pollControlView } from './fixtures/pollStates';
import { presentationState, presenterView } from './fixtures/presenting';
import { qaControlView } from './fixtures/qaStates';
import { me } from './fixtures/screens';
import { fontsLoaded } from './phone';
import { stubApi } from './stubApi';
import { stubDeckHub } from './stubDeckHub';
import { stubPollControlApi } from './stubPollControlApi';
import { stubQaControlApi } from './stubQaControlApi';

// The phone remote with everything on it at once: an open poll, questions to answer and one to review, and the deck
// live, which adds Join code to the bottom row.

export const POLL_SLIDE = 9;
const view = presenterView();
// Short lines, each its own paragraph, and more of them than any screen here shows.
view.slides[POLL_SLIDE - 1].notes = 'Keep each slice under a week.\n'.repeat(12);
export const deckId = view.id;
const liveView: LiveView = {
  sessionId: 'session-1',
  code: view.join.code,
  codeLabel: view.join.codeLabel,
  joinUrl: view.join.joinUrl,
  hostLabel: view.join.hostLabel,
  live: true,
  joinedCount: 7,
  joinBar: false,
  captions: false,
  screenCaptions: { language: null, languages: [] },
  readingIn: null,
};

// `live: false` is the same deck with nothing live: no Join code, no poll and no questions strip.
export async function stubRemote(page: Page, timed: boolean, { live = true } = {}) {
  await page.route(`**${view.look.logo!.url}`, (r) =>
    r.fulfill({ path: 'src/test-support/fixtures/sample-image.png', contentType: 'image/png' }),
  );
  const hub = await stubDeckHub(page, {
    presentation: {
      state: presentationState({
        slide: POLL_SLIDE,
        timer: { state: 'paused', elapsedMs: 760000 },
      }),
    },
    audience: { state: guestView('live').state },
  });
  await stubApi(page, {
    '/api/me': { json: me },
    [`/api/decks/${deckId}/presenter`]: { json: view },
    [`/api/decks/${deckId}/live`]: { json: { ...liveView, live } },
  });
  const poll = pollControlView('open', { slide: POLL_SLIDE, answered: 21 });
  const clock = { closesAt: 90_000, limitMs: 90_000, now: 0, receivedAt: 0 };
  await stubPollControlApi(page, deckId, {
    polls: live ? [timed ? { ...poll, clock } : poll] : [],
  });
  await stubQaControlApi(page, deckId, {
    control: live ? qaControlView('live') : qaControlView('live', { live: false, questions: [] }),
  });
  return hub;
}

// Everything that changes the height of a part has arrived, and both strips are folded.
export async function settled(page: Page, timed: boolean) {
  await expect(page.getByTestId(POLL_STRIP.fold)).toHaveText(
    timed ? /21 answers · \d+ s left$/ : /21 answers$/,
  );
  await expect(page.getByTestId(QA_STRIP_TEST_IDS.fold)).toContainText('3 open · 1 to review');
  await expect(page.getByTestId('speaker-join-bar')).toBeVisible();
  await expect(page.getByTestId(POLL_STRIP.fold)).toHaveAttribute('aria-expanded', 'false');
  await expect(page.getByTestId(QA_STRIP_TEST_IDS.fold)).toHaveAttribute('aria-expanded', 'false');
  await fontsLoaded(page);
}
