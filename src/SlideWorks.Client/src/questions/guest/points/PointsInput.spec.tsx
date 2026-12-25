import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { AppRoutes } from '../../../AppRoutes';
import type { GuestPollView, PollActivity } from '../../../polls/types';
import { guestView } from '../../../test-support/fixtures/guestStates';
import { questionActivity, questionGuestView } from '../../../test-support/fixtures/questionStates';
import { stubApi } from '../../../test-support/stubApi';
import { stubDeckHub } from '../../../test-support/stubDeckHub';
import { stubPollApi } from '../../../test-support/stubPollApi';
import { QUESTION_CARD_TEST_IDS as CARD } from '../testIds';
import { PointsBody } from './PointsBody';
import { POINTS_INPUT_TEST_IDS as IDS } from './testIds';

test.use({ viewport: { width: 390, height: 844 } });

type Mount = Parameters<Parameters<typeof test>[2]>[0]['mount'];

const open = questionActivity('points');
const [deploy] = open.options;
const quadratic: PollActivity = { ...open, ask: { type: 'points', voting: 'quadratic' } };
const choosing = (activity: PollActivity = open): GuestPollView => ({
  activity,
  mine: null,
  tally: null,
  joinedLate: false,
});
const long: PollActivity = {
  ...quadratic,
  options: Array.from({ length: 8 }, (_, i) =>
    `${i + 1} Make the slowest tests run fast enough that nobody skips`.padEnd(60, '!'),
  ),
};

// The guest page with a points question on screen, over the stub routes and hub.
async function guestPage(page: Page, mount: Mount, poll: GuestPollView) {
  const view = guestView('live');
  const state = { ...view.state, activity: poll.activity };
  const hub = await stubDeckHub(page, { audience: { state } });
  await stubApi(page, { '/api/join/482913': { json: { ...view, state } } });
  const api = await stubPollApi(page, { view: poll, hub });
  await mount(<AppRoutes />, { hooksConfig: { route: '/j/482913' } });
  return api;
}

type Body = Partial<Parameters<typeof PointsBody>[0]>;

// The input alone, with the draft held still, so a test sees exactly what each tap sends.
const body = (more: Body = {}) => (
  <PointsBody
    ask={{ type: 'points', voting: 'points' }}
    texts={open.options}
    draft={[0, 0, 0, 0]}
    onChange={() => {}}
    locked={false}
    sent={false}
    room={null}
    answer={null}
    guess={null}
    {...more}
  />
);

const values = (page: Page) => page.getByTestId(IDS.value);
const more = (page: Page, i: number) => page.getByTestId(IDS.more).nth(i);
const fewer = (page: Page, i: number) => page.getByTestId(IDS.fewer).nth(i);
const costs = (page: Page) => page.getByTestId(IDS.cost);
const left = (page: Page) => page.getByTestId(IDS.left);
const said = (page: Page) => page.getByTestId(IDS.announce);
const off = (button: ReturnType<typeof more>) =>
  expect(button).toHaveAttribute('aria-disabled', 'true');
const on = (button: ReturnType<typeof more>) =>
  expect(button).toHaveAttribute('aria-disabled', 'false');
async function tap(button: ReturnType<typeof more>, times: number) {
  // A button that is off takes no real click, so the taps are the element's own.
  for (let i = 0; i < times; i++) await button.dispatchEvent('click');
}
const barShare = (page: Page) =>
  page
    .getByTestId(IDS.bar)
    .evaluate((bar) =>
      Math.round(
        (100 * bar.getBoundingClientRect().width) /
          bar.parentElement!.getBoundingClientRect().width,
      ),
    );

