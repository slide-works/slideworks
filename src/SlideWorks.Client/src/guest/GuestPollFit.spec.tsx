import { test, expect } from '@playwright/experimental-ct-react';
import type { Locator, Page } from 'playwright/test';
import { AppRoutes } from '../AppRoutes';
import { GUEST_COUNTDOWN_TEST_IDS } from '../countdown/guest/testIds';
import { guestPausedWith } from '../test-support/fixtures/countdown';
import { guestView } from '../test-support/fixtures/guestStates';
import { guestPoll, pollActivity } from '../test-support/fixtures/pollStates';
import { quickPollActivity } from '../test-support/fixtures/quickPollStates';
import { stubApi } from '../test-support/stubApi';
import { stubDeckHub } from '../test-support/stubDeckHub';
import { stubPollApi } from '../test-support/stubPollApi';
import { POLL_CARD_TEST_IDS, POLL_SLIDE_TEST_IDS, pollOptionTestId } from '../polls/testIds';
import { QA_REACTION_ROW_TEST_IDS, QA_TABS_TEST_IDS } from '../qa/testIds';
import { QUICK_CARD_TEST_IDS, quickOptionTestId } from '../quickPolls/guest/testIds';
import type { PollActivity } from '../polls/types';
import type { AudienceState } from './audienceEvents';
import { GUEST_TEST_IDS } from './testIds';

// A poll on a guest's phone: the slide above gives up its room, the page does the scrolling, and the reactions and tabs
// stay at the foot of the screen. Questions and options are as long as the server takes.
const view = guestView('live');
const room = {
  round: 'r1',
  questions: 'open' as const,
  names: true,
  reactions: true,
  listRevision: 1,
};
const LONG = pollActivity('open', {
  question:
    'Welche Änderung würde die Überprüfungsgeschwindigkeit unserer Zusammenarbeit in den nächsten Monaten am meisten hilfreich',
  options: Array.from(
    { length: 8 },
    (_, i) => `${i + 1} Datenschutzgrundverordnungsbeauftragte für kleinere Änderungen`,
  ),
  pick: 'upTo',
  max: 3,
});

test.beforeEach(async ({ page }) => {
  await page.evaluate(() => localStorage.clear());
});

type Mount = Parameters<Parameters<typeof test>[2]>[0]['mount'];

async function guest(
  page: Page,
  mount: Mount,
  activity: PollActivity,
  poll = guestPoll('notAnswered'),
  translations = view.translations,
  countdown?: AudienceState['countdown'],
) {
  // The slide on screen is the poll's.
  const current = {
    ...view.state.current!,
    layout: 'poll' as const,
    slots: { question: activity.question, options: activity.options },
  };
  const state = { ...view.state, current, room, activity, countdown };
  const hub = await stubDeckHub(page, { audience: { state } });
  await stubApi(page, { '/api/join/482913': { json: { ...view, translations, state } } });
  await stubPollApi(page, { view: { ...poll, activity }, hub });
  await mount(<AppRoutes />, { hooksConfig: { route: '/j/482913' } });
  await expect(page.getByTestId(POLL_CARD_TEST_IDS.card)).toBeVisible({ timeout: 15_000 });
  return hub;
}

// Nothing lies over the middle of it.
const uncovered = (target: Locator) =>
  target.evaluate((el) => {
    const box = el.getBoundingClientRect();
    const top = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
    return el === top || el.contains(top);
  });

for (const size of [
  { width: 320, height: 568 },
  { width: 360, height: 640 },
  { width: 390, height: 844 },
]) {
  for (const [text, strip] of [
    [100, false],
    [200, false],
    [100, true],
    [200, true],
  ] as const) {
    test(`keeps the reactions and tabs in view and Send clear at ${size.width}x${size.height}, text ${text}%${strip ? ', under a countdown strip' : ''}`, async ({
      mount,
      page,
    }) => {
      await page.setViewportSize(size);
      // Paused, so it reads the same however long the page takes.
      const countdown = strip ? guestPausedWith(728_000, false) : undefined;
      await guest(page, mount, LONG, guestPoll('notAnswered'), view.translations, countdown);
      await expect(page.getByTestId(GUEST_COUNTDOWN_TEST_IDS.strip)).toHaveCount(strip ? 1 : 0);
      // After guest(): the stubbed hub reloads the page, which would drop the text size.
      await page.evaluate((percent) => {
        document.documentElement.style.fontSize = `${percent}%`;
      }, text);

      await expect(page.getByTestId(GUEST_TEST_IDS.slide)).toBeHidden();
      const reactions = page.getByTestId(QA_REACTION_ROW_TEST_IDS.row);
      const tabs = page.getByTestId(QA_TABS_TEST_IDS.bar);
      await expect(reactions).toBeInViewport({ ratio: 1 });
      await expect(tabs).toBeInViewport({ ratio: 1 });
      // The page scrolls, not the card.
      const inner = await page
        .getByTestId(POLL_CARD_TEST_IDS.card)
        .evaluate(
          (card) =>
            [card, ...card.querySelectorAll('div')].filter(
              (el) => el.scrollHeight > el.clientHeight + 1 && el.clientHeight > 0,
            ).length,
        );
      expect(inner).toBe(0);

      await page.getByTestId(pollOptionTestId(0)).check();
      const send = page.getByTestId(POLL_CARD_TEST_IDS.send);
      await send.focus();

      await expect(send).toBeInViewport({ ratio: 1 });
      expect(await uncovered(send)).toBe(true);
      await expect(reactions).toBeInViewport({ ratio: 1 });
      await expect(tabs).toBeInViewport({ ratio: 1 });
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        ),
      ).toBeLessThanOrEqual(0);
    });
  }
}

