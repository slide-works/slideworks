import { test, expect } from '@playwright/experimental-ct-react';
import type { Locator, Page } from 'playwright/test';
import { createI18n } from '@slideworks/core/i18n/i18n';
import { AppRoutes } from '../../AppRoutes';
import type { AudienceFile, AudienceState } from '../../guest/audienceEvents';
import { GUEST_LAYOUT_KEY } from '../../guest/layout/guestLayout';
import { GUEST_TEST_IDS } from '../../guest/testIds';
import { QA_TABS_TEST_IDS } from '../../qa/testIds';
import type { QaRoom } from '../../qa/types';
import { guestView } from '../../test-support/fixtures/guestStates';
import { qaRoom, guestQuestions } from '../../test-support/fixtures/qaStates';
import { deckFiles } from '../../test-support/fixtures/screens';
import { stubApi } from '../../test-support/stubApi';
import { stubDeckHub } from '../../test-support/stubDeckHub';
import { stubQuestionsApi } from '../../test-support/stubQuestionsApi';
import { GUEST_FILE_TEST_IDS as FILES } from './testIds';

// A guest gets the files handed out during the talk (SW-569 C10): on their slide and in the Files tab, over the whole
// guest page, and the focus stays on the screen when a row goes away. The tabs' own rules are in guestFilesTab.spec.tsx.
const PHONE = { width: 360, height: 740 };
const TWO_PANES = { width: 890, height: 626 };

test.beforeEach(async ({ page }) => {
  await page.setViewportSize(PHONE);
  await page.evaluate(() => localStorage.clear());
});

type Mount = Parameters<Parameters<typeof test>[2]>[0]['mount'];

// The first goes with the slide on screen, the second doesn't.
const [WORKSHEET, BUDGET] = deckFiles.audienceFiles as [AudienceFile, AudienceFile];
const HERE: AudienceFile[] = [
  { ...WORKSHEET, id: 'df_a', name: 'agenda.pdf' },
  { ...WORKSHEET, id: 'df_b', name: 'brief.pdf' },
  { ...WORKSHEET, id: 'df_c', name: 'canvas.pdf' },
];
const [A, B, C] = HERE as [AudienceFile, AudienceFile, AudienceFile];
const away = (file: AudienceFile) => ({ ...file, here: false });

// The whole guest page over the stub hub. `push` sends the room its next state: other files, or another slide.
async function follow(
  page: Page,
  mount: Mount,
  {
    files,
    room = qaRoom('off'),
    inApp = false,
  }: { files: AudienceFile[]; room?: QaRoom; inApp?: boolean },
) {
  if (inApp)
    await page.addInitScript(() => {
      Object.assign(window, { slideWorksApp: {} });
    });
  const view = guestView('live');
  let state: AudienceState = { ...view.state, room, files: files.length ? files : undefined };
  const hub = await stubDeckHub(page, { audience: { state } });
  await stubApi(page, { '/api/join/482913': { json: { ...view, state } } });
  if (room.questions !== 'off') await stubQuestionsApi(page, { view: guestQuestions('view') });
  await mount(<AppRoutes />, { hooksConfig: { route: '/j/482913' } });
  await expect(page.getByTestId(GUEST_TEST_IDS.following)).toBeVisible({ timeout: 15_000 });
  await expect.poll(() => hub.audienceJoins.length, { timeout: 15_000 }).toBeGreaterThan(0);
  const push = (next: AudienceFile[], slide = state.current!.index) => {
    state = {
      ...state,
      seq: state.seq + 1,
      current: { ...state.current!, index: slide },
      files: next.length ? next : undefined,
    };
    hub.pushAudienceEvent(state);
  };
  return { hub, push, slide: view.state.current!.index };
}

const card = (page: Page) => page.getByTestId(FILES.card);
const panel = (page: Page) => page.getByTestId(FILES.panel);
const filesTab = (page: Page) => page.getByTestId(FILES.tab);
const slideTab = (page: Page) => page.getByTestId(QA_TABS_TEST_IDS.slideTab);
const slideStart = (page: Page) => page.getByTestId(FILES.slideStart);
const names = (page: Page, where: 'card' | 'panel') =>
  (where === 'card' ? card(page) : panel(page)).getByTestId(FILES.name);
const get = (page: Page, where: 'card' | 'panel', name: string) =>
  (where === 'card' ? card(page) : panel(page)).locator(
    `[data-testid="${FILES.get}"][aria-label="Get ${name}"]`,
  );
