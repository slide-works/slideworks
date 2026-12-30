import { expect, test } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { AppRoutes } from '../../AppRoutes';
import { presenterView } from '../../test-support/fixtures/presenting';
import { qaControlView } from '../../test-support/fixtures/qaStates';
import { openPresenterWindow, presenterWindowRoute } from '../../test-support/openPresenterWindow';
import { expectNoSidewaysScroll, expectTouchSize, fontsLoaded } from '../../test-support/phone';
import { TABLET_SIZES } from '../../test-support/tabletSizes';

// The tablet presenter window's bottom bar (SW-2019 T3).

const deckId = presenterView().id;

// With the smallest screen the rule calls a tablet.
const SIZES = { ...TABLET_SIZES, smallest: { width: 600, height: 481 } };

const TOOLS = [
  'presenter-tool-overview',
  'presenter-tool-skip',
  'presenter-tool-black',
  'presenter-tool-questions',
];
const BUTTONS = [...TOOLS, 'presenter-previous', 'presenter-next-button'];

type Mount = Parameters<Parameters<typeof test>[2]>[0]['mount'];

// The window in the bar's longest state: 999 questions, deep dives skipped and the screen blacked out.
async function open(mount: Mount, page: Page) {
  await page.setViewportSize(TABLET_SIZES.ipad11Upright);
  const window = await openPresenterWindow(page);
  const qa = qaControlView('live');
  await page.route(`**/api/decks/${deckId}/qa`, (route) =>
    route.fulfill({ json: { ...qa, counts: { ...qa.counts, waiting: 100, open: 899 } } }),
  );
  await mount(<AppRoutes />, presenterWindowRoute);
  await expect(page.getByTestId('presenter-tool-questions-count')).toContainText('999');
  await fontsLoaded(page);
  return window;
}

async function showLongest(
  page: Page,
  { hub, state }: Awaited<ReturnType<typeof open>>,
  n: number,
) {
  hub.pushState({ ...state, seq: undefined, slide: n, skipDeepDives: true, black: true });
  await expect(page.getByTestId('presenter-position')).toHaveText(`${n} / 16`);
  for (const id of ['presenter-tool-skip', 'presenter-tool-black'])
    await expect(page.getByTestId(id)).toHaveAttribute('aria-pressed', 'true');
}

// The media queries answer, and the window draws itself again, a frame after the size changes.
async function resize(page: Page, size: { width: number; height: number }) {
  await page.setViewportSize(size);
  await page.evaluate(
    () => new Promise((drawn) => requestAnimationFrame(() => requestAnimationFrame(drawn))),
  );
}

// The bar and its buttons as they lie on the screen, and whether a button's words or badge reach outside it. Read in
// one go, without the scrolling that Playwright does before it acts.
const measure = (page: Page) =>
  page.evaluate((ids) => {
    const bar = document.querySelector('[aria-label="Presenter tools"]')!.getBoundingClientRect();
    const buttons = ids.map((id) => {
      const element = document.querySelector(`[data-testid="${id}"]`)!;
      const { x, y, width, height, right, bottom } = element.getBoundingClientRect();
      // The words and the badge's number. What is only read aloud takes no room to speak of.
      const words = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
      const rects: DOMRect[] = [];
      while (words.nextNode()) {
        if (words.currentNode.parentElement!.closest('.sr-only')) continue;
        const range = document.createRange();
        range.selectNodeContents(words.currentNode);
        rects.push(...range.getClientRects());
      }
      const cut = rects.some(
        (it) =>
          it.left < x - 0.5 ||
          it.right > right + 0.5 ||
          it.top < y - 0.5 ||
          it.bottom > bottom + 0.5,
      );
      return { id, x, y, width, height, right, bottom, cut };
    });
    return { bar: { y: bar.y, height: bar.height, bottom: bar.bottom }, buttons };
  }, BUTTONS);

async function expectAllOnScreen(page: Page, what: string) {
  const { width, height } = page.viewportSize()!;
  const measured = await measure(page);
  expect(measured.bar.bottom, what).toBeLessThanOrEqual(height + 0.5);
  for (const button of measured.buttons) {
    expect(button.cut, `${what} ${button.id} cut`).toBe(false);
    expect(button.x, `${what} ${button.id}`).toBeGreaterThanOrEqual(0);
    expect(button.right, `${what} ${button.id}`).toBeLessThanOrEqual(width);
    expect(button.y, `${what} ${button.id}`).toBeGreaterThanOrEqual(measured.bar.y);
    expect(button.bottom, `${what} ${button.id}`).toBeLessThanOrEqual(height + 0.5);
  }
  await expectNoSidewaysScroll(page);
  return measured;
}

