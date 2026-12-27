import { test, expect } from '@playwright/experimental-ct-react';
import type { Locator, Page } from 'playwright/test';
import { CAPTIONS_TEST_IDS } from '../captions/testIds';
import { JoinProvider } from '../slides/JoinContext';
import { captionsState } from '../test-support/fixtures/captions';
import { guestView } from '../test-support/fixtures/guestStates';
import { deckPlay } from '../test-support/fixtures/screens';
import { expectTouchSize, fontsLoaded } from '../test-support/phone';
import { stubDeckHub } from '../test-support/stubDeckHub';
import { TabletLiveHarness } from '../test-support/TabletLiveHarness';
import { TABLET_SIZES } from '../test-support/tabletSizes';
import { supportedLanguages as LANGUAGES } from '../translations/languages';
import type { LiveView } from './liveView';

test.use({ hasTouch: true, viewport: TABLET_SIZES.duoUpright });

// The narrowest a tablet's bar gets.
const NARROW_BAR = 600;

const open: LiveView = {
  sessionId: 'session-1',
  code: deckPlay.join.code,
  codeLabel: deckPlay.join.codeLabel,
  joinUrl: deckPlay.join.joinUrl,
  hostLabel: deckPlay.join.hostLabel,
  live: true,
  joinedCount: 8888,
  joinBar: false,
  captions: true,
  screenCaptions: { language: 'id', languages: ['en', 'id'] },
  readingIn: LANGUAGES.map(({ code }) => ({ code, count: 8888, listeners: 88 })),
};

async function mountLive(
  mount: (c: React.JSX.Element) => Promise<unknown>,
  page: Page,
  { barWidth = NARROW_BAR, endStatus = 204 } = {},
) {
  const hub = await stubDeckHub(page, { audience: { state: guestView('live').state } });
  const ends: string[] = [];
  await page.route(`**/api/decks/${deckPlay.id}/live`, (route) => {
    if (route.request().method() !== 'DELETE') return route.fulfill({ json: open });
    ends.push('DELETE');
    return route.fulfill({ status: endStatus, json: endStatus === 204 ? undefined : {} });
  });
  await mount(
    <JoinProvider deckId={deckPlay.id} join={{ ...deckPlay.join, live: true }} owner>
      <TabletLiveHarness deckTitle={deckPlay.title} barWidth={barWidth} />
    </JoinProvider>,
  );
  await expect.poll(() => hub.watches).toEqual([deckPlay.id]);
  await fontsLoaded(page);
  return { hub, ends };
}

const endButton = (page: Page) => page.getByTestId('live-chip-end');
const question = (page: Page) => page.getByTestId('live-chip-end-question');
const confirm = (page: Page) => page.getByTestId('live-chip-end-confirm');
const keep = (page: Page) => page.getByTestId('live-chip-end-keep');
const ended = (page: Page) => page.getByTestId('harness-ended');
const chip = (page: Page) => page.getByTestId(CAPTIONS_TEST_IDS.ccChip);
const boxOf = async (locator: Locator) => (await locator.boundingBox())!;
const doubleText = (page: Page) =>
  page.evaluate(() => void (document.documentElement.style.fontSize = '200%'));

// The selected language's whole name fits in the list, beside its arrow.
async function expectNameShown(list: Locator) {
  const spare = await list.evaluate((el) => {
    const select = el as HTMLSelectElement;
    const context = document.createElement('canvas').getContext('2d')!;
    context.font = getComputedStyle(select).font;
    const name = select.selectedOptions[0]!.text;
    return select.clientWidth - context.measureText(name).width;
  });
  expect(spare).toBeGreaterThan(24);
}

