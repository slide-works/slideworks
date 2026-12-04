import { test, expect } from '@playwright/experimental-ct-react';
import { CAPTIONS_TEST_IDS as IDS } from '../../captions/testIds';
import type { CaptionFeed } from '../../captions/captionFeed';
import { captionLine, captionsState } from '../../test-support/fixtures/captions';
import { deckPlay } from '../../test-support/fixtures/screens';
import { mountPlayer } from '../../test-support/mountPlayer';
import { stubApi } from '../../test-support/stubApi';
import { JoinProvider } from '../../slides/JoinContext';
import type { DeckPlayView } from '../../api/types';
import type { Page } from 'playwright/test';
import { Player } from '../Player';
import { ScreenCaptionsFixture } from './ScreenCaptionsFixture';

// The captions bar over the big screen (SW-884 D18, D31), through the fixture provider.
test.use({ viewport: { width: 1920, height: 1080 } });

test.beforeEach(async ({ page }) => {
  await stubApi(page, {});
});

const live = captionsState('pausedLeftApp', { state: 'live', pausedBy: null, speakerName: 'Sam' });
const feedOf = (state: CaptionFeed['state']): CaptionFeed => ({
  state,
  lines: [
    captionLine('finalTranslated', { seq: 1, lang: 'en', from: 'en', text: 'Welcome, everyone.' }),
    captionLine('finalTranslated', { seq: 2, lang: 'en', from: 'en', text: 'Let us begin.' }),
  ],
  partial: null,
});

const deckWith = (captions: boolean, joinBar = false): DeckPlayView => ({
  ...deckPlay,
  look: { ...deckPlay.look, captions, joinBar },
});

const screen = (deck: DeckPlayView, feed: CaptionFeed | null) => (
  <JoinProvider deckId={deck.id} join={{ ...deck.join, live: true }} owner={false}>
    <ScreenCaptionsFixture feed={feed}>
      <Player deck={deck} />
    </ScreenCaptionsFixture>
  </JoinProvider>
);

test('CaptionsLayer_WhenLookCaptionsOn_ShouldShowHeardFinals', async ({ mount, page }) => {
  await mountPlayer(mount, page, screen(deckWith(true), feedOf(live)));

  await expect(page.getByTestId(IDS.screenBar)).toBeVisible();
  await expect(page.getByTestId(IDS.screenLine)).toHaveText([
    'Welcome, everyone.',
    'Let us begin.',
  ]);
});

test('CaptionsLayer_WhenScreenShowsThai_ShouldMarkEachLineWithItsLanguage', async ({
  mount,
  page,
}) => {
  const thai: CaptionFeed = {
    state: live,
    lines: [
      captionLine('finalTranslated', { seq: 1, lang: 'th', from: 'en', text: 'ยินดีต้อนรับทุกคน' }),
    ],
    partial: null,
  };
  await mountPlayer(mount, page, screen(deckWith(true), thai));

  await expect(page.getByTestId(IDS.screenLine)).toHaveText(['ยินดีต้อนรับทุกคน']);
  await expect(page.getByTestId(IDS.screenLine)).toHaveAttribute('lang', 'th');
});

test('CaptionsLayer_WhenALineIsBeingSpoken_ShouldShowItAfterTheFinals', async ({ mount, page }) => {
  const partial = captionLine('partial', { seq: 3, lang: 'en', from: 'en', text: 'And now the' });
  await mountPlayer(mount, page, screen(deckWith(true), { ...feedOf(live), partial }));

  await expect(page.getByTestId(IDS.screenLine)).toHaveText([
    'Welcome, everyone.',
    'Let us begin.',
  ]);
  await expect(page.getByTestId(IDS.screenPartial)).toHaveText('And now the');
  await expect(page.getByTestId(IDS.screenPartial)).toHaveAttribute('lang', 'en');
});

// The room reads top to bottom: the box keeps its size and place, and the text only ever rolls up.
const sentence = (seq: number) =>
  captionLine('finalTranslated', {
    seq,
    lang: 'en',
    from: 'en',
    text: `Sentence ${seq} is long enough to take most of a row of the captions box on the big screen.`,
  });

const feedOfFinals = (count: number, partial: CaptionFeed['partial'] = null): CaptionFeed => ({
  state: live,
  // The feed holds the last two finals; the layer keeps the rest of the run itself.
  lines: Array.from({ length: count }, (_, index) => sentence(index + 1)).slice(-2),
  partial,
});

// A line's top, or -Infinity once it has rolled off the top and been dropped.
const topOf = async (page: Page, testId: string, text: string) => {
  const line = page.getByTestId(testId).filter({ hasText: text });
  return (await line.count()) === 0 ? -Infinity : ((await line.boundingBox())?.y ?? Number.NaN);
};

test('CaptionsLayer_WhenLinesKeepComing_ShouldKeepTheBoxStillAndOnlyRollUp', async ({
  mount,
  page,
}) => {
  const deck = deckWith(true);
  const player = await mountPlayer(mount, page, screen(deck, feedOfFinals(2)));
  const bar = page.getByTestId(IDS.screenBar);
  const boxBefore = await bar.boundingBox();
  let rolledUp = false;

  for (let count = 3; count <= 8; count += 1) {
    // Where the newest line is now, and where it is once the next one is in and the roll has ended.
    const before = await topOf(page, IDS.screenLine, `Sentence ${count - 1} `);
    await player.update(screen(deck, feedOfFinals(count)));
    await expect(page.getByTestId(IDS.screenLine).last()).toContainText(`Sentence ${count} `);
    await page.waitForTimeout(400);
    const after = await topOf(page, IDS.screenLine, `Sentence ${count - 1} `);

    expect(after).toBeLessThanOrEqual(before);
    rolledUp ||= after < before;
  }

  expect(rolledUp).toBe(true);
  expect(await bar.boundingBox()).toEqual(boxBefore);
  // The newest line is inside the box.
  const newest = await page.getByTestId(IDS.screenLine).last().boundingBox();
  expect(newest!.y + newest!.height).toBeLessThanOrEqual(boxBefore!.y + boxBefore!.height);
});

