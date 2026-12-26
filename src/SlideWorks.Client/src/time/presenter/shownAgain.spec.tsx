import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { PollControlLive } from '../../polls/presenter/PollControlLive';
import { PollPanel } from '../../polls/presenter/PollPanel';
import { PollStrip } from '../../polls/presenter/PollStrip';
import { POLL_PANEL_TEST_IDS as PANEL } from '../../polls/testIds';
import type { PollControlView } from '../../polls/types';
import { guestView } from '../../test-support/fixtures/guestStates';
import { pollControlView, pollTally } from '../../test-support/fixtures/pollStates';
import { settle } from '../../test-support/gate';
import { stubDeckHub } from '../../test-support/stubDeckHub';
import { pushPollControl, stubPollControlApi } from '../../test-support/stubPollControlApi';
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

async function stubsWithHub(page: Page, polls = [timed()]) {
  const hub = await stubDeckHub(page, { audience: { state: guestView('live').state } });
  return { hub, api: await stubPollControlApi(page, DECK, { polls }) };
}

const stubs = async (page: Page) => (await stubsWithHub(page)).api;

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
  const { api } = await stubsWithHub(page, [pollControlView('open')]);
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

// What the server holds by the time the page shows again: about 12 s left.
const slept = (): PollControlView => ({
  ...timed(),
  seq: 1000,
  clock: { ...timed().clock!, closesAt: 12_000 },
});
const SLEPT = /^([6-9]|1[0-2]) s left$/;

const live = (
  <PollControlLive deckId={DECK} slide={4}>
    <PollPanel deckId={DECK} />
  </PollControlLive>
);

// A panel with a clock whose next read is held: the reply is worked out as the read arrives and delivered on release.
async function withReadHeld(mount: (ui: typeof live) => Promise<unknown>, page: Page) {
  const { hub, api } = await stubsWithHub(page);
  await mount(live);
  await expect(page.getByTestId(IDS.left)).toHaveText(BEFORE);
  api.setPoll(slept());
  const held = api.hold('read');
  await showAgain(page);
  await expect.poll(() => reads(api.calls)).toBe(2);
  return { hub, api, held };
}

test("an old event delivered late doesn't throw away the newer reply", async ({ mount, page }) => {
  const { hub, held } = await withReadHeld(mount, page);
  // Queued before the sleep.
  pushPollControl(hub, { ...timed(), seq: 1 });
  await settle(page);

  held.release();

  await expect(page.getByTestId(IDS.left)).toHaveText(SLEPT);
});

test('an older reply does not undo a newer event', async ({ mount, page }) => {
  const { hub, held } = await withReadHeld(mount, page);
  pushPollControl(hub, {
    ...timed(),
    seq: 5000,
    clock: { ...timed().clock!, closesAt: 30_000 },
  });
  await expect(page.getByTestId(IDS.left)).toHaveText(/^(2\d|30) s left$/);

  held.release();
  await settle(page);

  await expect(page.getByTestId(IDS.left)).toHaveText(/^(2\d|30) s left$/);
});

test('a read sent before Add 10 seconds does not undo it', async ({ mount, page }) => {
  const { held } = await withReadHeld(mount, page);
  await page.getByTestId(IDS.add).click();
  // The server's 12 s and ten more; the held reply says 12.
  await expect(page.getByTestId(IDS.left)).toHaveText(/^(1[6-9]|2[0-2]) s left$/);

  held.release();
  await settle(page);

  await expect(page.getByTestId(IDS.left)).toHaveText(/^(1[6-9]|2[0-2]) s left$/);
});

// Every read from here on fails, as with the network still down; the fake clock runs the waits between retries.
async function readsFail(
  mount: (ui: typeof live) => Promise<{ unmount(): Promise<void> }>,
  page: Page,
) {
  const { hub, api } = await stubsWithHub(page);
  await page.clock.install();
  const view = await mount(live);
  await expect(page.getByTestId(IDS.left)).toHaveText(BEFORE);
  const failed = { count: 0 };
  await page.route(/\/polls\/4$/, (route) => {
    failed.count += 1;
    return route.abort('connectionrefused');
  });
  return { hub, api, view, failed };
}

type Hub = Awaited<ReturnType<typeof stubDeckHub>>;

// Lets fake time pass. The stub hub sends no pings, so something the panel ignores is pushed now and then: without it
// the client gives the connection up after 30 s and reads again as it reconnects.
async function pass(page: Page, hub: Hub, ms: number) {
  for (let left = ms; left > 0; left -= 5_000) {
    hub.pushAudienceEvent(pollTally());
    await page.evaluate(() => 0);
    await page.clock.runFor(Math.min(left, 5_000));
  }
}

// A second at a time until the next retry has gone out.
const untilReads = (page: Page, hub: Hub, failed: { count: number }, count: number) =>
  expect
    .poll(
      async () => {
        await pass(page, hub, 1_000);
        return failed.count;
      },
      { intervals: [50] },
    )
    .toBe(count);

test('a failed read is retried three times, and three times again on the next show', async ({
  mount,
  page,
}) => {
  const { hub, failed } = await readsFail(mount, page);

  await showAgain(page);
  for (const count of [2, 3, 4]) await untilReads(page, hub, failed, count);
  await pass(page, hub, 60_000);
  expect(failed.count).toBe(4);

  await showAgain(page);
  for (const count of [6, 7, 8]) await untilReads(page, hub, failed, count);
});

test('two shows close together leave one chain of retries', async ({ mount, page }) => {
  const { hub, failed } = await readsFail(mount, page);

  await showAgain(page);
  await showAgain(page);
  await expect.poll(() => failed.count).toBe(2);
  await expect(page.getByTestId(PANEL.error)).toBeVisible();
  for (const count of [3, 4, 5]) await untilReads(page, hub, failed, count);
  await pass(page, hub, 60_000);

  expect(failed.count).toBe(5);
});

for (const stop of ['the page hides', 'the round closes', 'the window goes away'] as const) {
  test(`the retries stop when ${stop}`, async ({ mount, page }) => {
    const { hub, view, failed } = await readsFail(mount, page);
    await showAgain(page);
    await expect(page.getByTestId(PANEL.error)).toBeVisible();
    expect(failed.count).toBe(1);

    if (stop === 'the page hides') {
      await page.evaluate(() =>
        Object.defineProperty(document, 'visibilityState', { get: () => 'hidden' }),
      );
      await showAgain(page);
    } else if (stop === 'the round closes') {
      pushPollControl(hub, pollControlView('closed', { slide: 4, seq: 5000 }));
      await expect(page.getByTestId(IDS.left)).toHaveCount(0);
    } else await view.unmount();
    await pass(page, hub, 60_000);

    expect(failed.count).toBe(1);
  });
}
