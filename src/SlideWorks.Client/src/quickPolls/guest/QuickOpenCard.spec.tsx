import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { AppRoutes } from '../../AppRoutes';
import type { AudienceCurrent } from '../../guest/audienceEvents';
import { GUEST_TEST_IDS } from '../../guest/testIds';
import { stubOpenResponses } from '../../openResponses/stubOpenResponses';
import { OPEN_RESPONSE_TEST_IDS as CARD } from '../../openResponses/testIds';
import type { GuestResponseView } from '../../openResponses/types';
import type { PollActivity } from '../../polls/types';
import { guestView } from '../../test-support/fixtures/guestStates';
import { quickOpenActivity, quickOpenEvent } from '../../test-support/fixtures/quickOpenStates';
import { stubApi } from '../../test-support/stubApi';
import { stubDeckHub } from '../../test-support/stubDeckHub';
import type { QuickOpenPreset } from '../types';
import { QUICK_CARD_TEST_IDS as IDS } from './testIds';

test.use({ viewport: { width: 360, height: 740 } });

type Mount = Parameters<Parameters<typeof test>[2]>[0]['mount'];

// The slide of the live guest fixture, which has nothing of its own to answer.
const SLIDE = 3;

type Sent = { words?: string[]; text?: string };

function responseView(activity: PollActivity, sent: Sent = {}): GuestResponseView {
  const round = {
    phase: activity.phase as 'open' | 'closed',
    round: activity.round!,
    number: activity.number,
    revision: 0,
    revealed: true,
    question: activity.question,
    guests: 23,
  };
  return activity.quick!.preset === 'cloud'
    ? { ...round, kind: 'word-cloud', mineWords: sent.words ?? [] }
    : { ...round, kind: 'open-text', mineText: sent.text ?? '' };
}

async function guest(
  page: Page,
  mount: Mount,
  activity: PollActivity,
  { sent, lang }: { sent?: Sent; lang?: string } = {},
) {
  const view = guestView('live');
  const state = { ...view.state, activity };
  const hub = await stubDeckHub(page, { audience: { state } });
  const join = { json: { ...view, state } };
  await stubApi(page, {
    '/api/join/482913': join,
    ...(lang !== undefined && { [`/${lang}/api/join/482913`]: join }),
  });
  const api = await stubOpenResponses(page, { slide: SLIDE, view: responseView(activity, sent) });
  const route = lang === undefined ? '/j/482913' : `/${lang}/j/482913`;
  await mount(<AppRoutes />, { hooksConfig: { route, lang } });
  await expect(card(page, activity.quick!.preset as QuickOpenPreset)).toBeVisible({
    timeout: 15_000,
  });
  // The first read has landed.
  await expect(page.getByTestId(CARD.question)).toBeVisible();
  let seq = state.seq;
  const say = (next: PollActivity | null, current: AudienceCurrent = state.current!) =>
    hub.pushAudienceEvent({
      ...state,
      type: 'audienceState',
      activity: next,
      current,
      seq: (seq += 1),
    });
  return { hub, api, say };
}

const card = (page: Page, preset: QuickOpenPreset) =>
  page.getByTestId(preset === 'cloud' ? IDS.cloud : IDS.text);
const boxes = (page: Page) => page.getByTestId(CARD.input);
const send = (page: Page) => page.getByTestId(CARD.submit);

test.beforeEach(async ({ page }) => {
  await page.evaluate(() => localStorage.clear());
});

test('words are sent from a quick word cloud', async ({ mount, page }) => {
  const activity = quickOpenActivity('cloud');
  const { api, hub } = await guest(page, mount, activity);
  await expect(card(page, 'cloud')).toContainText('Quick poll · One word or a few');
  await expect(page.getByTestId(CARD.question)).toHaveText(activity.question);

  await boxes(page).nth(0).fill('Curious');
  await boxes(page).nth(1).fill('Calm');
  await send(page).click();

  await expect(page.getByTestId(CARD.mineEntry)).toHaveText(['Curious', 'Calm']);
  await expect(page.getByTestId(CARD.sent)).toHaveText('Answer sent');
  expect(api.sends).toEqual([{ round: activity.round, revision: 0, words: ['Curious', 'Calm'] }]);

  hub.pushWordCloud({ ...quickOpenEvent('cloud', 'room'), slide: SLIDE });
  await expect(page.getByTestId(CARD.roomEntry)).toHaveText(['Curious', 'Excited']);
});

