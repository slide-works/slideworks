import { test, expect } from '@playwright/experimental-ct-react';
import type { Locator, Page } from 'playwright/test';
import { AppRoutes } from '../AppRoutes';
import { presenterView } from '../test-support/fixtures/presenting';
import { openPresenterWindow } from '../test-support/openPresenterWindow';

const FOLDED = { width: 344, height: 882 };
const COVER = { width: 475, height: 631 };
const OPEN = { width: 882, height: 700 };
const OPEN_UPRIGHT = { width: 700, height: 882 };

const view = presenterView();
const NOTES = Array.from({ length: 30 }, (_, at) => `Point ${at}: say why it matters.`).join('\n');
const shown = { ...view, slides: view.slides.map((slide) => ({ ...slide, notes: NOTES })) };

const remote = { hooksConfig: { route: `/remote/${view.id}` } };
// A phone only gets the window when it asks for it.
const presenterWindow = { hooksConfig: { route: `/decks/${view.id}/present?window=1` } };

const line = (page: Page) => page.getByTestId('fold-switch');
const toWindow = (page: Page) => page.getByRole('link', { name: 'Open the presenter window' });
const toRemote = (page: Page) => line(page).getByRole('link', { name: 'Use the phone remote' });
const close = (page: Page) => line(page).getByRole('button', { name: 'Close' });

const remoteReady = (page: Page) => expect(page.getByTestId('speaker-notes')).toBeVisible();
const windowReady = (page: Page) => expect(page.getByTestId('presenter-notes-body')).toBeVisible();

// Long enough for a line that waits for a keyboard to close to have come.
const settle = (page: Page) => page.waitForTimeout(800);

const boxOf = async (locator: Locator) => (await locator.boundingBox())!;

test.use({ hasTouch: true });

test('Remote_WhenTheFoldableOpens_ShouldOfferThePresenterWindow', async ({ mount, page }) => {
  await page.setViewportSize(FOLDED);
  await openPresenterWindow(page, { view: shown });
  // The window's address on a phone lands on the remote, with its own note about the window.
  await mount(<AppRoutes />, { hooksConfig: { route: `/decks/${view.id}/present` } });
  await remoteReady(page);
  const note = page.getByTestId('presenter-window-note');
  await expect(note).toBeVisible();
  await expect(line(page)).toHaveCount(0);

  await page.setViewportSize(OPEN);
  await expect(note).toHaveCount(0);

  await expect(toWindow(page)).toBeVisible();
  await expect(toWindow(page)).toHaveAttribute('href', `/decks/${view.id}/present?window=1`);
  await expect(page.locator('[aria-live="polite"]').filter({ has: line(page) })).toHaveCount(1);
  expect(await page.evaluate(() => document.activeElement === document.body)).toBe(true);

  // Closing counts for this change only.
  await close(page).click();
  await expect(line(page)).toHaveCount(0);
  await expect(page.getByTestId('speaker-next')).toBeFocused();
  await page.setViewportSize(FOLDED);
  await settle(page);
  await page.setViewportSize(OPEN);
  await expect(toWindow(page)).toBeVisible();
});

test('Window_WhenTheFoldableCloses_ShouldOfferThePhoneRemote', async ({ mount, page }) => {
  await page.setViewportSize(OPEN);
  await openPresenterWindow(page, { view: shown });
  await mount(<AppRoutes />, presenterWindow);
  await windowReady(page);
  await expect(line(page)).toHaveCount(0);

  await page.setViewportSize(FOLDED);

  await expect(toRemote(page)).toBeVisible();
  await expect(toRemote(page)).toHaveAttribute('href', `/remote/${view.id}`);
  await close(page).click();
  await expect(line(page)).toHaveCount(0);
  await expect(page.getByTestId('presenter-page')).toBeFocused();
});

test('FoldSwitch_WhenTheScreenGoesBack_ShouldGoAway', async ({ mount, page }) => {
  await page.setViewportSize(OPEN_UPRIGHT);
  await openPresenterWindow(page, { view: shown });
  await mount(<AppRoutes />, presenterWindow);
  await windowReady(page);
  await page.setViewportSize(COVER);
  await toRemote(page).focus();

  await page.setViewportSize(OPEN_UPRIGHT);

  await expect(line(page)).toHaveCount(0);
  await expect(page.getByTestId('presenter-page')).toBeFocused();
});

