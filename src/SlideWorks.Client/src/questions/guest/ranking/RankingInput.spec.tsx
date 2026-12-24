import { test, expect } from '@playwright/experimental-ct-react';
import type { Locator, Page } from 'playwright/test';
import { AppRoutes } from '../../../AppRoutes';
import type { GuestPollView, PollActivity } from '../../../polls/types';
import { contrastRatio } from '../../../templates/editor/contrast';
import { guestView } from '../../../test-support/fixtures/guestStates';
import { questionActivity, questionGuestView } from '../../../test-support/fixtures/questionStates';
import { stubApi } from '../../../test-support/stubApi';
import { stubDeckHub } from '../../../test-support/stubDeckHub';
import { stubPollApi } from '../../../test-support/stubPollApi';
import { QUESTION_CARD_TEST_IDS as CARD } from '../testIds';
import { RankingBody } from './RankingBody';
import { RANKING_INPUT_TEST_IDS as IDS } from './testIds';

test.use({ viewport: { width: 390, height: 844 } });

type Mount = Parameters<Parameters<typeof test>[2]>[0]['mount'];

const open = questionActivity('ranking');
const [slow, flaky, tickets] = open.options;
const three: PollActivity = { ...open, options: open.options.slice(0, 3) };
const choosing: GuestPollView = {
  activity: open,
  mine: null,
  tally: null,
  joinedLate: false,
};
const long: PollActivity = {
  ...open,
  options: Array.from({ length: 8 }, (_, i) =>
    `${i + 1} Make the slowest tests run fast enough that nobody skips`.padEnd(60, '!'),
  ),
};

// The guest page with a ranking on screen, over the stub routes and hub.
async function guestPage(page: Page, mount: Mount, poll: GuestPollView) {
  const view = guestView('live');
  const state = { ...view.state, activity: poll.activity };
  const hub = await stubDeckHub(page, { audience: { state } });
  await stubApi(page, { '/api/join/482913': { json: { ...view, state } } });
  const api = await stubPollApi(page, { view: poll, hub });
  await mount(<AppRoutes />, { hooksConfig: { route: '/j/482913' } });
  return api;
}

type Body = Partial<Parameters<typeof RankingBody>[0]>;

// The input alone, with the draft held still, so a test sees exactly what each tap sends.
const body = (more: Body = {}) => (
  <RankingBody
    ask={{ type: 'ranking', find: 'order' }}
    texts={open.options}
    draft={[]}
    onChange={() => {}}
    locked={false}
    sent={false}
    room={null}
    answer={null}
    guess={null}
    {...more}
  />
);

const items = (page: Page) => page.getByTestId(IDS.item);
const places = (page: Page) => page.getByTestId(IDS.place);
const said = (page: Page) => page.getByTestId(IDS.announce).locator('span');
const boxes = (all: Locator) =>
  all.evaluateAll((nodes) =>
    nodes.map((node) => {
      const { x, y, width, height } = node.getBoundingClientRect();
      return [x, y, width, height];
    }),
  );
// Taps in one task, so no render comes between them.
const tapAtOnce = (page: Page, order: number[]) =>
  items(page).evaluateAll((buttons, taps) => {
    for (const i of taps) (buttons[i] as HTMLButtonElement).click();
  }, order);

test('sends the items in the order they were tapped', async ({ mount, page }) => {
  const api = await guestPage(page, mount, choosing);

  for (const i of [2, 0, 4, 1]) await items(page).nth(i).click();

  await expect(places(page)).toHaveText(['2', '4', '1', '5', '3']);
  await expect(page.getByTestId(CARD.progress)).toHaveText('5 of 5 ranked');
  await page.getByTestId(CARD.send).click();
  await expect(page.getByTestId(CARD.sent)).toBeVisible();
  expect(api.questionAnswers).toEqual([
    { round: open.round, values: [2, 0, 4, 1, 3], revision: 0 },
  ]);
});

test('takes an item out and moves the rest up', async ({ mount, page }) => {
  await guestPage(page, mount, choosing);
  for (const i of [0, 1, 2]) await items(page).nth(i).click();
  await expect(places(page)).toHaveText(['1', '2', '3', '', '']);

  await items(page).nth(0).click();

  await expect(places(page)).toHaveText(['', '1', '2', '', '']);
  await expect(items(page).nth(0)).toHaveAccessibleName(`${slow}, not ranked`);
  await expect(items(page).nth(1)).toHaveAccessibleName(`${flaky}, place 1`);
  await expect(said(page)).toHaveText([`${slow}, not ranked`]);
  await expect(page.getByTestId(CARD.progress)).toHaveText('2 of 5 ranked');
});

