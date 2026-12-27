import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { AppRoutes } from '../../AppRoutes';
import { pollControlView } from '../../test-support/fixtures/pollStates';
import { questionControlView } from '../../test-support/fixtures/questionStates';
import { openPresenterWindow, presenterWindowRoute } from '../../test-support/openPresenterWindow';
import { expectAllInside, expectFingerControls } from '../../test-support/panelControls';
import { fontsLoaded } from '../../test-support/phone';
import { TABLET_SIZES } from '../../test-support/tabletSizes';
import { PRESENTER_CLOCK_TEST_IDS as CLOCK } from '../../time/testIds';
import { POLL_PANEL_TEST_IDS as IDS } from '../testIds';
import type { PollControlView } from '../types';
import { PollControlFixture } from './PollControlFixture';
import { PollPanel } from './PollPanel';

// The poll panel on a tablet: finger-sized controls, and Close and Reveal at the foot of the low box it scrolls in.

test.use({ hasTouch: true, viewport: TABLET_SIZES.ipad11Upright });

const DECK = 'deck-1';
const QUESTION =
  'Thinking about the last three months, how big was the merge request you waited longest on?';
// Open with a time limit, so it has all three buttons an open poll can have.
const timed = (): PollControlView =>
  pollControlView('open', {
    question: QUESTION,
    clock: { closesAt: 60_000, limitMs: 60_000, now: 0, receivedAt: 0 },
  });

const panel = (control: PollControlView, width: number) => (
  <div style={{ width }} className="bg-[#0a0e16] text-[13px] text-[#e2e8f0]">
    <PollControlFixture deckId={DECK} control={control}>
      <PollPanel deckId={DECK} />
    </PollControlFixture>
  </div>
);

test('PollPanel_WhenOnTouch_ShouldHaveControlsOfAtLeast44Px', async ({ mount, page }) => {
  const component = await mount(panel(timed(), 420));
  await fontsLoaded(page);
  const shown = page.getByTestId(IDS.panel);

  await expect(page.getByTestId(IDS.close)).toBeVisible();
  await expectFingerControls(shown);
  await expect(page.getByTestId(IDS.keys)).toBeHidden();

  for (const phase of ['draft', 'closed'] as const) {
    await component.update(panel(pollControlView(phase), 420));
    await expect(page.getByTestId(IDS.state)).toHaveAttribute('data-phase', phase);
    await expectFingerControls(shown);
  }
});

test('PollPanel_WhenPanelIs276PxWide_ShouldKeepEveryControlInside', async ({ mount, page }) => {
  await page.setViewportSize({ width: 600, height: 481 });
  const component = await mount(panel(timed(), 276));
  await fontsLoaded(page);
  const shown = page.getByTestId(IDS.panel);

  await expect(page.getByTestId(CLOCK.add)).toBeVisible();
  await expectFingerControls(shown);
  await expectAllInside(shown);

  // A question's one line names two of its texts: they wrap, as no title can be read on a tablet.
  const ranking = questionControlView('ranking');
  const long = ranking.options.map(
    (option) => `${option}, as the whole team sees it from where they sit`,
  );
  await component.update(panel({ ...ranking, options: long }, 276));
  await expect(page.getByTestId(IDS.summary)).toContainText('as the whole team');
  await expectAllInside(shown);
});

test('PollPanel_WhenAnOptionIsLong_ShouldShowItInFull', async ({ mount, page }) => {
  const view = pollControlView('open');
  const options = view.options.map(
    (option) => `${option}, counting the time it waited for somebody to read it`,
  );
  const component = await mount(panel({ ...view, options }, 420));
  await fontsLoaded(page);

  for (const width of [420, 276]) {
    await component.update(panel({ ...view, options }, width));
    for (const option of options) {
      const words = page.getByTitle(option, { exact: true });
      const cut = await words.evaluate((el) => el.scrollWidth - el.clientWidth);
      expect(cut, `${width} ${option}`).toBeLessThanOrEqual(0);
    }
    await expectAllInside(page.getByTestId(IDS.panel));
  }
});

// The box the panel scrolls in, which PresenterGrid gives it.
const scroll = (page: Page, to: 'top' | 'foot') =>
  page.getByTestId(IDS.panel).evaluate((el, end) => {
    const box = el.parentElement!;
    box.scrollTop = end === 'top' ? 0 : box.scrollHeight;
    return box.scrollHeight - box.clientHeight;
  }, to);

test('PollPanel_WhenItIsLowAndScrolled_ShouldKeepCloseAndRevealOnScreen', async ({
  mount,
  page,
}) => {
  const { hub, state } = await openPresenterWindow(page, { longNotes: true, live: true });
  await mount(<AppRoutes />, presenterWindowRoute);
  await expect(page.getByTestId('presenter-notes')).toBeVisible();
  hub.pushState({ ...state, seq: undefined, slide: 9 });
  await expect(page.getByTestId(IDS.close)).toBeVisible();

  for (const size of [TABLET_SIZES.duoSideways, { width: 600, height: 481 }]) {
    await page.setViewportSize(size);
    await expect(page.getByTestId(IDS.close)).toBeVisible();
    // The box does have to scroll, or this proves nothing.
    expect(await scroll(page, 'top'), `${size.width}`).toBeGreaterThan(0);
    for (const to of ['top', 'foot'] as const) {
      await scroll(page, to);
      for (const id of [IDS.close, IDS.reveal])
        await expect(page.getByTestId(id), `${size.width} ${to}`).toBeInViewport({ ratio: 1 });
    }
  }
});
