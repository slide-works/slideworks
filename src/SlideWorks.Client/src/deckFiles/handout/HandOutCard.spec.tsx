import { expect, test } from '@playwright/experimental-ct-react';
import type { Locator, Page } from 'playwright/test';
import { AppRoutes } from '../../AppRoutes';
import { deckFiles } from '../../test-support/fixtures/screens';
import { FILE_SLIDE, handOutHarness } from '../../test-support/HandOutHarness';
import { expectNoSidewaysScroll, expectUncovered, fontsLoaded } from '../../test-support/phone';
import type { PresenterFile } from '../types';
import { HAND_OUT_CARD_TEST_IDS as CARD } from './testIds';

const sample = deckFiles.presenterFiles[0];
const file = (change: Partial<PresenterFile>): PresenterFile => ({ ...sample, ...change });
const three = () =>
  ['a', 'b', 'c'].map((letter) =>
    file({ id: `df_${letter}`, name: `${letter}.pdf`, note: 'One each.' }),
  );
const onPhones = (name: string) => `${name} is on the audience's phones.`;

const row = (page: Page, name: string) => page.getByTestId(CARD.file).filter({ hasText: name });
const pressOf = (page: Page, name: string) => row(page, name).getByTestId(CARD.press);
// The card's own status line, which is in the page with the card or without it.
const status = (page: Page) => page.locator('p.hand-out-said[role="status"]');

// Every text any live region of the page comes to hold from here on, so that a result said twice is seen.
async function collectSaid(page: Page) {
  await page.evaluate(() => {
    const said: string[] = [];
    const last = new Map<Element, string>();
    const look = () => {
      for (const region of document.querySelectorAll('[role=status],[role=alert],[aria-live]')) {
        const text = region.textContent ?? '';
        if (last.get(region) === text) continue;
        last.set(region, text);
        if (text) said.push(text);
      }
    };
    look();
    new MutationObserver(look).observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true,
    });
    Object.assign(window, { said });
  });
  return async (part: string) =>
    (await page.evaluate(() => (window as unknown as { said: string[] }).said)).filter((text) =>
      text.includes(part),
    );
}

// Notes when the focus lands on a file's row, on the clock that key events are stamped with.
const noteRowFocus = (page: Page) =>
  page.evaluate(() => {
    document.addEventListener('focusin', (event) => {
      if ((event.target as HTMLElement).dataset.file)
        Object.assign(window, { rowFocusedAt: event.timeStamp });
    });
  });

// A Space on the focused row, stamped this long after the focus landed there, so that no test has to wait.
const spaceAfter = (page: Page, ms: number) =>
  page.getByTestId(CARD.file).evaluate((row, after) => {
    const event = new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true });
    const landed = (window as unknown as { rowFocusedAt: number }).rowFocusedAt;
    Object.defineProperty(event, 'timeStamp', { value: landed + after });
    row.dispatchEvent(event);
  }, ms);

const slidesSent = (updates: { slide: number }[]) => updates.map((update) => update.slide);

const held = () => {
  let release!: () => void;
  const promise = new Promise<void>((resolve) => (release = resolve));
  return { answer: { held: promise }, release };
};

test.beforeEach(({ page }) => page.setViewportSize({ width: 1280, height: 800 }));

test('HandOutCard_WithAFileForNowAndALiveSession_ShouldOfferHandOut', async ({ mount, page }) => {
  const talk = await handOutHarness(page, { screen: 'presenter' });
  await mount(<AppRoutes />, talk.route);
  await talk.ready();

  await expect(page.getByTestId(CARD.when)).toHaveText(['Hand out now']);
  await expect(page.getByTestId(CARD.name)).toHaveText(sample.name);
  await expect(page.getByTestId(CARD.note)).toHaveText(sample.note!);
  await expect(page.getByTestId(CARD.press)).toBeEnabled();
  await expect(page.getByTestId(CARD.press)).toHaveAccessibleName('Hand out');
  await expect(page.getByTestId(CARD.press)).toHaveAccessibleDescription(sample.name);
  await expect(page.getByTestId(CARD.notLive)).toHaveCount(0);
});

