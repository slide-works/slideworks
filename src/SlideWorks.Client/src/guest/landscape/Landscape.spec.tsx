import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { FakeListenProvider } from '../../test-support/listen/fakeListen';
import { LISTEN_TEST_IDS } from '../listen/testIds';
import { GUEST_TEST_IDS } from '../testIds';
import { LandscapeLayer } from './LandscapeLayer';
import { PortraitHint } from './PortraitHint';
import { expectTouchSize, PHONE } from '../../test-support/phone';

const LANDSCAPE = { width: 844, height: 390 };
const PORTRAIT = { width: 390, height: 844 };

const layer = (
  <FakeListenProvider>
    <LandscapeLayer
      index={3}
      count={12}
      connected
      progress={0.25}
      languageChip={<span>ไทย</span>}
    />
  </FakeListenProvider>
);

// Fullscreen support is read when the overlay renders, which is on the tap, so the stand-in goes in after the mount
// and before the tap. page.evaluate applies to the page as it is; an init script waits for the next load, and the
// component harness doesn't always reload between tests. noRequest is a browser that reports fullscreenEnabled but
// has no requestFullscreen.
async function stubFullscreen(page: Page, mode: 'supported' | 'unsupported' | 'noRequest') {
  await page.evaluate((m) => {
    Object.defineProperty(document, 'fullscreenEnabled', {
      value: m !== 'unsupported',
      configurable: true,
    });
    Object.defineProperty(HTMLElement.prototype, 'requestFullscreen', {
      value: m === 'supported' ? () => Promise.resolve() : undefined,
      configurable: true,
      writable: true,
    });
  }, mode);
}

const tapSurface = (page: Page) => page.getByRole('button', { name: 'Show slide controls' });

test('Landscape_WhenSlideTapped_ShouldShowOverlayForThreeSeconds', async ({ mount, page }) => {
  await page.clock.install({ time: 0 });
  await page.clock.pauseAt(1000);
  await page.setViewportSize(LANDSCAPE);
  await mount(layer);
  const overlay = page.getByTestId(GUEST_TEST_IDS.landscapeOverlay);
  await expect(overlay).toBeHidden();

  await tapSurface(page).click();
  await expect(overlay).toBeVisible();
  await expect(overlay).toContainText('3 / 12');
  await expect(overlay).toContainText('Live');
  await expect(overlay).toContainText('ไทย');
  await page.clock.runFor(2900);
  await expect(overlay).toBeVisible();
  await page.clock.runFor(200);
  await expect(overlay).toBeHidden();
});

test('Landscape_WhenTappedTwice_ShouldHide', async ({ mount, page }) => {
  await page.clock.install({ time: 0 });
  await page.clock.pauseAt(1000);
  await page.setViewportSize(LANDSCAPE);
  await mount(layer);
  const overlay = page.getByTestId(GUEST_TEST_IDS.landscapeOverlay);
  await tapSurface(page).click();
  await expect(overlay).toBeVisible();
  await tapSurface(page).click({ position: { x: 400, y: 200 } });
  await expect(overlay).toBeHidden();
});

test('Landscape_WhenFullscreenSupported_ShouldShowButton', async ({ mount, page }) => {
  await page.setViewportSize(LANDSCAPE);
  await mount(layer);
  await stubFullscreen(page, 'supported');
  await tapSurface(page).click();
  await expect(page.getByRole('button', { name: 'Full screen' })).toBeVisible();
});

test('Landscape_WhenFullscreenUnsupported_ShouldHideButton', async ({ mount, page }) => {
  await page.setViewportSize(LANDSCAPE);
  await mount(layer);
  await stubFullscreen(page, 'unsupported');
  await tapSurface(page).click();
  await expect(page.getByTestId(GUEST_TEST_IDS.landscapeOverlay)).toBeVisible();
  await expect(page.getByTestId(GUEST_TEST_IDS.landscapeFullscreen)).toHaveCount(0);
});