const progress = (page: Page) => page.getByTestId(GUEST_TEST_IDS.progress);

test('a file arriving shows on its slide and in the tab', async ({ mount, page }) => {
  const { push } = await follow(page, mount, { files: [] });
  await expect(page.getByTestId(GUEST_TEST_IDS.slide)).toBeVisible();
  await expect(card(page)).toHaveCount(0);
  await expect(filesTab(page)).toHaveCount(0);

  push([WORKSHEET, BUDGET]);

  await expect(card(page)).toContainText('For this slide');
  await expect(names(page, 'card')).toHaveText([WORKSHEET.name]);
  await expect(get(page, 'card', WORKSHEET.name)).toBeVisible();
  await filesTab(page).click();
  await expect(names(page, 'panel')).toHaveText([WORKSHEET.name, BUDGET.name]);
  await expect(get(page, 'panel', BUDGET.name)).toBeVisible();
});

test('going on and coming back keeps the tab’s list', async ({ mount, page }) => {
  const { push, slide } = await follow(page, mount, { files: [WORKSHEET, BUDGET] });
  await filesTab(page).click();
  await expect(names(page, 'panel')).toHaveText([WORKSHEET.name, BUDGET.name]);
  await expect(card(page)).toHaveCount(1);

  push([away(WORKSHEET), BUDGET], slide + 1);

  await expect(progress(page)).toContainText(`${slide + 1} /`);
  await expect(card(page)).toHaveCount(0);
  await expect(names(page, 'panel')).toHaveText([WORKSHEET.name, BUDGET.name]);

  push([WORKSHEET, BUDGET], slide);

  await expect(progress(page)).toContainText(`${slide} /`);
  await expect(names(page, 'card')).toHaveText([WORKSHEET.name]);
  await expect(names(page, 'panel')).toHaveText([WORKSHEET.name, BUDGET.name]);
});

test('a phone makes no request when a file is handed out', async ({ mount, page }) => {
  const seen: string[] = [];
  page.on('request', (request) => {
    const { pathname } = new URL(request.url());
    if (pathname.includes('/api/')) seen.push(pathname);
  });
  await page.route('**/api/probe/*', (route) => route.fulfill({ status: 204 }));
  const { push } = await follow(page, mount, { files: [] });
  await expect(page.getByTestId(GUEST_TEST_IDS.slide)).toBeVisible();
  await page.evaluate(() => fetch('/api/probe/before'));
  // The collector has the page's own read of the talk as well as the probe.
  await expect.poll(() => seen).toContain('/api/probe/before');
  expect(seen).toContain('/api/join/482913');
  const before = seen.length;

  push([WORKSHEET, BUDGET]);
  await expect(card(page)).toBeVisible();
  await filesTab(page).click();
  await expect(names(page, 'panel')).toHaveCount(2);

  await page.evaluate(() => fetch('/api/probe/after'));
  await expect.poll(() => seen.slice(before)).toContain('/api/probe/after');
  expect(seen.slice(before)).toEqual(['/api/probe/after']);
});

for (const questions of ['off', 'open'] as const) {
  test(`the slide going on with a card’s Get focused leaves the focus at the slide, questions ${questions}`, async ({
    mount,
    page,
  }) => {
    const { push, slide } = await follow(page, mount, {
      files: [WORKSHEET, BUDGET],
      room: qaRoom(questions),
    });
    await get(page, 'card', WORKSHEET.name).focus();
    await expect(get(page, 'card', WORKSHEET.name)).toBeFocused();

    push([away(WORKSHEET), BUDGET], slide + 1);

    await expect(card(page)).toHaveCount(0);
    await expect(slideStart(page)).toBeFocused();
    await expect(slideStart(page)).toHaveText('Slide');
    // The next Tab goes on from there, and the marker goes with the focus.
    await page.keyboard.press('Tab');
    await expect(slideStart(page)).toHaveCount(0);
    expect(await page.evaluate(() => document.activeElement === document.body)).toBe(false);
  });
}

test('the next slide’s own files don’t take the focus of the one that went', async ({
  mount,
  page,
}) => {
  const { push, slide } = await follow(page, mount, { files: [WORKSHEET, away(BUDGET)] });
  await get(page, 'card', WORKSHEET.name).focus();

  push([away(WORKSHEET), { ...BUDGET, here: true }], slide + 1);

  await expect(names(page, 'card')).toHaveText([BUDGET.name]);
  await expect(slideStart(page)).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(get(page, 'card', BUDGET.name)).toBeFocused();
});