test('sends only when all 100 points are used', async ({ mount, page }) => {
  const api = await guestPage(page, mount, choosing());
  await expect(values(page)).toHaveText(['0', '0', '0', '0']);
  await expect(page.getByTestId(CARD.send)).toBeDisabled();

  await tap(more(page, 0), 8);
  await tap(more(page, 1), 11);
  await expect(left(page)).toHaveText('5 points left');
  await expect(page.getByTestId(CARD.progress)).toHaveText('Use all 100 to send');
  await expect(page.getByTestId(CARD.send)).toBeDisabled();

  await more(page, 3).click();

  await expect(left(page)).toHaveText('0 points left');
  await expect(page.getByTestId(CARD.progress)).toHaveText('All 100 used');
  await page.getByTestId(CARD.send).click();
  await expect(page.getByTestId(CARD.sent)).toBeVisible();
  expect(api.questionAnswers).toEqual([{ round: open.round, values: [40, 55, 0, 5], revision: 0 }]);
});

test('stops at the points that are left', async ({ mount, page }) => {
  await guestPage(page, mount, choosing());
  await off(fewer(page, 0));
  await tap(fewer(page, 0), 1);
  await expect(values(page)).toHaveText(['0', '0', '0', '0']);

  await tap(more(page, 0), 19);
  await on(more(page, 1));
  await expect.poll(() => barShare(page)).toBe(5);
  await more(page, 1).click();

  await expect(left(page)).toHaveText('0 points left');
  await expect.poll(() => barShare(page)).toBe(0);
  for (let i = 0; i < 4; i++) await off(more(page, i));
  await tap(more(page, 2), 1);
  await expect(values(page)).toHaveText(['95', '5', '0', '0']);
  await fewer(page, 0).click();
  await on(more(page, 2));
});

test('charges 1, 4 and 9 for one, two and three votes', async ({ mount, page }) => {
  await guestPage(page, mount, choosing(quadratic));
  await expect(costs(page)).toHaveText(['costs 0', 'costs 0', 'costs 0', 'costs 0']);

  for (const [votes, cost, rest] of [
    [1, 1, 99],
    [2, 4, 96],
    [3, 9, 91],
  ]) {
    await more(page, 0).click();
    await expect(values(page).nth(0)).toHaveText(`${votes}`);
    await expect(costs(page).nth(0)).toHaveText(`costs ${cost}`);
    await expect(left(page)).toHaveText(`${rest} points left`);
    await expect(page.getByTestId(CARD.progress)).toHaveText(`${rest} points left`);
  }
});

test('sends quadratic votes with points left over', async ({ mount, page }) => {
  const api = await guestPage(page, mount, choosing(quadratic));
  await expect(values(page)).toHaveCount(4);
  await expect(page.getByTestId(CARD.send)).toBeDisabled();

  await more(page, 1).click();
  await expect(page.getByTestId(CARD.send)).toBeEnabled();
  await page.getByTestId(CARD.send).click();

  await expect(page.getByTestId(CARD.sent)).toBeVisible();
  expect(api.questionAnswers).toEqual([{ round: open.round, values: [0, 1, 0, 0], revision: 0 }]);
});

test('turns plus off when the next vote costs more than is left', async ({ mount, page }) => {
  await guestPage(page, mount, choosing(quadratic));
  // 81 + 16 leaves 3: a first vote (1) and a second (3) fit, a fifth (9) and a tenth (19) don't.
  await tap(more(page, 0), 9);
  await tap(more(page, 1), 4);
  await expect(left(page)).toHaveText('3 points left');
  await off(more(page, 0));
  await off(more(page, 1));
  await on(more(page, 2));

  await more(page, 2).click();

  await expect(left(page)).toHaveText('2 points left');
  await off(more(page, 2));
  await on(more(page, 3));
  await tap(more(page, 2), 1);
  await expect(values(page)).toHaveText(['9', '4', '1', '0']);
});

test('keeps focus on a button that turns off', async ({ mount, page }) => {
  await guestPage(page, mount, choosing());
  await tap(more(page, 0), 19);
  await more(page, 0).focus();

  await page.keyboard.press('Enter');

  await expect(values(page).nth(0)).toHaveText('100');
  await off(more(page, 0));
  await expect(more(page, 0)).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(fewer(page, 0)).toBeFocused();
  for (let i = 0; i < 20; i++) await page.keyboard.press('Space');
  await expect(values(page).nth(0)).toHaveText('0');
  await off(fewer(page, 0));
  await expect(fewer(page, 0)).toBeFocused();
});

