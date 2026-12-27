import { test, expect } from '@playwright/experimental-ct-react';
import { AppRoutes } from '../AppRoutes';
import { presentationState, presenterView } from '../test-support/fixtures/presenting';
import { me } from '../test-support/fixtures/screens';
import { expectNoSidewaysScroll, expectTouchSize, PHONE } from '../test-support/phone';
import { stubApi } from '../test-support/stubApi';
import { stubDeckHub } from '../test-support/stubDeckHub';
import { Overview } from './Overview';

// The sample deck: 16 slides in four parts (1-6, 7-11, 12-13, 14-16), deep dives 5, 10 and 12.
async function open(
  mount: Parameters<Parameters<typeof test>[2]>[0]['mount'],
  props: { current?: number; skip?: boolean; jumps?: number[]; closes?: number[] } = {},
) {
  return mount(
    <Overview
      view={presenterView()}
      current={props.current ?? 8}
      skipDeepDives={props.skip ?? false}
      onJump={(n) => props.jumps?.push(n)}
      onClose={() => props.closes?.push(1)}
    />,
  );
}

test('groups the slides by part heading, in deck order', async ({ mount, page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await open(mount);

  await expect(page.getByTestId('overview-part')).toHaveText([
    'The cost',
    'Slice it',
    'Ship it',
    'Make it stick',
  ]);
  const groups = page.getByTestId('overview-group');
  await expect(groups.nth(0).getByTestId(/^overview-slide-\d+$/)).toHaveCount(6);
  await expect(groups.nth(1).getByTestId(/^overview-slide-\d+$/)).toHaveCount(5);
  await expect(groups.nth(2).getByTestId(/^overview-slide-\d+$/)).toHaveCount(2);
  await expect(groups.nth(3).getByTestId(/^overview-slide-\d+$/)).toHaveCount(3);
  await expect(page.getByTestId(/^overview-slide-\d+$/).first()).toHaveAttribute(
    'data-testid',
    'overview-slide-1',
  );
  await expect(page.getByTestId('overview-slide-8')).toHaveAccessibleName(
    'Jump to slide 8: Slice by what a customer can do, not by layer',
  );
});

test('lays out five thumbnails per row, three under 900 px', async ({ mount, page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await open(mount);
  const firstGroup = page
    .getByTestId('overview-group')
    .first()
    .getByTestId(/^overview-slide-\d+$/);
  const rowTops = async () =>
    new Set(
      await firstGroup.evaluateAll((tiles) =>
        tiles.map((t) => Math.round(t.getBoundingClientRect().top)),
      ),
    ).size;

  expect(await rowTops()).toBe(2);
  const firstRow = await firstGroup.evaluateAll(
    (tiles) =>
      tiles.filter((t) => t.getBoundingClientRect().top === tiles[0].getBoundingClientRect().top)
        .length,
  );
  expect(firstRow).toBe(5);

  await page.setViewportSize({ width: 800, height: 800 });
  const narrowRow = await firstGroup.evaluateAll(
    (tiles) =>
      tiles.filter((t) => t.getBoundingClientRect().top === tiles[0].getBoundingClientRect().top)
        .length,
  );
  expect(narrowRow).toBe(3);
});

test('marks the current slide with a Now pill and deep dives with a pill', async ({
  mount,
  page,
}) => {
  await open(mount, { current: 8 });

  await expect(page.getByTestId('overview-now')).toHaveCount(1);
  await expect(page.getByTestId('overview-slide-8').getByTestId('overview-now')).toHaveText('Now');
  await expect(page.getByTestId('overview-slide-8')).toHaveAttribute('aria-current', 'true');
  await expect(page.getByTestId('overview-slide-7')).not.toHaveAttribute('aria-current', 'true');
  await expect(page.getByTestId('overview-deep-dive')).toHaveCount(3);
  for (const n of [5, 10, 12])
    await expect(
      page.getByTestId(`overview-slide-${n}`).getByTestId('overview-deep-dive'),
    ).toHaveCount(1);
});

test('dims the deep dives only while skipping is on', async ({ mount, page }) => {
  const component = await open(mount, { skip: false });
  const frame = (n: number) =>
    page.getByTestId(`overview-slide-${n}`).getByTestId('overview-frame');

  await expect(frame(5)).toHaveCSS('opacity', '1');
  await expect(page.getByTestId('overview-slide-5')).not.toHaveAttribute('data-skipped', 'true');

  await component.update(
    <Overview
      view={presenterView()}
      current={8}
      skipDeepDives
      onJump={() => {}}
      onClose={() => {}}
    />,
  );
  for (const n of [5, 10, 12]) {
    await expect(page.getByTestId(`overview-slide-${n}`)).toHaveAttribute('data-skipped', 'true');
    await expect(frame(n)).toHaveCSS('opacity', '0.3');
  }
  await expect(frame(6)).toHaveCSS('opacity', '1');
  await expect(page.getByTestId('overview-slide-5')).toBeEnabled();
});

test('a click jumps to that slide, even a dimmed deep dive', async ({ mount, page }) => {
  const jumps: number[] = [];
  await open(mount, { skip: true, jumps });
  await page.getByTestId('overview-slide-3').click();
  await expect.poll(() => jumps).toEqual([3]);
  await page.getByTestId('overview-slide-10').click();
  await expect.poll(() => jumps).toEqual([3, 10]);
});

test('Enter on the focused thumbnail jumps to it, arrows move the focus', async ({
  mount,
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const jumps: number[] = [];
  await open(mount, { current: 8, jumps });

  await page.keyboard.press('ArrowRight');
  await expect(page.getByTestId('overview-slide-9')).toBeFocused();
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowLeft');
  await expect(page.getByTestId('overview-slide-7')).toBeFocused();
  await page.keyboard.press('ArrowUp');
  await expect(page.getByTestId('overview-slide-6')).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(page.getByTestId('overview-slide-7')).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByTestId('overview-slide-8')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect.poll(() => jumps).toEqual([8]);
});

test('Escape calls onClose once', async ({ mount, page }) => {
  const closes: number[] = [];
  await open(mount, { current: 1, closes });
  await expect(page.getByTestId('overview')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect.poll(() => closes.length).toBe(1);
  await page.waitForTimeout(100);
  expect(closes.length).toBe(1);
});

test('focus starts on the current slide', async ({ mount, page }) => {
  await open(mount, { current: 11 });
  await expect(page.getByTestId('overview-slide-11')).toBeFocused();
});

test('Overview screenshot of the sample deck on slide 8', async ({ mount, page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await open(mount, { current: 8, skip: true });
  await expect(page.getByTestId('overview-slide-8')).toBeFocused();
  await expect(page).toHaveScreenshot('overview.png');
});

test('Overview_WhenSlidesAreOutsideAPart_ShouldHeadThemOpeningAndCloseAndSpaceTheGroups', async ({
  mount,
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const base = presenterView();
  const view = {
    ...base,
    parts: base.parts.slice(0, 1),
    slides: base.slides.slice(0, 4).map((slide, at) => ({
      ...slide,
      part: at === 1 || at === 2 ? 1 : null,
      deepDive: at === 2,
      steps: at === 2 ? 3 : 0,
    })),
  };
  await mount(
    <Overview view={view} current={1} skipDeepDives={false} onJump={() => {}} onClose={() => {}} />,
  );

  await expect(page.getByTestId('overview-part')).toHaveText([
    'Opening',
    view.parts[0].name,
    'Close',
  ]);
  await expect(page.getByTestId('overview')).toContainText('4 slides · 1 part · 1 deep dive');
  await expect(page.getByTestId('overview')).not.toContainText('deep dives');
  // A slide with reveals is drawn with all of them shown.
  await expect(page.getByTestId('overview-slide-3').getByTestId('presenter-thumb')).toHaveAttribute(
    'data-step',
    '3',
  );
  const groups = page.getByTestId('overview-group');
  const first = (await groups.nth(0).boundingBox())!;
  const second = (await groups.nth(1).boundingBox())!;
  expect(second.y - (first.y + first.height)).toBeGreaterThan(8);
});

test('Overview_WhenNoDeepDives_ShouldLeaveTheCountOut', async ({ mount, page }) => {
  const base = presenterView();
  const view = { ...base, slides: base.slides.map((slide) => ({ ...slide, deepDive: false })) };
  await mount(
    <Overview view={view} current={1} skipDeepDives={false} onJump={() => {}} onClose={() => {}} />,
  );
  await expect(page.getByTestId('overview')).toContainText('16 slides · 4 parts');
  await expect(page.getByTestId('overview')).not.toContainText('deep dive');
});

test.describe('on a touch screen', () => {
  test.use(PHONE);

  // In the presenter window itself, which is what gives the focus back. A tap scrolls to what it taps, so the test
  // looks first at what is on screen as the overview opens.
  for (const [width, height, slide] of [
    [360, 740, 2],
    [740, 360, 15],
    [820, 1180, 2],
  ]) {
    test(`Overview_WhenCloseIsTapped_ShouldCloseAndReturnTheFocus at ${width}x${height}`, async ({
      mount,
      page,
    }) => {
      await page.setViewportSize({ width, height });
      const view = presenterView();
      await stubDeckHub(page, {
        presentation: {
          state: presentationState({ slide, timer: { state: 'paused', elapsedMs: 760000 } }),
        },
      });
      await stubApi(page, {
        '/api/me': { json: me },
        [`/api/decks/${view.id}/presenter`]: { json: view },
      });
      await mount(<AppRoutes />, {
        hooksConfig: { route: `/decks/${view.id}/present?window=1` },
      });
      const tool = page.getByTestId('presenter-tool-overview');
      await tool.tap();
      await expect(page.getByTestId(`overview-slide-${slide}`)).toBeFocused();
      await expect(page.getByText('Esc or O to close')).toBeHidden();
      const close = page.getByRole('button', { name: 'Close the overview' });
      await expect(close).toBeInViewport({ ratio: 1 });
      // Nothing is drawn over it.
      expect(
        await close.evaluate((button) => {
          const box = button.getBoundingClientRect();
          return button.contains(
            document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2),
          );
        }),
      ).toBe(true);
      await expectTouchSize(close);
      await expectNoSidewaysScroll(page);

      await close.tap();

      await expect(page.getByTestId('overview')).toHaveCount(0);
      await expect(tool).toBeFocused();
    });
  }
});

test('Overview_WithAMouse_ShouldShowTheKeyHintBesideClose', async ({ mount, page }) => {
  const closes: number[] = [];
  await open(mount, { closes });

  await expect(page.getByText('Esc or O to close')).toBeVisible();
  await page.getByRole('button', { name: 'Close the overview' }).click();
  await expect.poll(() => closes.length).toBe(1);
});
