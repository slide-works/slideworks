import { expect, test } from '@playwright/experimental-ct-react';
import type { Locator, Page } from 'playwright/test';
import { AppRoutes } from '../../AppRoutes';
import { OPEN_PRESENTER_IDS } from '../../openResponses/presenter/testIds';
import { openPresenterWindow, presenterWindowRoute } from '../../test-support/openPresenterWindow';
import { fontsLoaded } from '../../test-support/phone';
import { stubQaControlApi } from '../../test-support/stubQaControlApi';
import { presenterView } from '../../test-support/fixtures/presenting';
import { TABLET_SIZES } from '../../test-support/tabletSizes';

// The tablet presenter window as one screen (SW-2019 T5): nothing but the notes and an open panel ever scrolls.

const deckId = presenterView().id;

// The smallest screen the rule calls a tablet; it may show one line of notes less.
const SIZES = { ...TABLET_SIZES, smallest: { width: 600, height: 481 } };
const leastLines = (name: string) => (name === 'smallest' ? 9 : 10);

type Mount = Parameters<Parameters<typeof test>[2]>[0]['mount'];

async function open(mount: Mount, page: Page) {
  await page.setViewportSize(TABLET_SIZES.ipad11Upright);
  const window = await openPresenterWindow(page, { longNotes: true, live: true });
  await stubQaControlApi(page, deckId);
  await page.route('**/api/decks/*/slides/*/response', (route) =>
    route.request().url().includes('/slides/7/')
      ? route.fulfill({
          json: {
            kind: 'open-text',
            phase: 'open',
            round: 'round_1',
            number: 1,
            revision: 4,
            results: 'live',
            opens: 'arrival',
            revealed: true,
            guests: 12,
            entries: Array.from({ length: 12 }, (_, i) => ({
              number: i + 1,
              text: `Answer number ${i + 1}`,
              hidden: false,
            })),
          },
        })
      : route.fulfill({ status: 404, json: {} }),
  );
  await mount(<AppRoutes />, presenterWindowRoute);
  await expect(page.getByTestId('live-chip-count')).toHaveText('7 joined');
  await fontsLoaded(page);
  return window;
}

// The media queries answer, and the window draws itself again, a frame after the size changes.
async function resize(page: Page, size: { width: number; height: number }) {
  await page.setViewportSize(size);
  await page.evaluate(
    () => new Promise((drawn) => requestAnimationFrame(() => requestAnimationFrame(drawn))),
  );
}

const rect = async (locator: Locator) => (await locator.boundingBox())!;
const box = (page: Page, testId: string) => rect(page.getByTestId(testId));

// How many whole lines of notes the box holds, from its inner height and the line height.
const noteLines = (page: Page) =>
  page.getByTestId('presenter-notes-body').evaluate((el) => {
    const style = getComputedStyle(el);
    const inner = el.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
    return Math.floor(inner / parseFloat(style.lineHeight));
  });

async function expectInViewport(page: Page, locator: Locator, what: string) {
  const { width, height } = page.viewportSize()!;
  const it = await rect(locator);
  expect(it.x, what).toBeGreaterThanOrEqual(0);
  expect(it.y, what).toBeGreaterThanOrEqual(0);
  expect(it.x + it.width, what).toBeLessThanOrEqual(width + 0.5);
  expect(it.y + it.height, what).toBeLessThanOrEqual(height + 0.5);
}

// Neither the page nor the grid between the bars has anything to scroll to, and nothing in the grid is past its edge.
async function expectOneScreen(page: Page, what: string) {
  const extra = await page.evaluate(() => {
    const root = document.documentElement;
    const grid = document.querySelector('[data-testid="presenter-now"]')!.parentElement!
      .parentElement!;
    return {
      page: [root.scrollHeight - root.clientHeight, root.scrollWidth - root.clientWidth],
      grid: [grid.scrollHeight - grid.clientHeight, grid.scrollWidth - grid.clientWidth],
    };
  });
  expect(extra, what).toEqual({ page: [0, 0], grid: [0, 0] });
  for (const id of ['presenter-now', 'presenter-next', 'presenter-next-button'])
    await expectInViewport(page, page.getByTestId(id), `${what} ${id}`);
}

