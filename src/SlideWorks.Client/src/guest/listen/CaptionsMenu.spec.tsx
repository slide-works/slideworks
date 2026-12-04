import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { AppRoutes } from '../../AppRoutes';
import { CAPTIONS_TEST_IDS as CAPTION_IDS } from '../../captions/testIds';
import type { CaptionFeed } from '../../captions/captionFeed';
import { captionLine, captionsState } from '../../test-support/fixtures/captions';
import { guestView } from '../../test-support/fixtures/guestStates';
import { CaptionsHarness } from '../../test-support/listen/CaptionsHarness';
import { stubApi } from '../../test-support/stubApi';
import { stubDeckHub } from '../../test-support/stubDeckHub';
import { GUEST_TEST_IDS } from '../testIds';
import { LISTEN_TEST_IDS as IDS } from './testIds';

const LANDSCAPE = { width: 844, height: 390 };
const LIVE = { state: 'live', pausedBy: null } as const;
const view = guestView('live');
const feed = (): CaptionFeed => ({
  state: captionsState('pausedLeftApp', LIVE),
  lines: [
    captionLine('finalTranslated', { seq: 1, text: 'line 1' }),
    captionLine('finalTranslated', { seq: 2, text: 'line 2' }),
  ],
  partial: null,
});
const LISTENING = { status: 'listening', readingSeq: 1, nextSeq: 2 } as const;

const calls = (page: Page) =>
  page.evaluate(
    () => (window as unknown as { __landscapeCaptionCalls: boolean[] }).__landscapeCaptionCalls,
  );

const stops = (page: Page) =>
  page.evaluate(() => (window as unknown as { __listenStopCalls: number }).__listenStopCalls);

async function openGuest(page: Page, mount: Parameters<Parameters<typeof test>[2]>[0]['mount']) {
  const hub = await stubDeckHub(page, { audience: { state: view.state } });
  await stubApi(page, { '/api/join/482913': { json: view } });
  await mount(<AppRoutes />, { hooksConfig: { route: '/j/482913' } });
  await expect(page.getByTestId(GUEST_TEST_IDS.slide)).toBeVisible();
  // The slide comes from the join API, which can answer before the page has joined the hub: pushes wait for the join.
  await expect.poll(() => hub.audienceJoins.length).toBeGreaterThan(0);
  return hub;
}

test('CaptionsMenu_WhenCcTapped_ShouldOpenTheMenu', async ({ mount, page }) => {
  await page.setViewportSize(LANDSCAPE);
  await mount(<CaptionsHarness feed={feed()} />);
  await expect(page.getByTestId(IDS.ccMenu)).toHaveCount(0);

  await page.getByTestId(IDS.ccButton).click();

  await expect(page.getByTestId(IDS.ccMenu)).toBeVisible();
  await expect(page.getByTestId(IDS.ccButton)).toHaveText('CC ▾');
  await expect(page.getByTestId(IDS.ccMenu)).toContainText(
    'Remembered on this phone. Upright, the strip comes back.',
  );
  await expect(page.getByTestId(IDS.ccSize)).toHaveCount(3);
  await expect(page.getByTestId(IDS.ccPlace)).toHaveText(['Over the slide', 'Below it']);
});

test('CaptionsMenu_WhenSizeLargePicked_ShouldShowOnlyTheLineBeingRead', async ({ mount, page }) => {
  await page.setViewportSize(LANDSCAPE);
  await mount(<CaptionsHarness feed={feed()} listen={LISTENING} />);
  const lines = page.getByTestId(CAPTION_IDS.guestLine);
  await expect(lines).toHaveText(['line 1', 'line 2']);
  await expect(lines.first()).toHaveAttribute('data-reading', 'true');

  await page.getByTestId(IDS.ccButton).click();
  await page.getByTestId(IDS.ccSize).nth(2).click();

  await expect(lines).toHaveText(['line 1']);
  expect(await page.evaluate(() => localStorage.getItem('sw.captions.size'))).toBe('l');
});

test('CaptionsMenu_WhenBelowPicked_ShouldShrinkSlideAndRemember', async ({ mount, page }) => {
  await page.setViewportSize(LANDSCAPE);
  const hub = await openGuest(page, mount);
  hub.pushAudienceEvent(captionsState('pausedLeftApp', LIVE));
  hub.pushAudienceEvent(captionLine('finalTranslated', { seq: 1, lang: 'en' }));
  const slide = page.getByTestId(GUEST_TEST_IDS.slide);
  const before = await slide.boundingBox();

  await page.getByRole('button', { name: 'Show slide controls' }).click();
  await page.getByTestId(IDS.ccButton).click();
  await page.getByTestId(IDS.ccPlace).nth(1).click();

  const after = await slide.boundingBox();
  expect(after!.height).toBeLessThan(before!.height);
  const band = await page.getByTestId(CAPTION_IDS.guestStrip).boundingBox();
  expect(band!.y).toBeGreaterThanOrEqual(after!.y + after!.height - 1);
  expect(await page.evaluate(() => localStorage.getItem('sw.captions.place'))).toBe('below');
});

test('CaptionsMenu_WhenCaptionsHidden_ShouldKeepListening', async ({ mount, page }) => {
  await page.setViewportSize(LANDSCAPE);
  await mount(<CaptionsHarness feed={feed()} listen={LISTENING} />);
  await page.getByTestId(IDS.ccButton).click();

  await page.getByTestId(IDS.ccShown).click();

  await expect(page.getByTestId(CAPTION_IDS.guestStrip)).toHaveCount(0);
  await expect(page.getByTestId(IDS.ccButton)).toHaveText('CC Off ▾');
  await expect(page.getByTestId(IDS.ccMenu)).toContainText(
    'Listening carries on with captions off.',
  );
  // The listen control is untouched: no stop, and the controller is told the captions are gone.
  await expect.poll(() => calls(page)).toEqual([true, false]);
  expect(await stops(page)).toBe(0);
});

