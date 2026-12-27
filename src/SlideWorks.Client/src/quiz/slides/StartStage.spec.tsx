import { test, expect } from '@playwright/experimental-ct-react';
import { stubApi } from '../../test-support/stubApi';
import { HARD_NAMES, names, SLOTS, startView, view } from './stageSpec.data';
import { QuizAt } from './stageSpec.helpers';
import { QUIZ_SLIDE_TEST_IDS as IDS } from './testIds';

test.use({ viewport: { width: 1920, height: 1080 } });

const WALL = [
  ...['Ploy', 'Marcus', 'Quiet Otter', 'Aiko', 'Dev', 'Big Tuna', 'Lena', 'Kofi', 'สมชาย'],
  ...['Table 4 Steve', 'Ines', 'Ravi', 'Pager Dodger', 'Mei', 'Oskar', 'Fern', 'Tomasz'],
  ...['Bee', 'Yuki', 'Captain Rollback', 'Nadia'],
];

test.beforeEach(async ({ page }) => {
  await stubApi(page, {});
});

test('says who is ready', async ({ mount, page }) => {
  await mount(<QuizAt control={startView(WALL, 38)} slots={SLOTS} />);
  await expect(page.getByTestId(IDS.questionCount)).toHaveText('2 questions');
  await expect(page.getByTestId(IDS.limit)).toHaveText('20 s for each one');
  await expect(page.getByTestId(IDS.scoring)).toHaveText(
    'Right and fast Up to 1,000 points, falling to 0 at the limit',
  );
  await expect(page.getByTestId(IDS.wallName)).toHaveCount(21);
  await expect(page.getByTestId(IDS.wallMore)).toHaveText('and 17 more');
  await expect(page.getByTestId(IDS.people)).toHaveText('38 ready');
  await expect(page.getByTestId('layout-quiz')).toContainText('41 joined');
  await expect(page.getByTestId(IDS.wallEmpty)).toHaveCount(0);
});

test('says when nobody is named, and how accuracy scores', async ({ mount, page }) => {
  await mount(
    <QuizAt control={view('startAccuracy', { wall: [], ready: 0, joined: 3 })} slots={SLOTS} />,
  );
  await expect(page.getByTestId(IDS.wallEmpty)).toHaveText('Names show here as people choose them');
  await expect(page.getByTestId(IDS.scoring)).toHaveText(
    'Right is enough 1,000 points for a right answer. Time only splits ties',
  );
  await expect(page.getByTestId(IDS.people)).toHaveText('0 ready');
  await expect(page.getByTestId(IDS.wallName)).toHaveCount(0);
  await expect(page.getByTestId(IDS.wallMore)).toHaveCount(0);
});

// Where each name stands, by name.
const places = (items: Element[]) =>
  Object.fromEntries(
    items.map((item) => {
      const box = item.getBoundingClientRect();
      return [item.textContent, `${Math.round(box.x)},${Math.round(box.y)}`];
    }),
  );

test('seats new names without moving the others', async ({ mount, page }) => {
  // The view's names are newest first.
  const first = names(8).reverse();
  const component = await mount(<QuizAt control={startView(first, 8)} slots={SLOTS} />);
  const drawn = page.getByTestId(IDS.wallName);
  await expect(drawn).toHaveText(names(8));
  const before = await drawn.evaluateAll(places);

  await component.update(<QuizAt control={startView(['Newcomer', ...first], 9)} slots={SLOTS} />);
  await expect(drawn).toHaveText([...names(8), 'Newcomer']);
  expect(await drawn.evaluateAll(places)).toMatchObject(before);

  // A full wall: the oldest leaves, and the newest takes its cell.
  const full = names(21).reverse();
  await component.update(<QuizAt control={startView(full, 21)} slots={SLOTS} />);
  await expect(drawn).toHaveCount(21);
  const seated = await drawn.evaluateAll(places);
  await component.update(
    <QuizAt control={startView(['Latecomer', ...full.slice(0, 20)], 22)} slots={SLOTS} />,
  );
  await expect(drawn).toHaveCount(21);
  await expect(drawn.first()).toHaveText('Latecomer');
  await expect(page.getByTestId(IDS.wallMore)).toHaveText('and 1 more');
  const after = await drawn.evaluateAll(places);
  expect(after['Latecomer']).toBe(seated['Guest 1']);
  for (const name of names(21).slice(1)) expect(after[name]).toBe(seated[name]);
});

test('keeps each name on one line and the wall on the slide', async ({ mount, page }) => {
  const wall = [...HARD_NAMES, ...names(16)];
  await mount(<QuizAt control={startView(wall, 1000)} slots={SLOTS} />);
  const drawn = page.getByTestId(IDS.wallName);
  await expect(drawn).toHaveCount(21);
  await expect(page.getByTestId(IDS.wallMore)).toHaveText('and 979 more');
  await page.evaluate(() => document.fonts.ready);
  const heights = await drawn.evaluateAll((items) =>
    items.map((item) => (item as HTMLElement).offsetHeight),
  );
  expect(new Set(heights)).toEqual(new Set([58]));
  const wide = page.getByText(HARD_NAMES[0]!);
  expect(await wide.evaluate((item) => item.scrollWidth > item.clientWidth)).toBe(true);
  const frame = (await page.getByTestId('slide-frame').boundingBox())!;
  const people = (await page.getByTestId(IDS.people).boundingBox())!;
  const wallBox = (await page.getByTestId(IDS.wall).boundingBox())!;
  expect(wallBox.y + wallBox.height).toBeLessThanOrEqual(people.y);
  expect(people.y + people.height).toBeLessThanOrEqual(frame.y + (frame.height * 996) / 1080);
});

for (const palette of ['cobalt', 'midnight']) {
  test(`screenshot: a quiz's start screen, ${palette}`, async ({ mount, page }) => {
    await mount(<QuizAt control={startView(WALL, 38)} slots={SLOTS} palette={palette} />);
    await expect(page.getByTestId(IDS.wallName)).toHaveCount(21);
    await page.evaluate(() => document.fonts.ready);
    await expect(page).toHaveScreenshot(`start-${palette}.png`);
  });
}

test('screenshot: a start screen with hard names', async ({ mount, page }) => {
  await mount(<QuizAt control={startView([...HARD_NAMES, ...names(16)], 1000)} slots={SLOTS} />);
  await expect(page.getByTestId(IDS.wallName)).toHaveCount(21);
  await page.evaluate(() => document.fonts.ready);
  await expect(page).toHaveScreenshot('start-hard-names.png');
});

test('screenshot: a start screen with nobody named', async ({ mount, page }) => {
  await mount(<QuizAt control={startView([], 0)} slots={SLOTS} />);
  await expect(page.getByTestId(IDS.wallEmpty)).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  await expect(page).toHaveScreenshot('start-nobody.png');
});
