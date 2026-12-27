import { expect, test } from '@playwright/experimental-ct-react';
import type { Locator, Page } from 'playwright/test';
import { AppRoutes } from '../../AppRoutes';
import { foldHalfOpen, unfold, type Fold } from '../../test-support/halfOpen';
import { openPresenterWindow, presenterWindowRoute } from '../../test-support/openPresenterWindow';
import { fontsLoaded } from '../../test-support/phone';
import { TABLET_SIZES } from '../../test-support/tabletSizes';

// The presenter window on a foldable half open on a table (SW-2028).

test.use({ hasTouch: true });
test.afterEach(({ page }) => unfold(page));

// lines: the fewest whole lines of notes the upper half shows.
const SIZES = [
  { width: 700, height: 882, lines: 9 },
  { width: 673, height: 841, lines: 9 },
  // Book-style foldables held sideways also have the fold across.
  { width: 1020, height: 650, lines: 7 },
  { width: 841, height: 673, lines: 8 },
];

type Mount = Parameters<Parameters<typeof test>[2]>[0]['mount'];

async function open(mount: Mount, page: Page, live = true) {
  await page.setViewportSize(SIZES[0]);
  const window = await openPresenterWindow(page, { longNotes: true, live });
  await mount(<AppRoutes />, presenterWindowRoute);
  await expect(page.getByTestId('presenter-notes-body')).toBeVisible();
  await fontsLoaded(page);
  return window;
}

const box = async (page: Page, testId: string) => (await page.getByTestId(testId).boundingBox())!;

// How many whole lines of notes the box holds, from its inner height and the line height.
const noteLines = (page: Page) =>
  page.getByTestId('presenter-notes-body').evaluate((el) => {
    const style = getComputedStyle(el);
    const inner = el.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
    return Math.floor(inner / parseFloat(style.lineHeight));
  });

// Every line of text and every button inside `within` that can be seen, cut to what its scrolling boxes show: those
// that lie on the fold, and the buttons less than 44 px either way.
const misplaced = (within: Locator, { upper, lower }: Fold) =>
  within.evaluate(
    (root, fold) => {
      const shown = (element: Element, { left, top, right, bottom }: DOMRect) => {
        for (let it: Element | null = element; it; it = it.parentElement) {
          const style = getComputedStyle(it);
          if (style.visibility === 'hidden' || style.display === 'none') return null;
          if (style.overflow === 'visible' || it === document.documentElement) continue;
          const clip = it.getBoundingClientRect();
          left = Math.max(left, clip.left);
          top = Math.max(top, clip.top);
          right = Math.min(right, clip.right);
          bottom = Math.min(bottom, clip.bottom);
        }
        // What only a screen reader gets is 1 px.
        return right - left > 1 && bottom - top > 1 ? { top, bottom, height: bottom - top } : null;
      };
      const onFold = (at: { top: number; bottom: number }) =>
        at.top < fold.lower - 0.5 && at.bottom > fold.upper + 0.5;
      const wrong: string[] = [];
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      for (let text = walker.nextNode(); text; text = walker.nextNode()) {
        if (!text.textContent!.trim()) continue;
        const range = document.createRange();
        range.selectNodeContents(text);
        for (const line of range.getClientRects()) {
          const at = shown(text.parentElement!, line);
          if (at && onFold(at)) wrong.push(`on the fold: "${text.textContent!.slice(0, 40)}"`);
        }
      }
      for (const button of root.querySelectorAll('button, a[href], input, select')) {
        const whole = button.getBoundingClientRect();
        const at = shown(button, whole);
        if (!at) continue;
        const name = button.getAttribute('data-testid') ?? button.textContent;
        if (onFold(at)) wrong.push(`on the fold: ${name}`);
        if (whole.width < 43.5 || whole.height < 43.5)
          wrong.push(`${name} is ${whole.width} by ${whole.height}`);
      }
      return wrong;
    },
    { upper, lower },
  );

const pageScroll = (page: Page) =>
  page.evaluate(() => {
    const main = document.querySelector('[data-testid="presenter-page"]')!;
    return Math.max(
      document.documentElement.scrollHeight - innerHeight,
      main.scrollHeight - main.clientHeight,
    );
  });

