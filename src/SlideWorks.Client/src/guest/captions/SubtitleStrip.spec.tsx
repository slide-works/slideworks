import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { AppRoutes } from '../../AppRoutes';
import { CAPTIONS_TEST_IDS as IDS } from '../../captions/testIds';
import { captionLine, captionsState } from '../../test-support/fixtures/captions';
import { guestView } from '../../test-support/fixtures/guestStates';
import { stubApi } from '../../test-support/stubApi';
import { stubDeckHub } from '../../test-support/stubDeckHub';
import { GuestLanguageContext } from '../language/GuestLanguageContext';
import { installAppBridge, sendListenState } from '../../test-support/listen/appBridge';
import { GuestFollowingHarness } from '../../test-support/listen/GuestFollowingHarness';

const view = guestView('live');
const PORTRAIT = { width: 390, height: 844 };
const LANDSCAPE = { width: 844, height: 390 };
const LIVE = { state: 'live', pausedBy: null } as const;

async function openGuest(page: Page, mount: Parameters<Parameters<typeof test>[2]>[0]['mount']) {
  const hub = await stubDeckHub(page, { audience: { state: view.state } });
  await stubApi(page, { '/api/join/482913': { json: view } });
  const component = await mount(<AppRoutes />, { hooksConfig: { route: '/j/482913' } });
  await expect(page.getByTestId('guest-slide')).toBeVisible();
  return { hub, component };
}

test('SubtitleStrip_WhenThaiGuestGetsTranslatedFinal_ShouldShowTranslatedFromEnglish', async ({
  mount,
  page,
}) => {
  await page.setViewportSize(PORTRAIT);
  // The guest is in Thai: only Thai lines reach its feed.
  await page.addInitScript(() => sessionStorage.setItem('sw-guest-language:482913', 'th'));
  const { hub } = await openGuest(page, mount);
  hub.pushAudienceEvent(captionsState('pausedLeftApp', LIVE));
  hub.pushAudienceEvent(captionLine('finalTranslated'));

  await expect(page.getByTestId(IDS.guestHeader)).toHaveText('Subtitles · translated from English');
  await expect(page.getByTestId(IDS.guestLine)).toHaveText(captionLine('finalTranslated').text);
  await expect(page.getByTestId(IDS.guestNotTranslated)).toHaveCount(0);
});

test('SubtitleStrip_WhenGuestReadsHeardLanguage_ShouldShowPlainHeaderAndGreyPartial', async ({
  mount,
  page,
}) => {
  await page.setViewportSize(PORTRAIT);
  const { hub } = await openGuest(page, mount);
  hub.pushAudienceEvent(captionsState('pausedLeftApp', LIVE));
  hub.pushAudienceEvent(captionLine('partial', { seq: 3 }));

  await expect(page.getByTestId(IDS.guestHeader)).toHaveText('Subtitles');
  await expect(page.getByTestId(IDS.guestPartial)).toHaveText(captionLine('partial').text);
});

test('SubtitleStrip_WhenNotTranslated_ShouldShowMarker', async ({ mount, page }) => {
  await page.setViewportSize(PORTRAIT);
  const { hub } = await openGuest(page, mount);
  hub.pushAudienceEvent(captionsState('pausedLeftApp', LIVE));
  hub.pushAudienceEvent(captionLine('finalNotTranslated', { lang: 'en' }));

  await expect(page.getByTestId(IDS.guestNotTranslated)).toHaveText('not translated');
  await expect(page.getByTestId(IDS.guestHeader)).toHaveText('Subtitles');
});