for (const [name, route, ready, to, link, notice] of [
  ['remote', remote, remoteReady, OPEN, toWindow, 'speaker-reconnecting'],
  ['window', presenterWindow, windowReady, FOLDED, toRemote, 'presenter-reconnecting'],
] as const) {
  test(`FoldSwitch_WhenTheConnectionIsLost_ShouldWaitUntilItIsBack on the ${name}`, async ({
    mount,
    page,
  }) => {
    await page.setViewportSize(to === OPEN ? FOLDED : OPEN);
    const { hub } = await openPresenterWindow(page, { view: shown, holdJoin: true });
    await mount(<AppRoutes />, route);
    await expect.poll(() => hub.presentationJoins.length).toBe(1);
    hub.releasePresentationJoins();
    await ready(page);
    await page.setViewportSize(to);
    await expect(link(page)).toBeVisible();

    hub.drop();

    await expect(page.getByTestId(notice)).toBeVisible();
    await expect(line(page)).toHaveCount(0);
    await expect.poll(() => hub.presentationJoins.length).toBe(2);
    hub.releasePresentationJoins();
    await expect(link(page)).toBeVisible();
  });
}

test('FoldSwitch_WhenTheKeyboardMakesThePageLow_ShouldNotShow', async ({ mount, page }) => {
  await page.setViewportSize(OPEN);
  await openPresenterWindow(page, { view: shown });
  await mount(<AppRoutes />, presenterWindow);
  await windowReady(page);
  await page.evaluate(() => {
    const field = document.body.appendChild(document.createElement('input'));
    field.setAttribute('aria-label', 'A field');
    field.focus();
  });

  await page.setViewportSize({ width: OPEN.width, height: 360 });
  await settle(page);
  await expect(line(page)).toHaveCount(0);

  // The page is still low once the field has lost the focus, so it may be a fold after all.
  await page.getByLabel('A field').blur();
  await expect(toRemote(page)).toBeVisible();
});

for (const [name, route, ready] of [
  ['remote', remote, remoteReady],
  ['window', presenterWindow, windowReady],
] as const) {
  test(`FoldSwitch_WhenAPhoneOrTabletTurns_ShouldNotShow on the ${name}`, async ({
    mount,
    page,
  }) => {
    await openPresenterWindow(page, { view: shown });
    for (const [upright, sideways] of [
      [
        { width: 360, height: 740 },
        { width: 740, height: 360 },
      ],
      [
        { width: 820, height: 1180 },
        { width: 1180, height: 820 },
      ],
    ]) {
      await page.setViewportSize(upright);
      const mounted = await mount(<AppRoutes />, route);
      await ready(page);
      await page.setViewportSize(sideways);
      await settle(page);
      await expect(line(page)).toHaveCount(0);
      await mounted.unmount();
    }
  });
}

test.describe('with a mouse', () => {
  test.use({ hasTouch: false });

  test('FoldSwitch_WhenAWindowIsMadeNarrow_ShouldNotShow', async ({ mount, page }) => {
    await page.setViewportSize(OPEN);
    await openPresenterWindow(page, { view: shown });
    await mount(<AppRoutes />, presenterWindow);
    await windowReady(page);

    await page.setViewportSize(FOLDED);
    await settle(page);

    await expect(line(page)).toHaveCount(0);
  });
});

// The part at the top of the notes box.
const topPart = (box: Locator) =>
  box.evaluate((element) => {
    const edge = element.getBoundingClientRect().top + element.clientTop;
    return [...element.querySelectorAll('p, li')]
      .find((part) => part.getBoundingClientRect().bottom > edge + 1)!
      .textContent!.split(':')[0];
  });