test('HandOutCard_WithNoLiveSession_ShouldKeepHandOutOffAndSayWhy', async ({ mount, page }) => {
  const talk = await handOutHarness(page, { screen: 'presenter', live: false });
  await mount(<AppRoutes />, talk.route);
  await talk.ready();

  await expect(page.getByTestId(CARD.notLive)).toHaveText('Works once the session is live.');
  await expect(page.getByTestId(CARD.press)).toBeDisabled();
  await expect(page.getByTestId(CARD.press)).toHaveAccessibleDescription(
    `${sample.name} Works once the session is live.`,
  );
});

test('HandOutCard_WhileSendingAndOnceHandedOut_ShouldBeBusyThenSaySoOnce', async ({
  mount,
  page,
}) => {
  const first = held();
  const talk = await handOutHarness(page, { screen: 'presenter', answers: [first.answer] });
  await mount(<AppRoutes />, talk.route);
  await talk.ready();
  await expect(status(page)).toHaveText('');
  const said = await collectSaid(page);

  await page.getByTestId(CARD.press).click();
  await expect(page.getByTestId(CARD.press)).toHaveAttribute('aria-busy', 'true');
  await expect(page.getByTestId(CARD.press)).toBeDisabled();
  await expect(page.getByTestId(CARD.press)).toBeFocused();
  first.release();

  await expect(page.getByTestId(CARD.given)).toHaveText("✓ On the audience's phones");
  await expect(page.getByTestId(CARD.press)).toHaveCount(0);
  await expect(page.getByTestId(CARD.file)).toBeFocused();
  await expect(status(page)).toHaveText(onPhones(sample.name));
  await expect.poll(() => talk.reads()).toBeGreaterThan(1);
  talk.filesChanged();
  await expect.poll(() => talk.reads()).toBeGreaterThan(2);
  expect(await said(sample.name)).toEqual([onPhones(sample.name)]);
});

test('HandOutCard_WithAPresentersOnlyFileForNow_ShouldSayOnPaper', async ({ mount, page }) => {
  const talk = await handOutHarness(page, {
    screen: 'presenter',
    files: [file({ audience: false })],
  });
  await mount(<AppRoutes />, talk.route);
  await talk.ready();

  await expect(page.getByTestId(CARD.name)).toHaveText(sample.name);
  await expect(page.getByTestId(CARD.note)).toHaveText(sample.note!);
  await expect(page.getByTestId(CARD.paper)).toHaveText('On paper.');
  await expect(page.getByTestId(CARD.press)).toHaveCount(0);
});

test('HandOutCard_WithFilesComingUp_ShouldNameThemWithoutAButton', async ({ mount, page }) => {
  const talk = await handOutHarness(page, {
    screen: 'presenter',
    files: [
      file({ id: 'df_next', name: 'next.pdf', slides: [FILE_SLIDE + 1] }),
      file({ id: 'df_two', name: 'two.pdf', slides: [FILE_SLIDE + 2], audience: false }),
    ],
  });
  await mount(<AppRoutes />, talk.route);
  await talk.ready();

  await expect(page.getByTestId(CARD.when)).toHaveText(['Next slide', 'In 2 slides']);
  await expect(page.getByTestId(CARD.name)).toHaveText(['next.pdf', 'two.pdf']);
  await expect(page.getByTestId(CARD.press)).toHaveCount(0);
  await expect(page.getByTestId(CARD.note)).toHaveCount(0);
  await expect(page.getByTestId(CARD.paper)).toHaveCount(0);
});

for (const [name, answer, message] of [
  ['Refused', 'not_live', deckFiles.notLive.message],
  ['NotAnswered', 'network-down', null],
] as const) {
  test(`HandOutCard_WhenThePressIs${name}_ShouldSayWhyOnceAndWorkAgain`, async ({
    mount,
    page,
  }) => {
    const talk = await handOutHarness(page, {
      screen: 'presenter',
      answers: [answer, answer],
    });
    await mount(<AppRoutes />, talk.route);
    await talk.ready();
    const said = await collectSaid(page);
    const press = page.getByTestId(CARD.press);

    await press.click();
    const shown = page.getByTestId(CARD.message);
    await expect(shown).toHaveText(message ?? /\S/);
    const why = (await shown.textContent())!;
    await expect(status(page)).toHaveText(`${sample.name}: ${why}`);
    await expect(press).toBeFocused();
    await expect(press).toBeEnabled();
    // The message under the row isn't read out as well.
    expect(await said(why)).toEqual([`${sample.name}: ${why}`]);

    // The same refusal again is a new thing to say.
    await press.click();
    await expect.poll(() => said(why)).toHaveLength(2);
    await press.click();
    await expect(page.getByTestId(CARD.given)).toBeVisible();
    await expect(shown).toHaveCount(0);
  });
}