// Nothing sticks out of the box sideways, and nothing inside it holds more than it shows.
async function expectInside(outer: Locator, parts: Locator) {
  const { x, width } = await boxOf(outer);
  for (const part of await parts.all()) {
    const box = await boxOf(part);
    expect(box.x).toBeGreaterThanOrEqual(x - 0.5);
    expect(box.x + box.width).toBeLessThanOrEqual(x + width + 0.5);
  }
  expect(await outer.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
}

test('EndButton_WhenTapped_ShouldAskBeforeEnding', async ({ mount, page }) => {
  const { ends } = await mountLive(mount, page);

  await endButton(page).tap();

  await expect(question(page)).toContainText('End the live session?');
  await expect(question(page)).toContainText('Guests see that the talk has ended.');
  await expect(confirm(page)).toHaveText('End session');
  await expect(keep(page)).toHaveText('Keep it going');
  await expect(keep(page)).toBeFocused();
  await expect(endButton(page)).toHaveCount(0);
  expect(ends).toEqual([]);
});

test('EndQuestion_WhenKept_ShouldLeaveTheSessionLive', async ({ mount, page }) => {
  const { ends } = await mountLive(mount, page);
  await endButton(page).tap();

  await keep(page).tap();

  await expect(question(page)).toHaveCount(0);
  await expect(endButton(page)).toBeFocused();
  await expect(page.getByTestId('live-chip-code')).toBeVisible();
  await expect(ended(page)).toHaveText('0');
  expect(ends).toEqual([]);
});

test('EndQuestion_WhenConfirmed_ShouldEndAndSayItHasEnded', async ({ mount, page }) => {
  const { ends } = await mountLive(mount, page);
  await endButton(page).tap();

  await confirm(page).tap();

  await expect(ended(page)).toHaveText('1');
  await expect(question(page)).toHaveCount(0);
  await expect(page.getByTestId('live-chip-go-live')).toBeVisible();
  await expectTouchSize(page.getByTestId('live-chip-go-live'));
  expect(ends).toEqual(['DELETE']);
});

test('EndQuestion_WhenEndingFails_ShouldSaySoAndStay', async ({ mount, page }) => {
  await mountLive(mount, page, { endStatus: 500 });
  await endButton(page).tap();

  await confirm(page).tap();

  await expect(page.getByTestId('live-chip-error')).toHaveText('Could not end the live session.');
  await expect(question(page)).toBeVisible();
  await expect(ended(page)).toHaveText('0');
  await doubleText(page);
  await expectInside(
    page.getByTestId('harness-panel'),
    page.getByTestId('harness-panel').locator('button, select, [role=alert]'),
  );
});

test('SubtitlesChip_WhenOfflineInANarrowBar_ShouldStillShow', async ({ mount, page }) => {
  const { hub } = await mountLive(mount, page);
  const bar = page.getByTestId('harness-bar');
  hub.pushAudienceEvent(captionsState('pausedLeftApp', { state: 'live', pausedBy: null }));
  // All is well: the chip and the word "joined" make room, and are still there to be read out.
  await expect(chip(page)).toHaveAttribute('data-state', 'live');
  expect((await boxOf(chip(page))).width).toBeLessThanOrEqual(1);
  expect((await boxOf(page.getByText('joined', { exact: true }))).width).toBeLessThanOrEqual(1);
  await expect(page.getByTestId('live-chip-count')).toHaveText('8888 joined');

  for (const [state, short] of [
    ['reconnecting', 'Offline'],
    ['paused', 'Paused'],
  ] as const) {
    hub.pushAudienceEvent(captionsState('reconnecting', { state }));
    await expect(page.getByTestId('captions-cc-chip-short')).toHaveText(short);
    await expect(page.getByTestId('captions-cc-chip-short')).toBeVisible();
    expect((await boxOf(chip(page))).width).toBeGreaterThan(40);
    await expectInside(bar, chip(page));
    await expectInside(bar, page.getByRole('group', { name: /^Live, code/ }));
  }
});

test('SubtitlesChip_WhenAllIsWellInAWideBar_ShouldShowItsShortForm', async ({ mount, page }) => {
  const { hub } = await mountLive(mount, page, { barWidth: TABLET_SIZES.duoSideways.width });
  hub.pushAudienceEvent(captionsState('pausedLeftApp', { state: 'live', pausedBy: null }));

  await expect(page.getByTestId('captions-cc-chip-short')).toHaveText('EN + ไทย');
  expect((await boxOf(chip(page))).width).toBeGreaterThan(40);
  await expect(page.getByTestId(CAPTIONS_TEST_IDS.ccChipState)).toBeHidden();
  expect((await boxOf(page.getByText('joined', { exact: true }))).width).toBeGreaterThan(20);
});

test('LiveControls_WhenOnATablet_ShouldBeAtLeast44Px', async ({ mount, page }) => {
  await mountLive(mount, page);
  const panel = page.getByTestId('harness-panel');
  const rows = [
    page.getByTestId('live-chip-join-bar'),
    page.getByTestId(CAPTIONS_TEST_IDS.liveChipToggle),
    page.getByTestId(CAPTIONS_TEST_IDS.liveChipLanguage),
    endButton(page),
  ];
  await expect(rows[0]!).toHaveText('Join bar');
  await expect(rows[1]!).toHaveText('Captions');
  await expect(panel.getByText('Captions language', { exact: true })).toBeVisible();
  for (const row of rows) await expectTouchSize(row);
  await expectTouchSize(page.getByRole('group', { name: /^Live, code/ }));
  // Each on a row of its own, in order, with End last and further from the rest.
  const languageRow = panel.locator('label', { has: rows[2] });
  const boxes = await Promise.all([rows[0]!, rows[1]!, languageRow, rows[3]!].map(boxOf));
  const gaps = boxes.slice(1).map((box, i) => box.y - (boxes[i]!.y + boxes[i]!.height));
  for (const gap of gaps) expect(gap).toBeGreaterThanOrEqual(0);
  expect(gaps.at(-1)!).toBeGreaterThan(Math.max(...gaps.slice(0, -1)));
  // The list is wide enough for the longest language name.
  expect((await boxOf(rows[2]!)).width).toBeGreaterThan(200);

  await expectNameShown(rows[2]!);

  await endButton(page).tap();
  await expectTouchSize(confirm(page));
  await expectTouchSize(keep(page));
  await doubleText(page);
  await expectInside(panel, panel.locator('button, select'));
  await expectNameShown(rows[2]!);
});

test('ReadingIn_WhenOnATabletWithEveryLanguage_ShouldShowThemAllInThePanel', async ({
  mount,
  page,
}) => {
  await mountLive(mount, page);
  const counts = page.getByTestId('reading-in-count');
  await expect(counts).toHaveCount(LANGUAGES.length);
  await expect(page.getByTestId('reading-in-more')).toHaveCount(0);
  for (const count of await counts.all()) await expect(count).toBeVisible();
  await expectInside(page.getByTestId('harness-panel'), counts);
  await doubleText(page);
  await expectInside(page.getByTestId('harness-panel'), counts);
});