test('Landscape_WhenFullscreenRefused_ShouldShowMessage', async ({ mount, page }) => {
  await page.setViewportSize(LANDSCAPE);
  await mount(layer);
  await stubFullscreen(page, 'supported');
  // The request is read when the button is pressed, so the refusal can go in after the mount.
  await page.evaluate(() => {
    document.documentElement.requestFullscreen = () => Promise.reject(new Error('refused'));
  });
  await tapSurface(page).click();
  await page.getByTestId(GUEST_TEST_IDS.landscapeFullscreen).click();
  await expect(page.getByTestId(GUEST_TEST_IDS.landscapeFullscreenError)).toHaveText(
    "Full screen isn't available here",
  );
});

test('Landscape_WhenRequestFullscreenMissing_ShouldHideButton', async ({ mount, page }) => {
  await page.setViewportSize(LANDSCAPE);
  await mount(layer);
  await stubFullscreen(page, 'noRequest');
  await tapSurface(page).click();
  await expect(page.getByTestId(GUEST_TEST_IDS.landscapeOverlay)).toBeVisible();
  await expect(page.getByTestId(GUEST_TEST_IDS.landscapeFullscreen)).toHaveCount(0);
});

test('Landscape_WhenOverlayReopenedAfterRefusal_ShouldNotShowMessage', async ({ mount, page }) => {
  await page.clock.install({ time: 0 });
  await page.clock.pauseAt(1000);
  await page.setViewportSize(LANDSCAPE);
  await mount(layer);
  await stubFullscreen(page, 'supported');
  await page.evaluate(() => {
    document.documentElement.requestFullscreen = () => Promise.reject(new Error('refused'));
  });
  await tapSurface(page).click();
  await page.getByTestId(GUEST_TEST_IDS.landscapeFullscreen).click();
  await expect(page.getByTestId(GUEST_TEST_IDS.landscapeFullscreenError)).toBeVisible();
  await page.clock.runFor(3100);
  await expect(page.getByTestId(GUEST_TEST_IDS.landscapeOverlay)).toBeHidden();

  await tapSurface(page).click();
  await expect(page.getByTestId(GUEST_TEST_IDS.landscapeOverlay)).toBeVisible();
  await expect(page.getByTestId(GUEST_TEST_IDS.landscapeFullscreenError)).toHaveCount(0);
});

test('Landscape_WhenFocusInsideOverlay_ShouldStayUntilFocusLeaves', async ({ mount, page }) => {
  await page.clock.install({ time: 0 });
  await page.clock.pauseAt(1000);
  await page.setViewportSize(LANDSCAPE);
  await mount(layer);
  await stubFullscreen(page, 'supported');
  const overlay = page.getByTestId(GUEST_TEST_IDS.landscapeOverlay);
  const button = page.getByTestId(GUEST_TEST_IDS.landscapeFullscreen);
  await tapSurface(page).click();
  // Tab naturally through the overlay's earlier controls (CC, Listen) until Full screen has focus.
  for (let i = 0; i < 8 && !(await button.evaluate((el) => el === document.activeElement)); i++) {
    await page.keyboard.press('Tab');
  }
  await expect(button).toBeFocused();
  await page.clock.runFor(5000);
  await expect(overlay).toBeVisible();
  await expect(button).toBeFocused();

  await button.blur();
  await page.clock.runFor(3100);
  await expect(overlay).toBeHidden();
});

test('Landscape_WhenFullscreenPressedWithPointer_ShouldHideAfterThreeSeconds', async ({
  mount,
  page,
}) => {
  await page.clock.install({ time: 0 });
  await page.clock.pauseAt(1000);
  await page.setViewportSize(LANDSCAPE);
  await mount(layer);
  await stubFullscreen(page, 'supported');
  await tapSurface(page).click();
  await page.getByTestId(GUEST_TEST_IDS.landscapeFullscreen).click();
  await page.clock.runFor(3100);
  await expect(page.getByTestId(GUEST_TEST_IDS.landscapeOverlay)).toBeHidden();
});

