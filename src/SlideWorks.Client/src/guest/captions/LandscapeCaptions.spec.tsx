import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { AppRoutes } from '../../AppRoutes';
import { CAPTIONS_TEST_IDS as IDS } from '../../captions/testIds';
import { captionLine, captionsState } from '../../test-support/fixtures/captions';
import { guestView } from '../../test-support/fixtures/guestStates';
import type { CaptionFeed } from '../../captions/captionFeed';
import type { CaptionLine } from '../../captions/types';
import { CaptionsHarness } from '../../test-support/listen/CaptionsHarness';
import { LISTEN_TEST_IDS } from '../listen/testIds';
import { stubApi } from '../../test-support/stubApi';
import { stubDeckHub } from '../../test-support/stubDeckHub';

const view = guestView('live');
const LANDSCAPE = { width: 844, height: 390 };
const LIVE = { state: 'live', pausedBy: null } as const;

async function openGuest(page: Page, mount: Parameters<Parameters<typeof test>[2]>[0]['mount']) {
  const hub = await stubDeckHub(page, { audience: { state: view.state } });
  await stubApi(page, { '/api/join/482913': { json: view } });
  const component = await mount(<AppRoutes />, { hooksConfig: { route: '/j/482913' } });
  await expect(page.getByTestId('guest-slide')).toBeVisible();
  return { hub, component };
}

test('LandscapeCaptions_WhenLandscape_ShouldShowTheRowsAndLetTapsThrough', async ({
  mount,
  page,
}) => {
  await page.setViewportSize(LANDSCAPE);
  const { hub } = await openGuest(page, mount);
  hub.pushAudienceEvent(captionsState('pausedLeftApp', LIVE));
  for (const seq of [1, 2, 3]) {
    hub.pushAudienceEvent(captionLine('finalTranslated', { seq, lang: 'en', text: `line ${seq}` }));
  }

  await expect(page.getByTestId(IDS.guestStrip)).toContainText('line 3');
  await expect(page.getByTestId(IDS.guestHide)).toHaveCount(0);
  // Taps reach the slide's tap layer through the captions.
  await expect(page.getByTestId(IDS.guestStrip)).toHaveCSS('pointer-events', 'none');
});

test('screenshot: LandscapeCaptions_WhenLandscape_ShouldMatchScreenshot', async ({
  mount,
  page,
}) => {
  await page.setViewportSize(LANDSCAPE);
  // The guest is in Thai: only Thai lines reach its feed.
  await page.addInitScript(() => sessionStorage.setItem('sw-guest-language:482913', 'th'));
  const { hub } = await openGuest(page, mount);
  hub.pushAudienceEvent(captionsState('pausedLeftApp', LIVE));
  hub.pushAudienceEvent(captionLine('finalTranslated'));
  await expect(page.getByTestId(IDS.guestLine)).toBeVisible();

  await expect(page).toHaveScreenshot('guest-captions-landscape-844.png');
});

const SHORT = 'hello there';
// About 95 characters: more than one row in any size.
const LONG =
  'the quick brown fox jumps over the lazy dog and keeps on running through the fields all day long';
// Two rows in the band as well as in the box, whichever font the host has.
const MID = `${LONG} and so the day goes on and on without a break`;
const LONGER = `${LONG} ${LONG} ${LONG}`;
const THAI = 'ขั้นแรกที่ต้องแบ่งคือการกระทำของผู้ใช้ ไม่ใช่เลเยอร์';

const final = (seq: number, text: string, lang = 'en'): CaptionLine =>
  captionLine('finalTranslated', { seq, lang, text });
const feedOf = (
  lines: CaptionLine[],
  state = captionsState('pausedLeftApp', LIVE),
): CaptionFeed => ({ state, lines, partial: null });
const strip = (page: Page) => page.getByTestId(IDS.guestStrip);
const rows = (page: Page) => page.getByTestId(IDS.guestRow);
async function startClock(page: Page) {
  await page.clock.install({ time: 0 });
  await page.clock.pauseAt(1000);
}