// The words of Next are not cut off by the cell they are in.
async function expectNextWhole(page: Page, what: string) {
  const cut = await page
    .getByTestId('presenter-next')
    .evaluate(
      (el) => el.getBoundingClientRect().bottom - el.parentElement!.getBoundingClientRect().bottom,
    );
  expect(cut, what).toBeLessThanOrEqual(0.5);
}

// The box the open panel scrolls in.
const panelBox = (panel: Locator) =>
  panel.evaluate((el) => {
    const { x, y, width, height } = el.closest('section')!.parentElement!.getBoundingClientRect();
    return { x, y, width, height };
  });

test.use({ hasTouch: true });

// Two groups of the sizes, a test each to stay well inside the time limit. Both turn the screen as they go.
const SIZE_GROUPS = {
  iPads: Object.entries(SIZES).filter(([name]) => name.startsWith('ipad')),
  androidAndFolds: Object.entries(SIZES).filter(([name]) => !name.startsWith('ipad')),
};

for (const [group, sizes] of Object.entries(SIZE_GROUPS)) {
  test(`Screen_WhenOpenedAtEachTabletAndFoldSize_ShouldShowSlideAndNotesWithoutScrolling_${group}`, async ({
    mount,
    page,
  }) => {
    const { hub, state } = await open(mount, page);
    const notes = page.getByTestId('presenter-notes');

    for (const [name, size] of sizes) {
      await resize(page, size);
      await expectOneScreen(page, name);
      await expectNextWhole(page, name);
      await expectInViewport(page, notes, `${name} notes`);
      expect(await noteLines(page), name).toBeGreaterThanOrEqual(leastLines(name));
      for (const id of ['presenter-notes-smaller', 'presenter-notes-larger']) {
        const button = await box(page, id);
        expect(Math.min(button.width, button.height), `${name} ${id}`).toBeGreaterThanOrEqual(44);
      }

      const now = await box(page, 'presenter-now');
      const next = await box(page, 'presenter-next');
      const note = await box(page, 'presenter-notes');
      if (size.width > size.height) {
        // Notes on the right half at full height; Next under Now.
        expect(note.x, name).toBeGreaterThan(size.width / 2 - 1);
        expect(note.y, name).toBe(now.y);
        expect(next.y, name).toBeGreaterThan(now.y + now.height);
      } else {
        expect(now.width / (now.width + next.width), name).toBeCloseTo(0.6, 1);
        expect(next.y, name).toBe(now.y);
        expect(note.y, name).toBeGreaterThan(now.y + now.height);
        expect(note.width, name).toBeGreaterThan(size.width - 30);
      }
    }

    // Next drops its picture where less than 96 px is left under Now, and keeps its words.
    const picture = page.getByTestId('presenter-next').locator(':scope > div');
    await resize(page, TABLET_SIZES.duoSideways);
    await expect(picture).toBeHidden();
    await expect(page.getByTestId('presenter-next-label')).toBeInViewport({ ratio: 1 });
    await expect(page.getByTestId('presenter-next-note')).toBeInViewport({ ratio: 1 });
    await resize(page, TABLET_SIZES.ipad11Sideways);
    await expect(picture).toBeVisible();
    expect((await rect(picture)).width).toBe(120);

    // With the notes hidden, Now takes the room.
    const before = new Map<string, number>();
    for (const [name, size] of sizes) {
      await resize(page, size);
      before.set(name, (await box(page, 'presenter-now')).width);
    }
    await page.getByTestId('presenter-more').tap();
    await page.getByTestId('presenter-tool-notes').tap();
    await page.getByTestId('presenter-more-close').tap();
    await expect(notes).toHaveCount(0);
    for (const [name, size] of sizes) {
      await resize(page, size);
      await expectOneScreen(page, `${name} without notes`);
      await expectNextWhole(page, `${name} without notes`);
      const width = (await box(page, 'presenter-now')).width;
      expect(width, `${name} without notes`).toBeGreaterThan(before.get(name)! * 1.15);
    }
    await page.getByTestId('presenter-more').tap();
    await page.getByTestId('presenter-tool-notes').tap();
    await page.getByTestId('presenter-more-close').tap();

    // Black, with no audience window: the room may be looking at this very screen.
    await page.getByTestId('presenter-tool-black').tap();
    hub.pushState({ ...state, seq: undefined, black: true });
    const badge = page.getByTestId('presenter-black-badge');
    await expect(badge).toContainText('The slide is black for guests');
    await expect(badge).toContainText('Tap Blackout to bring the slide back');
    for (const [name, size] of sizes) {
      await resize(page, size);
      await expectOneScreen(page, `${name} black`);
      expect(
        await badge.evaluate((el) => el.scrollHeight - el.clientHeight),
        `${name} black`,
      ).toBeLessThanOrEqual(0);
    }

    const audience = { clientId: 'k-2', role: 'audience' as const, label: 'Projector' };
    hub.pushState({
      ...state,
      seq: undefined,
      black: true,
      connected: [...state.connected, audience],
    });
    await expect(badge).toContainText('Audience sees a black screen');

    // The audience window closes: its line takes height, and the notes keep most of theirs.
    hub.pushState({ ...state, seq: undefined });
    await expect(page.getByTestId('presenter-audience-closed')).toBeVisible();
    for (const [name, size] of sizes) {
      await resize(page, size);
      await expectOneScreen(page, `${name} with a message`);
      await expectNextWhole(page, `${name} with a message`);
      expect(await noteLines(page), `${name} with a message`).toBeGreaterThanOrEqual(7);
    }
  });
}