async function expectHalves(page: Page, fold: Fold, height: number, what: string) {
  const now = await box(page, 'presenter-now');
  expect(now.y, what).toBeLessThanOrEqual(16);
  expect(now.y + now.height, what).toBeLessThanOrEqual(fold.upper);

  const next = await box(page, 'presenter-next');
  const bar = await box(page, 'presenter-top-bar');
  const tools = await page.getByRole('navigation', { name: 'Presenter tools' }).boundingBox();
  expect(next.y, what).toBeGreaterThanOrEqual(fold.lower);
  expect(next.y + next.height, what).toBeLessThanOrEqual(bar.y + 0.5);
  expect(bar.y + bar.height, what).toBeLessThanOrEqual(tools!.y + 0.5);
  expect(tools!.y + tools!.height, what).toBeCloseTo(height, 0);

  expect(await misplaced(page.getByTestId('presenter-page'), fold), what).toEqual([]);
  expect(await pageScroll(page), what).toBeLessThanOrEqual(0);
}

for (const size of SIZES) {
  test(`Window_WhenHalfOpen_ShouldPutNotesAboveAndButtonsBelowTheFold_${size.width}x${size.height}`, async ({
    mount,
    page,
  }) => {
    const { hub, state } = await open(mount, page);
    for (const foldWidth of [0, 24]) {
      for (const poll of [false, true]) {
        for (const notes of [true, false]) {
          const what = `fold ${foldWidth}, poll ${poll}, notes ${notes}`;
          const fold = await foldHalfOpen(page, size, foldWidth);
          hub.pushState({ ...state, seq: undefined, slide: poll ? 9 : 8 });
          await expect(page.getByTestId('poll-panel-state')).toHaveCount(poll ? 1 : 0);
          if ((await page.getByTestId('presenter-notes').count()) !== Number(notes)) {
            await page.getByTestId('presenter-more').tap();
            await page.getByTestId('presenter-tool-notes').tap();
            await page.getByTestId('presenter-more-close').tap();
          }
          await expect(page.getByTestId('presenter-notes')).toHaveCount(Number(notes));
          await expectHalves(page, fold, size.height, what);

          const now = await box(page, 'presenter-now');
          if (notes) {
            const shown = await box(page, 'presenter-notes');
            expect(shown.x, what).toBeGreaterThanOrEqual(now.x + now.width);
            expect(shown.y, what).toBeLessThanOrEqual(16);
            // The whole height of the upper half.
            expect(shown.y + shown.height, what).toBeCloseTo(fold.upper - 12, 0);
            expect(await noteLines(page), what).toBeGreaterThanOrEqual(size.lines);
          } else {
            expect(now.x + now.width / 2, what).toBeCloseTo(size.width / 2, 0);
          }
          if (poll) {
            const panel = await box(page, 'poll-panel');
            const next = await box(page, 'presenter-next');
            expect(panel.y, what).toBeGreaterThanOrEqual(fold.lower);
            expect(panel.x, what).toBeGreaterThanOrEqual(next.x + next.width);
          }
        }
      }
    }
    // The top bar is drawn low down, and is still read and tabbed to first.
    expect(
      await page.getByTestId('presenter-top-bar').evaluate((bar) => {
        const notes = document.querySelector('[data-testid="presenter-now"]')!;
        return Boolean(bar.compareDocumentPosition(notes) & Node.DOCUMENT_POSITION_FOLLOWING);
      }),
    ).toBe(true);
  });
}