test('CaptionsMenu_WhenHeadphonesPaused_ShouldNotMarkReadingOrPromiseListening', async ({
  mount,
  page,
}) => {
  await page.setViewportSize(LANDSCAPE);
  await mount(
    <CaptionsHarness
      feed={feed()}
      listen={{ status: 'pausedHeadphones', readingSeq: 1, nextSeq: 2 }}
    />,
  );
  await expect(page.getByTestId(CAPTION_IDS.guestLine).first()).not.toHaveAttribute(
    'data-reading',
    /.*/,
  );
  await page.getByTestId(IDS.ccButton).click();
  await page.getByTestId(IDS.ccShown).click();

  await expect(page.getByTestId(IDS.ccMenu)).toContainText('Remembered on this phone.');
  await expect(page.getByTestId(IDS.ccMenu)).not.toContainText('Listening carries on');
});

test('LandscapeCaptions_WhenListening_ShouldMarkTheLineBeingRead', async ({ mount, page }) => {
  await page.setViewportSize(LANDSCAPE);
  await mount(<CaptionsHarness feed={feed()} listen={LISTENING} />);

  const lines = page.getByTestId(CAPTION_IDS.guestLine);
  await expect(lines.nth(0)).toHaveAttribute('data-reading', 'true');
  await expect(lines.nth(0)).toHaveClass(/border-violet-400/);
  await expect(lines.nth(1)).toHaveAttribute('data-reading', 'false');
  await expect(lines.nth(1)).toHaveClass(/opacity-60/);
});

test('LandscapeCaptions_WhenListenerLagsTwoLines_ShouldKeepMarkingTheLineBeingRead', async ({
  mount,
  page,
}) => {
  await page.setViewportSize(LANDSCAPE);
  const withLines = (...seqs: number[]): CaptionFeed => ({
    state: captionsState('pausedLeftApp', LIVE),
    lines: seqs.map((seq) => captionLine('finalTranslated', { seq, text: `line ${seq}` })),
    partial: null,
  });
  const component = await mount(<CaptionsHarness feed={withLines(1)} listen={LISTENING} />);
  await component.update(<CaptionsHarness feed={withLines(1, 2)} listen={LISTENING} />);
  await component.update(<CaptionsHarness feed={withLines(2, 3)} listen={LISTENING} />);

  const lines = page.getByTestId(CAPTION_IDS.guestLine);
  await expect(lines).toHaveCount(2);
  await expect(lines.nth(0)).toHaveText('line 1');
  await expect(lines.nth(0)).toHaveAttribute('data-reading', 'true');
  await expect(lines.nth(1)).toHaveText('line 2');
  await expect(lines.nth(1)).toHaveAttribute('data-reading', 'false');
});

test('LandscapeCaptions_WhenLineArrives_ShouldNotMoveTheSlide', async ({ mount, page }) => {
  await page.setViewportSize(LANDSCAPE);
  const hub = await openGuest(page, mount);
  hub.pushAudienceEvent(captionsState('pausedLeftApp', LIVE));
  hub.pushAudienceEvent(captionLine('finalTranslated', { seq: 1, lang: 'en', text: 'first' }));
  await expect(page.getByTestId(CAPTION_IDS.guestLine)).toHaveText('first');
  const slide = page.getByTestId(GUEST_TEST_IDS.slide);
  const before = await slide.boundingBox();

  hub.pushAudienceEvent(captionLine('finalTranslated', { seq: 2, lang: 'en', text: 'second' }));
  await expect(page.getByTestId(CAPTION_IDS.guestLine)).toHaveText(['first', 'second']);

  expect(await slide.boundingBox()).toEqual(before);
});

test('LandscapeCaptions_WhenShownOrHidden_ShouldCallSetLandscapeCaptions', async ({
  mount,
  page,
}) => {
  await page.setViewportSize(LANDSCAPE);
  await mount(<CaptionsHarness feed={feed()} />);
  await expect.poll(() => calls(page)).toEqual([true]);

  await page.getByTestId(IDS.ccButton).click();
  await page.getByTestId(IDS.ccShown).click();
  await expect.poll(() => calls(page)).toEqual([true, false]);

  await page.getByTestId(IDS.ccShown).click();
  await expect.poll(() => calls(page)).toEqual([true, false, true]);
});

test('screenshot: CaptionsMenu_WhenOpen_ShouldMatchScreenshot', async ({ mount, page }) => {
  await page.setViewportSize(LANDSCAPE);
  await mount(<CaptionsHarness feed={feed()} listen={LISTENING} />);
  await page.getByTestId(IDS.ccButton).click();
  await expect(page.getByTestId(IDS.ccMenu)).toBeVisible();

  await expect(page).toHaveScreenshot('captions-menu-open-844.png');
});

test('screenshot: LandscapeCaptions_WhenBelow_ShouldMatchScreenshot', async ({ mount, page }) => {
  await page.setViewportSize(LANDSCAPE);
  // Set on the page as it is: an init script waits for the next load, and the component harness doesn't always reload
  // between tests.
  await page.evaluate(() => localStorage.setItem('sw.captions.place', 'below'));
  await mount(<CaptionsHarness feed={feed()} listen={LISTENING} />);
  await expect(page.getByTestId(CAPTION_IDS.guestStrip)).toHaveAttribute('data-place', 'below');

  await expect(page).toHaveScreenshot('landscape-captions-below-844.png');
});