test('text is sent from a quick short text', async ({ mount, page }) => {
  const activity = quickOpenActivity('text');
  const { api, hub } = await guest(page, mount, activity);
  await expect(card(page, 'text')).toContainText('Quick poll · In your own words');
  await expect(page.getByTestId(CARD.question)).toHaveText(activity.question);

  await boxes(page).fill('Slow tests');
  await send(page).click();

  await expect(page.getByTestId(CARD.mine)).toHaveText('Slow tests');
  expect(api.sends).toEqual([{ round: activity.round, revision: 0, text: 'Slow tests' }]);

  hub.pushOpenText({ ...quickOpenEvent('text', 'room'), slide: SLIDE });
  await expect(page.getByTestId(CARD.roomEntry)).toHaveCount(2);
});

for (const preset of ['cloud', 'text'] as const) {
  test(`a closed quick ${preset} shows what the guest sent`, async ({ mount, page }) => {
    await guest(page, mount, quickOpenActivity(preset, 'closed'), {
      sent: { words: ['Curious'], text: 'Slow tests' },
    });

    await expect(page.getByTestId(CARD.mine)).toHaveText(
      preset === 'cloud' ? 'Curious' : 'Slow tests',
    );
    await expect(boxes(page)).toHaveCount(0);
    await expect(send(page)).toHaveCount(0);
  });

  test(`what is being typed in a quick ${preset} stays through a hidden entry and other answers`, async ({
    mount,
    page,
  }) => {
    const activity = quickOpenActivity(preset);
    const { hub, say } = await guest(page, mount, activity);
    const box = boxes(page).first();
    await box.click();
    await box.pressSequentially('Half');

    const push = (revision: number) => {
      const from = { slide: SLIDE, revision };
      if (preset === 'cloud') {
        const event = quickOpenEvent('cloud', 'room');
        hub.pushWordCloud({ ...event, ...from, words: event.words.slice(0, (revision % 2) + 1) });
      } else {
        const event = quickOpenEvent('text', 'room');
        hub.pushOpenText({
          ...event,
          ...from,
          answers: event.answers.slice(0, (revision % 2) + 1),
        });
      }
    };
    push(29);
    await expect(page.getByTestId(CARD.roomEntry)).toHaveCount(2);
    push(30);
    await expect(page.getByTestId(CARD.roomEntry)).toHaveCount(1);
    say({ ...activity });

    await expect(box).toHaveValue('Half');
    await expect(box).toBeFocused();
    await box.pressSequentially('way');
    await expect(box).toHaveValue('Halfway');
  });

  test(`a quick ${preset} typed but not sent goes without an error when the presenter moves on`, async ({
    mount,
    page,
  }) => {
    const { api, hub, say } = await guest(page, mount, quickOpenActivity(preset));
    await boxes(page).first().fill('Unsent');

    const gone = { slide: SLIDE, revision: 99 };
    if (preset === 'cloud') hub.pushWordCloud({ ...quickOpenEvent('cloud', 'gone'), ...gone });
    else hub.pushOpenText({ ...quickOpenEvent('text', 'gone'), ...gone });
    say(null);

    await expect(page.getByTestId(GUEST_TEST_IDS.activityWaiting)).toBeVisible();
    await expect(card(page, preset)).toHaveCount(0);
    await expect(page.getByTestId(CARD.error)).toHaveCount(0);
    expect(api.sends).toEqual([]);
  });
}

test('the slide’s own word cloud after a quick one starts with empty boxes', async ({
  mount,
  page,
}) => {
  const { say } = await guest(page, mount, quickOpenActivity('cloud'));
  await boxes(page).first().fill('Carried');
  const own = {
    ...guestView('live').state.current!,
    index: 4,
    layout: 'word-cloud',
    slots: { question: 'One word for today?' },
  } as AudienceCurrent;
  await stubOpenResponses(page, {
    slide: 4,
    view: { ...responseView(quickOpenActivity('cloud')), question: 'One word for today?' },
  });

  say(null, own);

  await expect(page.getByTestId(CARD.question)).toHaveText('One word for today?');
  await expect(page.getByTestId(CARD.wordCard)).toContainText('Word cloud');
  await expect(card(page, 'cloud')).toHaveCount(0);
  await expect(boxes(page)).toHaveCount(3);
  for (const at of [0, 1, 2]) await expect(boxes(page).nth(at)).toHaveValue('');
});