for (const where of ['card', 'panel'] as const) {
  test(`a focused file taken away gives the focus to the next row, in the ${where}`, async ({
    mount,
    page,
  }) => {
    const { push } = await follow(page, mount, { files: HERE });
    if (where === 'panel') await filesTab(page).click();
    await get(page, where, A.name).focus();

    // The row after it goes too, so the next one that stays is the third.
    push([C]);

    await expect(names(page, where)).toHaveText([C.name]);
    await expect(get(page, where, C.name)).toBeFocused();
    await expect(slideStart(page)).toHaveCount(0);
  });

  test(`a slide keeping a later file keeps the focus in the ${where}`, async ({ mount, page }) => {
    const { push, slide } = await follow(page, mount, { files: HERE });
    if (where === 'panel') await filesTab(page).click();
    await get(page, where, B.name).focus();

    push([away(A), away(B), C], slide + 1);

    await expect(progress(page)).toContainText(`${slide + 1} /`);
    // The tab keeps every file, so the focus stays; the card's row went, so it moves on.
    await expect(get(page, where, where === 'card' ? C.name : B.name)).toBeFocused();
  });
}

test('the last row taken away: the card leaves the focus at the slide', async ({ mount, page }) => {
  const { push } = await follow(page, mount, { files: HERE });
  await get(page, 'card', C.name).focus();

  push([A, B]);

  await expect(names(page, 'card')).toHaveText([A.name, B.name]);
  await expect(slideStart(page)).toBeFocused();
});

test('the last row taken away: the Files tab’s list takes the focus', async ({ mount, page }) => {
  const { push } = await follow(page, mount, { files: HERE });
  await filesTab(page).click();
  await get(page, 'panel', C.name).focus();

  push([A, B]);

  await expect(names(page, 'panel')).toHaveText([A.name, B.name]);
  const list = panel(page).getByTestId(FILES.list);
  await expect(list).toBeFocused();
  await expect(list).toHaveAccessibleName('Files');
  await page.keyboard.press('Tab');
  await expect(get(page, 'panel', A.name)).toBeFocused();
});

test('a row going leaves a focus that is somewhere else alone', async ({ mount, page }) => {
  const { push } = await follow(page, mount, { files: HERE });
  await get(page, 'card', A.name).focus();
  await slideTab(page).focus();

  push([B, C]);

  await expect(names(page, 'card')).toHaveText([B.name, C.name]);
  await expect(slideTab(page)).toBeFocused();
  await expect(slideStart(page)).toHaveCount(0);
});

test('in two panes every file going from under Files and a card’s Get lands on the Slide side', async ({
  mount,
  page,
}) => {
  await page.setViewportSize(TWO_PANES);
  const { push } = await follow(page, mount, { files: HERE });
  await filesTab(page).click();
  await get(page, 'card', A.name).focus();

  push([]);

  await expect(filesTab(page)).toHaveCount(0);
  await expect(slideStart(page)).toHaveCount(1);
  await expect(slideStart(page)).toBeFocused();
});

for (const where of ['card', 'panel'] as const) {
  test(`a file renamed, replaced or moved keeps the focus on its Get, in the ${where}`, async ({
    mount,
    page,
  }) => {
    const { push } = await follow(page, mount, { files: HERE });
    if (where === 'panel') await filesTab(page).click();
    await get(page, where, A.name).focus();

    const renamed = { ...A, name: 'zz-agenda.pdf', size: '3 MB' };
    push([B, C, renamed]);

    await expect(names(page, where)).toHaveText([B.name, C.name, renamed.name]);
    await expect(get(page, where, renamed.name)).toBeFocused();
    await expect(
      (where === 'card' ? card(page) : panel(page)).getByTestId(FILES.size).last(),
    ).toHaveText('3 MB');
    // The same file under a new name is not news. The line is filled a frame after its render, so frames pass first.
    await page.evaluate(
      () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
    );
    const news = page.getByRole('status').filter({ hasText: 'New file' });
    await expect(news).toHaveCount(0);
    // A file that is new is said, so the line was there to be filled.
    push([B, C, renamed, BUDGET]);
    await expect(news).toHaveText(`New file: ${BUDGET.name}`);
  });
}

const LINK = '**/api/join/482913/files/*/link';
const refused = { status: 404, json: { error: 'file_not_found', message: 'x' } };

