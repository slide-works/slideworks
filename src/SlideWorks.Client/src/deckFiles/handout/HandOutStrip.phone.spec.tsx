import { expect, test } from '@playwright/experimental-ct-react';
import type { Locator, Page } from 'playwright/test';
import { AppRoutes } from '../../AppRoutes';
import { runningWith } from '../../test-support/fixtures/countdown';
import {
  presentationState,
  presenterView,
  presentationControl,
} from '../../test-support/fixtures/presenting';
import { qaControlView } from '../../test-support/fixtures/qaStates';
import { deckFiles } from '../../test-support/fixtures/screens';
import { FILE_SLIDE, handOutHarness } from '../../test-support/HandOutHarness';
import {
  expectNoSidewaysScroll,
  expectTouchSize,
  expectUncovered,
  fontsLoaded,
  PHONE,
  SIDEWAYS,
  SMALL_PHONE,
} from '../../test-support/phone';
import { notesInView, previewCovered } from '../../test-support/remoteInView';
import { deckId, POLL_SLIDE, stubRemote } from '../../test-support/remoteLive';
import { stubPollControlApi } from '../../test-support/stubPollControlApi';
import { stubQaControlApi } from '../../test-support/stubQaControlApi';
import { COUNTDOWN_STRIP_TEST_IDS } from '../../countdown/remote/testIds';
import { POLL_STRIP_TEST_IDS } from '../../polls/testIds';
import type { PresenterFile } from '../types';
import { HAND_OUT_STRIP_TEST_IDS as IDS } from './testIds';

const sample = deckFiles.presenterFiles[0];
const file = (change: Partial<PresenterFile>): PresenterFile => ({ ...sample, ...change });
const some = (count: number, change: Partial<PresenterFile> = {}) =>
  Array.from({ length: count }, (_, i) =>
    file({ id: `df_${i}`, name: `exercise-${i + 1}.pdf`, ...change }),
  );
const LONG = `${'x'.repeat(116)}.pdf`;
const PRESS = [`POST /${sample.id}/hand-out`];
const FOLD = IDS.fold;
// A point on the fold button's words. On a narrow screen or at large text its middle is under the box that keeps Hand
// out's place, which takes no press.
const WORDS = { position: { x: 20, y: 20 } };

test.use(PHONE);

const remote = async (
  page: Page,
  mount: (component: React.JSX.Element, options: object) => Promise<unknown>,
  options: Omit<Parameters<typeof handOutHarness>[1], 'screen'> = {},
) => {
  const talk = await handOutHarness(page, { screen: 'remote', ...options });
  await mount(<AppRoutes />, talk.route);
  await talk.ready();
  await fontsLoaded(page);
  return talk;
};

const at = async (locator: Locator) => (await locator.boundingBox())!;
const status = (page: Page) => page.locator('.hand-out-said');
// Every text the status line has held, to show that a result is said once.
const heard = async (page: Page) => {
  await page.evaluate(() => {
    const said: string[] = [];
    (window as unknown as { said: string[] }).said = said;
    new MutationObserver(() => {
      const now = document.querySelector('.hand-out-said')?.textContent ?? '';
      if (now && said.at(-1) !== now) said.push(now);
    }).observe(document.body, { subtree: true, childList: true, characterData: true });
  });
  return () => page.evaluate(() => (window as unknown as { said: string[] }).said);
};

test('HandOutStrip_ForAnAudienceFileNow_ShouldShowItsCardWithHandOut', async ({ mount, page }) => {
  await remote(page, mount);

  await expect(page.getByTestId(IDS.when)).toHaveText('Hand out now');
  await expect(page.getByTestId(IDS.name)).toHaveText(sample.name);
  await expect(page.getByTestId(IDS.note)).toHaveText(sample.note!);
  await expect(page.getByTestId(IDS.press)).toBeEnabled();
  await expectTouchSize(page.getByTestId(IDS.press));
  await expectTouchSize(page.getByTestId(FOLD));
  await expectUncovered(page.getByTestId(IDS.press));
});

test('HandOutStrip_WithNoLiveSession_ShouldKeepHandOutOffAndSayWhy', async ({ mount, page }) => {
  const talk = await remote(page, mount, { live: false });

  await expect(page.getByTestId(IDS.notLive)).toHaveText('Works once the session is live.');
  await expect(page.getByTestId(IDS.press)).toBeDisabled();
  await page.getByTestId(IDS.press).click({ force: true });
  expect(talk.writes).toEqual([]);
});

test('HandOutStrip_ForAPaperFile_ShouldShowItsNoteAndNoButton', async ({ mount, page }) => {
  await remote(page, mount, { files: [file({ audience: false })] });

  await expect(page.getByTestId(IDS.paper)).toHaveText('On paper.');
  await expect(page.getByTestId(IDS.note)).toBeVisible();
  await expect(page.getByTestId(IDS.press)).toHaveCount(0);
});

test('HandOutStrip_ForFilesAhead_ShouldNameTheSlideTheyComeWith', async ({ mount, page }) => {
  await remote(page, mount, {
    files: [
      file({ id: 'df_next', name: 'next.pdf', slides: [FILE_SLIDE + 1] }),
      file({ id: 'df_two', name: 'two.pdf', slides: [FILE_SLIDE + 2] }),
    ],
  });

  await expect(page.getByTestId(IDS.strip)).toContainText('Next slide · next.pdf +1');
  await page.getByTestId(FOLD).tap(WORDS);

  await expect(page.getByTestId(IDS.when)).toHaveText(['Next slide', 'In 2 slides']);
  await expect(page.getByTestId(IDS.name)).toHaveText(['next.pdf', 'two.pdf']);
  await expect(page.getByTestId(IDS.press)).toHaveCount(0);
  expect((await at(page.getByTestId(FOLD))).height).toBeGreaterThanOrEqual(43.9);
});