for (const locale of ['de-DE', 'th-TH']) {
  test.describe(locale, () => {
    test.use({ locale, viewport: { width: 320, height: 568 } });

    test('keeps the reactions and tabs in view', async ({ mount, page }) => {
      await guest(page, mount, LONG);

      await expect(page.getByTestId(QA_REACTION_ROW_TEST_IDS.row)).toBeInViewport({ ratio: 1 });
      await expect(page.getByTestId(QA_TABS_TEST_IDS.bar)).toBeInViewport({ ratio: 1 });
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        ),
      ).toBeLessThanOrEqual(0);
    });
  });
}

test.describe('German, with the language notice up', () => {
  test.use({ locale: 'de-DE', viewport: { width: 320, height: 568 } });

  test('keeps the reactions clear of the tabs at 200% text', async ({ mount, page }) => {
    const translations = view.translations!;
    // No German slides, so the notice says which language they are in.
    await guest(page, mount, LONG, guestPoll('notAnswered'), {
      ...translations,
      languages: translations.languages.map((entry) =>
        entry.code === 'de' ? { ...entry, slides: 'none' as const, complete: 0 } : entry,
      ),
    });
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '200%';
    });
    // The notice speaks of the slide, which is hidden while the poll is up.
    await expect(page.getByTestId(GUEST_TEST_IDS.languageBanner)).toBeHidden();

    for (const button of await page
      .getByTestId(QA_REACTION_ROW_TEST_IDS.row)
      .getByRole('button')
      .all()) {
      await expect(button).toBeInViewport({ ratio: 1 });
      expect(await uncovered(button)).toBe(true);
    }
  });
});

async function dropped(page: Page, mount: Mount, pick: boolean) {
  await page.setViewportSize({ width: 390, height: 844 });
  const hub = await guest(page, mount, LONG);
  await expect.poll(() => hub.audienceJoins.length).toBeGreaterThan(0);
  if (pick) await page.getByTestId(pollOptionTestId(0)).check();

  hub.drop();

  return page.getByTestId(GUEST_TEST_IDS.reconnecting);
}

test('says the pick is safe while the connection comes back', async ({ mount, page }) => {
  const banner = await dropped(page, mount, true);

  await expect(banner).toHaveText('Reconnecting… your pick is safe.');
});

test('says nothing about a pick when none is made', async ({ mount, page }) => {
  const banner = await dropped(page, mount, false);

  await expect(banner).toHaveText("Reconnecting… you'll catch up by yourself.");
});