test('fills the last place by itself, and not after taking one out', async ({ mount, page }) => {
  await guestPage(page, mount, { ...choosing, activity: three });
  await items(page).nth(2).click();
  await expect(places(page)).toHaveText(['', '', '1']);

  await items(page).nth(0).click();

  await expect(places(page)).toHaveText(['2', '3', '1']);
  await expect(said(page)).toHaveText([`${slow}, place 2`, `${flaky}, place 3`]);
  await expect(page.getByTestId(CARD.send)).toBeEnabled();

  // Taking the first out of a full list leaves one unranked, which stays so; adding it puts it last.
  await items(page).nth(2).click();
  await expect(places(page)).toHaveText(['1', '2', '']);
  await expect(said(page)).toHaveText([`${tickets}, not ranked`]);
  await expect(page.getByTestId(CARD.send)).toBeDisabled();
  await items(page).nth(2).click();
  await expect(places(page)).toHaveText(['1', '2', '3']);
});

test('leaves every item ranked when each one is tapped', async ({ mount, page }) => {
  await guestPage(page, mount, { ...choosing, activity: three });

  for (const i of [0, 1, 2]) await items(page).nth(i).click();

  await expect(said(page)).toHaveText([`${tickets}, place 3`]);
  await expect(places(page)).toHaveText(['1', '2', '3']);
  await expect(page.getByTestId(CARD.send)).toBeEnabled();
});

test('changes nothing on a tap on the last place after “Change my answer”', async ({
  mount,
  page,
}) => {
  await guestPage(page, mount, questionGuestView('ranking'));
  await expect(places(page)).toHaveText(['3', '1', '2', '4', '5']);
  await page.getByTestId(CARD.change).click();

  await items(page).nth(4).click();

  await expect(said(page)).toHaveText([`${open.options[4]}, place 5`]);
  await expect(places(page)).toHaveText(['3', '1', '2', '4', '5']);
  await expect(page.getByTestId(CARD.send)).toBeEnabled();
});

test('counts two taps that come before a render', async ({ mount, page }) => {
  const sent: unknown[] = [];
  await mount(body({ onChange: (draft) => sent.push(draft) }));

  await tapAtOnce(page, [3, 1]);

  await expect.poll(() => sent).toEqual([[3], [3, 1]]);
});

test('ranks the tapped item and the last one in one change', async ({ mount, page }) => {
  const sent: unknown[] = [];
  await mount(body({ texts: three.options, draft: [1], onChange: (draft) => sent.push(draft) }));

  await items(page).nth(2).click();

  await expect(said(page)).toHaveText([`${tickets}, place 2`, `${slow}, place 3`]);
  expect(sent).toEqual([[1, 2, 0]]);
});

test('fills the last place when the taps are quick', async ({ mount, page }) => {
  await guestPage(page, mount, { ...choosing, activity: three });
  await expect(items(page)).toHaveCount(3);

  await tapAtOnce(page, [1, 2]);

  await expect(places(page)).toHaveText(['3', '1', '2']);
});

test('ranks with the keyboard alone', async ({ mount, page }) => {
  const api = await guestPage(page, mount, { ...choosing, activity: three });
  await items(page).nth(1).focus();
  const before = await boxes(items(page));
  expect(before).toHaveLength(3);

  await page.keyboard.press('Enter');
  await expect(places(page)).toHaveText(['', '1', '']);
  await expect(items(page).nth(1)).toBeFocused();
  expect(await boxes(items(page))).toEqual(before);

  await page.keyboard.press('Shift+Tab');
  await expect(items(page).nth(0)).toBeFocused();
  await page.keyboard.press('Space');
  await expect(places(page)).toHaveText(['2', '1', '3']);
  await expect(items(page).nth(0)).toBeFocused();
  expect(await boxes(items(page))).toEqual(before);

  // Past the other two items.
  for (let stop = 0; stop < 3; stop++) await page.keyboard.press('Tab');
  await expect(page.getByTestId(CARD.send)).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId(CARD.sent)).toBeVisible();
  expect(api.questionAnswers[0]!.values).toEqual([1, 0, 2]);
});