type Presenter = Awaited<ReturnType<typeof open>>;

const PANELS = [
  {
    name: 'poll',
    testId: 'poll-panel-state',
    show: async ({ hub, state }: Presenter) =>
      hub.pushState({ ...state, seq: undefined, slide: 9 }),
  },
  {
    name: 'answers',
    testId: OPEN_PRESENTER_IDS.panel,
    show: async ({ hub, state }: Presenter) =>
      hub.pushState({ ...state, seq: undefined, slide: 7 }),
  },
  {
    name: 'questions',
    testId: 'qa-panel',
    show: async ({ hub, state }: Presenter, page: Page) => {
      hub.pushState({ ...state, seq: undefined });
      await page.getByTestId('presenter-tool-questions').tap();
    },
  },
];

for (const panel of PANELS) {
  test(`Screen_WhenAPanelOpens_ShouldKeepTheNotesOnScreen_${panel.name}`, async ({
    mount,
    page,
  }) => {
    const presenter = await open(mount, page);
    const notes = page.getByTestId('presenter-notes');
    const body = page.getByTestId('presenter-notes-body');
    const node = await body.elementHandle();
    await body.evaluate((el) => el.scrollTo(0, 150));

    await resize(page, TABLET_SIZES.ipad11Upright);
    await panel.show(presenter, page);
    const shown = page.getByTestId(panel.testId);
    await expect(shown, panel.name).toBeVisible();

    for (const [name, size] of Object.entries(SIZES)) {
      const what = `${panel.name} ${name}`;
      await resize(page, size);
      await expectOneScreen(page, what);
      await expectNextWhole(page, what);
      await expectInViewport(page, notes, `${what} notes`);
      expect(await noteLines(page), what).toBeGreaterThanOrEqual(leastLines(name));

      // The panel's own box: on screen, clear of the notes and of Next.
      const cell = await panelBox(shown);
      const note = await box(page, 'presenter-notes');
      const next = await box(page, 'presenter-next');
      expect(cell.y + cell.height, what).toBeLessThanOrEqual(size.height);
      expect(cell.height, what).toBeGreaterThan(120);
      expect(cell.y, what).toBeGreaterThanOrEqual(next.y + next.height);
      if (size.width > size.height) {
        expect(cell.x + cell.width, what).toBeLessThanOrEqual(note.x);
        expect((await box(page, 'presenter-now')).y, what).toBe(next.y);
      } else {
        expect(cell.x, what).toBeGreaterThan(note.x + note.width);
        expect(cell.y, what).toBe(note.y);
      }
    }

    // With the notes hidden too.
    await resize(page, TABLET_SIZES.ipad11Upright);
    await page.getByTestId('presenter-more').tap();
    await page.getByTestId('presenter-tool-notes').tap();
    await page.getByTestId('presenter-more-close').tap();
    await expect(notes).toHaveCount(0);
    for (const [name, size] of Object.entries(SIZES)) {
      await resize(page, size);
      await expectOneScreen(page, `${panel.name} ${name} without notes`);
      await expectNextWhole(page, `${panel.name} ${name} without notes`);
      // The panel scrolls inside its own box, which is all on screen.
      const cell = await panelBox(shown);
      expect(cell.y + cell.height, `${panel.name} ${name} without notes`).toBeLessThanOrEqual(
        size.height,
      );
      expect(cell.height, `${panel.name} ${name} without notes`).toBeGreaterThan(90);
      expect((await rect(shown)).y, `${panel.name} ${name} without notes`).toBeGreaterThanOrEqual(
        cell.y,
      );
    }
    await resize(page, TABLET_SIZES.ipad11Upright);
    await page.getByTestId('presenter-more').tap();
    await page.getByTestId('presenter-tool-notes').tap();
    await page.getByTestId('presenter-more-close').tap();

    // Once is enough: a panel opening and closing moves the notes and draws nothing anew.
    if (panel.name !== 'questions') return;
    await page.getByTestId('presenter-tool-questions').tap();
    await expect(page.getByTestId('qa-panel')).toHaveCount(0);
    // The notes box has its new size a frame later; a scroll before that is taken for the resize's own.
    await resize(page, TABLET_SIZES.ipad11Upright);
    const kept = (await body.elementHandle())!;
    await kept.evaluate((el) => el.scrollTo(0, 150));
    await page.getByTestId('presenter-tool-questions').tap();
    await expect(page.getByTestId('qa-panel')).toBeVisible();
    expect(await kept.evaluate((el) => el.isConnected && el.scrollTop)).toBe(150);
    expect(node).not.toBeNull();
  });
}