test('leaves out the turn sideways hint over an open poll', async ({ mount, page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await guest(page, mount, LONG);

  await expect(page.getByTestId(GUEST_TEST_IDS.portraitHint)).toBeHidden();
});

test('covers the card at the pinned tabs corners', async ({ mount, page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await guest(page, mount, LONG);
  const bar = (await page.getByTestId(QA_TABS_TEST_IDS.bar).boundingBox())!;
  const night = await page.getByTestId(QA_TABS_TEST_IDS.bar).evaluate((el) => {
    const context = document.createElement('canvas').getContext('2d')!;
    context.fillStyle = getComputedStyle(el).getPropertyValue('--sw-night');
    context.fillRect(0, 0, 1, 1);
    return [...context.getImageData(0, 0, 1, 1).data];
  });

  // What is drawn just inside each top corner, outside the bar's rounding.
  for (const x of [bar.x + 1, bar.x + bar.width - 2]) {
    const shot = await page.screenshot({ clip: { x, y: bar.y + 1, width: 1, height: 1 } });
    const drawn = await page.evaluate(async (png) => {
      const image = new Image();
      image.src = `data:image/png;base64,${png}`;
      await image.decode();
      const context = document.createElement('canvas').getContext('2d')!;
      context.drawImage(image, 0, 0);
      return [...context.getImageData(0, 0, 1, 1).data];
    }, shot.toString('base64'));
    expect(drawn).toEqual(night);
  }
});

test('gives the slide the counts the card shows, in two panes', async ({ mount, page }) => {
  await page.setViewportSize({ width: 1020, height: 770 });
  await guest(page, mount, pollActivity('closed'), guestPoll('answered'));

  const slide = page.getByTestId(GUEST_TEST_IDS.slide);
  await expect(slide.getByTestId(POLL_SLIDE_TEST_IDS.slide)).toBeVisible();
  await expect(slide).toContainText('%');
  await expect(page.getByTestId(QA_TABS_TEST_IDS.bar)).toBeInViewport({ ratio: 1 });
});

test('keeps the right pane to the screen when the card is long, in two panes', async ({
  mount,
  page,
}) => {
  await page.setViewportSize({ width: 890, height: 626 });
  await guest(page, mount, LONG);

  await page.getByTestId(pollOptionTestId(0)).check();
  const send = page.getByTestId(POLL_CARD_TEST_IDS.send);
  await send.focus();

  await expect(send).toBeInViewport({ ratio: 1 });
  expect(await uncovered(send)).toBe(true);
  await expect(page.getByTestId(QA_REACTION_ROW_TEST_IDS.row)).toBeInViewport({ ratio: 1 });
  await expect(page.getByTestId(QA_TABS_TEST_IDS.bar)).toBeInViewport({ ratio: 1 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollHeight - document.documentElement.clientHeight,
    ),
  ).toBeLessThanOrEqual(0);
});

// A quick poll is asked over the slide, so its card has the slide above it and the page scrolls to the answers.
const FULLEST_QUICK = quickPollActivity('agree', 'open', {
  question: LONG.question.padEnd(120, '?').slice(0, 120),
});

async function quickGuest(page: Page, mount: Mount) {
  const state = { ...view.state, room, activity: FULLEST_QUICK };
  const hub = await stubDeckHub(page, { audience: { state } });
  await stubApi(page, { '/api/join/482913': { json: { ...view, state } } });
  const api = await stubPollApi(page, {
    view: { ...guestPoll('notAnswered'), activity: FULLEST_QUICK },
    hub,
  });
  await mount(<AppRoutes />, { hooksConfig: { route: '/j/482913' } });
  await expect(page.getByTestId(quickOptionTestId(0))).toBeEnabled({ timeout: 15_000 });
  return api;
}

for (const size of [
  { width: 320, height: 568 },
  { width: 360, height: 740 },
]) {
  for (const [locale, text] of [
    ['fr-FR', 100],
    ['de-DE', 100],
    ['th-TH', 100],
    ['de-DE', 200],
  ] as const) {
    test.describe(`quick card in ${locale}`, () => {
      test.use({ locale, viewport: size });

      test(`shows the slide above the fullest quick card at ${size.width}x${size.height}, text ${text}%, with every answer in reach`, async ({
        mount,
        page,
      }) => {
        const api = await quickGuest(page, mount);
        // The smallest phone shows the first answer under the longest question, with nothing scrolled.
        if (size.height <= 600 && text === 100) {
          const first = page.getByTestId(quickOptionTestId(0));
          await expect(first).toBeInViewport({ ratio: 1 });
          expect(await uncovered(first)).toBe(true);
          expect(await page.evaluate(() => window.scrollY)).toBe(0);
        }
        await page.evaluate((percent) => {
          document.documentElement.style.fontSize = `${percent}%`;
        }, text);

        const slide = page.getByTestId(GUEST_TEST_IDS.slide);
        const card = page.getByTestId(QUICK_CARD_TEST_IDS.choice);
        await expect(slide).toBeVisible();
        const slideBox = (await slide.boundingBox())!;
        expect(slideBox.y + slideBox.height).toBeLessThanOrEqual((await card.boundingBox())!.y);
        // The page scrolls, not the card.
        const inner = await card.evaluate(
          (root) =>
            [...root.querySelectorAll('article, article > div')].filter(
              (el) => el.scrollHeight > el.clientHeight + 1 && el.clientHeight > 0,
            ).length,
        );
        expect(inner).toBe(0);

        await expect(page.getByTestId(QUICK_CARD_TEST_IDS.options).getByRole('radio')).toHaveCount(
          5,
        );
        for (let position = 0; position < 5; position++) {
          const radio = page.getByTestId(quickOptionTestId(position));
          await radio.focus();
          await expect(radio).toBeInViewport({ ratio: 1 });
          expect(await uncovered(radio)).toBe(true);
        }
        await page.getByTestId(quickOptionTestId(4)).check();
        await expect.poll(() => api.answers.map(({ picks }) => picks)).toEqual([[4]]);
        expect(
          await page.evaluate(
            () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
          ),
        ).toBeLessThanOrEqual(0);
      });
    });
  }
}

test('keeps a quick card to the screen in two panes, with the slide on it', async ({
  mount,
  page,
}) => {
  await page.setViewportSize({ width: 890, height: 626 });
  await quickGuest(page, mount);

  await expect(page.getByTestId(GUEST_TEST_IDS.slide)).toBeVisible();
  await expect(page.getByTestId(QA_TABS_TEST_IDS.bar)).toBeInViewport({ ratio: 1 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollHeight - document.documentElement.clientHeight,
    ),
  ).toBeLessThanOrEqual(0);
});