test('HandOutCard_WithNothingAhead_ShouldDrawNoCardAndKeepTheStatusLine', async ({
  mount,
  page,
}) => {
  const talk = await handOutHarness(page, { screen: 'presenter', slide: FILE_SLIDE + 1 });
  await mount(<AppRoutes />, talk.route);
  await talk.ready();

  await expect(status(page)).toHaveCount(1);
  await expect(page.getByTestId(CARD.card)).toHaveCount(0);
  // The hidden line sits in a positioned box, so it can't make the page scroll.
  expect(
    await status(page).evaluate((line) => getComputedStyle(line.parentElement!).position),
  ).toBe('relative');
  await expect(status(page).locator('..')).not.toHaveClass(/hand-out-card/);
});

for (const key of ['Space', 'Enter']) {
  test(`HandOutCard_WhenPressedWith${key}_ShouldHandOutAndNotMoveTheSlide`, async ({
    mount,
    page,
  }) => {
    const talk = await handOutHarness(page, { screen: 'presenter' });
    await mount(<AppRoutes />, talk.route);
    await talk.ready();
    await expect(page.getByTestId(CARD.press)).toBeEnabled();
    await page.getByTestId(CARD.press).focus();

    await page.keyboard.press(key);

    await expect(page.getByTestId(CARD.given)).toBeVisible();
    await expect(page.getByTestId(CARD.file)).toBeFocused();
    expect(talk.writes).toEqual([`POST /${sample.id}/hand-out`]);
    expect(talk.hub.updates).toEqual([]);
    // An arrow still moves the talk, and is the only move it was asked for.
    await page.keyboard.press('ArrowRight');
    await expect.poll(() => talk.hub.updates).toHaveLength(1);
  });
}

test('HandOutCard_WhenSpaceIsPressedOnAButtonThatIsOff_ShouldNotMoveTheSlide', async ({
  mount,
  page,
}) => {
  const talk = await handOutHarness(page, { screen: 'presenter', live: false });
  await mount(<AppRoutes />, talk.route);
  await talk.ready();
  await page.getByTestId(CARD.press).focus();

  await page.keyboard.press('Space');
  await page.keyboard.press('ArrowLeft');

  await expect.poll(() => talk.hub.updates.map((update) => update.slide)).toEqual([FILE_SLIDE - 1]);
  expect(talk.writes).toEqual([]);
});

test('HandOutCard_WhenTheArrowsTakeTheFocusedButtonAway_ShouldKeepTheFocus', async ({
  mount,
  page,
}) => {
  const talk = await handOutHarness(page, {
    screen: 'presenter',
    files: [file({ slides: [FILE_SLIDE, FILE_SLIDE + 2] })],
  });
  await mount(<AppRoutes />, talk.route);
  await talk.ready();
  await expect(page.getByTestId(CARD.press)).toBeEnabled();
  await page.getByTestId(CARD.press).focus();

  // The file is next on this slide: its button goes and its row stays.
  await page.keyboard.press('ArrowLeft');
  await expect.poll(() => talk.hub.updates).toHaveLength(1);
  talk.moveTo(FILE_SLIDE + 1);
  await expect(page.getByTestId(CARD.when)).toHaveText(['Next slide']);
  await expect(page.getByTestId(CARD.file)).toBeFocused();

  // Past its last slide the card goes: the focus is the window's.
  await page.keyboard.press('ArrowRight');
  await expect.poll(() => talk.hub.updates).toHaveLength(2);
  talk.moveTo(FILE_SLIDE + 3);
  await expect(page.getByTestId(CARD.card)).toHaveCount(0);
  await expect(page.locator('main')).toBeFocused();
});

