import { test, expect } from '@playwright/experimental-ct-react';
import type { Locator, Page } from 'playwright/test';
import { AppRoutes } from '../AppRoutes';
import { presentationState, presenterView } from '../test-support/fixtures/presenting';
import { openPresenterWindow } from '../test-support/openPresenterWindow';

// Paragraphs of very different lengths, so a change of width moves every one of them.
const sentence = 'and then say why the smaller slice reaches a customer sooner';
const paragraphs = (name: string) =>
  Array.from(
    { length: 30 },
    (_, at) =>
      `${name} ${at}: ${Array(1 + (at % 4))
        .fill(sentence)
        .join(', ')}.`,
  );
const PROSE = paragraphs('Point').join('\n');
const LIST = ['Before the list.', ...paragraphs('Item').map((line) => `- ${line}`)].join('\n');

function viewWith(notes: string) {
  const view = presenterView();
  return { ...view, slides: view.slides.map((slide) => ({ ...slide, notes })) };
}

const PAGES = {
  remote: { path: 'remote', box: 'speaker-notes' },
  window: { path: 'present', box: 'presenter-notes-body' },
};
type PageName = keyof typeof PAGES;

const routeOf = (name: PageName) => ({
  hooksConfig: {
    route:
      name === 'remote' ? `/remote/${presenterView().id}` : `/decks/${presenterView().id}/present`,
  },
});

const frames = (page: Page) =>
  page.evaluate(async () => {
    for (let at = 0; at < 4; at++) await new Promise((done) => requestAnimationFrame(done));
  });

async function notesBox(page: Page, name: PageName) {
  const box = page.getByTestId(PAGES[name].box);
  await expect(box.locator('p, li').first()).toBeVisible();
  // Safari has no scroll anchoring, so Chromium's may not do the work here.
  await box.evaluate((element) => (element.style.overflowAnchor = 'none'));
  await page.evaluate(() => document.fonts.ready);
  await frames(page);
  return box;
}

// The part at the top of the box, and how far into it the box's edge is.
const topOf = (box: Locator) =>
  box.evaluate((element) => {
    const edge = element.getBoundingClientRect().top + element.clientTop;
    const parts = [...element.querySelectorAll('p, li')];
    const at = parts.findIndex((part) => part.getBoundingClientRect().bottom > edge + 1);
    const { top, height } = parts[at].getBoundingClientRect();
    return {
      text: parts[at].textContent!.split(':')[0],
      into: (edge - top) / height,
      scrollTop: element.scrollTop,
    };
  });

// The person scrolls a quarter of the way into a part.
async function scrollToPart(page: Page, box: Locator, at: number) {
  await box.evaluate((element, index) => {
    const part = element.querySelectorAll('p, li')[index].getBoundingClientRect();
    const edge = element.getBoundingClientRect().top + element.clientTop;
    element.scrollTop += part.top - edge + part.height / 4;
  }, at);
  await frames(page);
}

async function turn(page: Page, box: Locator, size: { width: number; height: number }) {
  await page.setViewportSize(size);
  await frames(page);
  await expect(box).toBeVisible();
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
}

const FOLDED = { width: 344, height: 882 };
const UNFOLDED = { width: 882, height: 700 };
const UPRIGHT = { width: 820, height: 1180 };
const SIDEWAYS = { width: 1180, height: 820 };

async function finger(page: Page) {
  const touch = await page.context().newCDPSession(page);
  return (
    type: 'touchStart' | 'touchMove' | 'touchEnd',
    ...points: (readonly [number, number])[]
  ) =>
    touch.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: points.map(([x, y], id) => ({ x, y, id })),
    });
}

const middleOf = async (box: Locator) => {
  const { x, y, width, height } = (await box.boundingBox())!;
  return [x + width / 2, y + height / 2] as const;
};

const scrollTop = (box: Locator) => box.evaluate((element) => element.scrollTop);

const TURNS = [
  { name: 'remote', touch: true, from: FOLDED, to: UNFOLDED },
  { name: 'remote', touch: true, from: UPRIGHT, to: SIDEWAYS },
  { name: 'window', touch: true, from: UPRIGHT, to: SIDEWAYS },
  { name: 'window', touch: false, from: SIDEWAYS, to: UNFOLDED },
] as const;

for (const { name, touch, from, to } of TURNS) {
  test.describe(`${name} ${from.width} to ${to.width}`, () => {
    test.use({ hasTouch: touch });

    test('Notes_WhenTheWidthChanges_ShouldKeepTheSameParagraphAtTheTop', async ({
      mount,
      page,
    }) => {
      await page.setViewportSize(from);
      await openPresenterWindow(page, { view: viewWith(PROSE) });
      await mount(<AppRoutes />, routeOf(name));
      const box = await notesBox(page, name);
      await scrollToPart(page, box, 12);
      const width = (await box.boundingBox())!.width;

      await turn(page, box, to);

      expect((await box.boundingBox())!.width).not.toBe(width);
      const top = await topOf(box);
      expect(top.text).toBe('Point 12');
      expect(top.into).toBeCloseTo(0.25, 1);
    });
  });
}