test('counts twenty taps that come before a render', async ({ mount, page }) => {
  await guestPage(page, mount, choosing());
  await expect(values(page)).toHaveCount(4);

  // All in one task, so no render comes between them.
  await more(page, 0).evaluate((button) => {
    for (let i = 0; i < 25; i++) (button as HTMLButtonElement).click();
  });

  await expect(values(page).nth(0)).toHaveText('100');
  await expect(left(page)).toHaveText('0 points left');
});

test('says the new number and what is left, calmly when taps are fast', async ({ mount, page }) => {
  await page.clock.install();
  await mount(body());
  await expect(said(page)).toHaveText('');

  await more(page, 0).click();
  await page.clock.runFor(10);
  await expect(said(page)).toHaveText(`${deploy}, 5, 95 points left`);

  // Taps within the quiet second say nothing, and then only the last.
  await more(page, 1).click();
  await more(page, 2).click();
  await page.clock.runFor(500);
  await expect(said(page)).toHaveText(`${deploy}, 5, 95 points left`);
  await page.clock.runFor(600);
  await expect(said(page)).toHaveText(`${open.options[2]}, 5, 95 points left`);
});

test('takes no tap while locked, and copes with fewer options', async ({ mount, page }) => {
  const sent: unknown[] = [];
  const onChange = (draft: unknown) => sent.push(draft);
  const component = await mount(body({ draft: [50, 50, 0, 0], locked: true, onChange }));
  await off(more(page, 2));
  await off(fewer(page, 0));

  await tap(fewer(page, 0), 1);
  await component.update(body({ texts: ['One', 'Two'], draft: [0, 0], locked: true, onChange }));

  await expect(values(page)).toHaveText(['0', '0']);
  expect(sent).toEqual([]);
});

test('shows the room’s numbers without moving anything', async ({ mount, page }) => {
  for (const ask of [open.ask!, quadratic.ask!] as const) {
    const props: Body = { ask: ask as Body['ask'], draft: [3, 0, 0, 0], locked: true };
    const component = await mount(body(props));
    await expect(values(page)).toHaveCount(4);
    await expect(page.getByTestId(IDS.room)).toHaveCount(0);
    await page.evaluate(() => document.fonts.ready);
    const boxes = () =>
      page
        .locator(`[data-testid="${IDS.option}"], [data-testid="${IDS.more}"]`)
        .evaluateAll((nodes) => nodes.map((node) => node.getBoundingClientRect().toJSON()));
    const before = await boxes();
    expect(before).toHaveLength(8);

    await component.update(body({ ...props, room: [41.1, 34.1, 100, 7] }));

    await expect(page.getByTestId(IDS.room)).toHaveText([
      'Room 41',
      'Room 34',
      'Room 100',
      'Room 7',
    ]);
    expect(await boxes()).toEqual(before);
    await component.unmount();
  }
});

test('keeps what is left in view while the card scrolls', async ({ mount, page }) => {
  await guestPage(page, mount, choosing(long));
  await expect(values(page)).toHaveCount(8);
  await page.evaluate(() => document.fonts.ready);
  const top = () => left(page).evaluate((el) => el.getBoundingClientRect().top);
  const scroll = page.getByTestId(CARD.scroll);

  await more(page, 4).focus();
  await expect.poll(() => scroll.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);

  await expect(left(page)).toBeInViewport({ ratio: 1 });
  expect(await top()).toBeGreaterThanOrEqual(
    await scroll.evaluate((el) => el.getBoundingClientRect().top),
  );
  // A button reached backwards stops below it, not under it.
  await fewer(page, 2).focus();
  const under = await fewer(page, 2).evaluate((el) => el.getBoundingClientRect().top);
  const bar = await page.getByTestId(IDS.bar).evaluate((el) => el.getBoundingClientRect().bottom);
  expect(under).toBeGreaterThan(bar);
});