test('Window_WhenHalfOpen_ShouldKeepTheLinesAndTheTypedNumberOffTheFold', async ({
  mount,
  page,
}) => {
  const { hub, state } = await open(mount, page, false);
  await page.route('**/api/decks/*/live', (route) =>
    route.request().method() === 'GET'
      ? route.fallback()
      : route.fulfill({ status: 500, json: {} }),
  );
  const size = SIZES[0];
  const fold = await foldHalfOpen(page, size, 24);

  // An audience window that was there and closed, and a live action that failed.
  const audience = { clientId: 'k-2', role: 'audience' as const, label: 'Projector' };
  hub.pushState({ ...state, seq: undefined, connected: [...state.connected, audience] });
  await expect(page.getByTestId('presenter-no-audience')).toHaveCount(0);
  hub.pushState({ ...state, seq: undefined });
  // Not live yet, so Go live is in the top bar.
  await page.getByTestId('live-chip-go-live').tap();
  await expect(page.getByTestId('live-chip-error')).toBeVisible();

  const bar = await box(page, 'presenter-top-bar');
  const tools = await page.getByRole('navigation', { name: 'Presenter tools' }).boundingBox();
  for (const line of ['live-chip-error', 'presenter-audience-closed']) {
    const at = await box(page, line);
    expect(at.y, line).toBeGreaterThanOrEqual(bar.y + bar.height);
    expect(at.y + at.height, line).toBeLessThanOrEqual(tools!.y + 0.5);
  }
  // The "Reopen" button is small on every screen, so only its place is checked.
  expect(
    (await misplaced(page.getByTestId('presenter-page'), fold)).filter((it) =>
      it.startsWith('on the fold'),
    ),
  ).toEqual([]);
  expect(await pageScroll(page)).toBeLessThanOrEqual(0);

  await page.keyboard.press('1');
  const typed = await box(page, 'typed-slide');
  expect(typed.y).toBeGreaterThanOrEqual(fold.lower);
  expect(typed.y + typed.height).toBeLessThanOrEqual(tools!.y);
  await page.keyboard.press('Escape');

  await page.getByTestId('presenter-tool-overview').tap();
  const close = (await page.getByRole('button', { name: 'Close the overview' }).boundingBox())!;
  expect(close.y + close.height).toBeLessThanOrEqual(fold.upper);
});

test('Window_WhenHalfOpen_ShouldKeepMoreOffTheFold', async ({ mount, page }) => {
  await open(mount, page);
  const panel = page.getByTestId('presenter-more-panel');
  for (const size of SIZES) {
    for (const foldWidth of [0, 24]) {
      const what = `${size.width}x${size.height}, fold ${foldWidth}`;
      const fold = await foldHalfOpen(page, size, foldWidth);
      await page.getByTestId('presenter-more').tap();
      const at = await box(page, 'presenter-more-panel');
      const button = await box(page, 'presenter-more');
      expect(at.y, what).toBeGreaterThanOrEqual(fold.lower);
      // With too little room above the button, the panel runs down over the two bars.
      if (button.y - fold.lower < 212) {
        expect(at.y + at.height, what).toBeCloseTo(size.height - 8, 0);
      } else {
        expect(at.y + at.height, what).toBeLessThanOrEqual(button.y);
        expect(at.y + at.height, what).toBeGreaterThan(button.y - 8);
      }
      expect(await misplaced(panel, fold), what).toEqual([]);
      // What doesn't fit is reached by scrolling the panel itself.
      expect(await panel.evaluate((el) => el.scrollHeight - el.clientHeight), what).toBeGreaterThan(
        0,
      );
      await panel.evaluate((el) => el.scrollTo(0, el.scrollHeight));
      expect(await misplaced(panel, fold), what).toEqual([]);
      await page.getByTestId('presenter-more-close').tap();
    }
  }

  // Opened flat and folded with it open.
  await page.setViewportSize(SIZES[0]);
  const flat = await foldHalfOpen(page, { width: 1020, height: 650 });
  await page.getByTestId('presenter-more').tap();
  const fold = await foldHalfOpen(page, SIZES[0], 24);
  await expect
    .poll(async () => (await box(page, 'presenter-more-panel')).y)
    .toBeGreaterThanOrEqual(fold.lower);
  expect(flat.upper).toBeLessThan(fold.upper);
});

