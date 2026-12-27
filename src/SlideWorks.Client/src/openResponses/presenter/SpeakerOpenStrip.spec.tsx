import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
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

test('SpeakerOpenStrip_WhenTheWatchFails_ShouldStayFoldedAndSayWhy', async ({ mount, page }) => {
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

  await expect(page.getByTestId(IDS.error)).toHaveText(WATCH_FAILED);
  await expect(page.getByTestId(IDS.fold)).toHaveAttribute('aria-expanded', 'false');
});

test('SpeakerOpenStrip_WhenARereadFails_ShouldStayFoldedAndSayWhy', async ({ mount, page }) => {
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
  await expect(page.getByTestId(IDS.fold)).toBeVisible();

  failing = true;
  hub.drop();

  await expect(page.getByTestId(IDS.error)).toBeVisible();
  await expect(page.getByTestId(IDS.fold)).toHaveAttribute('aria-expanded', 'false');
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
