import { test, expect } from '@playwright/experimental-ct-react';
import type { Locator, Page } from 'playwright/test';
import { AppRoutes } from '../../AppRoutes';
import type { AudienceState } from '../../guest/audienceEvents';
import { GUEST_TEST_IDS } from '../../guest/testIds';
import { WHEEL_SLIDE_TEST_IDS as LAYOUT } from '../../slides/layouts/wheelTestIds';
import { audienceState, guestView } from '../../test-support/fixtures/guestStates';
import { quickPollActivity } from '../../test-support/fixtures/quickPollStates';
import { guestPoll } from '../../test-support/fixtures/pollStates';
import { landedWheel, readyWheel, spinningWith } from '../../test-support/fixtures/wheel';
import {
  expectNoSidewaysScroll,
  fontsLoaded,
  PHONE,
  SIDEWAYS,
  SMALL_PHONE,
} from '../../test-support/phone';
import { stubApi } from '../../test-support/stubApi';
import { stubDeckHub } from '../../test-support/stubDeckHub';
import { stubPollApi } from '../../test-support/stubPollApi';
import type { Wheel } from '../types';
import { GUEST_WHEEL_TEST_IDS as IDS } from './testIds';

const PHONE_390 = { width: 390, height: 844 };

test.use({ viewport: PHONE_390 });

test.beforeEach(async ({ page }) => {
  await page.evaluate(() => localStorage.clear());
});

type Mount = Parameters<Parameters<typeof test>[2]>[0]['mount'];

const view = guestView('live');

const WORDS = {
  en: {
    headline: 'Who shares their check first?',
    entries: ['Noor', 'Aiko', 'Ben', 'Ploy', 'Farah', 'Mateo'],
  },
  de: {
    headline: 'Wer stellt die Prüfung zuerst vor?',
    entries: ['Noor', 'Aiko', 'Ben', 'Ploy', 'Farah', 'Mateo'],
  },
  th: {
    headline: 'ใครจะแบ่งปันการตรวจสอบเป็นคนแรก',
    entries: ['นูร์', 'ไอโกะ', 'เบน', 'พลอย', 'ฟาราห์', 'มาเทโอ'],
  },
};
type Language = keyof typeof WORDS;

// A guest's wheel has no key. A spin this long outlasts any test, so a picture holds still.
const guests = (wheel: Wheel): Wheel => {
  const own = { ...wheel };
  delete own.key;
  delete own.picked;
  delete own.stays;
  delete own.canSpin;
  return { ...own, total: 6, on: own.off.length ? 5 : 6 };
};
const ready = () => guests(readyWheel());
const turning = (leftMs: number, id?: number) => guests(spinningWith(leftMs, undefined, id));
const landed = (over: Partial<Wheel> = {}) => guests({ ...landedWheel(), ...over });

const state = (
  wheel: Wheel | undefined,
  language: Language = 'en',
  over: Partial<AudienceState> = {},
): AudienceState =>
  audienceState({
    ...view.state,
    current: {
      ...view.state.current!,
      layout: 'wheel',
      step: wheel?.last ? 1 : 0,
      slots: WORDS[language],
    },
    language: { code: language, fallbackLines: 0 },
    ...(wheel && { wheel }),
    ...over,
  });

const id = (page: Page, testId: string) => page.getByTestId(testId);
const card = (page: Page) => id(page, IDS.card);

// The whole page over the stub hub, where the page stamps the spin as it arrives.
async function live(page: Page, mount: Mount, first: AudienceState) {
  await page.clock.install();
  const hub = await stubDeckHub(page, { audience: { state: first } });
  await stubApi(page, { '/api/join/482913': { json: { ...view, state: first } } });
  await stubPollApi(page, { view: guestPoll('notAnswered') });
  await mount(<AppRoutes />, { hooksConfig: { route: '/j/482913' } });
  await expect(id(page, GUEST_TEST_IDS.following)).toBeVisible({ timeout: 15_000 });
  await expect.poll(() => hub.audienceJoins.length, { timeout: 15_000 }).toBeGreaterThan(0);
  let seq = first.seq;
  const push = (next: AudienceState) =>
    hub.pushAudienceEvent({ ...next, seq: (seq += 1), type: 'audienceState' });
  return { hub, push, seq: () => seq };
}

