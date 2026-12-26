import { test, expect } from '@playwright/experimental-ct-react';
import type { ReactElement } from 'react';
import { OpenResponseScreenLive } from '../../openResponses/OpenResponseScreenLive';
import type { OpenTextEvent, WallAnswer } from '../../openResponses/types';
import { guestView } from '../../test-support/fixtures/guestStates';
import { LAYOUT_SLOTS } from '../../test-support/fixtures/layoutSlots';
import { lookViewOf } from '../../test-support/fixtures/lookViewOf';
import { deckPlay } from '../../test-support/fixtures/screens';
import { stubDeckHub } from '../../test-support/stubDeckHub';
import { JoinProvider } from '../JoinContext';
import { SlideRenderer } from '../SlideRenderer';
import type { SlideDeck } from '../slots';

test.use({ viewport: { width: 1920, height: 1080 } });

const SLIDE = 3;
const join = { ...deckPlay.join, live: true };
const deck: SlideDeck = {
  title: deckPlay.title,
  author: deckPlay.author,
  parts: [],
  look: lookViewOf('talk', 'cobalt'),
  deepDives: [],
};

function eventOf(answers: WallAnswer[]): OpenTextEvent {
  return {
    type: 'openText',
    slide: SLIDE,
    phase: 'open',
    round: 'a3d81c5e-7f2b-4e96-b0c4-1d8e6f9a2b57',
    number: 1,
    revision: 20,
    revealed: true,
    guests: answers.length,
    answers,
  };
}

async function show(
  page: Parameters<typeof stubDeckHub>[0],
  mount: (node: ReactElement) => Promise<unknown>,
  answers: WallAnswer[],
  beforeAnswers?: () => Promise<unknown>,
) {
  const hub = await stubDeckHub(page, { audience: { state: guestView('live').state } });
  await page.route('**/api/decks/*/live', (route) =>
    route.fulfill({
      json: {
        sessionId: 'session-1',
        code: join.code,
        codeLabel: join.codeLabel,
        joinUrl: join.joinUrl,
        hostLabel: join.hostLabel,
        live: true,
        joinedCount: answers.length,
        joinBar: false,
        readingIn: null,
      },
    }),
  );
  await mount(
    <JoinProvider deckId={deckPlay.id} join={join} owner>
      <OpenResponseScreenLive deckId={deckPlay.id} owner>
        <SlideRenderer
          slide={{
            number: SLIDE,
            layout: 'open-text',
            part: null,
            deepDive: false,
            slots: LAYOUT_SLOTS['open-text'],
          }}
          deck={deck}
          total={8}
          step={0}
        />
      </OpenResponseScreenLive>
    </JoinProvider>,
  );
  await expect.poll(() => hub.watches.length).toBeGreaterThanOrEqual(2);
  await beforeAnswers?.();
  hub.pushAudienceEvent(eventOf(answers));
}

test('OpenTextLayout_WhenAnswersArriveOutOfNumberOrder_ShouldShowNumberOrder', async ({
  mount,
  page,
}) => {
  await show(page, mount, [
    { number: 2, text: 'Apple second', hidden: false },
    { number: 1, text: 'Zebra first', hidden: false },
  ]);

  await expect(page.getByTestId('open-text-headline')).toHaveText(
    LAYOUT_SLOTS['open-text'].question,
  );
  await expect(page.getByTestId('open-text-text')).toHaveText(['Zebra first', 'Apple second']);
  await expect(page.getByTestId('open-text-number')).toHaveText(['1', '2']);
});

test('OpenTextLayout_WhenOneAnswerIsShownScreenshot_ShouldMatchTheBaseline', async ({
  mount,
  page,
}) => {
  await show(page, mount, [
    { number: 1, text: 'Smaller stories, so review is quick', hidden: false },
  ]);

  await expect(page.getByTestId('open-text-text')).toHaveText(
    'Smaller stories, so review is quick',
  );
  await expect(page.getByTestId('slide-frame')).toHaveScreenshot('open-text-one-answer.png');
});

test('OpenTextLayout_WhenTheRoundIsOpenWithNoAnswers_ShouldSayToAnswerOnThePhone', async ({
  mount,
  page,
}) => {
  await show(page, mount, []);

  await expect(page.getByTestId('open-text-waiting')).toHaveText(
    'Answer on your phone. Answers show here.',
  );
  await expect(page.getByTestId('open-response-state')).toHaveText('Open');
  await expect(page.getByTestId('open-response-count')).toHaveText('0 answers');
});

// The longest answer the server takes.
const LONG = 'Smaller stories so that review is quick and calm '.repeat(5).slice(0, 200);

for (const count of [1, 8, 100]) {
  test(`OpenTextLayout_With${count}LongAnswers_ShouldKeepTheWallInTheBody`, async ({
    mount,
    page,
  }) => {
    await show(
      page,
      mount,
      Array.from({ length: count }, (_, i) => ({ number: i + 1, text: LONG, hidden: false })),
    );
    const answers = page.getByTestId('open-text-answer');
    await expect(answers).toHaveCount(count);
    await expect(answers.last()).toBeVisible();

    const shown = await answers.filter({ visible: true }).count();
    const body = (await page.getByTestId('open-text-body').boundingBox())!;
    const last = (await answers.last().boundingBox())!;
    const foot = (await page.getByTestId('open-response-state').boundingBox())!;
    expect(last.y + last.height).toBeLessThanOrEqual(body.y + body.height + 1);
    expect(last.y + last.height).toBeLessThanOrEqual(foot.y);
    if (shown === count) await expect(page.getByTestId('open-response-note')).toHaveCount(0);
    else
      await expect(page.getByTestId('open-response-note')).toHaveText(
        `Showing the latest ${shown} of ${count}`,
      );
    expect(shown).toBeGreaterThan(0);
    if (count > 1) expect(shown).toBeLessThan(count);
  });
}

test('OpenTextLayout_With500Answers_ShouldNotMeasureTheWallForEachOne', async ({ mount, page }) => {
  const answers = Array.from({ length: 500 }, (_, i) => ({
    number: i + 1,
    text: LONG,
    hidden: false,
  }));
  // Counts the reads of the wall's height, each of which after a change lays the whole wall out again.
  await show(page, mount, answers, () =>
    page.evaluate(() => {
      const read = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetHeight')!;
      Object.defineProperty(HTMLElement.prototype, 'offsetHeight', {
        configurable: true,
        get(this: HTMLElement) {
          if (this.tagName === 'OL') document.body.dataset.wallReads += '.';
          return read.get!.call(this) as number;
        },
      });
      document.body.dataset.wallReads = '';
    }),
  );

  await expect(page.getByTestId('open-response-note')).toHaveText(/^Showing the latest \d of 500$/);
  const reads = await page.evaluate(() => document.body.dataset.wallReads!.length);
  expect(reads).toBeGreaterThan(0);
  expect(reads).toBeLessThan(10);
});