test('SubtitleStrip_WhenHidden_ShouldStayHiddenForSession', async ({ mount, page }) => {
  await page.setViewportSize(PORTRAIT);
  const { hub, component } = await openGuest(page, mount);
  hub.pushAudienceEvent(captionsState('pausedLeftApp', LIVE));
  hub.pushAudienceEvent(captionLine('finalTranslated', { lang: 'en' }));
  await page.getByTestId(IDS.guestHide).click();

  await expect(page.getByTestId(IDS.guestLine)).toHaveCount(0);
  await expect(page.getByTestId(IDS.guestShow)).toHaveText('Show subtitles');
  expect(await page.evaluate(() => sessionStorage.getItem('sw-guest-captions-hidden:482913'))).toBe(
    '1',
  );

  // Unmount and mount the page again (sessionStorage outlives it): still hidden, and so after a later line.
  await component.unmount();
  await expect(page.getByTestId('guest-slide')).toHaveCount(0);
  const remounted = await openGuest(page, mount);
  remounted.hub.pushAudienceEvent(captionsState('pausedLeftApp', LIVE));
  remounted.hub.pushAudienceEvent(captionLine('finalNotTranslated', { lang: 'en' }));
  await expect(page.getByTestId(IDS.guestShow)).toHaveText('Show subtitles');
  await expect(page.getByTestId(IDS.guestLine)).toHaveCount(0);

  await page.getByTestId(IDS.guestShow).click();
  await expect(page.getByTestId(IDS.guestHide)).toHaveText('Hide subtitles');
});

test('SubtitleStrip_WhenReconnecting_ShouldNameSpeaker', async ({ mount, page }) => {
  await page.setViewportSize(PORTRAIT);
  const { hub } = await openGuest(page, mount);
  hub.pushAudienceEvent(captionsState('reconnecting'));

  await expect(page.getByTestId(IDS.guestReconnecting)).toHaveText(
    "Sam Lee's phone is reconnecting",
  );
});

test('SubtitleStrip_WhenPaused_ShouldSayWhoOrWhy', async ({ mount, page }) => {
  await page.setViewportSize(PORTRAIT);
  const { hub } = await openGuest(page, mount);
  hub.pushAudienceEvent(captionsState('pausedLeftApp', { pausedBy: 'speaker' }));
  await expect(page.getByTestId(IDS.guestPaused)).toHaveText('Sam Lee paused subtitles');

  hub.pushAudienceEvent(captionsState('pausedLeftApp'));
  await expect(page.getByTestId(IDS.guestLeftApp)).toHaveText('Subtitles paused');

  hub.pushAudienceEvent(captionsState('pausedHandedOver'));
  await expect(page.getByTestId(IDS.guestHandedOver)).toHaveText('Subtitles paused');
});

test('SubtitleStrip_WhenStateOff_ShouldShowNothing', async ({ mount, page }) => {
  await page.setViewportSize(PORTRAIT);
  const { hub } = await openGuest(page, mount);
  hub.pushAudienceEvent(captionsState('pausedLeftApp', LIVE));
  hub.pushAudienceEvent(captionLine('finalTranslated', { lang: 'en' }));
  await expect(page.getByTestId(IDS.guestStrip)).toBeVisible();

  hub.pushAudienceEvent(captionsState('pausedLeftApp', { state: 'off', pausedBy: null }));

  await expect(page.getByTestId(IDS.guestStrip)).toHaveCount(0);
});

test('LandscapeCaptions_WhenLandscape_ShouldShowTwoLines', async ({ mount, page }) => {
  await page.setViewportSize(LANDSCAPE);
  const { hub } = await openGuest(page, mount);
  hub.pushAudienceEvent(captionsState('pausedLeftApp', LIVE));
  for (const seq of [1, 2, 3]) {
    hub.pushAudienceEvent(captionLine('finalTranslated', { seq, lang: 'en', text: `line ${seq}` }));
  }

  const lines = page.getByTestId(IDS.guestLine);
  await expect(lines).toHaveText(['line 2', 'line 3']);
  await expect(page.getByTestId(IDS.guestHide)).toHaveCount(0);
  // Taps reach the slide's tap layer through the captions.
  await expect(page.getByTestId(IDS.guestStrip)).toHaveCSS('pointer-events', 'none');
});