test('a file taken away while its tap is being answered just leaves the list', async ({
  mount,
  page,
}) => {
  const errors: Error[] = [];
  page.on('pageerror', (error) => errors.push(error));
  let answer = () => {};
  const held = new Promise<void>((resolve) => (answer = resolve));
  const { push } = await follow(page, mount, { files: HERE, inApp: true });
  await page.route(LINK, async (route) => {
    await held;
    await route.fulfill(refused);
  });
  await filesTab(page).click();
  const asked = page.waitForRequest(LINK);
  await get(page, 'panel', A.name).click();
  await asked;

  push([B, C]);
  await expect(get(page, 'panel', B.name)).toBeFocused();
  const answered = page.waitForResponse(LINK);
  answer();
  await answered;

  await expect(names(page, 'panel')).toHaveText([B.name, C.name]);
  await expect(page.getByTestId(FILES.error)).toHaveCount(0);
  await expect(get(page, 'panel', B.name)).toBeFocused();
  expect(errors).toEqual([]);
});

test('a refused tap says so, and the file then leaves the list with the focus moving on', async ({
  mount,
  page,
}) => {
  const { push } = await follow(page, mount, { files: HERE, inApp: true });
  await page.route(LINK, (route) => route.fulfill(refused));
  await get(page, 'card', A.name).click();
  await expect(card(page).getByTestId(FILES.error)).toHaveText('That file is no longer available.');

  push([B, C]);

  await expect(names(page, 'card')).toHaveText([B.name, C.name]);
  await expect(page.getByTestId(FILES.error)).toHaveCount(0);
  await expect(get(page, 'card', B.name)).toBeFocused();
});

test('Get tapped twice quickly asks for one link', async ({ mount, page }) => {
  const asked: string[] = [];
  let answer = () => {};
  const held = new Promise<void>((resolve) => (answer = resolve));
  await follow(page, mount, { files: HERE, inApp: true });
  await page.route(LINK, async (route) => {
    asked.push(route.request().url());
    await held;
    await route.fulfill({ json: { url: '/api/join/downloads/t1' } });
  });
  await page.route('**/api/join/downloads/t1', (route) => route.fulfill({ status: 204 }));

  await get(page, 'card', A.name).dblclick();
  await expect(get(page, 'card', A.name)).toHaveAttribute('aria-busy', 'true');
  const went = page.waitForResponse('**/api/join/downloads/t1');
  answer();
  await went;

  await expect(get(page, 'card', A.name)).toHaveAttribute('aria-busy', 'false');
  await expect(get(page, 'card', A.name)).toBeFocused();
  expect(asked).toHaveLength(1);
});

for (const [tabName, from] of [
  ['files', 'card'],
  ['files', 'panel'],
  ['questions', 'card'],
  ['slide', 'card'],
] as const) {
  test(`two panes becoming one with a ${from}’s Get focused, on ${tabName}`, async ({
    mount,
    page,
  }) => {
    await page.setViewportSize(TWO_PANES);
    await follow(page, mount, { files: HERE, room: qaRoom('open') });
    await expect(page.getByTestId(GUEST_TEST_IDS.paneRight)).toHaveCount(1);
    const tab = page.getByTestId(
      tabName === 'files'
        ? FILES.tab
        : tabName === 'questions'
          ? QA_TABS_TEST_IDS.questionsTab
          : QA_TABS_TEST_IDS.slideTab,
    );
    await tab.click();
    await get(page, from, B.name).focus();

    await page.setViewportSize(PHONE);
    await expect(page.getByTestId(GUEST_TEST_IDS.paneRight)).toHaveCount(0);

    if (tabName === 'files') await expect(get(page, 'panel', B.name)).toBeFocused();
    else if (tabName === 'slide') await expect(get(page, 'card', B.name)).toBeFocused();
    else await expect(tab).toBeFocused();
  });
}

test.describe('on an unfolded phone held upright', () => {
  test.use({ hasTouch: true });

  test('one column picked over two panes moves a card’s focus to the same file in the tab', async ({
    mount,
    page,
  }) => {
    await page.setViewportSize({ width: 770, height: 1020 });
    await page.addInitScript((key) => localStorage.setItem(key, 'two'), GUEST_LAYOUT_KEY);
    await follow(page, mount, { files: HERE });
    const right = page.getByTestId(GUEST_TEST_IDS.paneRight);
    await expect(right).toHaveCount(1);
    await filesTab(page).click();
    await get(page, 'card', B.name).focus();

    // Clicked from script: a tap on the switch would take the focus itself.
    await page.getByTestId(GUEST_TEST_IDS.layoutOne).dispatchEvent('click');

    await expect(right).toHaveCount(0);
    await expect(get(page, 'panel', B.name)).toBeFocused();
  });
});