// A second at a time, with a turn of the page's event loop after each, so React draws what each tick leaves.
async function advance(page: Page, ms: number) {
  for (let done = 0; done < ms; done += 1_000) {
    await page.clock.runFor(Math.min(1_000, ms - done));
    await page.evaluate(
      () =>
        new Promise<void>((resolve) => {
          const channel = new MessageChannel();
          channel.port1.onmessage = () => resolve();
          channel.port2.postMessage(null);
        }),
    );
  }
}

// Every text the screen reader is given from now on, in order.
async function listen(page: Page) {
  const said = id(page, IDS.announce);
  await expect(said).toHaveCount(1);
  await said.evaluate((region) => {
    const heard: string[] = [];
    Object.assign(window, { heard });
    new MutationObserver(() => heard.push(region.textContent ?? '')).observe(region, {
      childList: true,
      characterData: true,
      subtree: true,
    });
  });
  return () => page.evaluate(() => (window as unknown as { heard: string[] }).heard);
}

// C11's table.
for (const [name, wheel, phase, label, main, note] of [
  ['ready', ready(), 'ready', WORDS.en.headline, 'Not spun yet', 'Sam Rivera spins the wheel'],
  ['spinning', turning(600_000), 'spinning', WORDS.en.headline, 'Spinning…', null],
  ['landed', landed({ before: ['Ploy', 'Ben'] }), 'landed', 'Picked', 'Noor', 'Before: Ploy, Ben'],
  ['the first pick', landed({ before: [] }), 'landed', 'Picked', 'Noor', 'The first pick'],
] as const) {
  test(`Guest_WhenTheWheelIs ${name}_ShouldSeeItsCard`, async ({ mount, page }) => {
    await live(page, mount, state(wheel));

    await expect(card(page)).toHaveAttribute('data-phase', phase);
    await expect(id(page, IDS.label)).toHaveText(label);
    await expect(id(page, IDS.state)).toHaveText(main);
    if (note === null) await expect(id(page, IDS.note)).toHaveCount(0);
    else await expect(id(page, IDS.note)).toHaveText(note);
    await expect(id(page, GUEST_TEST_IDS.activityWaiting)).toHaveCount(0);
  });
}

test('Guest_WhenTheWheelTurns_ShouldNotBeToldTheNameBeforeItStops', async ({ mount, page }) => {
  const { push } = await live(page, mount, state(ready()));
  await expect(card(page)).toHaveAttribute('data-phase', 'ready');
  const heard = await listen(page);

  push(state(turning(5_000)));
  await expect(card(page)).toHaveAttribute('data-phase', 'spinning');
  await advance(page, 4_000);

  await expect(card(page)).toHaveAttribute('data-phase', 'spinning');
  await expect(card(page)).not.toContainText('Noor');
  await expect(card(page)).not.toContainText('Ploy');
  await expect(card(page)).not.toHaveAttribute('aria-label', /Noor/);
  expect(await heard()).toEqual([]);

  await advance(page, 2_000);
  await expect(id(page, IDS.state)).toHaveText('Noor');
  expect(await heard()).toEqual(['Picked: Noor']);
});

