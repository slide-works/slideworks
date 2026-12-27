import { test, expect } from '@playwright/experimental-ct-react';
import { qaControlView } from '../../test-support/fixtures/qaStates';
import { expectAllInside, expectFingerControls } from '../../test-support/panelControls';
import { fontsLoaded } from '../../test-support/phone';
import { TABLET_SIZES } from '../../test-support/tabletSizes';
import { QA_PANEL_TEST_IDS as IDS, QA_SETTINGS_STRIP_TEST_IDS as SETTINGS } from '../testIds';
import { QaControlFixture } from './QaControlFixture';
import { QaPanel } from './QaPanel';

// The Questions panel on a tablet: finger-sized controls, and no list that scrolls inside the panel's own scrolling box.

test.use({ hasTouch: true, viewport: TABLET_SIZES.ipad11Upright });

const DECK = 'deck-1';

const panel = (width: number) => (
  <div style={{ width }} className="bg-[#0a0e16] text-[13px] text-[#e2e8f0]">
    <QaControlFixture deckId={DECK} control={qaControlView('live')}>
      <QaPanel deckId={DECK} />
    </QaControlFixture>
  </div>
);

test('QuestionsPanel_WhenOnTouch_ShouldHaveControlsOfAtLeast44Px', async ({ mount, page }) => {
  await mount(panel(420));
  await fontsLoaded(page);
  const shown = page.getByTestId(IDS.panel);

  await expect(page.getByTestId(SETTINGS.slideQuestions)).toBeVisible();
  for (const tab of [IDS.tabReview, IDS.tabAnswered, IDS.tabHidden, IDS.tabOpen]) {
    await page.getByTestId(tab).click();
    await expectFingerControls(shown);
  }
  await page.getByTestId(IDS.sort).click();
  await expect(page.getByTestId(IDS.sortNewest)).toBeVisible();
  await expectFingerControls(shown);

  // The panel's own box scrolls on a tablet, so the list does not.
  const list = page.getByRole('tabpanel');
  await expect(list).toHaveCSS('max-height', 'none');
  await expect(list).toHaveCSS('overflow-y', 'visible');
});

test('QuestionsPanel_WhenPanelIs276PxWide_ShouldKeepEveryControlInside', async ({
  mount,
  page,
}) => {
  await page.setViewportSize({ width: 600, height: 481 });
  await mount(panel(276));
  await fontsLoaded(page);
  const shown = page.getByTestId(IDS.panel);

  await expect(page.getByTestId(IDS.rows)).toBeVisible();
  await expectFingerControls(shown);
  await expectAllInside(shown);
});

test('QuestionsPanel_WhenPanelIs276PxWide_ShouldHaveTabsAndSortOnTwoLines', async ({
  mount,
  page,
}) => {
  await page.setViewportSize({ width: 600, height: 481 });
  await mount(panel(276));
  await fontsLoaded(page);

  const lines = new Set<number>();
  for (const id of [IDS.tabOpen, IDS.tabReview, IDS.tabAnswered, IDS.tabHidden, IDS.sort])
    lines.add(Math.round((await page.getByTestId(id).boundingBox())!.y));
  expect(lines.size).toBe(2);
  await expect(page.getByRole('tablist').getByRole('tab')).toHaveCount(4);
});
