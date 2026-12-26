import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { PollControlFixture } from '../../polls/presenter/PollControlFixture';
import { PollControlLive } from '../../polls/presenter/PollControlLive';
import { PollPanel } from '../../polls/presenter/PollPanel';
import { PollStrip } from '../../polls/presenter/PollStrip';
import { POLL_PANEL_TEST_IDS as PANEL, POLL_STRIP_TEST_IDS as STRIP } from '../../polls/testIds';
import type { PollControlView } from '../../polls/types';
import { guestView } from '../../test-support/fixtures/guestStates';
import { pollControlView } from '../../test-support/fixtures/pollStates';
import { stubDeckHub } from '../../test-support/stubDeckHub';
import { stubPollControlApi } from '../../test-support/stubPollControlApi';
import { PRESENTER_CLOCK_TEST_IDS as IDS } from '../testIds';

const DECK = 'deck-clock';

// The open sample (slide 4) with a 60 s limit of which 40 s are left. receivedAt is set by the client as it arrives;
// for the fixture's still clock it is later than any performance.now().
const timed = (): PollControlView =>
  pollControlView('open', {
    settings: { ...pollControlView('open').settings, limit: 60 },
    clock: { closesAt: 40_000, limitMs: 60_000, now: 0, receivedAt: Number.MAX_SAFE_INTEGER },
  });

const BEFORE = /^(3\d|40) s left$/;
const AFTER = /^(4[1-9]|50) s left$/;

async function stubs(page: Page) {
  await stubDeckHub(page, { audience: { state: guestView('live').state } });
  return stubPollControlApi(page, DECK, { polls: [timed()] });
}

const additions = (calls: { call: string }[]) => calls.filter((c) => c.call === 'addTime').length;

for (const [name, ui, settings] of [
  ['panel', <PollPanel key="panel" deckId={DECK} />, PANEL.settings],
  ['remote', <PollStrip key="strip" deckId={DECK} />, null],
] as const) {
  test(`adds ten seconds from the panel and the remote: ${name}`, async ({ mount, page }) => {
    const api = await stubs(page);
    await page.clock.install();
    await mount(
      <PollControlLive deckId={DECK} slide={4}>
        {ui}
      </PollControlLive>,
    );
    const left = page.getByTestId(IDS.left);
    const add = page.getByTestId(IDS.add);
    await expect(left).toHaveText(BEFORE);
    await expect(add).toHaveAccessibleName(`Add 10 seconds: ${timed().question}`);
    if (settings !== null) await expect(page.getByTestId(settings)).toHaveText(/ · 60 s$/);
    // The strip ignores taps for half a second after a poll first shows.
    await page.clock.runFor(600);

    await add.click();

    await expect(left).toHaveText(AFTER);
    expect(additions(api.calls)).toBe(1);
    expect(api.poll(4)?.clock?.limitMs).toBe(70_000);
  });

  test(`says why ten seconds could not be added, and drops the clock: ${name}`, async ({
    mount,
    page,
  }) => {
    const api = await stubs(page);
    await page.clock.install();
    await mount(
      <PollControlLive deckId={DECK} slide={4}>
        {ui}
      </PollControlLive>,
    );
    await expect(page.getByTestId(IDS.left)).toBeVisible();
    // The time ran out on the server, and its event has not reached this window.
    api.setPoll(pollControlView('closed', { slide: 4, seq: 1000 }));
    await page.clock.runFor(600);

    await page.getByTestId(IDS.add).click();

    await expect(page.getByTestId(name === 'panel' ? PANEL.error : STRIP.error)).toHaveText(
      "Couldn't add 10 seconds. The time was up or the poll had closed.",
    );
    await expect(page.getByTestId(IDS.left)).toHaveCount(0);
    await expect(page.getByTestId(IDS.add)).toHaveCount(0);
  });
}

test('a poll without a limit shows no time left, no button and no limit', async ({
  mount,
  page,
}) => {
  await mount(
    <PollControlFixture deckId={DECK} control={pollControlView('open')}>
      <PollPanel deckId={DECK} />
    </PollControlFixture>,
  );
  await expect(page.getByTestId(PANEL.settings)).toHaveText('Pick one · After close');
  await expect(page.getByTestId(IDS.left)).toHaveCount(0);
  await expect(page.getByTestId(IDS.add)).toHaveCount(0);
});

test('screenshot: the panel with time left', async ({ mount, page }) => {
  const view = await mount(
    <div style={{ width: 420, padding: 16, background: '#0b0f19', color: '#e2e8f0' }}>
      <PollControlFixture deckId={DECK} control={timed()}>
        <PollPanel deckId={DECK} />
      </PollControlFixture>
    </div>,
  );
  await expect(page.getByTestId(IDS.left)).toHaveText('40 s left');
  await page.evaluate(() => document.fonts.ready);
  await expect(view).toHaveScreenshot('panel-time-left.png');
});
