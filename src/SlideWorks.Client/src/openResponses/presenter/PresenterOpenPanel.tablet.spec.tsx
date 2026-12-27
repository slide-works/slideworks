import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { guestView } from '../../test-support/fixtures/guestStates';
import { expectAllInside, expectFingerControls } from '../../test-support/panelControls';
import { fontsLoaded } from '../../test-support/phone';
import { stubDeckHub } from '../../test-support/stubDeckHub';
import { TABLET_SIZES } from '../../test-support/tabletSizes';
import type { OpenResponseControlView } from '../types';
import { OpenResponseControlLive } from './OpenResponseControlLive';
import { PresenterOpenPanel } from './PresenterOpenPanel';
import { OPEN_PRESENTER_IDS as IDS } from './testIds';

// The open-answers panel on a tablet: finger-sized controls, also at the narrowest the panel gets,
// and Close and a refused call's reason at the foot of the low box it scrolls in.

test.use({ hasTouch: true, viewport: TABLET_SIZES.ipad11Upright });

const DECK = 'deck-1';
const view: OpenResponseControlView = {
  kind: 'open-text',
  phase: 'open',
  round: 'round_1',
  number: 1,
  revision: 4,
  results: 'afterAnswer',
  opens: 'arrival',
  revealed: true,
  guests: 12,
  clock: { closesAt: 60_000, limitMs: 60_000, now: 0, receivedAt: 0 },
  entries: Array.from({ length: 6 }, (_, i) => ({
    number: i + 1,
    text: 'The way we hand over between teams, where most of the waiting comes from.',
    hidden: i === 1,
  })),
};

type Mount = Parameters<Parameters<typeof test>[2]>[0]['mount'];

async function open(page: Page, mount: Mount, width: number, height?: number) {
  await stubDeckHub(page, { audience: { state: guestView('live').state } });
  await page.route('**/api/decks/*/slides/*/response', (route) => route.fulfill({ json: view }));
  await mount(
    <div
      style={{ width, height }}
      className="flex flex-col overflow-y-auto bg-[#0a0e16] text-[13px] text-[#e2e8f0]"
    >
      <OpenResponseControlLive deckId={DECK} slide={3}>
        <PresenterOpenPanel deckId={DECK} />
      </OpenResponseControlLive>
    </div>,
  );
  await fontsLoaded(page);
  await expect(page.getByTestId(IDS.close)).toBeVisible();
}

test('OpenAnswersPanel_WhenOnTouch_ShouldHaveControlsOfAtLeast44Px', async ({ mount, page }) => {
  await open(page, mount, 420);
  await expectFingerControls(page.getByTestId(IDS.panel));
  await expect(page.getByText('hide the focused entry')).toBeHidden();
});

test('OpenAnswersPanel_WhenPanelIs276PxWide_ShouldKeepEveryControlInside', async ({
  mount,
  page,
}) => {
  await page.setViewportSize({ width: 600, height: 481 });
  await open(page, mount, 276);
  await expectFingerControls(page.getByTestId(IDS.panel));
  await expectAllInside(page.getByTestId(IDS.panel));
});

// The least height PresenterGrid leaves a panel.
const LOW = 174;

// Scrolls the box the panel is in, and says how far it can scroll.
const scrollPanel = (page: Page, top: number) =>
  page.getByTestId(IDS.panel).evaluate((el, to) => {
    el.parentElement!.scrollTop = to;
    return el.parentElement!.scrollHeight - el.parentElement!.clientHeight;
  }, top);

test('OpenAnswersPanel_WhenItIsLowAndScrolled_ShouldKeepCloseOnScreen', async ({ mount, page }) => {
  await open(page, mount, 420, LOW);
  const close = page.getByTestId(IDS.close);
  for (const top of [0, 100_000]) {
    expect(await scrollPanel(page, top)).toBeGreaterThan(0);
    await expect(close, `${top}`).toBeInViewport({ ratio: 1 });
  }
});

test('OpenAnswersPanel_WhenACallIsRefused_ShouldShowTheReasonAtTheFoot', async ({
  mount,
  page,
}) => {
  await page.route('**/api/decks/*/slides/*/response/**', (route) =>
    route.fulfill({ status: 500, json: {} }),
  );
  await open(page, mount, 420, LOW);
  await page.getByTestId(IDS.close).tap();
  const error = page.getByTestId(IDS.error);
  await expect(error).toHaveCount(1);
  for (const top of [0, 100_000]) {
    await scrollPanel(page, top);
    await expect(error, `${top}`).toBeInViewport({ ratio: 1 });
    await expect(page.getByTestId(IDS.close), `${top}`).toBeInViewport({ ratio: 1 });
  }
});

test('OpenAnswersPanel_WhenARowUnderTheFootTakesFocus_ShouldScrollItClear', async ({
  mount,
  page,
}) => {
  await open(page, mount, 420, LOW);
  const hide = page.getByTestId(IDS.hide(4));
  const foot = page.getByTestId(IDS.close).locator('xpath=../..');
  // Puts the row's button just behind the foot, inside the box.
  await hide.evaluate((el) => {
    const box = el.closest('section')!.parentElement!;
    box.scrollTop += el.getBoundingClientRect().bottom - box.getBoundingClientRect().bottom;
  });
  await hide.focus();
  const button = (await hide.boundingBox())!;
  expect(button.y + button.height).toBeLessThanOrEqual((await foot.boundingBox())!.y);
});
