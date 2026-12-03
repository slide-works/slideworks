import { test, expect } from '@playwright/experimental-ct-react';
import { FakeListenProvider } from '../../test-support/listen/fakeListen';
import { OverlayListenHarness } from '../../test-support/listen/OverlayListenHarness';
import { OverlayListenButton } from './OverlayListenButton';
import { LISTEN_TEST_IDS as IDS } from './testIds';

const LANDSCAPE = { width: 844, height: 390 };

test.beforeEach(async ({ page }) => {
  await page.setViewportSize(LANDSCAPE);
});

test('OverlayListenButton_WhenGuestReadsSpeakersLanguage_ShouldRenderNothing', async ({
  mount,
  page,
}) => {
  await mount(
    <FakeListenProvider>
      <OverlayListenButton />
    </FakeListenProvider>,
  );
  await expect(page.getByTestId(IDS.overlayListen)).toHaveCount(0);
  await expect(page.getByTestId(IDS.overlayStop)).toHaveCount(0);
});

test('OverlayListenButton_WhenListening_ShouldShowStop', async ({ mount, page }) => {
  await mount(<OverlayListenHarness status="listening" />);
  const stop = page.getByTestId(IDS.overlayStop);
  await expect(stop).toHaveText('■ Stop');
  await expect(page.getByTestId(IDS.overlayListen)).toHaveCount(0);
  await stop.click();
  await expect(page.getByTestId(IDS.overlayListen)).toHaveText('Listen');
  expect(await page.evaluate(() => window.__overlayCalls)).toEqual(['stop']);
});

test('OverlayListenButton_WhenTapped_ShouldOpenSheetAsSidePanel', async ({ mount, page }) => {
  await mount(<OverlayListenHarness />);
  await expect(page.getByTestId(IDS.sheet)).toHaveCount(0);
  await page.getByTestId(IDS.overlayListen).click();
  const sheet = page.getByTestId(IDS.sheet);
  await expect(sheet).toBeVisible();
  const box = (await sheet.boundingBox())!;
  expect(box.x + box.width).toBeCloseTo(LANDSCAPE.width, 0);
  expect(box.height).toBeCloseTo(LANDSCAPE.height, 0);
  expect(box.width).toBeLessThan(LANDSCAPE.width / 2);
  expect(await page.evaluate(() => window.__overlayCalls)).toEqual(['open']);
});

test('OverlayListenButton_WhenResumable_ShouldResumeWithoutOpeningSheet', async ({
  mount,
  page,
}) => {
  await mount(<OverlayListenHarness status="resumable" />);
  await page.getByTestId(IDS.overlayListen).click();
  await expect(page.getByTestId(IDS.overlayStop)).toBeVisible();
  await expect(page.getByTestId(IDS.sheet)).toHaveCount(0);
  expect(await page.evaluate(() => window.__overlayCalls)).toEqual(['resume']);
});