test.describe('on a tablet', () => {
  test.use({ hasTouch: true });

  test('BottomBar_WhenOnATablet_ShouldStayOnOneRowWithNextAtEverySize', async ({ mount, page }) => {
    const window = await open(mount, page);
    for (const slide of [1, 16]) {
      await showLongest(page, window, slide);
      for (const [name, size] of Object.entries(SIZES)) {
        await resize(page, size);
        const what = `${name} slide ${slide}`;
        const { bar, buttons } = await expectAllOnScreen(page, what);
        expect(bar.height, what).toBeCloseTo(64, 0);
        const [first, ...others] = buttons.slice(0, TOOLS.length);
        const [previous, next] = buttons.slice(TOOLS.length);
        for (const tool of others) expect(tool.width, what).toBeCloseTo(first!.width, 0);
        for (const button of buttons) {
          expect(button.y, `${what} ${button.id}`).toBeCloseTo(first!.y, 0);
          expect(button.height, `${what} ${button.id}`).toBeCloseTo(48, 0);
        }
        expect(previous!.width, what).toBeCloseTo(72, 0);
        // Next takes the rest of the right half.
        expect(next!.x, what).toBeCloseTo(previous!.right + 8, 0);
        expect(next!.right, what).toBeCloseTo(size.width - 12, 0);
      }
    }

    // At 200% text a narrow half takes its tools two by two, without their icons, and the bar grows.
    await page.evaluate(() => void (document.documentElement.style.fontSize = '200%'));
    for (const [name, size] of Object.entries(SIZES)) {
      await resize(page, size);
      const { buttons } = await expectAllOnScreen(page, `${name} at 200%`);
      const rows = new Set(buttons.slice(0, TOOLS.length).map((tool) => Math.round(tool.y)));
      // Four words of this size need a half of 512 px.
      const narrow = (size.width - 40) / 2 <= 512;
      expect(rows.size, name).toBe(narrow ? 2 : 1);
      await expect(page.getByTestId('presenter-tool-overview').locator('svg')).toBeVisible({
        visible: !narrow,
      });
    }
  });

  test('BottomBar_WhenOnAnOpenFoldable_ShouldKeepEveryButtonOffTheMiddle', async ({
    mount,
    page,
  }) => {
    await open(mount, page);
    for (const [name, size] of Object.entries(SIZES)) {
      await resize(page, size);
      const middle = size.width / 2;
      for (const { id, x, right } of (await measure(page)).buttons) {
        const clear = right <= middle - 7.9 || x >= middle + 7.9;
        expect(clear, `${name} ${id} ${x} to ${right}`).toBe(true);
      }
    }
  });

  test('BottomBar_WhenNextAndPreviousAreTapped_ShouldMoveTheTalk', async ({ mount, page }) => {
    const { hub } = await open(mount, page);
    await resize(page, SIZES.smallest);
    const position = page.getByTestId('presenter-position');
    await expect(position).toHaveText('8 / 16');
    // Near the right edge, where the thumb rests: a tap on the screen, which scrolls nothing into view first.
    const next = (await measure(page)).buttons.at(-1)!;
    await page.touchscreen.tap(next.right - 6, next.y + next.height / 2);
    await expect.poll(() => hub.updates.length).toBe(1);
    await expect(position).not.toHaveText('8 / 16');
    const previous = (await measure(page)).buttons.at(-2)!;
    await page.touchscreen.tap(previous.x + 6, previous.y + previous.height / 2);
    await expect.poll(() => hub.updates.length).toBe(2);
    await expect(position).toHaveText('8 / 16');
  });

  test('BottomBar_WhenOnATablet_ShouldHaveControlsOfAtLeast44Px', async ({ mount, page }) => {
    await open(mount, page);
    for (const size of Object.values(SIZES)) {
      await resize(page, size);
      for (const id of BUTTONS) await expectTouchSize(page.getByTestId(id));
    }
  });
});

test('ToolBar_WhenUsedWithAMouse_ShouldKeepEveryToolAndItsKey', async ({ mount, page }) => {
  await open(mount, page);
  const tools = page.getByRole('navigation', { name: 'Presenter tools' });
  const keys = { overview: 'O', notes: 'N', skip: 'D', black: 'B', ask: 'P', questions: 'Q' };
  for (const [tool, key] of Object.entries(keys)) {
    const button = tools.getByTestId(`presenter-tool-${tool}`);
    await expect(button).toHaveAttribute('aria-keyshortcuts', key);
    await expect(button.locator('kbd')).toHaveText(key);
  }
  await expect(tools.getByTestId('presenter-tool-phone')).toBeVisible();
  await expect(tools.getByRole('button')).toHaveCount(7);
});