test('HandOutCard_WithThreeFiles_ShouldGiveEachItsOwnButtonAndMessage', async ({ mount, page }) => {
  const talk = await handOutHarness(page, {
    screen: 'presenter',
    files: three(),
    answers: ['not_live', 'not_for_audience', 'file_not_found'],
  });
  await mount(<AppRoutes />, talk.route);
  await talk.ready();
  await expect(page.getByTestId(CARD.press)).toHaveCount(3);

  for (const name of ['a.pdf', 'b.pdf', 'c.pdf']) {
    await pressOf(page, name).click();
    await expect(row(page, name).getByTestId(CARD.message)).toBeVisible();
    await expect(status(page)).toContainText(name);
  }

  const messages = await page.getByTestId(CARD.message).allTextContents();
  expect(new Set(messages).size).toBe(3);
  expect(talk.writes).toEqual(['a', 'b', 'c'].map((letter) => `POST /df_${letter}/hand-out`));
});

test('HandOutCard_WhenDoubleClicked_ShouldSendOneRequestAndNotShiftWhatIsBelow', async ({
  mount,
  page,
}) => {
  const talk = await handOutHarness(page, { screen: 'presenter', files: three() });
  await mount(<AppRoutes />, talk.route);
  await talk.ready();
  await expect(pressOf(page, 'a.pdf')).toBeEnabled();
  const below = () => pressOf(page, 'b.pdf').boundingBox();
  const before = (await below())!;

  await pressOf(page, 'a.pdf').dblclick();

  await expect(row(page, 'a.pdf').getByTestId(CARD.given)).toBeVisible();
  expect(talk.writes).toEqual(['POST /df_a/hand-out']);
  // What is below hasn't moved up.
  expect(Math.abs((await below())!.y - before.y)).toBeLessThanOrEqual(1);
});

test('HandOutCard_WhenTheSecondClickOfADoubleClickLandsOnAnotherButton_ShouldNotPressIt', async ({
  mount,
  page,
}) => {
  const talk = await handOutHarness(page, { screen: 'presenter' });
  await mount(<AppRoutes />, talk.route);
  await talk.ready();
  await expect(page.getByTestId(CARD.press)).toBeEnabled();

  await page.getByTestId(CARD.press).dispatchEvent('click', { detail: 2 });
  expect(talk.writes).toEqual([]);
  await page.getByTestId(CARD.press).dispatchEvent('click', { detail: 1 });
  await expect.poll(() => talk.writes).toHaveLength(1);
});

for (const [name, change] of [
  ['IsRemoved', (files: PresenterFile[]) => files.splice(0, 1)],
  ['TurnsToPresentersOnly', (files: PresenterFile[]) => (files[0].audience = false)],
] as const) {
  test(`HandOutCard_WhenTheFileWithTheFocus${name}_ShouldNotDropTheFocus`, async ({
    mount,
    page,
  }) => {
    const files = three().slice(0, 2);
    const talk = await handOutHarness(page, { screen: 'presenter', files });
    await mount(<AppRoutes />, talk.route);
    await talk.ready();
    await expect(pressOf(page, 'a.pdf')).toBeEnabled();
    await pressOf(page, 'a.pdf').focus();

    change(files);
    talk.filesChanged();

    await expect(page.getByTestId(CARD.press)).toHaveCount(1);
    await expect(page.getByTestId(CARD.file).first()).toBeFocused();
  });
}

test('HandOutCard_WhenTheOnlyFileIsRemovedWhileItsCardShows_ShouldGoAndKeepTheFocus', async ({
  mount,
  page,
}) => {
  const first = held();
  const files = [file({})];
  const talk = await handOutHarness(page, { screen: 'presenter', files, answers: [first.answer] });
  await page.route('**/hand-out', async (route) => {
    await first.answer.held;
    await route.fulfill({
      status: 404,
      json: { error: 'file_not_found', message: 'That file is no longer in this deck.' },
    });
  });
  await mount(<AppRoutes />, talk.route);
  await talk.ready();
  const said = await collectSaid(page);
  await page.getByTestId(CARD.press).click();

  files.splice(0, 1);
  talk.filesChanged();
  await expect(page.getByTestId(CARD.card)).toHaveCount(0);
  await expect(page.locator('main')).toBeFocused();
  first.release();

  // No row is left to say it under.
  const why = `${sample.name}: That file is no longer in this deck.`;
  await expect(status(page)).toHaveText(why);
  expect(await said(sample.name)).toEqual([why]);
});