test('Landscape_WhenHiddenByTapWithFocusInside_ShouldFocusTapSurface', async ({ mount, page }) => {
  await page.clock.install({ time: 0 });
  await page.clock.pauseAt(1000);
  await page.setViewportSize(LANDSCAPE);
  await mount(layer);
  await stubFullscreen(page, 'supported');
  await tapSurface(page).click();
  await page.getByTestId(GUEST_TEST_IDS.landscapeFullscreen).focus();
  await tapSurface(page).click({ position: { x: 400, y: 200 } });
  await expect(page.getByTestId(GUEST_TEST_IDS.landscapeOverlay)).toBeHidden();
  await expect(tapSurface(page)).toBeFocused();
});

test('Landscape_WhenPortrait_ShouldShowNoLayer', async ({ mount, page }) => {
  await page.setViewportSize(PORTRAIT);
  await mount(layer);
  await expect(tapSurface(page)).toBeHidden();
  await expect(page.getByText('ไทย')).toBeHidden();
});

const listeningLayer = (status: 'off' | 'listening') => (
  <FakeListenProvider overrides={{ shown: true, status, language: 'th' }}>
    <LandscapeLayer index={3} count={12} connected progress={0.25} languageChip={null} />
  </FakeListenProvider>
);

test('Landscape_WhenListening_ShouldShowRailWithoutOverlayAndStopInOverlay', async ({
  mount,
  page,
}) => {
  await page.setViewportSize(LANDSCAPE);
  await mount(listeningLayer('listening'));
  await expect(page.getByTestId(LISTEN_TEST_IDS.rail)).toBeVisible();
  await expect(page.getByTestId(GUEST_TEST_IDS.landscapeOverlay)).toBeHidden();
  await tapSurface(page).click();
  await expect(page.getByTestId(LISTEN_TEST_IDS.overlayStop)).toBeVisible();
});

test('Landscape_WhenNotListening_ShouldShowListenAndNoRail', async ({ mount, page }) => {
  await page.setViewportSize(LANDSCAPE);
  await mount(listeningLayer('off'));
  await expect(page.getByTestId(LISTEN_TEST_IDS.rail)).toHaveCount(0);
  await tapSurface(page).click();
  await expect(page.getByTestId(LISTEN_TEST_IDS.overlayListen)).toBeVisible();
});

test('Landscape_WhenPortrait_ShouldShowNoRail', async ({ mount, page }) => {
  await page.setViewportSize(PORTRAIT);
  await mount(listeningLayer('listening'));
  await expect(page.getByTestId(LISTEN_TEST_IDS.rail)).toBeHidden();
});

test('Landscape_WhenOverlayShown_ShouldMatchScreenshot', async ({ mount, page }) => {
  await page.setViewportSize(LANDSCAPE);
  // A guest reading a language that isn't the speaker's, so the overlay offers Listen.
  await mount(
    <FakeListenProvider overrides={{ shown: true, status: 'off', language: 'th' }}>
      <LandscapeLayer
        index={3}
        count={12}
        connected
        progress={0.25}
        languageChip={<span>ไทย</span>}
      />
    </FakeListenProvider>,
  );
  await stubFullscreen(page, 'supported');
  await tapSurface(page).click();
  await expect(page.getByTestId(GUEST_TEST_IDS.landscapeOverlay)).toBeVisible();
  await expect(page.getByTestId(LISTEN_TEST_IDS.overlayListen)).toBeVisible();
  await expect(page).toHaveScreenshot('landscape-overlay.png', { maxDiffPixels: 100 });
});

test('PortraitHint_WhenClosed_ShouldNotReturn', async ({ mount, page }) => {
  await page.setViewportSize(PORTRAIT);
  await mount(
    <>
      <PortraitHint />
      <button type="button">Next control</button>
    </>,
  );
  await expect(page.getByTestId(GUEST_TEST_IDS.portraitHint)).toHaveText(
    /Turn sideways to read the slide full screen/,
  );
  await page.getByRole('button', { name: 'Close hint' }).click();
  await expect(page.getByTestId(GUEST_TEST_IDS.portraitHint)).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Next control' })).toBeFocused();

  await page.reload();
  await mount(<PortraitHint />);
  await expect(page.getByTestId(GUEST_TEST_IDS.portraitHint)).toHaveCount(0);
});