test('Guest_WhenTheyReloadMidSpinThenSwitchLanguageAndReconnect_ShouldHearThePickOnce', async ({
  mount,
  page,
}) => {
  const { hub, seq } = await live(page, mount, state(turning(3_000)));
  const heard = await listen(page);
  await advance(page, 4_000);
  await expect(id(page, IDS.announce)).toHaveText('Picked: Noor');

  hub.setLanguageReply({
    ...state(landed({ last: { index: 1, name: 'Nur' } }), 'de'),
    seq: seq() + 1,
  });
  await id(page, GUEST_TEST_IDS.languageChip).click();
  await id(page, GUEST_TEST_IDS.languageOption).filter({ hasText: 'Deutsch' }).click();
  // The switch arrived: the card is in German, with the name as that language has it.
  await expect(id(page, IDS.label)).toHaveText('Ausgewählt');
  await expect(id(page, IDS.state)).toHaveText('Nur');

  const joins = hub.audienceJoins.length;
  hub.drop();
  await expect.poll(() => hub.audienceJoins.length, { timeout: 15_000 }).toBeGreaterThan(joins);
  hub.pushAudienceEvent({ ...state(landed(), 'de'), seq: seq() + 5, type: 'audienceState' });
  await expect(id(page, IDS.state)).toHaveText('Noor');

  await expect(id(page, IDS.announce)).toHaveText('Picked: Noor');
  expect(await heard()).toEqual(['Picked: Noor']);
});

test('Guest_WhenTheLanguageChangesMidSpin_ShouldHearThePickOnceAtTheEndInTheNewOne', async ({
  mount,
  page,
}) => {
  const { hub, seq } = await live(page, mount, state(turning(5_000)));
  const heard = await listen(page);
  await advance(page, 1_000);

  hub.setLanguageReply({
    ...state({ ...turning(4_000), last: { index: 1, name: 'Nur' } }, 'de'),
    seq: seq() + 1,
  });
  await id(page, GUEST_TEST_IDS.languageChip).click();
  await id(page, GUEST_TEST_IDS.languageOption).filter({ hasText: 'Deutsch' }).click();
  // The switch arrived mid-spin: the card is in German, and names nothing yet.
  await expect(id(page, IDS.state)).toHaveText('Dreht sich…');
  await expect(card(page)).not.toContainText('Nur');
  await expect(card(page)).not.toContainText('Ausgewählt');
  expect(await heard()).toEqual([]);

  await advance(page, 5_000);

  await expect(id(page, IDS.state)).toHaveText('Nur');
  expect(await heard()).toEqual(['Ausgewählt: Nur']);
});

test('Guest_WhenAQuickPollOpensOnTheWheelSlide_ShouldSeeItAndThenTheWheelAgain', async ({
  mount,
  page,
}) => {
  const wheel = landed();
  const { push } = await live(page, mount, state(wheel));
  await expect(card(page)).toBeVisible();

  push(state(wheel, 'en', { activity: quickPollActivity('yesNo') }));
  await expect(id(page, GUEST_TEST_IDS.activity)).toBeVisible();
  await expect(card(page)).toHaveCount(0);

  push(state(wheel));
  await expect(id(page, IDS.state)).toHaveText('Noor');
  await expect(id(page, IDS.announce)).toHaveText('');
});

test('Guest_WhenThePhoneIsSideways_ShouldSeeNoCardAndStillHearThePick', async ({ mount, page }) => {
  await page.setViewportSize(SIDEWAYS.viewport);
  await live(page, mount, state(turning(2_000)));
  await expect(card(page)).toBeHidden();

  await advance(page, 3_000);

  await expect(id(page, IDS.announce)).toHaveText('Picked: Noor');
  await expect(card(page)).toBeHidden();
});

test('Guest_WhenTheyTapTheWheelOnTheirSlide_ShouldSpinNothing', async ({ mount, page }) => {
  const { hub } = await live(page, mount, state(ready()));
  const drawing = id(page, GUEST_TEST_IDS.slide).getByTestId(LAYOUT.drawing);
  await expect(drawing).toBeVisible();
  await expect(page.locator('[data-wheel-spin]')).toHaveCount(0);

  await drawing.click({ force: true });

  expect(hub.wheels).toEqual([]);
});

