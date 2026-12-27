import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { AppRoutes } from '../../AppRoutes';
import { presentationState, presenterView } from '../../test-support/fixtures/presenting';
import { me } from '../../test-support/fixtures/screens';
import { StripFoldHarness } from '../../test-support/StripFoldHarness';
import { stubApi } from '../../test-support/stubApi';
import { stubDeckHub } from '../../test-support/stubDeckHub';

const box = async (page: Page, testId: string) => (await page.getByTestId(testId).boundingBox())!;

test('StripFold_WhenTwoStripsAreFolded_ShouldShareOneRowAt320Px', async ({ mount, page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await mount(<StripFoldHarness />);
  await expect(page.getByTestId('poll-strip-fold')).toHaveAttribute('aria-expanded', 'false');
  await expect(page.getByTestId('poll-strip-body')).toHaveCount(0);

  const poll = await box(page, 'poll-strip');
  const qa = await box(page, 'qa-strip');
  expect(qa.y).toBe(poll.y);
  expect(qa.x).toBeGreaterThanOrEqual(poll.x + poll.width);
  expect(qa.x + qa.width).toBeLessThanOrEqual(320);
  expect((await box(page, 'poll-strip-fold')).height).toBe(44);
  expect((await box(page, 'qa-strip-fold')).height).toBe(44);
});

test('StripFold_WhenOpened_ShouldTakeTheWholeWidthUnderItsLine', async ({ mount, page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await mount(<StripFoldHarness />);

  await page.getByTestId('qa-strip-fold').click();

  await expect(page.getByTestId('qa-strip-fold')).toHaveAttribute('aria-expanded', 'true');
  const poll = await box(page, 'poll-strip');
  const qa = await box(page, 'qa-strip');
  expect(qa.width).toBe(320 - 32);
  expect(qa.y).toBeGreaterThanOrEqual(poll.y + poll.height);
  const line = await box(page, 'qa-strip-fold');
  expect((await box(page, 'qa-strip-body')).y).toBeGreaterThanOrEqual(line.y + line.height);

  await page.getByTestId('qa-strip-fold').click();
  await expect(page.getByTestId('qa-strip-body')).toHaveCount(0);
});

test('StripFold_WhenAnErrorShows_ShouldOpenByItself', async ({ mount, page }) => {
  await mount(<StripFoldHarness />);

  await page.getByTestId('harness-fail').click();

  await expect(page.getByTestId('poll-strip-body')).toBeVisible();
  await expect(page.getByTestId('qa-strip-body')).toHaveCount(0);
  // The error going away leaves the strip as it is.
  await page.getByTestId('harness-clear').click();
  await expect(page.getByTestId('poll-strip-body')).toBeVisible();
});

test('StripFold_WhenTheSpeakerFoldsAnError_ShouldStayFolded', async ({ mount, page }) => {
  await mount(<StripFoldHarness />);
  await page.getByTestId('harness-fail').click();

  await page.getByTestId('poll-strip-fold').click();

  await expect(page.getByTestId('poll-strip-fold')).toHaveAttribute('aria-expanded', 'false');
  await expect(page.getByTestId('poll-strip-body')).toHaveCount(0);
});

test('StripFold_At200PercentText_ShouldWrapWithoutSidewaysScroll', async ({ mount, page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await mount(<StripFoldHarness />);

  await page.evaluate(() => {
    document.documentElement.style.fontSize = '200%';
  });

  const poll = await box(page, 'poll-strip');
  const qa = await box(page, 'qa-strip');
  expect(qa.y).toBeGreaterThanOrEqual(poll.y + poll.height);
  for (const strip of [poll, qa]) expect(strip.x + strip.width).toBeLessThanOrEqual(320);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});

test('StripFold_WhenTheSlidesSheetOpens_ShouldKeepTheStripsMounted', async ({ mount, page }) => {
  const view = presenterView();
  await stubApi(page, {
    '/api/me': { json: me },
    [`/api/decks/${view.id}/presenter`]: { json: view },
  });
  await stubDeckHub(page, {
    presentation: { state: presentationState({ timer: { state: 'paused', elapsedMs: 0 } }) },
  });
  await mount(<AppRoutes />, { hooksConfig: { route: `/remote/${view.id}` } });
  await expect(page.getByTestId('speaker-status')).toHaveAttribute('data-status', 'live');

  await page.getByTestId('speaker-slides').click();

  // What a strip remembers lasts only while it stays in the page.
  await expect(page.getByTestId('slides-sheet')).toBeVisible();
  await expect(page.getByTestId('speaker-middle')).toBeAttached();
  await expect(page.getByTestId('speaker-middle')).toBeHidden();
});
