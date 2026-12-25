import { test, expect } from '@playwright/experimental-ct-react';
import type { Locator, Page } from 'playwright/test';
import { AppRoutes } from '../../../AppRoutes';
import { ActivitySlot } from '../../../guest/ActivitySlot';
import { GuestLanguageContext } from '../../../guest/language/GuestLanguageContext';
import type { AudienceStatus } from '../../../guest/useAudience';
import type { GuestPollView, PollActivity } from '../../../polls/types';
import { AudienceHarness } from '../../../test-support/AudienceHarness';
import { guestView } from '../../../test-support/fixtures/guestStates';
import {
  questionActivity,
  questionGuestView,
  questionTally,
} from '../../../test-support/fixtures/questionStates';
import { stubApi } from '../../../test-support/stubApi';
import { stubDeckHub } from '../../../test-support/stubDeckHub';
import { stubPollApi } from '../../../test-support/stubPollApi';
import type { ScalesAsk } from '../../types';
import { QUESTION_CARD_TEST_IDS as CARD } from '../testIds';
import {
  SCALES_TEST_IDS as IDS,
  scalesRoomTestId,
  scalesScoreTestId,
  scalesStatementTestId,
} from './testIds';

test.use({ viewport: { width: 390, height: 844 } });

type Mount = Parameters<Parameters<typeof test>[2]>[0]['mount'];

const open = questionActivity('scales');
const scale = (min: number, max: number, more: Partial<PollActivity> = {}): PollActivity => ({
  ...open,
  ask: { ...(open.ask as ScalesAsk), min, max },
  ...more,
});
// Eight statements, ten steps and end labels of 24 characters.
const hard = (min = 1, max = 10): PollActivity => ({
  ...open,
  ask: {
    type: 'scales',
    min,
    max,
    minLabel: 'Überhaupt nicht zutreff.',
    maxLabel: 'Vollständig zutreffend!!',
  },
  options: [
    'Menschen außerhalb des Teams wissen, woran wir arbeiten',
    'Ich kann Arbeit ablehnen, die nicht zu unserem Ziel passt',
    'Wir beenden, was wir anfangen, bevor wir mehr aufnehmen',
    'Neue liefern in ihrer ersten Woche etwas aus',
    'Wir hören von den Leuten, die nutzen, was wir bauen',
    'Vorfälle enden mit einer Änderung, nicht mit einem Namen',
    'Ich weiß, was die andere Hälfte des Teams tut',
    'Datenschutzgrundverordnungsbeauftragte',
  ],
});

const viewOf = (activity: PollActivity): GuestPollView => ({
  activity,
  mine: null,
  tally: null,
  joinedLate: false,
});
const answered = (activity: PollActivity = open): GuestPollView => ({
  ...questionGuestView('scales'),
  activity,
});

const id = (page: Page, testId: string) => page.getByTestId(testId);
const score = (page: Page, statement: number, value: number) =>
  id(page, scalesScoreTestId(statement, value));
const rate = async (page: Page, scores: readonly number[]) => {
  for (const [statement, value] of scores.entries()) await score(page, statement, value).click();
};

// Layout is measured only once the fonts are in.
const fonts = (page: Page) => page.evaluate(() => document.fonts.ready.then(() => undefined));
const largeText = async (page: Page) => {
  await page.addStyleTag({ content: 'html { font-size: 200% }' });
  await fonts(page);
};

const slot = (activity: PollActivity, status: AudienceStatus = 'live') => (
  <AudienceHarness code="482913" view={guestView('live')}>
    <GuestLanguageContext value={null}>
      <div style={{ display: 'flex', flexDirection: 'column', height: 600 }}>
        <ActivitySlot
          code="482913"
          activity={activity}
          status={status}
          presenter="Sam Rivera"
          slide={3}
        />
      </div>
    </GuestLanguageContext>
  </AudienceHarness>
);

async function card(page: Page, mount: Mount, view: GuestPollView) {
  const hub = await stubDeckHub(page, { audience: { state: guestView('live').state } });
  const api = await stubPollApi(page, { view, hub });
  const component = await mount(slot(view.activity!));
  await expect(id(page, IDS.input)).toBeVisible();
  await fonts(page);
  return { hub, api, component };
}

// The guest page with the question on its slide.
async function guestPage(page: Page, mount: Mount, poll: GuestPollView, path = '') {
  const view = guestView('live');
  const state = { ...view.state, activity: poll.activity };
  const hub = await stubDeckHub(page, { audience: { state } });
  await stubApi(page, { '/api/join/482913': { json: { ...view, state } } });
  const api = await stubPollApi(page, { view: poll, hub });
  await mount(<AppRoutes />, { hooksConfig: { route: `${path}/j/482913` } });
  await expect(id(page, IDS.input)).toBeVisible();
  await fonts(page);
  return { hub, api };
}