test('HandOutCard_WhenTheHubReconnectsBeforeTheAnswer_ShouldStillSayItWasHandedOut', async ({
  mount,
  page,
}) => {
  const first = held();
  const talk = await handOutHarness(page, { screen: 'presenter', answers: [first.answer] });
  await mount(<AppRoutes />, talk.route);
  await talk.ready();
  const said = await collectSaid(page);
  await page.getByTestId(CARD.press).click();
  const joins = talk.hub.joined.length;
  const reads = talk.reads();

  talk.hub.drop();
  await expect.poll(() => talk.hub.joined.length, { timeout: 15_000 }).toBeGreaterThan(joins);
  await expect.poll(() => talk.reads()).toBeGreaterThan(reads);
  // The read after the join doesn't have it yet: the press is still on its way.
  await expect(page.getByTestId(CARD.press)).toHaveAttribute('aria-busy', 'true');
  await expect(page.getByTestId(CARD.press)).toBeFocused();
  first.release();

  await expect(page.getByTestId(CARD.given)).toBeVisible();
  await expect(page.getByTestId(CARD.file)).toBeFocused();
  await expect(status(page)).toHaveText(onPhones(sample.name));
  expect(await said(sample.name)).toEqual([onPhones(sample.name)]);
});

test('HandOutCard_WhenTheAnswerIsLostButTheReadShowsIt_ShouldSayItWasHandedOut', async ({
  mount,
  page,
}) => {
  const first = held();
  const talk = await handOutHarness(page, { screen: 'presenter' });
  await page.route('**/hand-out', async (route) => {
    await first.answer.held;
    await route.abort();
  });
  await mount(<AppRoutes />, talk.route);
  await talk.ready();
  await page.getByTestId(CARD.press).click();
  talk.handOutElsewhere(sample.id);
  talk.filesChanged();
  await expect(page.getByTestId(CARD.given)).toBeVisible();
  await expect(page.getByTestId(CARD.file)).toBeFocused();
  first.release();

  await expect(status(page)).toHaveText(onPhones(sample.name));
  await expect(page.getByTestId(CARD.message)).toHaveCount(0);
});

// How much of an element is on the screen: inside the window and every box around it that cuts it off.
const onScreen = (locator: Locator) =>
  locator.evaluate((element) => {
    const at = element.getBoundingClientRect();
    let top = Math.max(at.top, 0);
    let bottom = Math.min(at.bottom, window.innerHeight);
    for (let box = element.parentElement; box; box = box.parentElement) {
      if (getComputedStyle(box).overflowY === 'visible') continue;
      const cut = box.getBoundingClientRect();
      top = Math.max(top, cut.top);
      bottom = Math.min(bottom, cut.bottom);
    }
    return Math.max(0, bottom - top);
  });

const pageScroll = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight);

const bottomBar = (page: Page) => page.getByRole('navigation', { name: 'Presenter tools' });

// The page doesn't scroll, and the whole bottom bar is on the screen.
async function expectOneScreen(page: Page) {
  expect(await pageScroll(page)).toBeLessThanOrEqual(0);
  const bar = bottomBar(page);
  expect(await onScreen(bar)).toBeCloseTo((await bar.boundingBox())!.height, 0);
}

const MIXED = () => [
  file({ id: 'df_a', name: 'a.pdf' }),
  file({ id: 'df_next', name: 'next.pdf', slides: [FILE_SLIDE + 1] }),
  file({ id: 'df_two', name: 'two.pdf', slides: [FILE_SLIDE + 2] }),
];

for (const [width, height] of [
  [1280, 720],
  [1280, 800],
  [1366, 768],
  [1440, 900],
]) {
  for (const [set, files] of [
    ['OneFile', () => three().slice(0, 1)],
    ['TwoFiles', () => three().slice(0, 2)],
    ['ThreeFiles', three],
    [
      'EightFiles',
      () => [...'abcdefgh'].map((one) => file({ id: `df_${one}`, name: `${one}.pdf` })),
    ],
    ['OneNowOneNextOneInTwo', MIXED],
  ] as const) {
    test(`HandOutCard_With${set}At${width}By${height}_ShouldKeepOneScreenAndHalfTheNotes`, async ({
      mount,
      page,
    }) => {
      await page.setViewportSize({ width, height });
      const talk = await handOutHarness(page, { screen: 'presenter', files: files() });
      await mount(<AppRoutes />, talk.route);
      await talk.ready();
      await expect(page.getByTestId(CARD.card)).toBeVisible();
      await fontsLoaded(page);
      const text = page.getByTestId('presenter-notes-body');

      await expectOneScreen(page);
      const shared = await onScreen(text);
      talk.moveTo(FILE_SLIDE + 3);
      await expect(page.getByTestId(CARD.card)).toHaveCount(0);
      await expectOneScreen(page);

      expect(shared).toBeGreaterThanOrEqual((await onScreen(text)) / 2 - 1);
    });
  }
}

