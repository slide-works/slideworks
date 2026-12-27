import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { AppRoutes } from '../../AppRoutes';
import { presentationState, presenterView } from '../../test-support/fixtures/presenting';
import { me } from '../../test-support/fixtures/screens';
import { notesInView, previewCovered } from '../../test-support/remoteInView';
import { stubApi } from '../../test-support/stubApi';
import { stubQaControlApi } from '../../test-support/stubQaControlApi';
import { QA_STRIP_TEST_IDS } from '../../qa/testIds';
import { guestView } from '../../test-support/fixtures/guestStates';
import { StripRow } from '../../remote/speaker/StripFold';
import { expectNoSidewaysScroll, fontsLoaded } from '../../test-support/phone';
import { stubDeckHub } from '../../test-support/stubDeckHub';
import type { OpenResponseControlView } from '../types';
import { OpenResponseControlLive } from './OpenResponseControlLive';
import { SpeakerOpenStrip } from './SpeakerOpenStrip';
import { OPEN_PRESENTER_IDS as IDS } from './testIds';

// The open-response strip on the phone remote: one line until it is tapped, and long answers stay inside the phone.

test.use({ hasTouch: true });

const DECK = 'deck-strip';
const WORD = 'abcdefghij'.repeat(20);
const SENTENCE =
  'Thinking about the last three months of work, I would first fix the way we hand over between teams, because it is where most of the waiting and most of the rework comes from, week after week.';

const view = (entries: string[], guests = 12): OpenResponseControlView => ({
  kind: 'open-text',
  phase: 'open',
  round: 'round_1',
  number: 1,
  revision: 4,
  results: 'live',
  opens: 'arrival',
  revealed: true,
  guests,
  entries: entries.map((text, i) => ({ number: i + 1, text, hidden: false })),
});

async function mountStrip(
  page: Page,
  mount: Parameters<Parameters<typeof test>[2]>[0]['mount'],
  control: OpenResponseControlView,
) {
  await stubDeckHub(page, { audience: { state: guestView('live').state } });
  await page.route('**/api/decks/*/slides/*/response', (route) => route.fulfill({ json: control }));
  await mount(
    <div className="bg-slate-950 text-slate-100">
      <OpenResponseControlLive deckId={DECK} slide={3}>
        <SpeakerOpenStrip deckId={DECK} />
      </OpenResponseControlLive>
    </div>,
  );
  await fontsLoaded(page);
}