const box = async (locator: Locator) => (await locator.boundingBox())!;
const buttons = (page: Page, statement: number) =>
  id(page, scalesStatementTestId(statement)).locator('label');
// How many buttons each row of a statement holds, from the top.
async function rows(page: Page, statement: number, expected: number) {
  await expect(buttons(page, statement)).toHaveCount(expected);
  const tops = new Map<number, number>();
  for (const button of await buttons(page, statement).all()) {
    const { y, width, height } = await box(button);
    expect(width).toBeGreaterThanOrEqual(44);
    expect(height).toBeGreaterThanOrEqual(44);
    tops.set(Math.round(y), (tops.get(Math.round(y)) ?? 0) + 1);
  }
  return [...tops.values()];
}
const sideways = async (page: Page) => [
  await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  ),
  await id(page, CARD.scroll).evaluate((el) => el.scrollWidth - el.clientWidth),
];

test('sends one score per statement in order', async ({ mount, page }) => {
  const { api } = await card(page, mount, viewOf(open));
  await expect(page.getByRole('radio', { checked: true })).toHaveCount(0);

  await score(page, 2, 1).click();
  await score(page, 0, 2).click();
  await score(page, 3, 4).click();
  await expect(id(page, CARD.progress)).toHaveText('3 of 4 rated');
  await expect(id(page, CARD.send)).toBeDisabled();
  await score(page, 1, 3).click();
  await score(page, 1, 5).click();
  await id(page, CARD.send).click();

  await expect(id(page, CARD.sent)).toBeVisible();
  expect(api.questionAnswers).toEqual([{ round: open.round, values: [2, 5, 1, 4], revision: 0 }]);
});

test('counts a score of 0 as rated', async ({ mount, page }) => {
  const { api } = await card(page, mount, viewOf(scale(0, 4)));
  await expect(id(page, CARD.progress)).toHaveText('0 of 4 rated');

  await rate(page, [0, 0, 0, 0]);

  await expect(id(page, CARD.progress)).toHaveText('4 of 4 rated');
  await expect(score(page, 0, 0)).toBeChecked();
  await id(page, CARD.send).click();
  await expect(id(page, CARD.sent)).toBeVisible();
  expect(api.questionAnswers[0]!.values).toEqual([0, 0, 0, 0]);
});

