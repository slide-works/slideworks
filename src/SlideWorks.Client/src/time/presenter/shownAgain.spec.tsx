import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { PollControlLive } from '../../polls/presenter/PollControlLive';
import { PollPanel } from '../../polls/presenter/PollPanel';
import { PollStrip } from '../../polls/presenter/PollStrip';
import { POLL_PANEL_TEST_IDS as PANEL } from '../../polls/testIds';
import type { PollControlView } from '../../polls/types';
import { guestView } from '../../test-support/fixtures/guestStates';
import { pollControlView } from '../../test-support/fixtures/pollStates';
import { settle } from '../../test-support/gate';
import { stubDeckHub } from '../../test-support/stubDeckHub';
import { stubPollControlApi } from '../../test-support/stubPollControlApi';
import { PRESENTER_CLOCK_TEST_IDS as IDS } from '../testIds';

// The presenter window and the phone remote read the poll again when they show again with a clock running (C1):
// performance.now(), which the countdown is counted by, can stop while a phone sleeps.

const DECK = 'deck-clock-shown';

// The open sample (slide 4) with a 60 s limit of which 40 s are left; receivedAt is set by the client as it arrives.
const timed = (): PollControlView =>
  pollControlView('open', {
    settings: { ...pollControlView('open').settings, limit: 60 },
    clock: { closesAt: 40_000, limitMs: 60_000, now: 0, receivedAt: 0 },
  });

const BEFORE = /^(3\d|40) s left$/;

async function stubs(page: Page, polls = [timed()]) {
  await stubDeckHub(page, { audience: { state: guestView('live').state } });
  return stubPollControlApi(page, DECK, { polls });
}

const reads = (calls: { call: string }[]) => calls.filter((c) => c.call === 'read').length;

// The page shows again, as when a phone wakes: headless Chromium is always visible.
const showAgain = (page: Page) =>
  page.evaluate(() => void document.dispatchEvent(new Event('visibilitychange')));

for (const [name, ui] of [
  ['panel', <PollPanel key="panel" deckId={DECK} />],
  ['remote', <PollStrip key="strip" deckId={DECK} />],
] as const) {
  test(`reads the poll again when the page shows again with a clock running: ${name}`, async ({
    mount,
    page,
  }) => {
    const api = await stubs(page);
    await mount(
      <PollControlLive deckId={DECK} slide={4}>
        {ui}
      </PollControlLive>,
    );
    await expect(page.getByTestId(IDS.left)).toHaveText(BEFORE);
    expect(reads(api.calls)).toBe(1);
    // Most of the time passed while the page slept, and no event said so.
    api.setPoll({ ...timed(), seq: 1000, clock: { ...timed().clock!, closesAt: 12_000 } });

    await showAgain(page);

    await expect(page.getByTestId(IDS.left)).toHaveText(/^([6-9]|1[0-2]) s left$/);
    expect(reads(api.calls)).toBe(2);
  });
}

test('a read that fails as the page shows again is tried again', async ({ mount, page }) => {
  const api = await stubs(page);
  await page.clock.install();
  await mount(
    <PollControlLive deckId={DECK} slide={4}>
      <PollPanel deckId={DECK} />
    </PollControlLive>,
  );
  await expect(page.getByTestId(IDS.left)).toHaveText(BEFORE);
  api.setPoll({ ...timed(), seq: 1000, clock: { ...timed().clock!, closesAt: 20_000 } });
  // The network isn't back yet for the first read.
  await page.route(/\/polls\/4$/, (route) => route.abort('connectionrefused'), { times: 1 });

  await showAgain(page);
  await expect(page.getByTestId(PANEL.error)).toBeVisible();
  await page.clock.runFor(2_000);

  await expect(page.getByTestId(IDS.left)).toHaveText(/^(1\d|20) s left$/);
  await expect(page.getByTestId(PANEL.error)).toHaveCount(0);
});

test('a page that shows again reads nothing without a clock, or while still hidden', async ({
  mount,
  page,
}) => {
  const api = await stubs(page, [pollControlView('open')]);
  const view = await mount(
    <PollControlLive deckId={DECK} slide={4}>
      <PollPanel deckId={DECK} />
    </PollControlLive>,
  );
  await expect(page.getByTestId(PANEL.state)).toHaveText('Open');
  await showAgain(page);
  await settle(page, 300);
  expect(reads(api.calls)).toBe(1);

  api.setPoll({ ...timed(), seq: 1000 });
  await view.update(
    <PollControlLive deckId={DECK} slide={3}>
      <PollPanel deckId={DECK} />
    </PollControlLive>,
  );
  await view.update(
    <PollControlLive deckId={DECK} slide={4}>
      <PollPanel deckId={DECK} />
    </PollControlLive>,
  );
  await expect(page.getByTestId(IDS.left)).toHaveText(BEFORE);
  const before = reads(api.calls);
  await page.evaluate(() =>
    Object.defineProperty(document, 'visibilityState', { get: () => 'hidden' }),
  );
  await showAgain(page);
  await settle(page, 300);
  expect(reads(api.calls)).toBe(before);
});