test('writes an item from right to left when its words do', async ({ mount, page }) => {
  await mount(body({ texts: ['לתקן קודם את הבדיקות!', 'Two', 'Three'] }));
  const text = items(page).nth(0).locator('[data-item-text]');

  // Where the first letter and the closing mark are drawn, and the right edge of the words' box.
  const drawn = await text.evaluate((el) => {
    const words = el.firstChild!;
    const at = (from: number) => {
      const range = document.createRange();
      range.setStart(words, from);
      range.setEnd(words, from + 1);
      return range.getBoundingClientRect();
    };
    const first = at(0);
    const mark = at(words.textContent!.length - 1);
    return {
      first: first.right,
      mark: mark.right,
      markWidth: mark.width,
      box: el.getBoundingClientRect().right,
    };
  });

  expect(drawn.markWidth).toBeGreaterThan(0);
  expect(drawn.mark).toBeLessThan(drawn.first);
  expect(Math.abs(drawn.box - drawn.first)).toBeLessThan(2);
});

test('takes no tap while locked, and copes with fewer items', async ({ mount, page }) => {
  const sent: unknown[] = [];
  const onChange = (draft: unknown) => sent.push(draft);
  const component = await mount(body({ draft: [1, 0], locked: true, onChange }));
  await expect(items(page).nth(0)).toHaveAttribute('aria-disabled', 'true');

  await items(page).nth(2).click({ force: true });
  await component.update(body({ texts: ['One', 'Two'], locked: true, onChange }));

  await expect(places(page)).toHaveText(['', '']);
  expect(sent).toEqual([]);
});

test('shows the room’s places without moving anything', async ({ mount, page }) => {
  const draft = [1, 2, 0, 3, 4];
  const component = await mount(body({ draft, locked: true }));
  await expect(items(page)).toHaveCount(5);
  await expect(page.getByTestId(IDS.room)).toHaveCount(0);
  const text = (i: number) => items(page).getByText(open.options[i]!, { exact: true });
  const before = [await boxes(items(page)), await boxes(places(page)), await boxes(text(0))];

  await component.update(body({ draft, locked: true, room: [3, 1, 2, null, 5] }));

  await expect(page.getByTestId(IDS.room)).toHaveText(['Room: 3', 'Room: 1', 'Room: 2', 'Room: 5']);
  await expect(items(page).nth(0)).toHaveAccessibleDescription('Room: 3');
  await expect(items(page).nth(3)).toHaveAccessibleDescription('');
  expect([await boxes(items(page)), await boxes(places(page)), await boxes(text(0))]).toEqual(
    before,
  );
});

for (const [name, font] of [
  ['100 %', '100%'],
  ['200 %', '200%'],
] as const) {
  test(`fits eight long items at 320 px with text at ${name}`, async ({ mount, page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await guestPage(page, mount, { ...questionGuestView('ranking'), activity: long, mine: null });
    await page.addStyleTag({ content: `html { font-size: ${font} }` });
    for (let i = 0; i < 7; i++) await items(page).nth(i).click();
    await expect(places(page)).toHaveText(['1', '2', '3', '4', '5', '6', '7', '8']);

    // Nothing sticks out of its button or its card, and the circles keep their shape.
    const spill = await items(page).evaluateAll((buttons) =>
      buttons.map((button) => {
        const right = button.getBoundingClientRect().right;
        const out = [...button.querySelectorAll('*')].map(
          (node) => node.getBoundingClientRect().right - right,
        );
        return Math.max(button.scrollWidth - button.clientWidth, ...out);
      }),
    );
    expect(spill).toHaveLength(8);
    expect(Math.max(...spill)).toBeLessThanOrEqual(0);
    // No word is cut in two: every item's longest word still fits on a line of its own.
    const cut = await items(page).evaluateAll((buttons) =>
      buttons.filter((button) => {
        const text = button.querySelector<HTMLElement>('[data-item-text]')!;
        const ruler = document.createElement('canvas').getContext('2d')!;
        ruler.font = getComputedStyle(text).font;
        return text
          .textContent!.split(' ')
          .some((w) => ruler.measureText(w).width > text.clientWidth);
      }),
    );
    expect(cut).toEqual([]);
    const circles = await boxes(places(page));
    expect(circles.filter(([, , w, h]) => w !== h)).toEqual([]);
    expect(
      await page.getByTestId(CARD.scroll).evaluate((el) => el.scrollWidth - el.clientWidth),
    ).toBe(0);
    for (const button of await items(page).all()) {
      expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    }
  });
}

// 60 characters of Vietnamese.
const vietnamese = 'Sửa các bài kiểm thử chạy chậm nhất để không ai bỏ qua chúng';

for (const [name, sent] of [
  ['while choosing', false],
  ['beside the room’s place', true],
] as const) {
  test(`keeps the words wide at 320 px with text at 200 %, ${name}`, async ({ mount, page }) => {
    expect(vietnamese).toHaveLength(60);
    await page.setViewportSize({ width: 320, height: 640 });
    const view = questionGuestView('ranking');
    const activity = { ...view.activity!, options: [vietnamese, 'Hai', 'Ba', 'Bốn', 'Năm'] };
    await guestPage(page, mount, { ...view, activity, ...(!sent && { mine: null }) });
    await page.addStyleTag({ content: 'html { font-size: 200% }' });
    await expect(items(page)).toHaveCount(5);
    await expect(page.getByTestId(IDS.room)).toHaveCount(sent ? 5 : 0);

    // The words take the whole width inside their button: the room's place is kept under them.
    const widths = await items(page)
      .nth(0)
      .evaluate((button) => {
        const style = getComputedStyle(button);
        return {
          words: button.querySelector('[data-item-text]')!.clientWidth,
          inside:
            button.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight),
        };
      });
    expect(widths.words).toBeGreaterThanOrEqual(Math.floor(widths.inside) - 1);
  });
}