test('CaptionsLayer_WhenAFinalIsShorterThanItsPartial_ShouldNotMoveTheTextDown', async ({
  mount,
  page,
}) => {
  const deck = deckWith(true);
  const long = captionLine('partial', {
    seq: 7,
    lang: 'en',
    from: 'en',
    text: 'A partial that runs on and on over two rows of the box before the final comes in a lot shorter than it was.',
  });
  const player = await mountPlayer(mount, page, screen(deck, feedOfFinals(6, long)));
  await page.waitForTimeout(400);
  const before = await topOf(page, IDS.screenLine, 'Sentence 6 ');

  await player.update(
    screen(deck, { ...feedOfFinals(6), lines: [sentence(6), { ...sentence(7), text: 'Short.' }] }),
  );
  await expect(page.getByTestId(IDS.screenPartial)).toHaveCount(0);
  await page.waitForTimeout(400);

  expect(await topOf(page, IDS.screenLine, 'Sentence 6 ')).toBeLessThanOrEqual(before);
});

test('CaptionsLayer_WhenOnlyALineIsBeingSpoken_ShouldShowIt', async ({ mount, page }) => {
  const partial = captionLine('partial', { seq: 1, lang: 'en', from: 'en', text: 'Welcome' });
  await mountPlayer(mount, page, screen(deckWith(true), { state: live, lines: [], partial }));

  await expect(page.getByTestId(IDS.screenBar)).toBeVisible();
  await expect(page.getByTestId(IDS.screenLine)).toHaveCount(0);
  await expect(page.getByTestId(IDS.screenPartial)).toHaveText('Welcome');
});

test('CaptionsLayer_WhenLookCaptionsOff_ShouldRenderNothing', async ({ mount, page }) => {
  await mountPlayer(mount, page, screen(deckWith(false), feedOf(live)));

  await expect(page.getByTestId(IDS.screenBar)).toHaveCount(0);
});

test('CaptionsLayer_WhenCaptionsNotLive_ShouldRenderNothing', async ({ mount, page }) => {
  await mountPlayer(
    mount,
    page,
    screen(deckWith(true), feedOf({ ...live, state: 'paused', pausedBy: 'leftApp' })),
  );

  await expect(page.getByTestId(IDS.screenBar)).toHaveCount(0);
});

test('CaptionsLayer_WhenNoProvider_ShouldRenderNothing', async ({ mount, page }) => {
  await mountPlayer(mount, page, screen(deckWith(true), null));

  await expect(page.getByTestId(IDS.screenBar)).toHaveCount(0);
});

test('screenshot: big screen with captions and the join bar', async ({ mount, page }) => {
  await mountPlayer(mount, page, screen(deckWith(true, true), feedOf(live)));
  await expect(page.getByTestId(IDS.screenBar)).toBeVisible();
  await expect(page.getByTestId('join-bar').first()).toBeVisible();

  await expect(page.getByTestId('player-canvas')).toHaveScreenshot('captions-and-join-bar.png', {
    maxDiffPixels: 4000,
  });
});

test('CaptionsLayer_WhenCaptionDebugLinesCarrySource_ShouldShowSourceBesideEachTranslation', async ({
  mount,
  page,
}) => {
  const debug: CaptionFeed = {
    state: live,
    lines: [
      captionLine('finalDebug', { seq: 1 }),
      captionLine('finalDebug', {
        seq: 2,
        source: 'Then the second.',
        text: 'จากนั้นเรื่องที่สอง',
      }),
    ],
    partial: captionLine('partial', { seq: 3, lang: 'th', text: 'แล้ว', source: 'And' }),
  };
  await mountPlayer(mount, page, screen(deckWith(true), debug));

  await expect(page.getByTestId(IDS.screenDebug)).toBeVisible();
  await expect(page.getByTestId(IDS.screenSource)).toHaveText([
    captionLine('finalDebug').source!,
    'Then the second.',
    'And',
  ]);
  await expect(page.getByTestId(IDS.screenLine)).toHaveText([
    captionLine('finalDebug').text,
    'จากนั้นเรื่องที่สอง',
  ]);
  await expect(page.getByTestId(IDS.screenPartial)).toHaveText('แล้ว');
  // Each source sits to the left of its translation, on the same row.
  const source = await page.getByTestId(IDS.screenSource).first().boundingBox();
  const line = await page.getByTestId(IDS.screenLine).first().boundingBox();
  expect(source!.x).toBeLessThan(line!.x);
  expect(Math.abs(source!.y - line!.y)).toBeLessThan(2);
});

test('CaptionsLayer_WhenLinesCarryNoSource_ShouldShowTheRollUpNotTheDebugBox', async ({
  mount,
  page,
}) => {
  await mountPlayer(mount, page, screen(deckWith(true), feedOf(live)));

  await expect(page.getByTestId(IDS.screenBar)).toBeVisible();
  await expect(page.getByTestId(IDS.screenDebug)).toHaveCount(0);
  await expect(page.getByTestId(IDS.screenSource)).toHaveCount(0);
});