test('LandscapeCaptions_WhenOver_ShouldShowLeftAlignedRowsInAFixedBoxAtTheBottomLeft', async ({
  mount,
  page,
}) => {
  await page.setViewportSize(LANDSCAPE);
  const component = await mount(<CaptionsHarness feed={feedOf([final(1, SHORT)])} />);
  await expect(rows(page)).toHaveCount(1);
  const one = (await strip(page).boundingBox())!;

  await component.update(<CaptionsHarness feed={feedOf([final(1, LONG)])} />);
  await expect(rows(page)).toHaveCount(2);
  const two = (await strip(page).boundingBox())!;

  expect(two.y).toBe(one.y);
  expect(two.height).toBe(one.height);
  expect(one.x).toBe(24);
  expect(one.y + one.height).toBe(LANDSCAPE.height - 14);
  await expect(strip(page)).toHaveCSS('text-align', 'left');
  await expect(strip(page)).toHaveAttribute('data-place', 'over');
});

test('LandscapeCaptions_WhenBelow_ShouldShowTheRowsInTheBand', async ({ mount, page }) => {
  await page.setViewportSize(LANDSCAPE);
  await page.evaluate(() => localStorage.setItem('sw.captions.place', 'below'));
  await mount(<CaptionsHarness feed={feedOf([final(1, MID)])} />);
  await expect(rows(page)).toHaveCount(2);

  const band = (await strip(page).boundingBox())!;
  expect(band.height).toBe(64);
  expect(band.y + band.height).toBe(LANDSCAPE.height);
  for (const row of await rows(page).all()) {
    const box = (await row.boundingBox())!;
    expect(box.y).toBeGreaterThanOrEqual(band.y);
    expect(box.y + box.height).toBeLessThanOrEqual(band.y + band.height);
  }
  await page.evaluate(() => localStorage.removeItem('sw.captions.place'));
});

test('LandscapeCaptions_WhenOverSwitchesToBelowMidSentence_ShouldBreakOnlyNewRowsAtTheBandWidth', async ({
  mount,
  page,
}) => {
  await page.setViewportSize(LANDSCAPE);
  const component = await mount(<CaptionsHarness feed={feedOf([final(1, LONG)])} />);
  await expect(rows(page)).toHaveCount(2);
  const seqOne = page.locator(`[data-testid="${IDS.guestLine}"][data-seq="1"]`);
  // Each old row holds one run of seq 1, which is unique to it.
  const before = await seqOne.allTextContents();
  expect(before).toHaveLength(2);

  await page.getByTestId(LISTEN_TEST_IDS.ccButton).click();
  await page.getByTestId(LISTEN_TEST_IDS.ccPlace).nth(1).click();
  await expect(strip(page)).toHaveAttribute('data-place', 'below');
  // Only enough text for one new row: the bottom old row stays on the rows.
  await component.update(<CaptionsHarness feed={feedOf([final(1, LONG), final(2, LONG)])} />);
  const added = page.locator(`[data-testid="${IDS.guestLine}"][data-seq="2"]`);
  await expect(added.first()).toBeVisible();

  // C1: the row already shown keeps its words, laid out at the box's width.
  const keptRow = rows(page).filter({ has: page.locator('[data-seq="1"]') });
  await expect(keptRow.filter({ hasText: before[1] }).first()).toBeVisible();
  expect(await seqOne.allTextContents()).toContain(before[1]);

  // The new row breaks at the band's width: it fits the window.
  const fits = await rows(page)
    .filter({ has: page.locator('[data-seq="2"]') })
    .last()
    .evaluate((row) => {
      const window = row.closest('[data-shown]') as HTMLElement;
      return row.scrollWidth <= window.clientWidth;
    });
  expect(fits).toBe(true);
  await page.evaluate(() => localStorage.removeItem('sw.captions.place'));
});