test('HandOutCard_WithEightFilesAndTheNotesHidden_ShouldKeepOneScreenAndReachTheLast', async ({
  mount,
  page,
}) => {
  const files = [...'abcdefgh'].map((one) => file({ id: `df_${one}`, name: `${one}.pdf` }));
  const talk = await handOutHarness(page, { screen: 'presenter', files });
  await mount(<AppRoutes />, talk.route);
  await talk.ready();
  await expect(page.getByTestId(CARD.press)).toHaveCount(8);
  await page.keyboard.press('n');
  await expect(page.getByTestId('presenter-notes')).toHaveCount(0);
  await fontsLoaded(page);

  await expectOneScreen(page);
  await pressOf(page, 'h.pdf').scrollIntoViewIfNeeded();
  await expectUncovered(pressOf(page, 'h.pdf'));
});

test('HandOutCard_WhenSpaceIsPressedAgainOnTheRow_ShouldNotMoveTheSlide', async ({
  mount,
  page,
}) => {
  const talk = await handOutHarness(page, { screen: 'presenter' });
  await mount(<AppRoutes />, talk.route);
  await talk.ready();
  await noteRowFocus(page);
  await expect(page.getByTestId(CARD.press)).toBeEnabled();
  await page.getByTestId(CARD.press).focus();

  await page.keyboard.press('Space');
  await expect(page.getByTestId(CARD.file)).toBeFocused();
  await spaceAfter(page, 100);
  await spaceAfter(page, 900);
  await page.keyboard.press('ArrowLeft');

  // The arrow's move is the only one: one from a Space would have arrived before it.
  await expect.poll(() => slidesSent(talk.hub.updates)).toEqual([FILE_SLIDE - 1]);
});

test('HandOutCard_WhenSpaceIsHeldWhileAnotherScreenHandsTheFileOut_ShouldNotMoveTheSlide', async ({
  mount,
  page,
}) => {
  const talk = await handOutHarness(page, { screen: 'presenter' });
  await mount(<AppRoutes />, talk.route);
  await talk.ready();
  await expect(page.getByTestId(CARD.press)).toBeEnabled();
  await page.getByTestId(CARD.press).focus();

  await page.keyboard.down('Space');
  talk.handOutElsewhere(sample.id);
  talk.filesChanged();
  await expect(page.getByTestId(CARD.file)).toBeFocused();
  // A key that is down already repeats.
  for (let i = 0; i < 4; i += 1) await page.keyboard.down('Space');
  await page.keyboard.up('Space');
  await page.keyboard.press('ArrowLeft');

  await expect.poll(() => slidesSent(talk.hub.updates)).toEqual([FILE_SLIDE - 1]);
  expect(talk.writes).toEqual([]);
});

test('HandOutCard_WhenSpaceComesLaterAfterAClickOnHandOut_ShouldMoveTheTalk', async ({
  mount,
  page,
}) => {
  const talk = await handOutHarness(page, { screen: 'presenter' });
  await mount(<AppRoutes />, talk.route);
  await talk.ready();
  await noteRowFocus(page);

  await page.getByTestId(CARD.press).click();
  await expect(page.getByTestId(CARD.file)).toBeFocused();
  await spaceAfter(page, 1500);

  await expect.poll(() => talk.hub.updates).toHaveLength(1);
});

test('HandOutCard_WhenSpaceComesOnTheNextSlideWithTheSameRow_ShouldMoveTheTalk', async ({
  mount,
  page,
}) => {
  const talk = await handOutHarness(page, {
    screen: 'presenter',
    files: [file({ slides: [FILE_SLIDE, FILE_SLIDE + 1] })],
  });
  await mount(<AppRoutes />, talk.route);
  await talk.ready();
  await noteRowFocus(page);
  await expect(page.getByTestId(CARD.press)).toBeEnabled();
  await page.getByTestId(CARD.press).focus();
  await page.keyboard.press('Space');
  await expect(page.getByTestId(CARD.file)).toBeFocused();

  talk.moveTo(FILE_SLIDE + 1);
  await expect(status(page)).toHaveText('');
  await expect(page.getByTestId(CARD.file)).toBeFocused();
  await spaceAfter(page, 1500);

  await expect.poll(() => talk.hub.updates).toHaveLength(1);
});