test('Overview_WhenOpen_ShouldLeaveMoreInReachAndTheSlideAfterClosing', async ({ mount, page }) => {
  await open(mount, page);
  const overview = page.getByTestId('overview');
  const close = page.getByRole('button', { name: 'Close the overview' });

  for (const [name, size] of Object.entries(SIZES)) {
    await resize(page, size);
    await page.getByTestId('presenter-tool-overview').tap();
    await expect(overview).toBeVisible();

    const more = await box(page, 'presenter-more');
    const onTop = await page.evaluate(
      ({ x, y }) =>
        document.elementFromPoint(x, y)?.closest('[data-testid]')?.getAttribute('data-testid'),
      { x: more.x + more.width / 2, y: more.y + more.height / 2 },
    );
    expect(onTop, name).toBe('presenter-more');

    const room = await rect(overview);
    const at = await rect(close);
    expect(at.y, name).toBeGreaterThanOrEqual(room.y);
    expect(room.x + room.width - (at.x + at.width), name).toBeLessThan(32);
    // It stays there when the slides are scrolled.
    await overview.evaluate((el) => el.scrollTo(0, el.scrollHeight));
    expect((await rect(close)).y, name).toBeCloseTo(at.y, 0);

    await close.tap();
    await expect(overview).toHaveCount(0);
    await expectOneScreen(page, name);
  }
});