test.describe('on a foldable', () => {
  test.use({ hasTouch: true, viewport: FOLDED });

  test('Notes_WhenTheTopIsInsideALongList_ShouldKeepTheSameItem', async ({ mount, page }) => {
    await openPresenterWindow(page, { view: viewWith(LIST) });
    await mount(<AppRoutes />, routeOf('remote'));
    const box = await notesBox(page, 'remote');
    // The first part is the paragraph above the list.
    await scrollToPart(page, box, 14);

    await turn(page, box, UNFOLDED);

    expect((await topOf(box)).text).toBe('Item 13');
  });

  test('Notes_WhenTurnedBackAndForth_ShouldNotDrift', async ({ mount, page }) => {
    await openPresenterWindow(page, { view: viewWith(PROSE) });
    await mount(<AppRoutes />, routeOf('remote'));
    const box = await notesBox(page, 'remote');
    // So near the end that the larger box can't scroll that far.
    await scrollToPart(page, box, 27);
    const before = await topOf(box);

    for (let at = 0; at < 10; at++) {
      await turn(page, box, UNFOLDED);
      await turn(page, box, FOLDED);
    }

    const after = await topOf(box);
    expect(after.text).toBe(before.text);
    expect(Math.abs(after.scrollTop - before.scrollTop)).toBeLessThanOrEqual(1);
  });

  test('Notes_WhenAtTheVeryTop_ShouldStayThere', async ({ mount, page }) => {
    await openPresenterWindow(page, { view: viewWith(PROSE) });
    await mount(<AppRoutes />, routeOf('remote'));
    const box = await notesBox(page, 'remote');
    await scrollToPart(page, box, 8);
    await box.evaluate((element) => (element.scrollTop = 0));
    await frames(page);

    await turn(page, box, UNFOLDED);

    expect(await box.evaluate((element) => element.scrollTop)).toBe(0);
  });
});