test('PortraitHint_WhenPhoneTurned_ShouldNotReturn', async ({ mount, page }) => {
  await page.setViewportSize(PORTRAIT);
  await mount(<PortraitHint />);
  await expect(page.getByTestId(GUEST_TEST_IDS.portraitHint)).toBeVisible();

  await page.setViewportSize(LANDSCAPE);
  await expect(page.getByTestId(GUEST_TEST_IDS.portraitHint)).toBeHidden();
  // The media query reports its change on the next frame.
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => done(true))));
  await page.setViewportSize(PORTRAIT);
  await expect(page.getByTestId(GUEST_TEST_IDS.portraitHint)).toHaveCount(0);

  await page.reload();
  await mount(<PortraitHint />);
  await expect(page.getByTestId(GUEST_TEST_IDS.portraitHint)).toHaveCount(0);
});

test('PortraitHint_WhenNothingFollows_ShouldFocusParentOnClose', async ({ mount, page }) => {
  await page.setViewportSize(PORTRAIT);
  await mount(<PortraitHint />);
  await page.getByRole('button', { name: 'Close hint' }).click();
  await expect(page.getByTestId(GUEST_TEST_IDS.portraitHint)).toHaveCount(0);
  await expect(page.locator('#root')).toBeFocused();
});

test('PortraitHint_WhenInertContentFollows_ShouldFocusNextRealControl', async ({ mount, page }) => {
  await page.setViewportSize(PORTRAIT);
  await mount(
    <>
      <PortraitHint />
      <div inert>
        <a href="#mirror">Mirror link</a>
      </div>
      <button type="button">Real control</button>
    </>,
  );
  await page.getByRole('button', { name: 'Close hint' }).click();
  await expect(page.getByRole('button', { name: 'Real control' })).toBeFocused();
});

test('PortraitHint_WhenTabletPortrait_ShouldBeHidden', async ({ mount, page }) => {
  await page.setViewportSize({ width: 768, height: 1024 });
  await mount(<PortraitHint />);
  await expect(page.getByTestId(GUEST_TEST_IDS.portraitHint)).toBeHidden();
});

test('PortraitHint_WhenStorageThrows_ShouldStillRender', async ({ mount, page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', {
      get() {
        throw new Error('storage blocked');
      },
      configurable: true,
    });
  });
  await page.setViewportSize(PORTRAIT);
  await mount(<PortraitHint />);
  await expect(page.getByTestId(GUEST_TEST_IDS.portraitHint)).toBeVisible();
  await page.getByRole('button', { name: 'Close hint' }).click();
  await expect(page.getByTestId(GUEST_TEST_IDS.portraitHint)).toHaveCount(0);
});

test('PortraitHint_WhenShown_ShouldMatchScreenshot', async ({ mount, page }) => {
  await page.setViewportSize(PORTRAIT);
  await mount(<PortraitHint />);
  await expect(page.getByTestId(GUEST_TEST_IDS.portraitHint)).toBeVisible();
  await expect(page).toHaveScreenshot('portrait-hint.png', { maxDiffPixels: 100 });
});

test('Landscape_WhenOverlayShows_ShouldMoveTheNoticeOutOfTheWay', async ({ mount, page }) => {
  await page.clock.install({ time: 0 });
  await page.clock.pauseAt(1000);
  await page.setViewportSize(LANDSCAPE);
  await mount(
    <FakeListenProvider>
      <LandscapeLayer
        index={3}
        count={12}
        connected
        progress={0.25}
        languageChip={null}
        notice={<p>Poll open</p>}
      />
    </FakeListenProvider>,
  );
  const notice = page.getByText('Poll open');
  await expect(notice).toBeVisible();
  await tapSurface(page).click();
  await expect(notice).toHaveCount(0);
  await page.clock.runFor(3100);
  await expect(notice).toBeVisible();
});

test.describe('on a touch screen', () => {
  test.use(PHONE);

  test('PortraitHint_OnATouchScreen_ShouldGiveCloseAFingersRoom', async ({ mount, page }) => {
    await page.evaluate(() => window.localStorage.clear());
    await mount(<PortraitHint />);

    await expectTouchSize(page.getByTestId(GUEST_TEST_IDS.portraitHintClose));
  });
});