test('LandscapeCaptions_WhenSilent_ShouldFadeTheRowsAndTheBoxInPlace', async ({ mount, page }) => {
  await page.setViewportSize(LANDSCAPE);
  await startClock(page);
  await mount(<CaptionsHarness feed={feedOf([final(1, LONG)])} />);
  await expect(rows(page)).toHaveCount(2);
  const before = (await strip(page).boundingBox())!;
  await expect(strip(page)).toHaveCSS('opacity', '1');

  await page.clock.runFor(4000);
  await expect(rows(page).nth(0)).toHaveAttribute('data-phase', 'fading');
  await page.clock.runFor(2000);
  await page.clock.runFor(700);
  await expect(rows(page)).toHaveCount(0);

  await expect(strip(page)).toHaveCSS('opacity', '0');
  expect(await strip(page).boundingBox()).toEqual(before);
});

test('LandscapeCaptions_WhenListening_ShouldTintTheSegmentsOfTheLineBeingRead', async ({
  mount,
  page,
}) => {
  await page.setViewportSize(LANDSCAPE);
  await mount(
    <CaptionsHarness
      feed={feedOf([final(1, SHORT), final(2, 'and then more')])}
      listen={{ status: 'listening', readingSeq: 1, nextSeq: 2 }}
    />,
  );

  const lines = page.getByTestId(IDS.guestLine);
  await expect(lines).toHaveCount(2);
  await expect(lines.nth(0)).toHaveAttribute('data-reading', 'true');
  await expect(lines.nth(0)).toHaveClass(/text-violet-300/);
  await expect(lines.nth(1)).not.toHaveAttribute('data-reading', /.*/);
  await expect(lines.nth(1)).not.toHaveClass(/violet/);
});

test('LandscapeCaptions_WhenTheLineBeingReadHasRolledOff_ShouldTintNothing', async ({
  mount,
  page,
}) => {
  await page.setViewportSize(LANDSCAPE);
  await startClock(page);
  const listen = { status: 'listening', readingSeq: 1, nextSeq: 2 } as const;
  const component = await mount(
    <CaptionsHarness feed={feedOf([final(1, LONG)])} listen={listen} />,
  );

  // The line being read is on the rows and tinted.
  const read = page.locator(`[data-testid="${IDS.guestLine}"][data-seq="1"]`);
  await expect(read.first()).toBeVisible();
  for (const segment of await read.all()) {
    await expect(segment).toHaveAttribute('data-reading', 'true');
    await expect(segment).toHaveClass(/text-violet-300/);
  }

  // Later finals push it off the top, and the roll ends.
  await component.update(
    <CaptionsHarness
      feed={feedOf([final(1, LONG), final(2, LONGER), final(3, LONGER)])}
      listen={listen}
    />,
  );
  // The roll's timer starts when the new line is drawn, so the clock moves only after that.
  await expect(
    page.locator(`[data-testid="${IDS.guestLine}"][data-seq="3"]`).first(),
  ).toBeAttached();
  await page.clock.runFor(400);
  await expect(read).toHaveCount(0);
  await expect(rows(page)).toHaveCount(2);

  // The rows stay live and nothing is tinted until the voice reaches a line on them.
  await expect(page.getByTestId(IDS.guestLine).first()).toBeVisible();
  await expect(page.locator('[data-reading]')).toHaveCount(0);
  await expect(page.locator('[class*="text-violet-300"]')).toHaveCount(0);
});

test('LandscapeCaptions_WhenListenPausedForHeadphones_ShouldTintNothing', async ({
  mount,
  page,
}) => {
  await page.setViewportSize(LANDSCAPE);
  await mount(
    <CaptionsHarness
      feed={feedOf([final(1, SHORT), final(2, 'and then more')])}
      listen={{ status: 'pausedHeadphones', readingSeq: 1, nextSeq: 2 }}
    />,
  );

  const lines = page.getByTestId(IDS.guestLine);
  await expect(lines).toHaveCount(2);
  for (const line of await lines.all()) {
    await expect(line).not.toHaveAttribute('data-reading', /.*/);
    await expect(line).not.toHaveClass(/violet/);
  }
});