for (const [min, max] of [
  [1, 10],
  [0, 9],
] as const) {
  test(`fits ten steps at 320 px without sideways scroll, from ${min}`, async ({ mount, page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await guestPage(page, mount, viewOf(hard(min, max)));

    expect(await rows(page, 0, 10)).toEqual([5, 5]);
    expect(await rows(page, 7, 10)).toEqual([5, 5]);
    expect(await sideways(page)).toEqual([0, 0]);
  });
}

test('keeps 44 px buttons and no sideways scroll with text at 200 % on 320 px', async ({
  mount,
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await guestPage(page, mount, answered(hard()));
  await largeText(page);

  const counts = await rows(page, 7, 10);

  expect(Math.max(...counts)).toBeLessThanOrEqual(5);
  expect(await sideways(page)).toEqual([0, 0]);
});

// Four statements of 80 characters, the most a statement holds, and end labels of 24, in Vietnamese.
const vietnamese: PollActivity = {
  ...open,
  ask: {
    ...(open.ask as ScalesAsk),
    minLabel: 'Hoàn toàn không đúng nhé',
    maxLabel: 'Hoàn toàn đúng như vậy đó',
  },
  options: [
    'Người ngoài nhóm đều biết chúng tôi đang làm việc gì và vì sao việc đó quan trọng',
    'Tôi có thể từ chối những việc không phù hợp với mục tiêu chung của cả nhóm mình nhé',
    'Chúng tôi làm xong những gì đã bắt đầu rồi mới nhận thêm việc mới từ người khác nhé',
    'Người mới đến có thể đưa được một thay đổi nhỏ ra ngay trong tuần làm việc đầu tiên',
  ],
};

test('keeps statements wide with text at 200 % on 320 px, and moves nothing for the number', async ({
  mount,
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 640 });
  const hidden = { ...answered(vietnamese), tally: questionTally('scales', { room: null }) };
  const { hub } = await guestPage(page, mount, hidden as GuestPollView, '/vi');
  await expect(id(page, CARD.sent)).toBeVisible();
  await expect.poll(() => hub.audienceJoins.length).toBe(1);
  await largeText(page);
  const statements = vietnamese.options.map((text) => page.getByText(text, { exact: true }));
  for (const statement of statements)
    expect((await box(statement)).width).toBeGreaterThanOrEqual(200);
  // Where each statement and button is inside the input.
  const where = () =>
    id(page, IDS.input).evaluate((input) => {
      const { x, y } = input.getBoundingClientRect();
      return [...input.querySelectorAll('p, label')].map((el) => {
        const at = el.getBoundingClientRect();
        return [at.x - x, at.y - y, at.width, at.height].map(Math.round);
      });
    });
  const before = await where();
  expect(before).toHaveLength(4 * 6);

  hub.pushPollTally(questionTally('scales'));

  await expect(id(page, scalesRoomTestId(3))).toBeVisible();
  expect(await where()).toEqual(before);
  expect(await sideways(page)).toEqual([0, 0]);
});

test('lets the end labels scroll away with text at 200 % on 320 px', async ({ mount, page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await guestPage(page, mount, viewOf(hard()));
  await largeText(page);
  const scroller = id(page, CARD.scroll);
  const top = (await box(scroller)).y;

  await scroller.evaluate((el) => (el.scrollTop = el.scrollHeight / 2));

  expect((await box(id(page, IDS.ends))).y).toBeLessThan(top - 100);
});

test('tells a screen reader what the ends mean, when they have names', async ({ mount, page }) => {
  const { api, component } = await card(page, mount, viewOf(open));
  for (const statement of open.options)
    await expect(page.getByRole('radiogroup', { name: statement })).toHaveAccessibleDescription(
      '1 Not at all Completely 5',
    );
  const bare: PollActivity = {
    ...open,
    ask: { ...(open.ask as ScalesAsk), minLabel: null, maxLabel: null },
  };
  api.setView(viewOf(bare));

  await component.update(slot(bare));

  await expect(id(page, IDS.ends)).toHaveCount(0);
  await expect(page.getByRole('radiogroup').first()).not.toHaveAttribute('aria-describedby');
});

test('puts Arabic texts the right way round between their numbers', async ({ mount, page }) => {
  const statement = 'نحن نعرف من هم مستخدمونا.';
  const arabic: PollActivity = {
    ...open,
    ask: { ...(open.ask as ScalesAsk), minLabel: 'أبدا', maxLabel: 'تماما' },
    options: [statement],
  };
  await card(page, mount, viewOf(arabic));

  // Each label sits inside its number: after it on the left end, before it on the right.
  const [left, right] = await id(page, IDS.ends).evaluate((ends) =>
    [...ends.children].map((end) => {
      const whole = document.createRange();
      whole.selectNodeContents(end);
      const all = whole.getBoundingClientRect();
      const label = end.querySelector('span')!.getBoundingClientRect();
      return { before: label.left - all.left, after: all.right - label.right };
    }),
  );
  expect(left!.before).toBeGreaterThan(5);
  expect(Math.abs(left!.after)).toBeLessThan(1);
  expect(right!.after).toBeGreaterThan(5);
  expect(Math.abs(right!.before)).toBeLessThan(1);
  // A right-to-left sentence ends on its left.
  const stop = await page.getByText(statement).evaluate((p) => {
    const at = (index: number) => {
      const range = document.createRange();
      range.setStart(p.firstChild!, index);
      range.setEnd(p.firstChild!, index + 1);
      return range.getBoundingClientRect().x;
    };
    return { first: at(0), last: at(p.textContent!.length - 1) };
  });
  expect(stop.last).toBeLessThan(stop.first);
});

for (const [steps, expected] of [
  [3, [3]],
  [5, [5]],
  [6, [3, 3]],
  [7, [4, 3]],
] as const) {
  test(`puts ${steps} steps in rows of ${expected.join(' and ')}`, async ({ mount, page }) => {
    await card(page, mount, viewOf(scale(1, steps)));

    expect(await rows(page, 0, steps)).toEqual(expected);
  });
}

test('shows the room’s average after sending', async ({ mount, page }) => {
  // Long statements on a narrow phone, where a number that took its own room would rewrap them.
  await page.setViewportSize({ width: 320, height: 640 });
  const long: PollActivity = { ...open, options: hard().options.slice(0, 4) };
  const { api } = await card(page, mount, viewOf(long));
  await rate(page, [4, 3, 5, 3]);
  await expect(id(page, IDS.input)).not.toContainText('Room');
  const where = async () => [
    await box(score(page, 0, 1)),
    await box(score(page, 3, 5)),
    await box(id(page, scalesStatementTestId(3))),
    // The words keep their width, so they never wrap again.
    await box(page.getByText(long.options[0]!)),
  ];
  const before = await where();
  api.setView(answered(long));

  await id(page, CARD.send).click();

  await expect(id(page, scalesRoomTestId(0))).toHaveText('Room 3.8');
  await expect(id(page, scalesRoomTestId(1))).toHaveText('Room 2.8');
  expect(await where()).toEqual(before);
});

test('makes each group one tab stop, at the first score while nothing is chosen', async ({
  mount,
  page,
}) => {
  await card(page, mount, viewOf(open));

  // Backwards into a group no one has been in, which a browser would otherwise enter at its last score.
  await score(page, 1, 1).focus();
  await page.keyboard.press('Shift+Tab');
  await expect(score(page, 0, 1)).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(score(page, 1, 1)).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(score(page, 0, 1)).toBeFocused();
  await expect(page.getByRole('radio', { checked: true })).toHaveCount(0);

  await page.keyboard.press('ArrowRight');
  await expect(score(page, 0, 2)).toBeFocused();
  await expect(score(page, 0, 2)).toBeChecked();
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowLeft');
  await expect(score(page, 0, 5)).toBeChecked();
  await page.keyboard.press('Tab');
  await expect(score(page, 1, 1)).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(score(page, 0, 5)).toBeFocused();
});

test('names the group after its statement and each button after both', async ({ mount, page }) => {
  await card(page, mount, viewOf(open));

  await expect(page.getByRole('radiogroup', { name: open.options[1] })).toBeVisible();
  await expect(score(page, 1, 4)).toHaveAccessibleName(`4 for ${open.options[1]}`);
  await expect(id(page, IDS.ends)).toContainText('1 Not at all');
  await expect(id(page, IDS.ends)).toContainText('Completely 5');
});

test('keeps the focus and the sent scores while locked', async ({ mount, page }) => {
  await card(page, mount, answered({ ...open, phase: 'closed' }));
  await expect(score(page, 0, 4)).toBeChecked();
  await expect(score(page, 0, 1)).toHaveAttribute('aria-disabled', 'true');
  await expect(score(page, 0, 1)).not.toHaveAttribute('disabled');

  await score(page, 0, 1).click({ force: true });
  await expect(score(page, 0, 4)).toBeChecked();
  await score(page, 0, 4).focus();
  await page.keyboard.press('ArrowRight');

  await expect(score(page, 0, 5)).toBeFocused();
  await expect(score(page, 0, 4)).toBeChecked();
  await expect(score(page, 0, 5)).not.toBeChecked();
});

test('takes a new number of statements while locked', async ({ mount, page }) => {
  const draft: PollActivity = { ...open, round: null, phase: 'draft' };
  const { api, component } = await card(page, mount, viewOf(draft));
  await expect(page.getByRole('radiogroup')).toHaveCount(4);
  const fewer: PollActivity = { ...draft, options: ['One', 'Two'] };
  api.setView(viewOf(fewer));

  await component.update(slot(fewer));

  await expect(page.getByRole('radiogroup')).toHaveCount(2);
});

test('keeps the end labels in view and clear of a button focused beneath them', async ({
  mount,
  page,
}) => {
  await guestPage(page, mount, viewOf(hard()));
  const scroller = id(page, CARD.scroll);
  const top = (await box(scroller)).y;
  // Scrolls until a button sits at the very top of what scrolls, under the labels, then Tabs back to it.
  for (const statement of [5, 2]) {
    const above = (await box(score(page, statement, 1))).y - top;
    await scroller.evaluate((el, by) => (el.scrollTop += by), above);
    await score(page, statement + 1, 1).evaluate((el) =>
      (el as HTMLElement).focus({ preventScroll: true }),
    );
    expect(Math.round((await box(id(page, IDS.ends))).y)).toBe(Math.round(top));

    await page.keyboard.press('Shift+Tab');

    await expect(score(page, statement, 1)).toBeFocused();
    const ends = await box(id(page, IDS.ends));
    expect((await box(score(page, statement, 1))).y).toBeGreaterThanOrEqual(ends.y + ends.height);
  }
});

test('screenshot: scales input with five steps', async ({ mount, page }) => {
  await card(page, mount, viewOf(open));
  await rate(page, [4, 2]);
  await expect(id(page, CARD.scroll)).toHaveScreenshot('scales-input-five-steps.png');
});

test('screenshot: scales input with ten steps', async ({ mount, page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await card(page, mount, viewOf(hard()));
  await rate(page, [10, 7]);
  await expect(id(page, CARD.scroll)).toHaveScreenshot('scales-input-ten-steps.png');
});

test('screenshot: scales input sent', async ({ mount, page }) => {
  await card(page, mount, answered());
  await expect(id(page, scalesRoomTestId(0))).toBeVisible();
  await expect(id(page, CARD.scroll)).toHaveScreenshot('scales-input-sent.png');
});

test('tells a chosen score apart in forced colours', async ({ mount, page }) => {
  await page.emulateMedia({ forcedColors: 'active' });
  await card(page, mount, viewOf(open));
  await score(page, 0, 2).click();

  const fill = (value: number) =>
    score(page, 0, value)
      .locator('+ span')
      .evaluate((el) => getComputedStyle(el).backgroundColor);
  expect(await fill(2)).not.toBe(await fill(3));
});