test('Window_WhenHalfOpenWithLargeText_ShouldReachEveryControlInMore', async ({ mount, page }) => {
  await open(mount, page);
  await page.evaluate(() => (document.documentElement.style.fontSize = '200%'));
  const panel = page.getByTestId('presenter-more-panel');
  for (const size of [
    { width: 841, height: 600 },
    { width: 1020, height: 650 },
  ]) {
    for (const foldWidth of [0, 24]) {
      const what = `${size.width}x${size.height}, fold ${foldWidth}`;
      const fold = await foldHalfOpen(page, size, foldWidth);
      await page.getByTestId('presenter-more').tap();
      const at = await box(page, 'presenter-more-panel');
      expect(at.y, what).toBeGreaterThanOrEqual(fold.lower);
      expect(at.y + at.height, what).toBeLessThanOrEqual(size.height);
      expect(at.height, what).toBeGreaterThanOrEqual(200);

      const controls = panel.locator('button');
      expect(await controls.count(), what).toBeGreaterThan(3);
      for (const control of await controls.all()) {
        // Whether a tap at its middle lands on it, once it is scrolled to.
        const reached = await control.evaluate((el) => {
          el.scrollIntoView({ block: 'end' });
          const { x, y, width, height } = el.getBoundingClientRect();
          return el.contains(document.elementFromPoint(x + width / 2, y + height / 2));
        });
        expect(reached, `${what}: ${await control.textContent()}`).toBe(true);
      }
      // Close stayed in view over all of that.
      await page.getByTestId('presenter-more-close').tap();
      await expect(panel).toHaveCount(0);
    }
  }
});

test('Window_WhenHalfOpenOnALowScreen_ShouldKeepNextsPictureUntilTheTextIsLarge', async ({
  mount,
  page,
}) => {
  const { hub, state } = await open(mount, page);
  const fold = await foldHalfOpen(page, TABLET_SIZES.duoSideways);
  const next = page.getByTestId('presenter-next');
  const picture = next.locator(':scope > div');
  // A poll's panel takes half of Next's width.
  for (const slide of [8, 9]) {
    hub.pushState({ ...state, seq: undefined, slide });
    await expect(page.getByTestId('poll-panel-state')).toHaveCount(slide === 9 ? 1 : 0);
    await expect(picture).toBeVisible();
    const shown = (await picture.boundingBox())!;
    expect(shown.width).toBeGreaterThanOrEqual(78);
    expect(shown.height).toBeGreaterThanOrEqual(44);
    const note = await box(page, 'presenter-next-note');
    expect(note.y).toBeGreaterThanOrEqual(shown.y + shown.height);
    // Nothing of Next is cut off by its cell.
    const cell = (await next.locator('xpath=..').boundingBox())!;
    expect(note.y + note.height).toBeLessThanOrEqual(cell.y + cell.height + 0.5);
    expect(await misplaced(next, fold)).toEqual([]);
  }

  await page.evaluate(() => void (document.documentElement.style.fontSize = '200%'));

  await expect(picture).toBeHidden();
});

test('Window_WhenHalfOpened_ShouldKeepTheNotesPlace', async ({ mount, page }) => {
  await open(mount, page);
  const body = page.getByTestId('presenter-notes-body');
  const node = await body.elementHandle();
  // The paragraph at the top of the box, which is what the window keeps in place.
  const atTop = () =>
    body.evaluate((el) => {
      const top = el.getBoundingClientRect().top + el.clientTop;
      return [...el.querySelectorAll('p, li')].findIndex(
        (part) => part.getBoundingClientRect().bottom > top + 1,
      );
    });
  // The window hears of a scroll a frame later.
  await body.evaluate(
    (el) =>
      new Promise((heard) => {
        el.addEventListener('scroll', () => requestAnimationFrame(heard), { once: true });
        el.scrollTo(0, 150);
      }),
  );
  const read = await atTop();
  expect(read).toBeGreaterThan(0);

  const fold = await foldHalfOpen(page, SIZES[0]);
  await expect
    .poll(async () => (await box(page, 'presenter-next')).y)
    .toBeGreaterThanOrEqual(fold.lower);

  expect(await body.evaluate((el, was) => el === was, node)).toBe(true);
  await expect.poll(atTop).toBe(read);
});

test('Window_WhenTheBrowserReportsNoFold_ShouldKeepTheNormalLayout', async ({ mount, page }) => {
  await open(mount, page);

  const bar = await box(page, 'presenter-top-bar');
  const now = await box(page, 'presenter-now');
  const notes = await box(page, 'presenter-notes');

  // The upright tablet: the bar on top, Now beside Next, the notes under them.
  expect(await page.evaluate(() => matchMedia('(vertical-viewport-segments: 2)').matches)).toBe(
    false,
  );
  expect(bar.y).toBe(0);
  expect(notes.y).toBeGreaterThan(now.y + now.height);
  expect((await box(page, 'presenter-next')).x).toBeGreaterThan(now.x + now.width);
});