test('LandscapeCaptions_WhenPaused_ShouldShowTheStatusOnTheTopRow', async ({ mount, page }) => {
  await page.setViewportSize(LANDSCAPE);
  await mount(<CaptionsHarness feed={feedOf([], captionsState('pausedLeftApp'))} />);

  await expect(page.getByTestId(IDS.guestLeftApp)).toBeVisible();
  const box = (await strip(page).boundingBox())!;
  const status = (await page.getByTestId(IDS.guestLeftApp).boundingBox())!;
  // Padding 7 px, then the top row (24 px at the middle size).
  expect(status.y).toBeGreaterThanOrEqual(box.y + 7);
  expect(status.y + status.height).toBeLessThanOrEqual(box.y + 7 + 24 + 1);
  await expect(rows(page)).toHaveCount(0);
});

test('LandscapeCaptions_WhenReconnecting_ShouldShowTheStatusAndClearTheRows', async ({
  mount,
  page,
}) => {
  await page.setViewportSize(LANDSCAPE);
  const component = await mount(<CaptionsHarness feed={feedOf([final(1, LONG)])} />);
  await expect(rows(page)).toHaveCount(2);
  const before = (await strip(page).boundingBox())!;

  await component.update(
    <CaptionsHarness feed={feedOf([final(1, LONG)], captionsState('reconnecting'))} />,
  );

  await expect(page.getByTestId(IDS.guestReconnecting)).toBeVisible();
  await expect(rows(page)).toHaveCount(0);
  expect((await strip(page).boundingBox())!.y).toBe(before.y);
});

test('LandscapeCaptions_WhenStateTurnsOff_ShouldShowNothing', async ({ mount, page }) => {
  await page.setViewportSize(LANDSCAPE);
  const component = await mount(<CaptionsHarness feed={feedOf([final(1, SHORT)])} />);
  await expect(rows(page)).toHaveCount(1);

  await component.update(
    <CaptionsHarness feed={feedOf([], { ...captionsState('pausedLeftApp'), state: 'off' })} />,
  );

  await expect(strip(page)).toHaveCount(0);
  await expect(rows(page)).toHaveCount(0);
});

test('LandscapeCaptions_WhenGuestSwitchesLanguage_ShouldStartTheRowsAgain', async ({
  mount,
  page,
}) => {
  await page.setViewportSize(LANDSCAPE);
  // The guest is in Thai: the feed restarts and the same seq arrives in Thai, its own language, not a relabelled line.
  const component = await mount(<CaptionsHarness feed={feedOf([final(1, SHORT)])} />);
  await expect(strip(page)).toContainText(SHORT);
  const lines = page.getByTestId(IDS.guestLine);
  await component.update(
    <CaptionsHarness feed={feedOf([final(1, SHORT), final(2, 'and then more')])} />,
  );
  await expect(lines).toHaveCount(2);

  await component.update(<CaptionsHarness feed={feedOf([final(1, THAI, 'th')])} />);

  await expect(strip(page)).not.toContainText(SHORT);
  await expect(lines).toHaveText([THAI]);
  await expect(lines).toHaveAttribute('lang', 'th');
});

test('screenshot: LandscapeCaptions_WhenListening_ShouldMatchScreenshot', async ({
  mount,
  page,
}) => {
  await page.setViewportSize(LANDSCAPE);
  await mount(
    <CaptionsHarness
      feed={feedOf([final(1, LONG), final(2, 'and then more')])}
      listen={{ status: 'listening', readingSeq: 1, nextSeq: 2 }}
    />,
  );
  await expect(rows(page)).toHaveCount(2);

  await expect(page).toHaveScreenshot('landscape-captions-listening-844.png');
});

test('screenshot: LandscapeCaptions_WhenLarge_ShouldMatchScreenshot', async ({ mount, page }) => {
  await page.setViewportSize(LANDSCAPE);
  await page.evaluate(() => localStorage.setItem('sw.captions.size', 'l'));
  await mount(<CaptionsHarness feed={feedOf([final(1, LONG)])} />);
  await expect(rows(page)).toHaveCount(2);

  await expect(page).toHaveScreenshot('landscape-captions-large-844.png');
  await page.evaluate(() => localStorage.removeItem('sw.captions.size'));
});