test('HandOutCard_WhenTheRowIsFocusedAgainByAClick_ShouldTakeSpaceAsNext', async ({
  mount,
  page,
}) => {
  const talk = await handOutHarness(page, { screen: 'presenter' });
  await mount(<AppRoutes />, talk.route);
  await talk.ready();
  await expect(page.getByTestId(CARD.press)).toBeEnabled();
  await page.getByTestId(CARD.press).focus();
  await page.keyboard.press('Space');
  await expect(page.getByTestId(CARD.file)).toBeFocused();

  await page.getByTestId(CARD.file).blur();
  await page.getByTestId(CARD.name).click();
  await expect(page.getByTestId(CARD.file)).toBeFocused();
  await page.keyboard.press('Space');

  await expect.poll(() => talk.hub.updates).toHaveLength(1);
});

test('HandOutCard_WhenEnterIsHeldOnARefusedPress_ShouldSendOnce', async ({ mount, page }) => {
  const talk = await handOutHarness(page, {
    screen: 'presenter',
    answers: ['not_live', 'not_live', 'not_live'],
  });
  await mount(<AppRoutes />, talk.route);
  await talk.ready();
  await expect(page.getByTestId(CARD.press)).toBeEnabled();
  await page.getByTestId(CARD.press).focus();

  await page.keyboard.down('Enter');
  await expect(page.getByTestId(CARD.message)).toBeVisible();
  for (let i = 0; i < 3; i += 1) {
    await page.keyboard.down('Enter');
    await expect(page.getByTestId(CARD.press)).toHaveAttribute('aria-busy', 'false');
  }
  await page.keyboard.up('Enter');
  await page.keyboard.press('ArrowRight');
  await expect.poll(() => talk.hub.updates).toHaveLength(1);

  expect(talk.writes).toEqual([`POST /${sample.id}/hand-out`]);
});

test('HandOutCard_WhenTheWindowLosesTheFocusDuringAPress_ShouldStillFocusTheRow', async ({
  mount,
  page,
}) => {
  const first = held();
  const talk = await handOutHarness(page, { screen: 'presenter', answers: [first.answer] });
  await mount(<AppRoutes />, talk.route);
  await talk.ready();
  await page.getByTestId(CARD.press).click();

  // What a window that loses the focus sends: a blur, with the button still the active element.
  await page.getByTestId(CARD.press).dispatchEvent('focusout', { bubbles: true });
  await expect(page.getByTestId(CARD.press)).toBeFocused();
  first.release();

  await expect(page.getByTestId(CARD.given)).toBeVisible();
  await expect(page.getByTestId(CARD.file)).toBeFocused();
});

test('HandOutCard_WhenTheSlideChangesAfterARefusal_ShouldEmptyTheStatusLine', async ({
  mount,
  page,
}) => {
  const talk = await handOutHarness(page, { screen: 'presenter', answers: ['not_live'] });
  await mount(<AppRoutes />, talk.route);
  await talk.ready();
  await page.getByTestId(CARD.press).click();
  await expect(status(page)).toContainText(sample.name);

  talk.moveTo(FILE_SLIDE + 1);

  await expect(page.getByTestId(CARD.card)).toHaveCount(0);
  await expect(status(page)).toHaveText('');
});

test('HandOutCard_WithTheNotesHiddenAndNothingAhead_ShouldStillSayALateAnswer', async ({
  mount,
  page,
}) => {
  const first = held();
  const talk = await handOutHarness(page, { screen: 'presenter', answers: [first.answer] });
  await mount(<AppRoutes />, talk.route);
  await talk.ready();
  await page.getByTestId(CARD.press).click();
  await page.keyboard.press('n');
  await expect(page.getByTestId('presenter-notes')).toHaveCount(0);
  talk.moveTo(FILE_SLIDE + 1);
  await expect(page.getByTestId(CARD.card)).toHaveCount(0);
  first.release();

  // By role: a line that isn't drawn at all has none.
  await expect(page.getByRole('status').filter({ hasText: sample.name })).toHaveText(
    onPhones(sample.name),
  );
});