async function scrollToPart(box: Locator, at: number) {
  await box.evaluate(async (element, index) => {
    const part = element.querySelectorAll('p, li')[index].getBoundingClientRect();
    const edge = element.getBoundingClientRect().top + element.clientTop;
    element.scrollTop += part.top - edge + part.height / 4;
    for (let frame = 0; frame < 4; frame++)
      await new Promise((done) => requestAnimationFrame(done));
  }, at);
}

test('FoldSwitch_WhenTapped_ShouldKeepTheSameParagraphAtTheTop', async ({ mount, page }) => {
  await page.setViewportSize(FOLDED);
  await openPresenterWindow(page, { view: shown });
  await mount(<AppRoutes />, remote);
  await remoteReady(page);
  await page.setViewportSize(OPEN);
  await scrollToPart(page.getByTestId('speaker-notes'), 11);
  const entries = await page.evaluate(() => history.length);
  let popups = 0;
  page.on('popup', () => popups++);
  page.on('dialog', () => popups++);

  await toWindow(page).click();

  const notes = page.getByTestId('presenter-notes-body');
  await expect.poll(() => topPart(notes)).toBe('Point 11');
  await expect(line(page)).toHaveCount(0);

  // And back again, to the remote.
  await page.setViewportSize(FOLDED);
  await scrollToPart(notes, 14);
  await toRemote(page).click();

  await expect.poll(() => topPart(page.getByTestId('speaker-notes'))).toBe('Point 14');
  await expect(page.getByTestId('speaker-page')).toHaveAttribute('data-status', 'live');
  expect(await page.evaluate(() => history.length)).toBe(entries);
  expect(popups).toBe(0);
});

async function expectClearOf(page: Page, next: Locator, notes: Locator) {
  const bar = await boxOf(line(page));
  for (const under of [await boxOf(next), await boxOf(notes)]) {
    const apart =
      bar.x + bar.width <= under.x ||
      under.x + under.width <= bar.x ||
      bar.y + bar.height <= under.y ||
      under.y + under.height <= bar.y;
    expect(apart).toBe(true);
  }
  for (const target of [line(page).getByRole('link'), close(page)]) {
    const box = await boxOf(target);
    expect(box.height).toBeGreaterThanOrEqual(44);
    expect(box.width).toBeGreaterThanOrEqual(44);
  }
  expect(bar.x).toBeGreaterThanOrEqual(0);
  expect(bar.x + bar.width).toBeLessThanOrEqual(page.viewportSize()!.width);
}

for (const [from, to] of [
  [FOLDED, OPEN],
  [COVER, OPEN_UPRIGHT],
]) {
  test(`FoldSwitch_WhenShown_ShouldNotCoverNextOrTheNotes on the remote at ${to.width}`, async ({
    mount,
    page,
  }) => {
    await page.setViewportSize(from);
    await openPresenterWindow(page, { view: shown });
    await mount(<AppRoutes />, remote);
    await remoteReady(page);
    await page.setViewportSize(to);
    await expect(line(page)).toBeVisible();
    const notes = page.getByTestId('speaker-notes');
    const before = await boxOf(notes);

    await expectClearOf(page, page.getByTestId('speaker-next'), notes);

    await close(page).click();
    expect(await boxOf(notes)).toEqual(before);
  });

  for (const text of ['100%', '200%']) {
    test(`FoldSwitch_WhenShown_ShouldNotCoverNextOrTheNotes on the window at ${from.width}, ${text} text`, async ({
      mount,
      page,
    }) => {
      await page.setViewportSize(to);
      await openPresenterWindow(page, { view: shown });
      await mount(<AppRoutes />, presenterWindow);
      await windowReady(page);
      await page.addStyleTag({ content: `html { font-size: ${text} }` });
      await page.setViewportSize(from);
      await expect(line(page)).toBeVisible();
      const notes = page.getByTestId('presenter-notes-body');
      const before = await boxOf(notes);

      await expectClearOf(page, page.getByRole('button', { name: /^Next/ }).first(), notes);
      // No word is broken or cut off.
      const link = line(page).getByRole('link');
      expect(await link.evaluate((a) => a.scrollWidth <= a.clientWidth)).toBe(true);

      await close(page).click();
      expect(await boxOf(notes)).toEqual(before);
    });
  }
}