const twenty: AudienceFile[] = Array.from({ length: 20 }, (_, i) => ({
  ...WORKSHEET,
  id: `df_${i}`,
  name: `${'a'.repeat(114)}${String(i).padStart(2, '0')}.pdf`,
}));

for (const where of ['card', 'panel'] as const) {
  test(`in 20 files each is listed once, and the next row takes the focus in view, in the ${where}`, async ({
    mount,
    page,
  }) => {
    const { push } = await follow(page, mount, { files: twenty });
    if (where === 'panel') await filesTab(page).click();
    await expect(names(page, where)).toHaveText(twenty.map((file) => file.name));
    await get(page, where, twenty[10]!.name).focus();

    push(twenty.filter((_, i) => i !== 10));

    await expect(names(page, where)).toHaveCount(19);
    await expect(get(page, where, twenty[11]!.name)).toBeFocused();
    await expect(get(page, where, twenty[11]!.name)).toBeInViewport({ ratio: 1 });
  });
}

const scrollY = (page: Page) => page.evaluate(() => window.scrollY);

test.describe('a guest who only tapped', () => {
  test.use({ hasTouch: true });

  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 640 });
  });

  // A tapped link would start a download; the app's button asks for a link, refused here.
  const tap = async (page: Page, name: string, where: 'card' | 'panel') => {
    await page.route(LINK, (route) => route.fulfill(refused));
    await get(page, where, name).tap();
    await expect(get(page, where, name)).toBeFocused();
    await expect(
      (where === 'card' ? card(page) : panel(page)).getByTestId(FILES.error),
    ).toHaveCount(1);
  };

  // Reads on, past the card: room is added under the page, so that it can go that far and stays there when a row goes.
  const readOn = async (page: Page) => {
    await page.addStyleTag({ content: 'body { padding-bottom: 900px }' });
    await page.evaluate(() => window.scrollTo(0, 800));
    expect(await scrollY(page)).toBe(800);
    await expect(card(page)).not.toBeInViewport();
  };

  test('is not scrolled when the next slide brings its own file and question', async ({
    mount,
    page,
  }) => {
    const { push, slide } = await follow(page, mount, {
      files: [WORKSHEET, away(BUDGET)],
      room: qaRoom('open'),
      inApp: true,
    });
    await tap(page, WORKSHEET.name, 'card');
    await readOn(page);

    push([away(WORKSHEET), { ...BUDGET, here: true }], slide + 1);

    await expect(slideStart(page)).toBeFocused();
    await expect(names(page, 'card')).toHaveText([BUDGET.name]);
    await expect(card(page)).not.toBeInViewport();
  });

  test('is not scrolled when the file tapped on the card is taken away', async ({
    mount,
    page,
  }) => {
    const { push } = await follow(page, mount, {
      files: HERE,
      room: qaRoom('open'),
      inApp: true,
    });
    await tap(page, A.name, 'card');
    await readOn(page);

    push([B, C]);

    await expect(get(page, 'card', B.name)).toBeFocused();
    await expect(card(page)).not.toBeInViewport();
  });

  for (const [what, taken] of [
    ['a file in the middle', 15],
    ['the last file', 19],
  ] as const) {
    test(`is not scrolled in the Files tab when ${what} of 20 is taken away`, async ({
      mount,
      page,
    }) => {
      const { push } = await follow(page, mount, { files: twenty, inApp: true });
      await filesTab(page).click();
      await tap(page, twenty[taken]!.name, 'panel');
      await page.evaluate(() => window.scrollTo(0, 0));
      expect(await scrollY(page)).toBe(0);

      push(twenty.filter((_, i) => i !== taken));

      await expect(names(page, 'panel')).toHaveCount(19);
      await expect(
        taken === 19
          ? panel(page).getByTestId(FILES.list)
          : get(page, 'panel', twenty[taken + 1]!.name),
      ).toBeFocused();
      expect(await scrollY(page)).toBe(0);
    });
  }

  test('keeps the focus on a browser that doesn’t know :focus-visible', async ({ mount, page }) => {
    const errors: Error[] = [];
    page.on('pageerror', (error) => errors.push(error));
    const { push } = await follow(page, mount, { files: HERE, inApp: true });
    await page.evaluate(() => {
      const matches = Element.prototype.matches;
      Element.prototype.matches = function (selector: string) {
        if (selector === ':focus-visible') throw new SyntaxError(selector);
        return matches.call(this, selector);
      };
    });
    await tap(page, A.name, 'card');

    push([B, C]);

    await expect(get(page, 'card', B.name)).toBeFocused();
    expect(errors).toEqual([]);
  });
});