test('HandOutCard_WithLargerText_ShouldGrowTheNameAndOnPaperWithIt', async ({ mount, page }) => {
  const talk = await handOutHarness(page, {
    screen: 'presenter',
    files: [file({ audience: false })],
  });
  await mount(<AppRoutes />, talk.route);
  await talk.ready();

  await expect(page.getByTestId(CARD.name)).toHaveCSS('font-size', '14px');
  await expect(page.getByTestId(CARD.paper)).toHaveCSS('font-size', '14px');
  await page.evaluate(() => (document.documentElement.style.fontSize = '200%'));
  await expect(page.getByTestId(CARD.name)).toHaveCSS('font-size', '28px');
  await expect(page.getByTestId(CARD.paper)).toHaveCSS('font-size', '28px');
});

for (const [name, viewport, text] of [
  ['InANarrowWindow', { width: 890, height: 506 }, '100%'],
  ['AtDoubleText', { width: 1280, height: 800 }, '200%'],
] as const) {
  test(`HandOutCard_WhenHandedOut${name}_ShouldNotMoveTheFileBelow`, async ({ mount, page }) => {
    await page.setViewportSize(viewport);
    const talk = await handOutHarness(page, { screen: 'presenter', files: three().slice(0, 2) });
    await mount(<AppRoutes />, talk.route);
    await talk.ready();
    await page.evaluate((to) => (document.documentElement.style.fontSize = to), text);
    await expect(pressOf(page, 'a.pdf')).toBeEnabled();
    await fontsLoaded(page);
    // Within the card, which scrolls.
    const apart = async () =>
      (await row(page, 'b.pdf').boundingBox())!.y - (await row(page, 'a.pdf').boundingBox())!.y;
    const before = await apart();

    await pressOf(page, 'a.pdf').click();
    await expect(row(page, 'a.pdf').getByTestId(CARD.given)).toBeVisible();

    expect(Math.abs((await apart()) - before)).toBeLessThanOrEqual(1);
  });
}

const LONG = `${'a'.repeat(116)}.pdf`;

for (const size of ['100%', '200%']) {
  test(`HandOutCard_WithLongNamesAndSeveralFilesAt${size.slice(0, -1)}PercentText_ShouldFitAndReachEveryButton`, async ({
    mount,
    page,
  }) => {
    const talk = await handOutHarness(page, {
      screen: 'presenter',
      files: three().map((one) => ({ ...one, name: `${one.name[0]}${LONG}` })),
    });
    await mount(<AppRoutes />, talk.route);
    await talk.ready();
    await page.evaluate((text) => (document.documentElement.style.fontSize = text), size);
    await expect(page.getByTestId(CARD.press)).toHaveCount(3);
    await fontsLoaded(page);

    await expectNoSidewaysScroll(page);
    expect(
      await page.getByTestId(CARD.card).evaluate((card) => card.scrollWidth - card.clientWidth),
    ).toBe(0);
    for (const press of await page.getByTestId(CARD.press).all()) {
      await press.evaluate((button) => button.scrollIntoView({ block: 'center' }));
      await expectUncovered(press);
    }
  });
}

test('screenshot: the card with a file for now, one on the phones and one coming up', async ({
  mount,
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  const talk = await handOutHarness(page, {
    screen: 'presenter',
    files: [
      file({ name: 'exercise-4-business-model.pdf', note: 'One canvas per table.' }),
      file({ id: 'df_given', name: 'reading-list.pdf', note: null, handedOut: true }),
      file({ id: 'df_next', name: 'role-cards.pdf', slides: [FILE_SLIDE + 1] }),
    ],
  });
  await mount(<AppRoutes />, talk.route);
  await talk.ready();
  // With the notes hidden the whole card is drawn.
  await page.keyboard.press('n');
  await expect(page.getByTestId('presenter-notes')).toHaveCount(0);
  await expect(page.getByTestId(CARD.press)).toBeEnabled();
  await fontsLoaded(page);

  await expect(page.getByTestId(CARD.card)).toHaveScreenshot('hand-out-card.png');
});