// No word is cut in two: each is drawn on one line.
const brokenWords = (target: Locator) =>
  target.evaluate((root) => {
    const broken: string[] = [];
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const segments = new Intl.Segmenter(document.documentElement.lang, { granularity: 'word' });
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const text = node.textContent ?? '';
      for (const { segment, index, isWordLike } of segments.segment(text)) {
        if (!isWordLike) continue;
        const range = document.createRange();
        range.setStart(node, index);
        range.setEnd(node, index + segment.length);
        const tops = new Set([...range.getClientRects()].map((rect) => Math.round(rect.top)));
        if (tops.size > 1) broken.push(segment);
      }
    }
    return broken;
  });

// Nothing in the card stands outside it.
const outside = (target: Locator) =>
  target.evaluate((root) => {
    const frame = root.getBoundingClientRect();
    return [...root.querySelectorAll('p')].filter((el) => {
      const own = el.getBoundingClientRect();
      return (
        own.left < frame.left - 0.5 ||
        own.right > frame.right + 0.5 ||
        own.top < frame.top - 0.5 ||
        own.bottom > frame.bottom + 0.5 ||
        el.scrollWidth > el.clientWidth + 1
      );
    }).length;
  });

const LONG = 'Kittipongsrisuwanwongpattanasiriwattanak';

for (const language of ['en', 'de', 'th'] as const) {
  test.describe(`${language} on a small phone`, () => {
    test.use({
      ...SMALL_PHONE,
      locale: { en: 'en-US', de: 'de-DE', th: 'th-TH' }[language],
    });

    for (const [name, wheel, cut] of [
      ['ready', ready(), false],
      ['spinning', turning(600_000), false],
      ['landed', landed({ before: ['Ploy', 'Ben'] }), false],
      ['two words', landed({ last: { index: 1, name: 'Kittipong Srisuwanwong' } }), false],
      ['a Thai name', landed({ last: { index: 1, name: 'กิตติพงษ์ ศรีสุวรรณวงศ์' } }), false],
      [
        'a long topic',
        landed({ last: { index: 1, name: 'How we review each other’s changes' } }),
        false,
      ],
      [
        'a long Thai topic',
        landed({ last: { index: 1, name: 'การทบทวนโค้ดและการทดสอบระบบอัตโนมัติ' } }),
        false,
      ],
      // 40 characters and no space: it has to wrap somewhere.
      ['40 characters', landed({ last: { index: 1, name: LONG } }), true],
    ] as const) {
      test(`fits the card, ${name}, at 200% text`, async ({ mount, page }) => {
        await live(page, mount, state(wheel, language));
        await expect(page.locator('html')).toHaveAttribute('lang', new RegExp(`^${language}`));
        await page.evaluate(() => {
          document.documentElement.style.fontSize = '200%';
        });
        await fontsLoaded(page);
        await expect(card(page)).toBeVisible();

        await expectNoSidewaysScroll(page);
        expect(await outside(card(page))).toBe(0);
        if (!cut) expect(await brokenWords(card(page))).toEqual([]);
      });
    }
  });
}

for (const language of ['en', 'de', 'th'] as const) {
  for (const size of [PHONE_390, SMALL_PHONE.viewport]) {
    test.describe(`${language} at ${size.width}`, () => {
      test.use({
        ...PHONE,
        viewport: size,
        locale: { en: 'en-US', de: 'de-DE', th: 'th-TH' }[language],
      });

      const names = WORDS[language].entries;
      for (const [name, wheel] of [
        ['ready', ready()],
        ['spinning', turning(600_000)],
        ['landed', landed({ last: { index: 0, name: names[0]! }, before: [names[3]!, names[2]!] })],
      ] as const) {
        test(`screenshot: guest wheel ${name} ${language} ${size.width}`, async ({
          mount,
          page,
        }) => {
          await live(page, mount, state(wheel, language));
          await expect(card(page)).toHaveAttribute('data-phase', name);
          await expect(id(page, GUEST_TEST_IDS.slide).getByTestId(LAYOUT.drawing)).toBeVisible();
          await fontsLoaded(page);

          await expect(page).toHaveScreenshot(`guest-wheel-${name}-${language}-${size.width}.png`, {
            animations: 'disabled',
          });
        });
      }
    });
  }
}