test('HandOutStrip_WithNothingAhead_ShouldTakeNoRoom', async ({ mount, page }) => {
  const talk = await remote(page, mount);
  await expect(page.getByTestId(IDS.strip)).toBeVisible();

  talk.moveTo(FILE_SLIDE + 1);

  await expect(page.getByTestId(IDS.strip)).toHaveCount(0);
  await expect(status(page)).toHaveCount(1);
  expect((await at(status(page).locator('..'))).height).toBe(0);
});

test('HandOutStrip_WhenTappedTwice_ShouldHandOutOnceAndMoveNothing', async ({ mount, page }) => {
  let release!: () => void;
  const held = new Promise<void>((resolve) => (release = resolve));
  const talk = await remote(page, mount, { answers: [{ held }] });
  const press = page.getByTestId(IDS.press);
  await expect(press).toBeEnabled();
  const said = await heard(page);
  const strip = await at(page.getByTestId(IDS.strip));
  const button = await at(press);

  await page.touchscreen.tap(button.x + button.width / 2, button.y + button.height / 2);
  await page.touchscreen.tap(button.x + button.width / 2, button.y + button.height / 2);
  await expect(press).toHaveAttribute('aria-busy', 'true');
  expect(await at(press)).toEqual(button);
  release();

  await expect(page.getByTestId(IDS.given)).toHaveText("✓ On the audience's phones");
  expect(talk.writes).toEqual(PRESS);
  expect(talk.hub.updates).toEqual([]);
  // The same box, so what the thumb is on stays.
  const given = await at(page.getByTestId(IDS.given));
  expect([given.x, given.y, given.width]).toEqual([button.x, button.y, button.width]);
  expect(await at(page.getByTestId(IDS.strip))).toEqual(strip);
  await expect(page.getByTestId(IDS.file)).toBeFocused();
  await expect(status(page)).toHaveText(`${sample.name} is on the audience's phones.`);
  talk.filesChanged();
  await expect.poll(talk.reads).toBeGreaterThan(1);
  expect(await said()).toEqual([`${sample.name} is on the audience's phones.`]);
});

for (const size of [PHONE.viewport, { width: 390, height: 844 }, SMALL_PHONE.viewport]) {
  test(`HandOutStrip_At${size.width}x${size.height}WhenRefused_ShouldSayWhyOnceAndKeepTheButtonInPlace`, async ({
    mount,
    page,
  }) => {
    await page.setViewportSize(size);
    await remote(page, mount, { answers: ['not_live'] });
    const press = page.getByTestId(IDS.press);
    await expect(press).toBeEnabled();
    const said = await heard(page);
    const button = await at(press);

    await press.tap();

    await expect(page.getByTestId(IDS.message)).toHaveText(deckFiles.notLive.message);
    await expect(press).toBeEnabled();
    expect(await at(press)).toEqual(button);
    expect(await said()).toEqual([`${sample.name}: ${deckFiles.notLive.message}`]);
    // The whole message is drawn.
    expect(
      await page.getByTestId(IDS.message).evaluate((el) => el.scrollHeight - el.clientHeight),
    ).toBeLessThanOrEqual(1);

    // A click, not a tap: a tap this soon after the last one counts as its second, which sends nothing.
    await press.click();
    await expect(page.getByTestId(IDS.given)).toBeVisible();
  });
}

test('HandOutStrip_WithSeveralFiles_ShouldGiveEachItsButtonWhenOpened', async ({ mount, page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  const talk = await remote(page, mount, { files: some(3), answers: ['ok', 'not_live'] });
  await expect(page.getByTestId(IDS.strip)).toContainText('3 files');
  await expect(page.getByTestId(IDS.press)).toHaveCount(0);

  await page.getByTestId(FOLD).tap(WORDS);

  await expect(page.getByTestId(IDS.press)).toHaveCount(3);
  const rows = page.getByTestId(IDS.file);
  await expect(rows.first().getByTestId(IDS.press)).toBeEnabled();
  const first = await at(rows.first().getByTestId(IDS.press));
  await rows.first().getByTestId(IDS.press).tap();
  await expect(rows.first().getByTestId(IDS.given)).toBeVisible();
  await expect(rows.first()).toBeFocused();
  expect((await at(rows.first().getByTestId(IDS.given))).y).toBe(first.y);
  await rows.nth(1).getByTestId(IDS.press).tap();
  await expect(rows.nth(1).getByTestId(IDS.message)).toHaveText(deckFiles.notLive.message);
  await expect(status(page)).toHaveText(`exercise-2.pdf: ${deckFiles.notLive.message}`);
  expect(talk.writes).toEqual(['POST /df_0/hand-out', 'POST /df_1/hand-out']);

  await page.getByTestId(FOLD).tap(WORDS);
  await expect(page.getByTestId(FOLD)).toContainText('Hand out now: 3 files');
  await expect(page.getByTestId(FOLD)).toContainText('1 refused');
  await expect(page.getByTestId(FOLD)).toBeFocused();
});

test('HandOutStrip_WhenARefusalArrivesWithSeveralFilesFolded_ShouldSayItAndStayFolded', async ({
  mount,
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 });
  let release!: () => void;
  const held = new Promise<void>((resolve) => (release = resolve));
  await remote(page, mount, { files: some(3) });
  await page.route('**/hand-out', async (route) => {
    await held;
    await route.fulfill({ status: 409, json: deckFiles.notLive });
  });
  await page.getByTestId(FOLD).tap(WORDS);
  const press = page.getByTestId(IDS.press).first();
  await expect(press).toBeEnabled();
  await press.tap();
  await page.getByTestId(FOLD).tap(WORDS);
  await expect(page.getByTestId(IDS.press)).toHaveCount(0);

  release();

  await expect(page.getByTestId(FOLD)).toContainText('Hand out now: 3 files');
  await expect(page.getByTestId(FOLD)).toContainText('1 refused');
  await expect(page.getByTestId(FOLD)).toHaveAttribute(
    'aria-label',
    'Hand out now, 3 files, 1 refused',
  );
  await expect(page.getByTestId(FOLD)).toHaveAttribute('aria-expanded', 'false');
  await expectNoSidewaysScroll(page);
});

