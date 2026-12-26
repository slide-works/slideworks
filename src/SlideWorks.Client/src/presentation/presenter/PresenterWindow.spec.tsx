import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { AppRoutes } from '../../AppRoutes';
import { guestView } from '../../test-support/fixtures/guestStates';
import { pollControlView } from '../../test-support/fixtures/pollStates';
import { presentationState, presenterView } from '../../test-support/fixtures/presenting';
import { me } from '../../test-support/fixtures/screens';
import { stubApi } from '../../test-support/stubApi';
import { stubDeckHub } from '../../test-support/stubDeckHub';
import { stubPollControlApi } from '../../test-support/stubPollControlApi';
import type { PresentationConnection } from '../types';

const base = presenterView();
const deckId = base.id;
const window1: PresentationConnection = { clientId: 'k-1', role: 'presenter', label: 'Laptop' };
const phone: PresentationConnection = { clientId: 'k-3', role: 'phone', label: 'Phone' };

test.beforeEach(async ({ page }) => {
  await page.route(`**${base.look.logo!.url}`, (r) =>
    r.fulfill({ path: 'src/test-support/fixtures/sample-image.png', contentType: 'image/png' }),
  );
});

// The presenter window on slide 8, with a phone connected. An open poll sits on slide 9.
async function open(page: Page, view = base) {
  const state = presentationState({
    slide: 8,
    step: 0,
    timer: { state: 'paused', elapsedMs: 760000 },
    connected: [window1, phone],
  });
  const hub = await stubDeckHub(page, {
    presentation: { state },
    audience: { state: guestView('live').state },
  });
  await stubApi(page, {
    '/api/me': { json: me },
    [`/api/decks/${deckId}/presenter`]: { json: view },
  });
  await stubPollControlApi(page, deckId, { polls: [pollControlView('open', { slide: 9 })] });
  return { hub, state };
}

const box = async (page: Page, testId: string) => (await page.getByTestId(testId).boundingBox())!;
const route = { hooksConfig: { route: `/decks/${deckId}/present` } };

test('PresenterWindow_WhenPaused_ShouldSaySoAndGiveEveryToolAnIcon', async ({ mount, page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await open(page);
  await mount(<AppRoutes />, route);

  await expect(page.getByTestId('presenter-timer-paused')).toHaveText('Paused');
  await expect(page.getByTestId('presenter-timer-pause')).toHaveAccessibleName('Resume timer');
  for (const tool of ['overview', 'notes', 'skip', 'black', 'questions', 'phone']) {
    await expect(page.getByTestId(`presenter-tool-${tool}`).locator('svg')).toHaveCount(1);
  }
  await expect(page.getByTestId('presenter-tool-phone')).toHaveAttribute('data-connected', 'true');
  await expect(page.getByTestId('presenter-next-label')).toHaveCSS('text-transform', 'none');
});

test('PresenterWindow_WhenAPollOrTheQuestionsAreOpen_ShouldPutNotesUnderTheSlide', async ({
  mount,
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const long = 'Say the next point slowly.\n\n'.repeat(60);
  const { hub, state } = await open(page, {
    ...base,
    slides: base.slides.map((slide) => ({ ...slide, notes: long })),
  });
  await mount(<AppRoutes />, route);
  const notes = () => box(page, 'presenter-notes');

  // No panel: the notes stay under Next, and fill the room left there.
  await expect(page.getByTestId('presenter-notes')).toBeVisible();
  expect((await notes()).x).toBeGreaterThan((await box(page, 'presenter-now')).width);
  expect((await box(page, 'presenter-notes-body')).height).toBeGreaterThan(200);

  // Moving the notes keeps their place, so they stay scrolled where the presenter was reading.
  const body = page.getByTestId('presenter-notes-body');
  const scrolled = () => body.evaluate((el) => el.scrollTop);
  await body.evaluate((el) => el.scrollTo(0, 150));
  expect(await scrolled()).toBe(150);

  await page.keyboard.press('q');
  await expect.poll(async () => (await notes()).x).toBeLessThan(40);
  expect(await scrolled()).toBe(150);
  await page.keyboard.press('q');
  await expect.poll(async () => (await notes()).x).toBeGreaterThan(400);
  expect(await scrolled()).toBe(150);

  hub.pushState({ ...state, seq: undefined, slide: 9 });
  await expect(page.getByTestId('poll-panel-state')).toHaveText('Open');
  await expect.poll(async () => (await notes()).x).toBeLessThan(40);
  const now = await box(page, 'presenter-now');
  expect((await notes()).y).toBeGreaterThan(now.y + now.height - 1);
  expect((await notes()).y).toBeLessThan(800);
});

test('PresenterWindow_WhenTheTitleIsLong_ShouldCutItShortOnOneRow', async ({ mount, page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const title = 'A very long deck title that keeps going '.repeat(3).trim();
  await open(page, { ...base, title });
  await mount(<AppRoutes />, route);

  await expect(page.getByTestId('presenter-title')).toHaveAttribute('title', title);
  const heading = await box(page, 'presenter-title');
  const timer = await box(page, 'presenter-timer');
  expect(timer.y).toBeLessThan(heading.y + heading.height);
  expect((await box(page, 'presenter-top-bar')).height).toBeLessThan(70);
});

test('PresenterWindow_WhenThePartNameIsLong_ShouldCutItShortAndKeepTheTitle', async ({
  mount,
  page,
}) => {
  await page.setViewportSize({ width: 1200, height: 800 });
  const part = 'What it costs to wait for every answer.'.padEnd(40, '!');
  const title = 'A very long deck title that keeps going '.repeat(3).trim();
  await open(page, { ...base, title, parts: base.parts.map((p) => ({ ...p, name: part })) });
  await mount(<AppRoutes />, route);

  await expect(page.getByTestId('presenter-part')).toHaveAttribute('title', part);
  expect((await box(page, 'presenter-title')).width).toBeGreaterThan(60);
  const chip = await box(page, 'presenter-part');
  expect(chip.x + chip.width).toBeLessThan((await box(page, 'presenter-timer')).x);
});

test('screenshot: presenter window with the talk length open', async ({ mount, page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  // The top bar's clock: a fixed time of day.
  await page.clock.setFixedTime('2026-03-12T14:32:00');
  await open(page);
  await mount(<AppRoutes />, route);
  await expect(page.getByTestId('presenter-clock')).toHaveText('14:32');

  await page.getByTestId('talk-length').click();
  await expect(page.getByTestId('talk-length-minutes')).toBeFocused();
  await page.evaluate(() => document.fonts.ready);
  await expect(page).toHaveScreenshot('presenter-talk-length.png', { caret: 'hide' });
});