test('a sent quick word is what a dropped connection says is safe', async ({ mount, page }) => {
  const { hub } = await guest(page, mount, quickOpenActivity('cloud'), {
    sent: { words: ['Curious'] },
  });
  await expect(page.getByTestId(CARD.mineEntry)).toHaveCount(1);
  await expect.poll(() => hub.audienceJoins.length).toBe(1);

  hub.refuseAudience('too_many_attempts');
  hub.drop();

  await expect(page.getByTestId(GUEST_TEST_IDS.reconnecting)).toContainText('your pick is safe');
});

const BLANK = [
  { lang: undefined, line: 'Answer the presenter’s question' },
  { lang: 'th', line: 'ตอบคำถามของผู้บรรยาย' },
];
for (const { lang, line } of BLANK) {
  for (const preset of ['cloud', 'text'] as const) {
    test(`a blank question on a quick ${preset} shows the stand-in, ${lang ?? 'en'}`, async ({
      mount,
      page,
    }) => {
      await guest(page, mount, quickOpenActivity(preset, 'blank'), { lang });

      await expect(page.getByTestId(CARD.question)).toHaveText(line);
      await expect(boxes(page).first()).toHaveAccessibleName(new RegExp(line));
    });
  }
}

const SMALL = [
  { name: '320 px', width: 320, height: 568, scale: 100 },
  { name: '320 px at 200 % text', width: 320, height: 568, scale: 200 },
  { name: 'the keyboard up', width: 360, height: 400, scale: 100 },
];
for (const { name, width, height, scale } of SMALL) {
  for (const lang of ['th', 'de']) {
    for (const preset of ['cloud', 'text'] as const) {
      test(`a long quick ${preset} question in ${lang} fits, ${name}`, async ({ mount, page }) => {
        await page.setViewportSize({ width, height });
        const question = 'Datenschutzgrundverordnung: '.padEnd(120, 'wirklich ');
        await guest(page, mount, quickOpenActivity(preset, 'open', { question }), { lang });
        await page.addStyleTag({ content: `html { font-size: ${scale}% }` });
        await expect(page.getByTestId(CARD.question)).toHaveText(question);

        expect(
          await page.evaluate(
            () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
          ),
        ).toBeLessThanOrEqual(0);
        expect(
          await card(page, preset).evaluate((el) => el.scrollWidth - el.clientWidth),
        ).toBeLessThanOrEqual(0);
        const box = boxes(page).first();
        // As the card arrives, the field to type in has begun on screen: with the keyboard up and a question this long,
        // the top of the text box only. At twice the size the header and the question fill the screen, and focus
        // brings the field in.
        if (scale === 100) await expect(box).toBeInViewport({ ratio: 0.25 });
        else {
          await box.focus();
          await expect(box).toBeInViewport({ ratio: 1 });
        }
      });
    }
  }
}

for (const preset of ['cloud', 'text'] as const) {
  test(`beside the slide on a tablet, a quick ${preset} card takes and sends an answer`, async ({
    mount,
    page,
  }) => {
    await page.setViewportSize({ width: 1024, height: 600 });
    const { api } = await guest(page, mount, quickOpenActivity(preset));

    await expect(boxes(page).first()).toBeInViewport({ ratio: 1 });
    await boxes(page).first().fill('Calm');
    await send(page).click();

    await expect(page.getByTestId(preset === 'cloud' ? CARD.mineEntry : CARD.mine)).toHaveText(
      'Calm',
    );
    expect(api.sends).toHaveLength(1);
  });
}

// Tall enough that the pinned reactions aren't over the card.
const TALL = { width: 360, height: 1100 };

test('screenshot: quick word cloud card', async ({ mount, page }) => {
  await page.setViewportSize(TALL);
  const { hub } = await guest(page, mount, quickOpenActivity('cloud'), {
    sent: { words: ['Curious', 'Calm'] },
  });
  hub.pushWordCloud({ ...quickOpenEvent('cloud', 'room'), slide: SLIDE });
  await expect(page.getByTestId(CARD.roomEntry)).toHaveCount(2);

  await expect(page.getByTestId(CARD.wordCard)).toHaveScreenshot('quick-open-cloud.png');
});

test('screenshot: quick short text card', async ({ mount, page }) => {
  await page.setViewportSize(TALL);
  await guest(page, mount, quickOpenActivity('text'));
  await expect(send(page)).toBeDisabled();

  await expect(page.getByTestId(CARD.answerCard)).toHaveScreenshot('quick-open-text.png');
});