test('SpeakerOpenStrip_WhenFolded_ShouldSayHowManyGuestsAnswered', async ({ mount, page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await mountStrip(page, mount, view([SENTENCE]));
  const fold = page.getByTestId(IDS.fold);

  await expect(fold).toHaveText('Answers open · 12 guests');
  await expect(fold).toHaveAccessibleName('Answers open · 12 guests');
  await expect(fold).toHaveAttribute('aria-expanded', 'false');
  expect((await fold.boundingBox())!.height).toBe(44);
  await expect(page.getByTestId(IDS.close)).toHaveCount(0);
  await expect(page.getByTestId(IDS.hide(1))).toHaveCount(0);
});

for (const width of [320, 360]) {
  test(`SpeakerOpenStrip_WhenAnAnswerIsLong_ShouldWrapInsideThePhone at ${width} px`, async ({
    mount,
    page,
  }) => {
    await page.setViewportSize({ width, height: 640 });
    await mountStrip(page, mount, view([WORD, SENTENCE]));
    await page.getByTestId(IDS.fold).click();

    for (const number of [1, 2])
      await expect(page.getByTestId(IDS.hide(number))).toBeInViewport({ ratio: 1 });
    await expectNoSidewaysScroll(page);
    // Wrapped, not cut off with "…".
    for (const text of [WORD, SENTENCE]) {
      const answer = page.getByText(text, { exact: true });
      expect(await answer.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
    }
  });
}

test('SpeakerOpenStrip_WhenFoldedWithTheFocusInside_ShouldMoveItToTheFoldButton', async ({
  mount,
  page,
}) => {
  await mountStrip(page, mount, view([SENTENCE]));
  const fold = page.getByTestId(IDS.fold);
  await fold.click();
  await page.getByTestId(IDS.hide(1)).focus();

  // A tap that leaves the focus where it was.
  await fold.evaluate((el: HTMLElement) => el.click());

  await expect(page.getByTestId(IDS.hide(1))).toHaveCount(0);
  await expect(fold).toBeFocused();
});

const WATCH_FAILED = "Live updates aren't arriving. The entries shown may be behind.";

test('SpeakerOpenStrip_WhenTheWatchFails_ShouldStayFoldedAndSayItIsNotUpdating', async ({
  mount,
  page,
}) => {
  const hub = await stubDeckHub(page, { audience: { state: guestView('live').state } });
  hub.fail('WatchAudience', 'no', { sticky: true });
  await page.route('**/api/decks/*/slides/*/response', (route) =>
    route.fulfill({ json: view([SENTENCE]) }),
  );
  await mount(
    <OpenResponseControlLive deckId={DECK} slide={3}>
      <SpeakerOpenStrip deckId={DECK} />
    </OpenResponseControlLive>,
  );
  const fold = page.getByTestId(IDS.fold);
  const line = 'Answers open · 12 guests · not updating';

  await expect(fold).toHaveText(line);
  await expect(fold).toHaveAccessibleName(line);
  await expect(fold).toHaveAttribute('aria-expanded', 'false');
  await expect(page.getByTestId(IDS.error)).toHaveCount(0);
  await fold.click();
  await expect(page.getByTestId(IDS.error)).toHaveText(WATCH_FAILED);
});

test('SpeakerOpenStrip_WhenARereadFails_ShouldStayFoldedAndSayItIsNotUpdating', async ({
  mount,
  page,
}) => {
  const hub = await stubDeckHub(page, { audience: { state: guestView('live').state } });
  let failing = false;
  await page.route('**/api/decks/*/slides/*/response', (route) =>
    failing ? route.fulfill({ status: 500 }) : route.fulfill({ json: view([SENTENCE]) }),
  );
  await mount(
    <OpenResponseControlLive deckId={DECK} slide={3}>
      <SpeakerOpenStrip deckId={DECK} />
    </OpenResponseControlLive>,
  );
  const fold = page.getByTestId(IDS.fold);
  await expect(fold).toHaveText('Answers open · 12 guests');

  failing = true;
  hub.drop();

  await expect(fold).toHaveText('Answers open · 12 guests · not updating');
  await expect(fold).toHaveAttribute('aria-expanded', 'false');
  await expect(page.getByTestId(IDS.error)).toHaveCount(0);
});

test('SpeakerOpenStrip_WhenNotUpdatingWithATimeLimit_ShouldStayOneLineWithoutTheCount', async ({
  mount,
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 640 });
  const hub = await stubDeckHub(page, { audience: { state: guestView('live').state } });
  hub.fail('WatchAudience', 'no', { sticky: true });
  const clock = { closesAt: 90_000, limitMs: 90_000, now: 0 };
  await page.route('**/api/decks/*/slides/*/response', (route) =>
    route.fulfill({ json: { ...view([SENTENCE], 123), clock } }),
  );
  await mount(
    <OpenResponseControlLive deckId={DECK} slide={3}>
      <StripRow disabled={false}>
        <SpeakerOpenStrip deckId={DECK} />
        <div data-testid="other-strip" className="strip-fold min-w-0 grow basis-[8.5rem]" />
      </StripRow>
    </OpenResponseControlLive>,
  );
  const fold = page.getByTestId(IDS.fold);
  const line = /^Answers open · \d+ s left · not updating$/;

  await expect(fold).toHaveText(line);
  await expect(fold).toHaveAccessibleName(line);
  await fontsLoaded(page);
  expect((await fold.boundingBox())!.height).toBe(44);
  const box = (await page.getByTestId(IDS.strip).boundingBox())!;
  expect((await page.getByTestId('other-strip').boundingBox())!.y).toBe(box.y);
});

// The speaker taps, then folds the strip before the server has answered.
test('SpeakerOpenStrip_WhenARereadFailsAfterFoldingOverATap_ShouldStayFolded', async ({
  mount,
  page,
}) => {
  const hub = await stubDeckHub(page, { audience: { state: guestView('live').state } });
  let failing = false;
  await page.route('**/api/decks/*/slides/*/response', (route) =>
    failing ? route.fulfill({ status: 500 }) : route.fulfill({ json: view([SENTENCE]) }),
  );
  let accept = () => undefined as void;
  const accepted = new Promise<void>((resolve) => (accept = resolve));
  await page.route('**/api/decks/*/slides/*/response/close', async (route) => {
    await accepted;
    await route.fulfill({ json: { ...view([SENTENCE]), phase: 'closed', revision: 5 } });
  });
  await mount(
    <OpenResponseControlLive deckId={DECK} slide={3}>
      <SpeakerOpenStrip deckId={DECK} />
    </OpenResponseControlLive>,
  );
  const fold = page.getByTestId(IDS.fold);
  await fold.click();
  await page.getByTestId(IDS.close).click();
  await fold.click();

  failing = true;
  hub.drop();

  await expect(fold).toContainText('not updating');
  await expect(fold).toHaveAttribute('aria-expanded', 'false');
  accept();
  await expect(fold).toContainText('Answers closed');
  await expect(fold).toHaveAttribute('aria-expanded', 'false');
});

test('SpeakerOpenStrip_WhenATapIsRefusedWhileNotUpdating_ShouldOpenAndSayWhy', async ({
  mount,
  page,
}) => {
  const hub = await stubDeckHub(page, { audience: { state: guestView('live').state } });
  hub.fail('WatchAudience', 'no', { sticky: true });
  await page.route('**/api/decks/*/slides/*/response', (route) =>
    route.fulfill({ json: view([SENTENCE]) }),
  );
  let refuse = () => undefined as void;
  const refused = new Promise<void>((resolve) => (refuse = resolve));
  await page.route('**/api/decks/*/slides/*/response/close', async (route) => {
    await refused;
    await route.fulfill({ status: 409, json: {} });
  });
  await mount(
    <OpenResponseControlLive deckId={DECK} slide={3}>
      <SpeakerOpenStrip deckId={DECK} />
    </OpenResponseControlLive>,
  );
  const fold = page.getByTestId(IDS.fold);
  await expect(fold).toContainText('not updating');
  await fold.click();
  await page.getByTestId(IDS.close).click();
  await fold.click();
  await expect(fold).toHaveAttribute('aria-expanded', 'false');

  refuse();

  await expect(fold).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByTestId(IDS.error)).toBeVisible();
  await expect(page.getByTestId(IDS.error)).not.toHaveText(WATCH_FAILED);
});