test.describe('on a tablet', () => {
  test.use({ hasTouch: true, viewport: UPRIGHT });

  for (const [from, to] of [
    ['remote', 'window'],
    ['window', 'remote'],
  ] as const) {
    test(`Notes_WhenTheOtherPageOpens_ShouldStartAtTheSameParagraph from the ${from}`, async ({
      mount,
      page,
    }) => {
      await openPresenterWindow(page, { view: viewWith(PROSE) });
      const first = await mount(<AppRoutes />, routeOf(from));
      await scrollToPart(page, await notesBox(page, from), 11);
      await first.unmount();

      await mount(<AppRoutes />, routeOf(to));

      expect((await topOf(await notesBox(page, to))).text).toBe('Point 11');
    });
  }

  test('Notes_WhenTheSlideChanges_ShouldStartAtTheTop', async ({ mount, page }) => {
    const { hub, state } = await openPresenterWindow(page, { view: viewWith(PROSE) });
    await mount(<AppRoutes />, routeOf('remote'));
    const box = await notesBox(page, 'remote');
    await scrollToPart(page, box, 11);

    hub.pushState(presentationState({ ...state, seq: state.seq + 10, slide: state.slide + 1 }));

    await expect(box).toHaveAttribute('data-slide', String(state.slide + 1));
    await expect.poll(() => box.evaluate((element) => element.scrollTop)).toBe(0);
  });

  for (const name of ['remote', 'window'] as const) {
    test(`Notes_WhenTheSlideChangesUnderAThumb_ShouldStartAtTheTop on the ${name}`, async ({
      mount,
      page,
    }) => {
      const { hub, state } = await openPresenterWindow(page, { view: viewWith(PROSE) });
      await mount(<AppRoutes />, routeOf(name));
      const box = await notesBox(page, name);
      await scrollToPart(page, box, 11);
      const touch = await finger(page);
      await touch('touchStart', await middleOf(box));

      for (const next of [1, 2]) {
        hub.pushState(
          presentationState({ ...state, seq: state.seq + 10 * next, slide: state.slide + next }),
        );
        await expect.poll(() => scrollTop(box)).toBe(0);
        if (next === 1) await touch('touchEnd');
        await frames(page);
        expect(await scrollTop(box)).toBe(0);
      }
    });
  }

  test('Notes_WhenTurnedUnderAThumb_ShouldKeepTheSameParagraphOnceItLifts', async ({
    mount,
    page,
  }) => {
    await openPresenterWindow(page, { view: viewWith(PROSE) });
    await mount(<AppRoutes />, routeOf('remote'));
    const box = await notesBox(page, 'remote');
    await scrollToPart(page, box, 12);
    const touch = await finger(page);
    const [x, y] = await middleOf(box);
    const header = await middleOf(page.getByTestId('speaker-next'));
    // A second finger elsewhere stays down when the one on the notes lifts.
    await touch('touchStart', [x, y], header);
    await turn(page, box, SIDEWAYS);

    // The one on the notes lifts, the other stays.
    await touch('touchEnd', [x, y]);
    await frames(page);

    expect((await topOf(box)).text).toBe('Point 12');
    await turn(page, box, UPRIGHT);
    expect((await topOf(box)).text).toBe('Point 12');
    await touch('touchEnd');
  });

  test('Notes_WhenTheSlideChangesDuringAFlick_ShouldStartAtTheTop', async ({ mount, page }) => {
    const { hub, state } = await openPresenterWindow(page, { view: viewWith(PROSE) });
    await mount(<AppRoutes />, routeOf('remote'));
    const box = await notesBox(page, 'remote');
    const [x, y] = await middleOf(box);
    const session = await page.context().newCDPSession(page);
    // The times are given, so that a busy machine still sees a fast finger.
    const start = (performance.timeOrigin + performance.now()) / 1000;
    for (let step = 0; step <= 6; step++)
      await session.send('Input.dispatchTouchEvent', {
        type: step === 0 ? 'touchStart' : step === 6 ? 'touchEnd' : 'touchMove',
        touchPoints: step === 6 ? [] : [{ x, y: y + 100 - step * 40 }],
        timestamp: start + step * 0.012,
      });
    // Further than the finger went, so it is still running on.
    await expect.poll(() => scrollTop(box), { intervals: [10] }).toBeGreaterThan(200);

    hub.pushState(presentationState({ ...state, seq: state.seq + 10, slide: state.slide + 1 }));

    await expect(box).toHaveAttribute('data-slide', String(state.slide + 1));
    await page.waitForTimeout(1000);
    expect(await scrollTop(box)).toBe(0);
  });

  test('Notes_WhenTheDeckIsOpenedAgainLater_ShouldStartAtTheTop', async ({ mount, page }) => {
    await openPresenterWindow(page, { view: viewWith(PROSE) });
    const first = await mount(<AppRoutes />, routeOf('remote'));
    await scrollToPart(page, await notesBox(page, 'remote'), 11);
    // A reload doesn't unmount, so leaving the page keeps the time too.
    await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide')));
    const stored = await page.evaluate(() => Object.values({ ...sessionStorage }).join());
    expect(stored).toContain('"left":');
    await first.unmount();
    await page.evaluate(() => {
      const now = performance.now.bind(performance);
      performance.now = () => now() + 2 * 60_000;
    });

    await mount(<AppRoutes />, routeOf('window'));

    expect(await scrollTop(await notesBox(page, 'window'))).toBe(0);
  });

  test('Notes_WhenEditedInBetween_ShouldStartAtTheNearestPartThatExists', async ({
    mount,
    page,
  }) => {
    await openPresenterWindow(page, { view: viewWith(PROSE) });
    const first = await mount(<AppRoutes />, routeOf('remote'));
    await scrollToPart(page, await notesBox(page, 'remote'), 25);
    await first.unmount();
    const shorter = viewWith(paragraphs('Point').slice(0, 20).join('\n'));
    await page.route(`**/api/decks/${shorter.id}/presenter`, (route) =>
      route.fulfill({ json: shorter }),
    );

    await mount(<AppRoutes />, routeOf('remote'));
    const box = await notesBox(page, 'remote');

    // Part 25 is gone: the last one is as near the top as the box can scroll it.
    const { scrollTop, end, last } = await box.evaluate((element) => ({
      scrollTop: element.scrollTop,
      end: element.scrollHeight - element.clientHeight,
      last: element.querySelector('p:last-of-type')!.textContent!.split(':')[0],
    }));
    expect(last).toBe('Point 19');
    expect(Math.abs(scrollTop - end)).toBeLessThanOrEqual(1);
  });

  test('Notes_WhenTheTextSizeChanges_ShouldKeepTheSameParagraphAtTheTop', async ({
    mount,
    page,
  }) => {
    await openPresenterWindow(page, { view: viewWith(PROSE) });
    await mount(<AppRoutes />, routeOf('window'));
    const box = await notesBox(page, 'window');
    await scrollToPart(page, box, 12);

    for (let at = 0; at < 3; at++) {
      await page.getByRole('button', { name: 'Larger notes' }).click();
      await frames(page);
    }

    expect((await topOf(box)).text).toBe('Point 12');
  });
});
