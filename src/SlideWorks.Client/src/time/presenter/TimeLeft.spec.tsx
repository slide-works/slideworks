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
import { pushPollControl, stubPollControlApi } from '../../test-support/stubPollControlApi';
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

async function stubsWithHub(page: Page, polls = [timed()]) {
  const hub = await stubDeckHub(page, { audience: { state: guestView('live').state } });
  return { hub, api: await stubPollControlApi(page, DECK, { polls }) };
}

const stubs = async (page: Page) => (await stubsWithHub(page)).api;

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
    if (name === 'remote') await page.getByTestId(STRIP.fold).click();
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
    if (name === 'remote') await page.getByTestId(STRIP.fold).click();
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

  test(`shows the time another device added after a press: ${name}`, async ({ mount, page }) => {
    const { hub, api } = await stubsWithHub(page);
    await page.clock.install();
    await mount(
      <PollControlLive deckId={DECK} slide={4}>
        {ui}
      </PollControlLive>,
    );
    await expect(page.getByTestId(IDS.left)).toHaveText(BEFORE);
    if (name === 'remote') await page.getByTestId(STRIP.fold).click();
    await page.clock.runFor(600);
    await page.getByTestId(IDS.add).click();
    await expect(page.getByTestId(IDS.left)).toHaveText(AFTER);

    const mine = api.poll(4)!;
    pushPollControl(hub, {
      ...mine,
      seq: mine.seq + 1,
      clock: { ...mine.clock!, closesAt: 60_000, limitMs: 80_000 },
    });

    await expect(page.getByTestId(IDS.left)).toHaveText(/^(5\d|60) s left$/);
  });
}

for (const [button, id] of [
  ['Add 10 seconds', IDS.add],
  ['Close', PANEL.close],
] as const) {
  test(`keeps focus in the panel when a round ends by itself under ${button}`, async ({
    mount,
    page,
  }) => {
    const panel = (control: PollControlView) => (
      <PollControlFixture deckId={DECK} control={control}>
        <PollPanel deckId={DECK} />
      </PollControlFixture>
    );
    const view = await mount(panel(timed()));
    await page.getByTestId(id).focus();

    await view.update(panel(pollControlView('closed', { slide: 4 })));

    await expect(page.getByTestId(id)).toHaveCount(0);
    await expect(page.getByTestId(PANEL.panel)).toBeFocused();
  });
}

test('leaves focus on the page when it had left the panel before the round ended', async ({
  mount,
  page,
}) => {
  const panel = (control: PollControlView) => (
    <PollControlFixture deckId={DECK} control={control}>
      <PollPanel deckId={DECK} />
    </PollControlFixture>
  );
  const view = await mount(panel(timed()));
  await page.getByTestId(IDS.add).focus();
  await page.getByTestId(IDS.add).blur();

  await view.update(panel(pollControlView('closed', { slide: 4 })));

  await expect(page.getByTestId(IDS.add)).toHaveCount(0);
  await expect(page.locator('body')).toBeFocused();
});

for (const [width, textSize] of [
  [320, '100%'],
  [320, '200%'],
  [390, '200%'],
] as const) {
  test(`the remote's buttons don't overlap at ${width} px with ${textSize} text`, async ({
    mount,
    page,
  }) => {
    await page.setViewportSize({ width, height: 700 });
    await page.addStyleTag({ content: `html { font-size: ${textSize}; }` });
    await mount(
      <PollControlFixture deckId={DECK} control={timed()}>
        <PollStrip deckId={DECK} />
      </PollControlFixture>,
    );
    await page.evaluate(() => document.fonts.ready);
    const strip = page.getByTestId(STRIP.strip);
    await page.getByTestId(STRIP.fold).click();
    // The controls under the fold button.
    const controls = strip.locator('button:not([aria-expanded])');
    await expect(controls).toHaveCount(3);
    const buttons = await controls.evaluateAll((all) =>
      all.map((button) => {
        const { left, right, top, bottom } = button.getBoundingClientRect();
        return { left, right, top, bottom, spills: button.scrollWidth > button.clientWidth };
      }),
    );
    const box = (await strip.boundingBox())!;
    for (const [index, one] of buttons.entries()) {
      expect(one.spills).toBe(false);
      expect(one.right).toBeLessThanOrEqual(box.x + box.width);
      for (const other of buttons.slice(index + 1))
        expect(
          one.right <= other.left ||
            other.right <= one.left ||
            one.bottom <= other.top ||
            other.bottom <= one.top,
        ).toBe(true);
    }
    // At normal text the three stay side by side, as before.
    if (textSize === '100%') expect(new Set(buttons.map((b) => b.top)).size).toBe(1);
  });
}

test('takes no focus on a later poll slide after a slide without a poll', async ({
  mount,
  page,
}) => {
  const panel = (control: PollControlView | null) => (
    <PollControlFixture deckId={DECK} control={control}>
      <PollPanel deckId={DECK} />
    </PollControlFixture>
  );
  const view = await mount(panel(pollControlView('open')));
  await page.getByTestId(PANEL.close).focus();
  await view.update(panel(null));
  await expect(page.getByTestId(PANEL.close)).toHaveCount(0);

  await view.update(panel(pollControlView('open', { slide: 5 })));

  await expect(page.getByTestId(PANEL.close)).toBeVisible();
  await expect(page.locator('body')).toBeFocused();
});

// At 125 % the strip is narrower than the width at which a round with a limit lets its buttons flow.
for (const phase of ['draft', 'open'] as const) {
  test(`a poll without a clock keeps the remote's three columns at 125% text: ${phase}`, async ({
    mount,
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 700 });
    await page.addStyleTag({ content: 'html { font-size: 125%; }' });
    await mount(
      <PollControlFixture deckId={DECK} control={pollControlView(phase)}>
        <PollStrip deckId={DECK} />
      </PollControlFixture>,
    );
    const strip = page.getByTestId(STRIP.strip);
    await page.getByTestId(STRIP.fold).click();
    const shown = phase === 'draft' ? 1 : 2;
    const controls = strip.locator('button:not([aria-expanded])');
    await expect(controls).toHaveCount(shown);
    const whole = (await strip.boundingBox())!;
    for (const button of await controls.all())
      expect((await button.boundingBox())!.width).toBeLessThan(whole.width / 3);
    if (phase === 'draft') {
      const open = (await page.getByTestId(STRIP.open).boundingBox())!;
      expect(open.x).toBeGreaterThan(whole.x + (whole.width * 3) / 5);
    }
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