for (const colorScheme of ['light', 'dark'] as const) {
  test(`draws the place and the empty circle with enough contrast, ${colorScheme}`, async ({
    mount,
    page,
  }) => {
    await page.emulateMedia({ colorScheme });
    await guestPage(page, mount, choosing);
    await items(page).nth(0).click();
    await expect(places(page).nth(0)).toHaveText('1');

    // Each colour as the screen would paint it, whatever way the style sheet wrote it.
    const colours = (place: Locator) =>
      place.evaluate((el) => {
        const hex = (colour: string) => {
          const canvas = document.createElement('canvas').getContext('2d')!;
          canvas.fillStyle = '#ffffff';
          canvas.fillRect(0, 0, 1, 1);
          canvas.fillStyle = colour;
          canvas.fillRect(0, 0, 1, 1);
          const [r, g, b] = canvas.getImageData(0, 0, 1, 1).data;
          return `#${[r, g, b].map((c) => c!.toString(16).padStart(2, '0')).join('')}`;
        };
        const style = getComputedStyle(el);
        return {
          number: hex(style.color),
          fill: hex(style.backgroundColor),
          ring: hex(style.borderTopColor),
          line: style.borderTopStyle,
          row: hex(getComputedStyle(el.closest('button')!).backgroundColor),
        };
      });

    const ranked = await colours(places(page).nth(0));
    expect(contrastRatio(ranked.number, ranked.fill)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(ranked.fill, ranked.row)).toBeGreaterThanOrEqual(3);
    const empty = await colours(places(page).nth(1));
    expect(empty.line).toBe('dashed');
    expect(contrastRatio(empty.ring, empty.row)).toBeGreaterThanOrEqual(3);
  });
}

// Tall enough for the whole card under the slide, so a picture shows every item.
const tall = { width: 360, height: 1100 };

test('screenshot: ranking input part done', async ({ mount, page }) => {
  await page.setViewportSize(tall);
  await guestPage(page, mount, choosing);
  for (const i of [1, 0]) await items(page).nth(i).click();
  await expect(places(page)).toHaveText(['2', '1', '', '', '']);
  await items(page)
    .nth(0)
    .evaluate((el) => (el as HTMLElement).blur());
  await expect(page.getByTestId(CARD.card)).toHaveScreenshot('ranking-input-part-done.png');
});

test('screenshot: ranking input sent with the room’s places', async ({ mount, page }) => {
  await page.setViewportSize(tall);
  await guestPage(page, mount, questionGuestView('ranking'));
  await expect(page.getByTestId(IDS.room)).toHaveCount(5);
  await expect(page.getByTestId(CARD.card)).toHaveScreenshot('ranking-input-sent.png');
});