test('SpeakerOpenStrip_WhenACallIsRefused_ShouldOpenAndSayWhy', async ({ mount, page }) => {
  let refuse = () => undefined as void;
  const refused = new Promise<void>((resolve) => (refuse = resolve));
  await page.route('**/api/decks/*/slides/*/response/close', async (route) => {
    await refused;
    await route.fulfill({ status: 409, json: {} });
  });
  await mountStrip(page, mount, view([SENTENCE]));
  const fold = page.getByTestId(IDS.fold);
  await fold.click();
  await page.getByTestId(IDS.close).click();
  await fold.click();
  await expect(fold).toHaveAttribute('aria-expanded', 'false');

  refuse();

  await expect(fold).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByTestId(IDS.error)).toBeVisible();
});

test('SpeakerOpenStrip_WhenAnotherPhoneHasControl_ShouldLookOff', async ({ mount, page }) => {
  await stubDeckHub(page, { audience: { state: guestView('live').state } });
  await page.route('**/api/decks/*/slides/*/response', (route) =>
    route.fulfill({ json: view([SENTENCE]) }),
  );
  const row = (disabled: boolean) => (
    <OpenResponseControlLive deckId={DECK} slide={3}>
      <StripRow disabled={disabled}>
        <SpeakerOpenStrip deckId={DECK} />
      </StripRow>
    </OpenResponseControlLive>
  );
  const component = await mount(row(false));
  const fold = page.getByTestId(IDS.fold);
  await fold.click();
  const controls = [page.getByTestId(IDS.hide(1)), page.getByTestId(IDS.close)];
  const look = (locator: typeof fold) =>
    locator.evaluate((el) => {
      const style = getComputedStyle(el);
      return [style.borderTopStyle, style.backgroundColor, style.opacity];
    });
  for (const control of controls) expect((await look(control))[0]).toBe('solid');
  expect(await fold.evaluate((el) => getComputedStyle(el).outlineStyle)).not.toBe('dashed');

  await component.update(row(true));

  for (const control of controls) {
    await expect(control).toBeDisabled();
    expect(await look(control)).toEqual(['dashed', 'rgba(0, 0, 0, 0)', '1']);
  }
  await expect(fold).toBeDisabled();
  expect(await fold.evaluate((el) => getComputedStyle(el).outlineStyle)).toBe('dashed');
});

