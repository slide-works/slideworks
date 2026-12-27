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

// The open-answers panel on a tablet: finger-sized controls, also at the narrowest the panel gets.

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

async function open(page: Page, mount: Mount, width: number) {
  await stubDeckHub(page, { audience: { state: guestView('live').state } });
  await page.route('**/api/decks/*/slides/*/response', (route) => route.fulfill({ json: view }));
  await mount(
    <div style={{ width }} className="bg-[#0a0e16] text-[13px] text-[#e2e8f0]">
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