// Files on the slide in front, one that comes with the next and one the slide after.
const withNext = (now: PresenterFile[]) => [
  ...now,
  file({ id: 'df_next', name: 'next.pdf', slides: [FILE_SLIDE + 1] }),
  file({ id: 'df_two', name: 'two.pdf', slides: [FILE_SLIDE + 2] }),
];

for (const [what, files, words] of [
  ['APaperFile', [file({ audience: false })], ['Hand out now', 'On paper.', '+2 coming up']],
  ['AFileOnThePhones', [file({ handedOut: true })], ['+2 coming up']],
  [
    'SeveralOfEachKind',
    [
      file({ id: 'df_a', audience: false }),
      file({ id: 'df_b', handedOut: true }),
      file({ id: 'df_c' }),
    ],
    ['Hand out now', '3 files', '1 on paper, 1 on the phones, +2 coming up'],
  ],
  [
    'SeveralAllOnThePhones',
    [file({ id: 'df_a', handedOut: true }), file({ id: 'df_b', handedOut: true })],
    ['2 files, 2 on the phones', '+2 coming up'],
  ],
  [
    'SeveralWithEverythingToSay',
    [
      ...some(10, { audience: false }),
      file({ id: 'df_given', handedOut: true }),
      file({ id: 'df_c' }),
    ],
    ['Hand out now', '12 files', '10 on paper, 1 on the phones, +2 coming up'],
  ],
] as const) {
  test(`HandOutStrip_Folded_With${what}_ShouldSayWhatIsLeft`, async ({ mount, page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await remote(page, mount, { files: withNext([...files]) });
    const fold = page.getByTestId(FOLD);
    await expect(fold).toHaveAttribute('aria-expanded', 'false');

    for (const word of words) {
      await expect(fold).toContainText(word);
      // The name replaces the button's words for a screen reader, so it says them too.
      await expect(fold).toHaveAttribute(
        'aria-label',
        new RegExp(word.replace(/\.$/, '').replace('+', '\\+')),
      );
    }
    if (!(words as readonly string[]).includes('Hand out now'))
      await expect(fold).not.toContainText('Hand out now');
    // Nothing is cut off of the count. One file's note is one line, cut where it ends.
    if (files.length > 1)
      expect(
        await fold.evaluate((el) =>
          Math.max(...[...el.querySelectorAll('span')].map((s) => s.scrollHeight - s.clientHeight)),
        ),
      ).toBeLessThanOrEqual(1);
  });
}

for (const [what, files] of [
  ['OneFileFolded', some(1)],
  ['SeveralFilesFolded', some(3)],
  ['AFileAheadOnly', [file({ slides: [FILE_SLIDE + 1] })]],
] as const) {
  test(`HandOutStrip_WithTheFocusOnTheFoldButtonOf${what}_ShouldNotDropItWhenTheStripGoes`, async ({
    mount,
    page,
  }) => {
    const talk = await remote(page, mount, { files: [...files] });
    await page.getByTestId(FOLD).focus();
    talk.hub.pushPresentationControl(presentationControl());
    await expect(page.getByTestId('speaker-next')).toBeDisabled();
    await page.getByTestId(FOLD).focus();

    talk.moveTo(FILE_SLIDE + 2);

    await expect(page.getByTestId(IDS.strip)).toHaveCount(0);
    await expect(page.getByTestId('speaker-notes')).toBeFocused();
  });
}

test('HandOutStrip_WithNoLiveSessionAndMoreComing_ShouldKeepHandOutNowBesideTheReason', async ({
  mount,
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await remote(page, mount, { live: false, files: withNext([file({})]) });

  await expect(page.getByTestId(IDS.when)).toHaveText('Hand out now');
  await expect(page.getByTestId(FOLD)).toContainText(
    'Works once the session is live. +2 coming up',
  );
  await expect(page.getByTestId(IDS.press)).toHaveAccessibleDescription(
    `${sample.name} Works once the session is live.`,
  );
  // Neither the reason nor the count is cut off.
  expect(
    await page
      .getByTestId(IDS.notLive)
      .locator('..')
      .evaluate((el) => el.scrollHeight - el.clientHeight),
  ).toBeLessThanOrEqual(1);
});

test('HandOutStrip_WithOneFileOnThePhones_ShouldSayItOnceToAScreenReader', async ({
  mount,
  page,
}) => {
  await remote(page, mount, { files: [file({ handedOut: true })] });

  await expect(page.getByTestId(IDS.given)).toHaveText("✓ On the audience's phones");
  await expect(page.getByTestId(FOLD)).toHaveAccessibleName(`${sample.name}, ${sample.note}`);
});

test('HandOutStrip_Opened_ShouldSayHowManyFilesToHandOut', async ({ mount, page }) => {
  await remote(page, mount, { files: withNext(some(8)) });

  await page.getByTestId(FOLD).tap(WORDS);

  await expect(page.getByTestId(FOLD)).toHaveText('8 files');
  await expect(page.getByTestId(FOLD)).toHaveAccessibleName('8 files');
});

for (const count of [1, 3]) {
  test(`HandOutStrip_With${count}Files_WhenTheArrowIsTapped_ShouldKeepTheFocusOnTheOneFoldButton`, async ({
    mount,
    page,
  }) => {
    await remote(page, mount, { files: some(count) });
    const fold = page.getByTestId(FOLD);

    for (const expanded of ['true', 'false']) {
      await page.touchscreen.tap(...(await arrow(fold)));
      await expect(fold).toHaveAttribute('aria-expanded', expanded);
      await expect(fold).toBeFocused();
    }
    // One button folds and opens, and nothing else in the strip can take a press or the focus but Hand out.
    await expect(page.getByTestId(IDS.strip).locator('[aria-expanded]')).toHaveCount(1);
    await expect(page.getByTestId(IDS.strip).locator('button')).toHaveCount(count === 1 ? 2 : 1);
    await expect(
      page.getByTestId(IDS.strip).locator('button[aria-hidden], [aria-hidden] button'),
    ).toHaveCount(0);
  });
}

// The column of a strip's arrow, at the right end of its fold button: 40px, and 48px at large text.
const arrowColumn = async (fold: Locator) => {
  const box = await at(fold);
  const rem = await fold.evaluate((el) =>
    parseFloat(getComputedStyle(el.ownerDocument.documentElement).fontSize),
  );
  const width = Math.min(2.5 * rem, 48);
  return { x: box.x + box.width - width, y: box.y, width, height: box.height };
};

// The point a thumb taps to fold or open.
const arrow = async (fold: Locator) => {
  const { x, y, width, height } = await arrowColumn(fold);
  return [x + width / 2, y + height / 2] as const;
};

for (const [width, height] of [
  [390, 844],
  [390, 664],
  [320, 568],
] as const) {
  for (const count of [1, 3]) {
    for (const from of ['folded', 'open'] as const) {
      test(`HandOutStrip_At${width}x${height}With${count}Files_WhenTheArrowIsTappedTwiceFrom_${from}_ShouldSendNothing`, async ({
        mount,
        page,
      }) => {
        await page.setViewportSize({ width, height });
        const talk = await remote(page, mount, { files: some(count) });
        const fold = page.getByTestId(FOLD);
        const expanded = String(from === 'open');
        if ((await fold.getAttribute('aria-expanded')) !== expanded) await fold.click(WORDS);
        await expect(fold).toHaveAttribute('aria-expanded', expanded);
        if (count === 1 || from === 'open')
          await expect(page.getByTestId(IDS.press).first()).toBeEnabled();
        const [x, y] = await arrow(fold);

        // Far enough apart that the second is not a double click, which the button refuses by itself.
        await page.waitForTimeout(700);
        await page.touchscreen.tap(x, y);
        await expect(fold).toHaveAttribute('aria-expanded', String(from !== 'open'));
        await page.waitForTimeout(700);
        await page.touchscreen.tap(x, y);
        await page.waitForTimeout(200);

        expect(talk.writes).toEqual([]);
      });
    }
  }
}

for (const [count, width, height] of [
  [3, 360, 640],
  [8, 320, 568],
] as const) {
  test(`HandOutStrip_At${width}x${height}WhenTheLastOf${count}FilesIsRefused_ShouldScrollTheMessageIntoTheStrip`, async ({
    mount,
    page,
  }) => {
    await page.setViewportSize({ width, height });
    // Notes of two lines, so that three rows already fill the box.
    const note = 'One copy for each table, passed round from the front.';
    await remote(page, mount, { files: some(count, { note }), answers: ['not_live'] });
    await page.getByTestId(FOLD).tap(WORDS);
    const press = page.getByTestId(IDS.press).last();
    await expect(press).toBeEnabled();
    await press.scrollIntoViewIfNeeded();
    const scrolled = () =>
      page.evaluate(() => [
        window.scrollY,
        document.querySelector('[data-testid="speaker-page"]')!.scrollTop,
        document.querySelector('[data-testid="speaker-middle"]')!.scrollTop,
      ]);
    const before = await scrolled();

    await press.tap();

    const message = page.getByTestId(IDS.message);
    await expect(message).toBeInViewport({ ratio: 1 });
    const inBox = await message.evaluate((el) => {
      const box = el.closest('[data-hand-out-list]')!.getBoundingClientRect();
      const { top, bottom } = el.getBoundingClientRect();
      return [top - box.top, box.bottom - bottom];
    });
    for (const room of inBox) expect(room).toBeGreaterThanOrEqual(-1);
    expect(await scrolled()).toEqual(before);
  });
}

test('HandOutStrip_WhenAnotherPhoneHasControl_ShouldShowTheCardWithHandOutOff', async ({
  mount,
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 640 });
  const talk = await remote(page, mount);
  await expect(page.getByTestId(IDS.press)).toBeEnabled();

  talk.hub.pushPresentationControl(presentationControl());

  await expect(page.getByTestId(IDS.press)).toBeDisabled();
  await expectUncovered(page.getByTestId(IDS.press));
  await expect(page.getByTestId(IDS.name)).toHaveText(sample.name);
  await page.getByTestId(IDS.press).click({ force: true });
  expect(talk.writes).toEqual([]);
  await expect(page.getByTestId(FOLD)).toBeEnabled();
});

test('HandOutStrip_WhenOfflineAndBack_ShouldKeepTheCardAndPressAgain', async ({ mount, page }) => {
  const talk = await remote(page, mount);
  await expect(page.getByTestId(IDS.press)).toBeEnabled();

  talk.hub.drop();

  await expect(page.getByTestId('speaker-reconnecting')).toBeVisible();
  await expect(page.getByTestId(IDS.press)).toBeDisabled();
  await expect(page.getByTestId(IDS.name)).toHaveText(sample.name);
  await expect(page.getByTestId(IDS.press)).toBeEnabled({ timeout: 15_000 });
  await page.getByTestId(IDS.press).tap();
  await expect(page.getByTestId(IDS.given)).toBeVisible();
  expect(talk.writes).toEqual(PRESS);
});

test('HandOutStrip_WhenTheFocusedFileLeaves_ShouldPutTheFocusOnNext', async ({ mount, page }) => {
  const talk = await remote(page, mount);
  await page.getByTestId(IDS.press).tap();
  await expect(page.getByTestId(IDS.file)).toBeFocused();

  talk.moveTo(FILE_SLIDE + 1);

  await expect(page.getByTestId('speaker-next')).toBeFocused();
});

test('HandOutStrip_WhenTheLastRowLeavesWhileAnotherPhoneDrives_ShouldPutTheFocusOnTheNotes', async ({
  mount,
  page,
}) => {
  const talk = await remote(page, mount);
  await page.getByTestId(IDS.press).tap();
  await expect(page.getByTestId(IDS.file)).toBeFocused();
  talk.hub.pushPresentationControl(presentationControl());
  await expect(page.getByTestId('speaker-next')).toBeDisabled();
  await page.getByTestId(IDS.file).focus();

  talk.moveTo(FILE_SLIDE + 1);

  await expect(page.getByTestId('speaker-notes')).toBeFocused();
});

// The remote as busy as a hand-out finds it: a timed poll, a countdown and the files, over long notes.
async function busy(page: Page, files: PresenterFile[], { poll = true, countdown = true } = {}) {
  const hub = await stubRemote(page, true);
  if (!poll) await stubPollControlApi(page, deckId, { polls: [] });
  // The hand-outs asked for.
  const writes: string[] = [];
  await page.route('**/hand-out', (route) => {
    writes.push(route.request().url());
    return route.fulfill({ status: 204 });
  });
  await stubQaControlApi(page, deckId, {
    control: qaControlView('live', { live: false, questions: [] }),
  });
  const view = presenterView();
  view.slides[POLL_SLIDE - 1].notes = 'Keep each slice under a week.\n'.repeat(12);
  await page.route(`**/api/decks/${deckId}/presenter`, (route) =>
    route.fulfill({
      json: {
        ...view,
        // df_next comes with the next slide; the others with the one in front.
        files: files.map((f) => ({
          ...f,
          slides: [f.id === 'df_next' ? POLL_SLIDE + 1 : POLL_SLIDE],
        })),
      },
    }),
  );
  const settle = async () => {
    // The first state is on screen before the countdown is pushed over it.
    await expect(page.getByTestId(IDS.strip)).toBeVisible();
    if (poll) await expect(page.getByTestId(POLL_STRIP_TEST_IDS.fold)).toContainText('s left');
    if (countdown)
      hub.pushState({
        ...presentationState({ slide: POLL_SLIDE, timer: { state: 'paused', elapsedMs: 760000 } }),
        seq: undefined,
        countdown: runningWith(18 * 60_000),
      });
    await expect(page.locator('fieldset > section')).toHaveCount(Number(poll) + Number(countdown));
    await fontsLoaded(page);
    return hub;
  };
  return Object.assign(settle, { writes });
}

const STRIPS = {
  APoll: { poll: true, countdown: false },
  ACountdown: { poll: false, countdown: true },
  Both: { poll: true, countdown: true },
} as const;

const PHONE_SIZES = [
  [320, 568],
  [360, 640],
  [390, 664],
  [360, 740],
  [412, 785],
  [390, 844],
  [412, 915],
] as const;

// Closing or opening a strip moves what is below it, so each arrow is checked against where Hand out is afterwards.
for (const text of [100, 200]) {
  for (const count of [1, 3]) {
    for (const [what, strips] of Object.entries(STRIPS)) {
      test(`HandOutStrip_At${text}PercentTextWith${count}FilesAnd${what}_ShouldNeverPutHandOutWhereAnArrowWasTapped`, async ({
        mount,
        page,
      }) => {
        test.setTimeout(90_000);
        const settle = await busy(page, some(count), strips);
        await mount(<AppRoutes />, { hooksConfig: { route: `/remote/${deckId}` } });
        await settle();
        await page.addStyleTag({ content: `html { font-size: ${text}% }` });
        // The countdown takes no press just after its buttons arrive.
        await page.waitForTimeout(600);
        const own = page.getByTestId(FOLD);
        const folds = [
          ...(strips.poll ? [page.getByTestId(POLL_STRIP_TEST_IDS.fold)] : []),
          ...(strips.countdown ? [page.getByTestId(COUNTDOWN_STRIP_TEST_IDS.fold)] : []),
          own,
        ];
        // Without moving the pointer: at large text Hand out is over the middle of this strip's button.
        const toggle = async (fold: Locator) => {
          const was = await fold.getAttribute('aria-expanded');
          await fold.dispatchEvent('click');
          await expect(fold).toHaveAttribute('aria-expanded', String(was !== 'true'));
        };
        for (const [width, height] of PHONE_SIZES) {
          await page.setViewportSize({ width, height });
          let checked = 0;
          for (const open of [false, true]) {
            if ((await own.getAttribute('aria-expanded')) !== String(open)) await toggle(own);
            for (const fold of folds)
              // Once each way, which leaves the strip as it was.
              for (let turn = 0; turn < 2; turn++) {
                const column = await arrowColumn(fold);
                await toggle(fold);
                for (const press of await page.getByTestId(IDS.press).all()) {
                  const box = await at(press);
                  const shared =
                    box.x < column.x + column.width &&
                    column.x < box.x + box.width &&
                    box.y < column.y + column.height &&
                    column.y < box.y + box.height;
                  expect(shared, `${width}x${height}, strip ${open ? 'open' : 'folded'}`).toBe(
                    false,
                  );
                  // The column alone, whatever the height of the parts above.
                  expect(box.x + box.width).toBeLessThanOrEqual((await arrowColumn(own)).x + 0.5);
                  checked++;
                }
              }
          }
          // There was a Hand out to look at.
          expect(checked).toBeGreaterThan(0);
        }
      });
    }
  }
}

for (const [what, fold, strips, width, height] of [
  ['ThePolls', POLL_STRIP_TEST_IDS.fold, STRIPS.APoll, 360, 640],
  ['ThePolls', POLL_STRIP_TEST_IDS.fold, STRIPS.APoll, 390, 844],
  ['TheCountdowns', COUNTDOWN_STRIP_TEST_IDS.fold, STRIPS.ACountdown, 360, 740],
] as const) {
  for (const count of [1, 3]) {
    for (const open of [false, true]) {
      test(`HandOutStrip_At${width}x${height}With${count}FilesStripOpen${open}_When${what}ArrowIsTappedTwice_ShouldSendNothing`, async ({
        mount,
        page,
      }) => {
        await page.setViewportSize({ width, height });
        const settle = await busy(page, some(count), strips);
        await mount(<AppRoutes />, { hooksConfig: { route: `/remote/${deckId}` } });
        await settle();
        const own = page.getByTestId(FOLD);
        if ((await own.getAttribute('aria-expanded')) !== String(open)) await own.tap(WORDS);
        await expect(own).toHaveAttribute('aria-expanded', String(open));
        if (count === 1 || open) await expect(page.getByTestId(IDS.press).first()).toBeEnabled();
        const other = page.getByTestId(fold);

        // Closing it, and then opening it: the two ways it moves what is below.
        if ((await other.getAttribute('aria-expanded')) === 'false') {
          await page.waitForTimeout(700);
          await other.tap();
        }
        for (const from of ['true', 'false']) {
          await expect(other).toHaveAttribute('aria-expanded', from);
          await other.scrollIntoViewIfNeeded();
          const point = await arrow(other);
          await page.waitForTimeout(700);
          await page.touchscreen.tap(...point);
          await expect(other).toHaveAttribute('aria-expanded', String(from !== 'true'));
          await page.waitForTimeout(700);
          await page.touchscreen.tap(...point);
          await page.waitForTimeout(200);
          expect(settle.writes).toEqual([]);
          // The second tap may have landed on the arrow again.
          if ((await other.getAttribute('aria-expanded')) === from) {
            await page.waitForTimeout(700);
            await other.tap();
          }
        }
      });
    }
  }
}

// Every point of the line that takes a tap, along its top, middle and bottom.
const tappable = (fold: Locator) =>
  fold.evaluate((button) => {
    button.scrollIntoView({ block: 'nearest' });
    const { left, right, top, bottom } = button.getBoundingClientRect();
    const points: [number, number][] = [];
    for (const y of [top + 1, (top + bottom) / 2, bottom - 1])
      for (let x = left + 1; x < right + 3; x += 4) {
        const at = [Math.min(x, right - 1), y] as [number, number];
        if (button.contains(document.elementFromPoint(...at))) points.push(at);
      }
    return { points, left, width: right - left, middle: (top + bottom) / 2 };
  });

// The points that are Hand out, or within 8px of it.
const onHandOut = (page: Page, points: [number, number][]) =>
  page.evaluate(
    ([points, press]) =>
      points.flatMap(([x, y]) => {
        for (let dx = -8; dx <= 8; dx += 2)
          for (let dy = -8; dy <= 8; dy += 2)
            if (
              Math.hypot(dx, dy) <= 8 &&
              document.elementFromPoint(x + dx, y + dy)?.closest(`[data-testid="${press}"]`)
            )
              return [{ x, y, dx, dy }];
        return [];
      }),
    [points, IDS.press] as const,
  );

// A tap on the line folds or opens the strip, and a second tap in the same place must not find Hand out there.
for (const count of [1, 3, 8]) {
  for (const [what, strips] of [
    ['APollAndACountdown', STRIPS.Both],
    ['NoOtherStrip', { poll: false, countdown: false }],
  ] as const) {
    test(`HandOutStrip_With${count}FilesAnd${what}_ShouldHaveNoHandOutWhereItsLineWasTapped`, async ({
      mount,
      page,
    }) => {
      test.setTimeout(90_000);
      const settle = await busy(page, some(count), strips);
      await mount(<AppRoutes />, { hooksConfig: { route: `/remote/${deckId}` } });
      await settle();
      const fold = page.getByTestId(FOLD);
      const toggle = async () => {
        const was = await fold.getAttribute('aria-expanded');
        await fold.dispatchEvent('click');
        await expect(fold).toHaveAttribute('aria-expanded', String(was !== 'true'));
      };
      const found: string[] = [];
      for (const text of [100, 200]) {
        await page.addStyleTag({ content: `html { font-size: ${text}% }` });
        for (const [width, height] of PHONE_SIZES) {
          await page.setViewportSize({ width, height });
          for (const open of [false, true]) {
            if ((await fold.getAttribute('aria-expanded')) !== String(open)) await toggle();
            const { points, left, width: line, middle } = await tappable(fold);
            const where = `${width}x${height} ${text}% from ${open ? 'open' : 'folded'}`;
            // The line still takes taps, on the words and on the arrow.
            const xs = points.filter(([, y]) => y === middle).map(([x]) => x - left);
            expect(xs[0], where).toBeLessThan(8);
            expect(xs.at(-1), where).toBeGreaterThan(line - 8);
            if (width === 320)
              console.log(
                `MEASURE ${where}: line ${Math.round(line)}px, taps ${xs.length * 4}px, words to ${Math.round(Math.max(...xs.filter((x) => x < line / 2 + 60)))}px`,
              );
            await toggle();
            // There is a Hand out to keep away from: on the line or in a row.
            if (!open || count === 1)
              await expect(page.getByTestId(IDS.press).first(), where).toBeAttached();
            const bad = await onHandOut(page, points);
            if (bad.length > 0) {
              const xs = bad.map((p) => Math.round(p.x - left));
              found.push(
                `${where}: ${bad.length} of ${points.length} points, x ${Math.min(...xs)}..${Math.max(...xs)} of ${Math.round(line)}`,
              );
            }
          }
        }
      }
      expect(found).toEqual([]);
    });
  }
}

for (const [count, width, height] of [
  [3, 360, 640],
  [1, 390, 844],
] as const) {
  test(`HandOutStrip_At${width}x${height}With${count}Files_WhenTheLineIsTappedTwiceBesideItsArrow_ShouldSendNothing`, async ({
    mount,
    page,
  }) => {
    await page.setViewportSize({ width, height });
    const talk = await remote(page, mount, { files: some(count) });
    const fold = page.getByTestId(FOLD);
    if (count === 1) await expect(page.getByTestId(IDS.press)).toBeEnabled();
    const line = await at(fold);
    const point = [line.x + line.width * 0.7, line.y + line.height / 2] as const;

    await page.waitForTimeout(700);
    await page.touchscreen.tap(...point);
    await page.waitForTimeout(700);
    await page.touchscreen.tap(...point);
    await page.waitForTimeout(200);

    expect(talk.writes).toEqual([]);
    // The words still fold or open the strip, and a Hand out does send.
    const was = await fold.getAttribute('aria-expanded');
    await fold.tap(WORDS);
    await expect(fold).toHaveAttribute('aria-expanded', String(was !== 'true'));
    if (count > 1) await page.getByTestId(IDS.press).first().tap();
    else await page.getByTestId(IDS.press).click();
    await expect.poll(() => talk.writes.length).toBe(1);
  });
}

const SHORT_PHONES = [
  [320, 568],
  [360, 640],
  [390, 664],
] as const;

for (const [width, height] of SHORT_PHONES) {
  for (const [what, files] of [
    ['1File', some(1)],
    ['1LongName', [file({ name: LONG })]],
    ['1PaperFile', some(1, { audience: false })],
    ['3Files', some(3)],
    ['8Files', some(8)],
    ['1PaperFileAndNext', [file({ audience: false }), file({ id: 'df_next' })]],
    [
      '3MixedFilesAndNext',
      [
        file({ id: 'df_a', audience: false }),
        file({ id: 'df_b', handedOut: true }),
        file({ id: 'df_c' }),
        file({ id: 'df_next' }),
      ],
    ],
  ] as const) {
    test(`HandOutStrip_At${width}x${height}With${what}Folded_ShouldLeaveTwoLinesOfNotes`, async ({
      mount,
      page,
    }) => {
      await page.setViewportSize({ width, height });
      const settle = await busy(page, [...files]);
      await mount(<AppRoutes />, { hooksConfig: { route: `/remote/${deckId}` } });
      await settle();
      await expect(page.getByTestId(FOLD)).toHaveAttribute('aria-expanded', 'false');

      await expect.poll(async () => (await notesInView(page)).lines).toBeGreaterThanOrEqual(2);
      const notes = await notesInView(page);
      console.log(`MEASURE ${width}x${height} ${what} folded: ${notes.lines} lines`);
      await expectUncovered(page.getByTestId('speaker-next'));
      expect(await previewCovered(page)).toBe(0);
      await expectNoSidewaysScroll(page);
      await expectTouchSize(page.getByTestId(FOLD));
      if (what === '1File' || what === '1LongName') {
        await expectTouchSize(page.getByTestId(IDS.press));
        await expectUncovered(page.getByTestId(IDS.press));
        const press = await at(page.getByTestId(IDS.press));
        const next = await at(page.getByTestId('speaker-next'));
        expect(next.y - (press.y + press.height)).toBeGreaterThan(40);
      }
    });
  }
}

for (const [width, height] of SHORT_PHONES) {
  for (const count of [1, 3, 8]) {
    test(`HandOutStrip_At${width}x${height}With${count}FilesOpened_ShouldKeepNextAndEveryButtonInReach`, async ({
      mount,
      page,
    }) => {
      await page.setViewportSize({ width, height });
      const settle = await busy(page, some(count));
      await mount(<AppRoutes />, { hooksConfig: { route: `/remote/${deckId}` } });
      await settle();

      await page.getByTestId(FOLD).tap(WORDS);

      await expect(page.getByTestId(IDS.press)).toHaveCount(count);
      console.log(
        `MEASURE ${width}x${height} ${count} files open: ${(await notesInView(page)).lines} lines`,
      );
      await expectUncovered(page.getByTestId('speaker-next'));
      await expectNoSidewaysScroll(page);
      for (const press of await page.getByTestId(IDS.press).all()) await expectTouchSize(press);
      await page.getByTestId(IDS.press).last().scrollIntoViewIfNeeded();
      await expectUncovered(page.getByTestId(IDS.press).last());
    });
  }
}

for (const [width, height] of [
  [320, 801],
  [360, 801],
  [412, 801],
] as const) {
  test(`HandOutStrip_At${width}x${height}With3Files_ShouldStartOpenAndKeepTwoLinesOfNotes`, async ({
    mount,
    page,
  }) => {
    await page.setViewportSize({ width, height });
    const settle = await busy(page, some(3));
    await mount(<AppRoutes />, { hooksConfig: { route: `/remote/${deckId}` } });
    await settle();

    await expect(page.getByTestId(FOLD)).toHaveAttribute('aria-expanded', 'true');
    const notes = await notesInView(page);
    console.log(`MEASURE ${width}x${height} 3 files open: ${notes.lines} lines`);
    expect(notes.lines).toBeGreaterThanOrEqual(2);
    await expectUncovered(page.getByTestId('speaker-next'));
  });
}

test('HandOutStrip_At390x844_ShouldStartOpenAndKeepTwoLinesOfNotesWith8Files', async ({
  mount,
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const settle = await busy(page, some(8));
  await mount(<AppRoutes />, { hooksConfig: { route: `/remote/${deckId}` } });
  await settle();

  await expect(page.getByTestId(FOLD)).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByTestId(IDS.press)).toHaveCount(8);
  const notes = await notesInView(page);
  console.log(`MEASURE 390x844 8 files open: ${notes.lines} lines`);
  expect(notes.lines).toBeGreaterThanOrEqual(2);
  await expectUncovered(page.getByTestId('speaker-next'));
});

for (const [what, files] of [
  ['AFile', [file({ name: LONG })]],
  ['ThreeFiles', some(3)],
] as const) {
  test(`HandOutStrip_At200PercentTextWith${what}_ShouldWrapAndKeepTheNotesReachable`, async ({
    mount,
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    const settle = await busy(page, [...files]);
    await mount(<AppRoutes />, { hooksConfig: { route: `/remote/${deckId}` } });
    await settle();
    const small = await at(page.getByTestId(FOLD));

    await page.addStyleTag({ content: 'html { font-size: 200% }' });
    if (files.length > 1) await page.getByTestId(FOLD).tap(WORDS);

    // In rem: the words grow with the text.
    expect((await at(page.getByTestId(FOLD))).height).toBeGreaterThanOrEqual(small.height);
    // Nothing in the strip sticks out or is cut off sideways. (The status bar's timer is already wider than the screen
    // at this size, with or without files.)
    const widest = await page
      .getByTestId(IDS.strip)
      .evaluate((strip) =>
        Math.max(
          ...[strip, ...strip.querySelectorAll('*')].map((el) =>
            Math.max(
              el.getBoundingClientRect().right - 320,
              el.getBoundingClientRect().width > 1 ? el.scrollWidth - el.clientWidth : 0,
            ),
          ),
        ),
      );
    expect(widest).toBeLessThanOrEqual(0);
    for (const press of await page.getByTestId(IDS.press).all()) await expectTouchSize(press);
    await page.getByTestId(IDS.press).first().scrollIntoViewIfNeeded();
    await expectUncovered(page.getByTestId(IDS.press).first());
    await page.getByTestId('speaker-notes').scrollIntoViewIfNeeded();
    const notes = await notesInView(page);
    console.log(`MEASURE 320x568 200% ${what}: ${notes.lines} lines`);
    expect(notes.lines).toBeGreaterThanOrEqual(2);
    await expectUncovered(page.getByTestId('speaker-next'));
  });
}

test.describe('held sideways', () => {
  test.use(SIDEWAYS);

  test('HandOutStrip_Sideways_ShouldFoldAndOpenWithoutCoveringNext', async ({ mount, page }) => {
    const settle = await busy(page, some(1));
    await mount(<AppRoutes />, { hooksConfig: { route: `/remote/${deckId}` } });
    await settle();
    await expect(page.getByTestId(FOLD)).toHaveAttribute('aria-expanded', 'false');
    await expectUncovered(page.getByTestId(IDS.press));
    await expectUncovered(page.getByTestId('speaker-next'));
    console.log(`MEASURE 740x360 folded: ${(await notesInView(page)).lines} lines`);

    await page.getByTestId(FOLD).tap(WORDS);

    await expect(page.getByTestId(IDS.note)).toBeVisible();
    await expectUncovered(page.getByTestId(IDS.press));
    await expectUncovered(page.getByTestId('speaker-next'));
    await expectNoSidewaysScroll(page);
    console.log(`MEASURE 740x360 open: ${(await notesInView(page)).lines} lines`);
  });
});

test('HandOutStrip_WithALongNameFoldedAndOpen_ShouldClampItThenShowItWhole', async ({
  mount,
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await remote(page, mount, { files: [file({ name: LONG })] });
  const folded = await at(page.getByTestId(IDS.name));
  await expectNoSidewaysScroll(page);

  await page.getByTestId(FOLD).tap(WORDS);

  expect((await at(page.getByTestId(IDS.name))).height).toBeGreaterThan(folded.height * 2);
  await expectNoSidewaysScroll(page);
  await expectTouchSize(page.getByTestId(IDS.press));
});

test('HandOutStrip_At200PercentTextFoldedAndRefused_ShouldShowTheWholeMessage', async ({
  mount,
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await remote(page, mount, { answers: ['not_live'] });
  await page.addStyleTag({ content: 'html { font-size: 200% }' });
  const press = page.getByTestId(IDS.press);
  await expect(press).toBeEnabled();

  await press.tap();

  const message = page.getByTestId(IDS.message);
  await expect(message).toHaveText(deckFiles.notLive.message);
  expect(await message.evaluate((el) => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(1);
});

test('screenshot: the strip folded and open on a short phone', async ({ mount, page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await remote(page, mount);
  await expect(page.getByTestId(IDS.press)).toBeEnabled();
  await expect(page).toHaveScreenshot('remote-strip-folded.png');

  await page.getByTestId(FOLD).tap(WORDS);

  await expect(page).toHaveScreenshot('remote-strip-open.png');
});

for (const [width, height] of SHORT_PHONES) {
  test(`HandOutStrip_At${width}x${height}WithAnotherPhoneInControl_ShouldLeaveNotesInView`, async ({
    mount,
    page,
  }) => {
    await page.setViewportSize({ width, height });
    const settle = await busy(page, some(1));
    await mount(<AppRoutes />, { hooksConfig: { route: `/remote/${deckId}` } });
    const hub = await settle();

    hub.pushPresentationControl(presentationControl());

    await expect(page.getByTestId(IDS.press)).toBeDisabled();
    await page.waitForFunction(() => document.querySelector('fieldset:disabled') !== null);
    const notes = await notesInView(page);
    console.log(`MEASURE ${width}x${height} another phone folded: ${notes.lines} lines`);
    // The banner takes a line of the shortest screen.
    expect(notes.lines).toBeGreaterThanOrEqual(width === 320 ? 1 : 2);
  });
}