test('Screen_WhenASlideNumberIsTyped_ShouldNotCoverNext', async ({ mount, page }) => {
  await open(mount, page);
  const typed = page.getByTestId('typed-slide');
  for (const [name, size] of Object.entries(SIZES)) {
    await resize(page, size);
    await page.keyboard.press('1');
    const number = await rect(typed);
    for (const id of ['presenter-next', 'presenter-next-button']) {
      const next = await box(page, id);
      const apart =
        number.x >= next.x + next.width ||
        number.x + number.width <= next.x ||
        number.y >= next.y + next.height ||
        number.y + number.height <= next.y;
      expect(apart, `${name} ${id}`).toBe(true);
    }
    await page.keyboard.press('Escape');
    await expect(typed).toHaveCount(0);
  }
});

test('Screen_WhenTurnedWhileTyping_ShouldKeepFocusAndText', async ({ mount, page }) => {
  await open(mount, page);
  const body = page.getByTestId('presenter-notes-body');
  const notes = (await body.elementHandle())!;
  await notes.evaluate((el) => el.scrollTo(0, 150));
  await page.getByTestId('presenter-more').tap();
  await page.getByTestId('talk-length').tap();
  const minutes = page.getByTestId('talk-length-minutes');
  await minutes.fill('45');
  await minutes.focus();
  const field = (await minutes.elementHandle())!;

  for (const size of [
    TABLET_SIZES.ipad11Sideways,
    TABLET_SIZES.fold8Upright,
    TABLET_SIZES.duoSideways,
  ]) {
    await resize(page, size);
    await expect(minutes).toBeFocused();
    await expect(minutes).toHaveValue('45');
    expect(await field.evaluate((el) => el === document.activeElement)).toBe(true);
    expect(await notes.evaluate((el) => el.isConnected && el.scrollTop)).toBe(150);
  }
});

test('Screen_WhenThePresentationIsConnected_ShouldKeepTheScreenAwake', async ({ mount, page }) => {
  await page.addInitScript(() => {
    const held = { now: 0 };
    Object.assign(window, { wakeLocks: held });
    Object.defineProperty(navigator, 'wakeLock', {
      configurable: true,
      value: {
        request: async () => {
          held.now += 1;
          return Object.assign(new EventTarget(), {
            release: async () => {
              held.now -= 1;
            },
          });
        },
      },
    });
  });
  await open(mount, page);

  await expect
    .poll(() => page.evaluate(() => (window as unknown as { wakeLocks: object }).wakeLocks))
    .toEqual({ now: 1 });
});

test.describe('with a mouse', () => {
  test.use({ hasTouch: false });

  test('Screen_WhenUsedWithAMouseAt1280And900_ShouldKeepTheOldLayout', async ({ mount, page }) => {
    await open(mount, page);

    await page.setViewportSize({ width: 1280, height: 800 });
    let now = await box(page, 'presenter-now');
    let next = await box(page, 'presenter-next');
    let notes = await box(page, 'presenter-notes');
    expect(next.x).toBeGreaterThan(now.x + now.width);
    expect(notes.x).toBe(next.x);
    expect(notes.y).toBe(next.y + next.height + 16);
    expect(now.x).toBe(16);

    await page.setViewportSize({ width: 900, height: 800 });
    now = await box(page, 'presenter-now');
    next = await box(page, 'presenter-next');
    notes = await box(page, 'presenter-notes');
    expect(now.width).toBe(868);
    expect(next.width).toBe(868);
    expect(next.y).toBe(now.y + now.height + 16);
    expect(notes.y).toBe(next.y + next.height + 16);
    await expect(page.getByTestId('presenter-previous')).toHaveCount(1);
  });
});