test('screenshot: SubtitleStrip_WhenLive_ShouldMatchScreenshot', async ({ mount, page }) => {
  await page.setViewportSize(PORTRAIT);
  // The guest is in Thai: only Thai lines reach its feed.
  await page.addInitScript(() => sessionStorage.setItem('sw-guest-language:482913', 'th'));
  const { hub } = await openGuest(page, mount);
  hub.pushAudienceEvent(captionsState('pausedLeftApp', LIVE));
  hub.pushAudienceEvent(captionLine('finalTranslated'));
  await expect(page.getByTestId(IDS.guestLine)).toBeVisible();

  await expect(page).toHaveScreenshot('guest-captions-live-390.png');
});

test('screenshot: SubtitleStrip_WhenPaused_ShouldMatchScreenshot', async ({ mount, page }) => {
  await page.setViewportSize(PORTRAIT);
  const { hub } = await openGuest(page, mount);
  hub.pushAudienceEvent(captionsState('pausedLeftApp'));
  await expect(page.getByTestId(IDS.guestLeftApp)).toBeVisible();

  await expect(page).toHaveScreenshot('guest-captions-paused-390.png');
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

test('SubtitleStrip_WhenStatusPaused_ShouldMountListeningStrip', async ({ mount, page }) => {
  await page.setViewportSize(PORTRAIT);
  await installAppBridge(page);
  await mount(
    <GuestLanguageContext value="th">
      <GuestFollowingHarness
        view={view}
        status="live"
        captionsState={captionsState('pausedLeftApp', LIVE)}
        lines={[captionLine('finalTranslated')]}
      />
    </GuestLanguageContext>,
  );
  await expect(page.getByTestId(IDS.guestLine)).toBeVisible();
  // The app says it is paused: the listening strip stands in for the lines (its own content comes with the Listening
  // strip), so the strip stays and no lines are drawn.
  await sendListenState(page, 'paused');
  await expect(page.getByTestId(IDS.guestStrip)).toBeVisible();
  await expect(page.getByTestId(IDS.guestLine)).toHaveCount(0);
});

test('SubtitleStrip_WhenNotListening_ShouldKeepBuiltLines', async ({ mount, page }) => {
  await page.setViewportSize(PORTRAIT);
  await mount(
    <GuestFollowingHarness
      view={view}
      status="live"
      captionsState={captionsState('pausedLeftApp', LIVE)}
      lines={[captionLine('finalTranslated')]}
    />,
  );
  await expect(page.getByTestId(IDS.guestLine)).toHaveText(captionLine('finalTranslated').text);
  await expect(page.getByTestId(IDS.guestHide)).toBeVisible();
  await expect(page.getByTestId('listen-strip')).toHaveCount(0);
});

test('SubtitleStrip_WhenCaptionDebugLineCarriesSource_ShouldShowSourceBesideTheTranslation', async ({
  mount,
  page,
}) => {
  await page.setViewportSize(PORTRAIT);
  await page.addInitScript(() => sessionStorage.setItem('sw-guest-language:482913', 'th'));
  const { hub } = await openGuest(page, mount);
  hub.pushAudienceEvent(captionsState('pausedLeftApp', LIVE));
  hub.pushAudienceEvent(captionLine('finalDebug'));

  await expect(page.getByTestId(IDS.guestSource)).toHaveText(captionLine('finalDebug').source!);
  await expect(page.getByTestId(IDS.guestLine)).toHaveText(captionLine('finalDebug').text);
  const source = await page.getByTestId(IDS.guestSource).boundingBox();
  const line = await page.getByTestId(IDS.guestLine).boundingBox();
  expect(source!.x).toBeLessThan(line!.x);
  expect(Math.abs(source!.y - line!.y)).toBeLessThan(2);
});

test('SubtitleStrip_WhenLineCarriesNoSource_ShouldShowNoSource', async ({ mount, page }) => {
  await page.setViewportSize(PORTRAIT);
  await page.addInitScript(() => sessionStorage.setItem('sw-guest-language:482913', 'th'));
  const { hub } = await openGuest(page, mount);
  hub.pushAudienceEvent(captionsState('pausedLeftApp', LIVE));
  hub.pushAudienceEvent(captionLine('finalTranslated'));

  await expect(page.getByTestId(IDS.guestLine)).toHaveText(captionLine('finalTranslated').text);
  await expect(page.getByTestId(IDS.guestSource)).toHaveCount(0);
});