// On the remote itself, beside the questions strip.

const remote = presenterView();

async function openRemote(
  page: Page,
  mount: (component: React.JSX.Element, options: { hooksConfig: { route: string } }) => unknown,
) {
  const hub = await stubDeckHub(page, {
    presentation: {
      state: presentationState({ slide: 9, step: 0, timer: { state: 'paused', elapsedMs: 0 } }),
    },
    audience: { state: guestView('live').state },
  });
  await stubApi(page, {
    '/api/me': { json: me },
    [`/api/decks/${remote.id}/presenter`]: { json: remote },
  });
  await stubQaControlApi(page, remote.id);
  const clock = { closesAt: 90_000, limitMs: 90_000, now: 0 };
  const control = { ...view([SENTENCE]), clock };
  await page.route('**/api/decks/*/slides/*/response', (route) => route.fulfill({ json: control }));
  await mount(<AppRoutes />, { hooksConfig: { route: `/remote/${remote.id}` } });
  await expect(page.getByTestId(IDS.fold)).toHaveText(/^Answers open · 12 guests · \d+ s left$/);
  await expect(page.getByTestId(QA_STRIP_TEST_IDS.fold)).toContainText('1 to review');
  await fontsLoaded(page);
  return hub;
}

// The line says so, and nothing else changes: the notes keep their height and the preview is clear.
async function expectOnlyTheLineChanged(page: Page, before: { height: number }) {
  const fold = page.getByTestId(IDS.fold);
  await expect(fold).toHaveText(/^Answers open · \d+ s left · not updating$/);
  await expect(page.getByTestId('speaker-status')).toHaveAttribute('data-status', 'live');
  await expect(fold).toHaveAttribute('aria-expanded', 'false');
  await expect(page.getByTestId(IDS.error)).toHaveCount(0);
  expect((await fold.boundingBox())!.height).toBe(44);
  expect((await notesInView(page)).height).toBe(before.height);
  expect(await previewCovered(page)).toBe(0);
}

for (const [width, height] of [
  [320, 568],
  [740, 360],
]) {
  test(`SpeakerOpenStrip_WhenTheWatchFailsOnTheRemoteAt${width}x${height}_ShouldLeaveTheNotesAndPreview`, async ({
    mount,
    page,
  }) => {
    await page.setViewportSize({ width, height });
    const hub = await openRemote(page, mount);
    const before = await notesInView(page);

    hub.fail('WatchAudience', 'no', { sticky: true });
    hub.drop();

    await expect(page.getByTestId(QA_STRIP_TEST_IDS.fold)).toContainText('not updating');
    await expectOnlyTheLineChanged(page, before);
  });

  test(`SpeakerOpenStrip_WhenTheReadFailsOnTheRemoteAt${width}x${height}_ShouldLeaveTheNotesAndPreview`, async ({
    mount,
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await openRemote(page, mount);
    const before = await notesInView(page);

    await page.route('**/api/decks/*/slides/*/response', (route) => route.fulfill({ status: 500 }));
    // A clock is running, so showing the page again reads once more.
    await page.evaluate(() => void document.dispatchEvent(new Event('visibilitychange')));

    await expectOnlyTheLineChanged(page, before);
  });
}

for (const [width, height] of [
  [740, 360],
  [844, 390],
]) {
  test(`SpeakerOpenStrip_WhenATapIsRefusedAt${width}x${height}_ShouldShowWhyOnScreen`, async ({
    mount,
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await openRemote(page, mount);
    await page.route('**/api/decks/*/slides/*/response/close', (route) =>
      route.fulfill({ status: 409, json: {} }),
    );
    await page.getByTestId(IDS.fold).click();

    await page.getByTestId(IDS.close).click();

    const error = page.getByTestId(IDS.error);
    await expect(error).toBeInViewport({ ratio: 1 });
    const strip = (await page.getByTestId(IDS.strip).boundingBox())!;
    const box = (await error.boundingBox())!;
    expect(box.y).toBeGreaterThanOrEqual(strip.y);
    expect(box.y + box.height).toBeLessThanOrEqual(strip.y + strip.height);
    expect(await previewCovered(page)).toBe(0);
  });
}