test('a keyboard’s next row is scrolled into view', async ({ mount, page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  const { push } = await follow(page, mount, { files: twenty });
  await filesTab(page).click();
  await filesTab(page).focus();
  // Tab to the 16th Get, then scroll back to the top without moving the focus.
  for (let i = 0; i < 40; i++) {
    await page.keyboard.press('Tab');
    const there = await get(page, 'panel', twenty[15]!.name).evaluate(
      (element) => element === document.activeElement,
    );
    if (there) break;
  }
  await expect(get(page, 'panel', twenty[15]!.name)).toBeFocused();
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect(get(page, 'panel', twenty[16]!.name)).not.toBeInViewport();

  push(twenty.filter((_, i) => i !== 15));

  await expect(get(page, 'panel', twenty[16]!.name)).toBeFocused();
  await expect(get(page, 'panel', twenty[16]!.name)).toBeInViewport({ ratio: 1 });
});

for (const [lang, locale] of [
  ['th', 'th-TH'],
  ['de', 'de-DE'],
] as const) {
  // The phone's own language, which the guest page takes.
  test.describe(`a ${locale} phone`, () => {
    test.use({ locale });

    test(`the card and the tab fit 320 px at 200% text in ${lang}`, async ({ mount, page }) => {
      await page.setViewportSize({ width: 320, height: 800 });
      await follow(page, mount, { files: twenty.slice(0, 2) });
      // After follow, whose stub hub reloads the page.
      await page.addStyleTag({ content: 'html { font-size: 200% }' });
      const t = createI18n(lang).t;
      await expect(card(page)).toContainText(t('For this slide'));

      // The page clips sideways, so it never reports an overflow: each name is measured against its box, which the
      // same check holds to the screen.
      const namesInside = async (box: Locator) => {
        const outer = (await box.boundingBox())!;
        expect(outer.x + outer.width).toBeLessThanOrEqual(320);
        const each = box.getByTestId(FILES.name);
        await expect(each).toHaveCount(2);
        for (const name of await each.all()) {
          const inner = (await name.boundingBox())!;
          expect(inner.x + inner.width).toBeLessThanOrEqual(outer.x + outer.width);
        }
      };
      const fits = async (where: 'card' | 'panel') => {
        const gets = (where === 'card' ? card(page) : panel(page)).getByTestId(FILES.get);
        await expect(gets).toHaveCount(2);
        for (const each of await gets.all()) {
          await expect(each).toHaveText(t('Get'));
          await each.scrollIntoViewIfNeeded();
          await expect(each).toBeInViewport({ ratio: 1 });
          expect((await each.boundingBox())!.height).toBeGreaterThanOrEqual(44);
        }
        await namesInside(where === 'card' ? card(page) : panel(page).getByTestId(FILES.list));
      };
      await fits('card');
      await filesTab(page).click();
      await expect(filesTab(page)).toContainText(t('Files'));
      await fits('panel');
    });
  });
}

test('a talk without files goes on as before', async ({ mount, page }) => {
  const { push, slide } = await follow(page, mount, { files: [], room: qaRoom('open') });
  await expect(slideTab(page)).toBeVisible();
  await slideTab(page).focus();

  push([], slide + 1);

  await expect(progress(page)).toContainText(`${slide + 1} /`);
  await expect(card(page)).toHaveCount(0);
  await expect(filesTab(page)).toHaveCount(0);
  await expect(slideStart(page)).toHaveCount(0);
  await expect(slideTab(page)).toBeFocused();
});

test('screenshot: a file for this slide on a phone', async ({ mount, page }) => {
  await follow(page, mount, { files: [WORKSHEET, BUDGET], room: qaRoom('open') });
  await expect(names(page, 'card')).toHaveText([WORKSHEET.name]);
  await expect(page).toHaveScreenshot('guest-files-card-phone.png');
});

test('screenshot: the Files tab on a phone', async ({ mount, page }) => {
  await follow(page, mount, { files: [WORKSHEET, BUDGET], room: qaRoom('open') });
  await filesTab(page).click();
  await expect(names(page, 'panel')).toHaveCount(2);
  await expect(page).toHaveScreenshot('guest-files-tab-phone.png');
});