for (const font of ['100%', '200%']) {
  test(`fits eight long options at 320 px with text at ${font}`, async ({ mount, page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await guestPage(page, mount, choosing(long));
    await page.addStyleTag({ content: `html { font-size: ${font} }` });
    await expect(values(page)).toHaveCount(8);
    await page.evaluate(() => document.fonts.ready);
    await tap(more(page, 0), 10);
    await expect(costs(page).nth(0)).toHaveText('costs 100');

    const spill = await page.getByTestId(IDS.option).evaluateAll((options) =>
      options.map((option) => {
        const right = option.getBoundingClientRect().right;
        const out = [...option.querySelectorAll('*')].map(
          (node) => node.getBoundingClientRect().right - right,
        );
        return Math.max(...out);
      }),
    );
    expect(spill).toHaveLength(8);
    expect(Math.max(...spill)).toBeLessThanOrEqual(0.5);
    expect(
      await page.getByTestId(CARD.scroll).evaluate((el) => el.scrollWidth - el.clientWidth),
    ).toBe(0);
    const small = await page
      .locator(`[data-testid="${IDS.more}"], [data-testid="${IDS.fewer}"]`)
      .evaluateAll((buttons) =>
        buttons.map((b) => b.getBoundingClientRect()).map((r) => Math.min(r.width, r.height)),
      );
    expect(small).toHaveLength(16);
    expect(Math.min(...small)).toBeGreaterThanOrEqual(44);
  });
}

// An option of the greatest length, in a language with long words.
const german = 'Automatisierte Qualitätssicherungsmaßnahmen beschleunigen!!!';

for (const font of ['100%', '200%']) {
  test(`keeps a long German option readable and still when the number comes, at ${font}`, async ({
    mount,
    page,
  }) => {
    expect(german).toHaveLength(60);
    await page.setViewportSize({ width: 320, height: 640 });
    // The width the card leaves its input on a 320 px phone.
    const narrow = (more: Body) => (
      <div style={{ width: 254 }}>{body({ texts: [german, 'Zwei'], draft: [95, 0], ...more })}</div>
    );
    const component = await mount(narrow({}), { hooksConfig: { lang: 'de' } });
    await page.addStyleTag({ content: `html { font-size: ${font} }` });
    await expect(values(page)).toHaveCount(2);
    await expect(left(page)).toHaveText('Noch 5 Punkte');
    await page.evaluate(() => document.fonts.ready);
    const boxes = () =>
      component
        .locator(`p, button, [data-testid="${IDS.option}"]`)
        .evaluateAll((nodes) => nodes.map((node) => node.getBoundingClientRect().toJSON()));
    const before = await boxes();
    const words = component.getByText(german);
    await expect(words).toHaveAttribute('dir', 'auto');
    expect((await words.boundingBox())!.width).toBeGreaterThanOrEqual(128);

    await component.update(narrow({ room: [100, 7] }));

    await expect(page.getByTestId(IDS.room)).toHaveCount(2);
    expect(await boxes()).toEqual(before);
  });
}

// The guest page at 320 px with text at 200 %. The page takes its language from the path.
async function largeText(page: Page, mount: Mount, lang: string) {
  await page.setViewportSize({ width: 320, height: 640 });
  const view = guestView('live');
  const state = { ...view.state, activity: long };
  const hub = await stubDeckHub(page, { audience: { state } });
  await stubApi(page, {
    '/api/join/482913': { json: { ...view, state } },
    [`/${lang}/api/join/482913`]: { json: { ...view, state } },
  });
  await stubPollApi(page, { view: choosing(long), hub });
  const prefix = lang === 'en' ? '' : `/${lang}`;
  await mount(<AppRoutes />, { hooksConfig: { route: `${prefix}/j/482913`, lang } });
  await page.addStyleTag({ content: 'html { font-size: 200% }' });
  await expect(values(page)).toHaveCount(8);
  await page.evaluate(() => document.fonts.ready);
}

const allLeft = {
  en: '100 points left',
  de: 'Noch 100 Punkte',
  fr: '100 points restants',
  it: '100 punti rimasti',
  pt: 'Restam 100 pontos',
};

for (const lang of ['en', 'de', 'fr'] as const) {
  test(`covers at most a quarter of the card with what is left, at 200% in ${lang}`, async ({
    mount,
    page,
  }) => {
    await largeText(page, mount, lang);
    await expect(left(page)).toHaveText(allLeft[lang]);

    const header = await page
      .getByTestId(IDS.bar)
      .evaluate((bar) => (bar.parentElement!.parentElement as HTMLElement).offsetHeight);
    const scroll = await page.getByTestId(CARD.scroll).evaluate((el) => el.clientHeight);
    expect(header).toBeGreaterThan(0);
    expect(header / scroll).toBeLessThanOrEqual(0.25);
  });
}

for (const lang of ['de', 'fr', 'it', 'pt'] as const) {
  test(`moves no button at the first tap, at 200% in ${lang}`, async ({ mount, page }) => {
    await largeText(page, mount, lang);
    await expect(left(page)).toHaveText(allLeft[lang]);
    // Where each button is within the input, so that scrolling doesn't count.
    const places = () =>
      page.getByTestId(IDS.input).evaluate((input) => {
        const top = input.getBoundingClientRect().top;
        return [...input.querySelectorAll('button')].map(
          (button) => button.getBoundingClientRect().top - top,
        );
      });
    const before = await places();
    expect(before).toHaveLength(16);

    await tap(more(page, 0), 1);
    await expect(values(page).nth(0)).toHaveText('1');

    expect(await places()).toEqual(before);
  });
}

test('says the same words again after the draft was cleared from outside', async ({
  mount,
  page,
}) => {
  await page.clock.install();
  const component = await mount(body());
  const words = `${deploy}, 5, 95 points left`;
  await more(page, 0).click();
  await page.clock.runFor(10);
  await expect(said(page)).toHaveText(words);

  // The input's own draft coming back changes nothing.
  await component.update(body({ draft: [5, 0, 0, 0] }));
  await expect(values(page).nth(0)).toHaveText('5');
  await expect(said(page)).toHaveText(words);

  // Clear.
  await component.update(body({ draft: [0, 0, 0, 0] }));
  await expect(said(page)).toHaveText('');

  await more(page, 0).click();
  await page.clock.runFor(10);
  await expect(said(page)).toHaveText(words);
});

test('doesn’t zoom the page under quick taps', async ({ mount, page }) => {
  await mount(body());
  await expect(more(page, 0)).toHaveCSS('touch-action', 'manipulation');
  await expect(fewer(page, 0)).toHaveCSS('touch-action', 'manipulation');
});

// Tall enough for the whole card under the slide, so a picture shows every option.
const tall = { width: 360, height: 1100 };

async function shoot(page: Page, name: string) {
  await page.evaluate(() => document.fonts.ready);
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await expect(page.getByTestId(CARD.card)).toHaveScreenshot(name);
}

test('screenshot: points input part done', async ({ mount, page }) => {
  await page.setViewportSize(tall);
  await guestPage(page, mount, choosing());
  await tap(more(page, 0), 8);
  await tap(more(page, 1), 6);
  await tap(more(page, 2), 3);
  await expect(left(page)).toHaveText('15 points left');
  await shoot(page, 'points-input-part-done.png');
});

test('screenshot: points input quadratic', async ({ mount, page }) => {
  await page.setViewportSize(tall);
  await guestPage(page, mount, choosing(quadratic));
  await tap(more(page, 0), 7);
  await tap(more(page, 1), 4);
  await tap(more(page, 2), 3);
  await expect(left(page)).toHaveText('26 points left');
  await shoot(page, 'points-input-quadratic.png');
});

test('screenshot: points input sent with the room’s averages', async ({ mount, page }) => {
  await page.setViewportSize(tall);
  await guestPage(page, mount, questionGuestView('points'));
  await expect(page.getByTestId(IDS.room)).toHaveCount(4);
  await shoot(page, 'points-input-sent.png');
});
