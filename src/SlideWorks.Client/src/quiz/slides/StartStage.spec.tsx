import { test, expect } from '@playwright/experimental-ct-react';
import { stubApi } from '../../test-support/stubApi';
import { HARD_NAMES, HARD_QUESTION, names, SLOTS, startView, view } from './stageSpec.data';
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

// Where each name and each rule stands, by its text.
const places = (items: Element[]) =>
  Object.fromEntries(
    items.map((item) => {
      const box = item.getBoundingClientRect();
      return [item.textContent, `${Math.round(box.x)},${Math.round(box.y)}`];
    }),
  );

test('moves no name and no rule as the wall fills and turns over', async ({ mount, page }) => {
  // The view's names are newest first, 21 at most.
  const wallOf = (count: number) => names(count).reverse().slice(0, 21);
  const component = await mount(<QuizAt control={startView([], 0)} slots={SLOTS} />);
  const drawn = page.getByTestId(IDS.wallName);
  const rules = page.locator(
    [IDS.questionCount, IDS.limit, IDS.scoring].map((id) => `[data-testid="${id}"]`).join(', '),
  );
  await expect(page.getByTestId(IDS.wallEmpty)).toBeVisible();
  await expect(rules).toHaveCount(3);
  const ruled = await rules.evaluateAll(places);
  let seats: Record<string, string> = {};
  for (let count = 1; count <= 26; count += 1) {
    await component.update(<QuizAt control={startView(wallOf(count), count)} slots={SLOTS} />);
    const newest = `Guest ${count}`;
    await expect(drawn.filter({ hasText: new RegExp(`^${newest}$`) })).toHaveCount(1);
    await expect(drawn).toHaveCount(Math.min(count, 21));
    const now = await drawn.evaluateAll(places);
    for (const [name, place] of Object.entries(now)) {
      if (name !== newest) expect(place, `${name} with ${count} names`).toBe(seats[name]);
    }
    // Past a full wall the newest takes the cell of the one that left.
    if (count > 21) expect(now[newest]).toBe(seats[`Guest ${count - 21}`]);
    expect(await rules.evaluateAll(places), `the rules with ${count} names`).toEqual(ruled);
    seats = now;
  }
  await expect(page.getByTestId(IDS.wallMore)).toHaveText('and 5 more');
});

// The hardest title: 120 characters in capitals, on three lines at the headline's smallest size.
const LONG_TITLE = HARD_QUESTION;
// Names the server assigns, among its widest.
const ASSIGNED = [
  ...['Curious Chameleon', 'Cheerful Chameleon', 'Graceful Chameleon', 'Friendly Salamander'],
  ...['Cheerful Kingfisher', 'Graceful Salamander', 'Friendly Kingfisher', 'Careful Hedgehog'],
  ...['Friendly Flamingo', 'Graceful Squirrel', 'Cheerful Stingray', 'Daring Salamander'],
  ...['Mellow Chameleon', 'Modest Kingfisher', 'Hopeful Chameleon', 'Helpful Hedgehog'],
  ...['Humble Salamander', 'Patient Chameleon', 'Upbeat Kingfisher', 'Gleeful Chameleon'],
  'Graceful Kingfisher',
];

for (const palette of ['cobalt', 'midnight']) {
  test(`fits a full wall under the longest title, ${palette}`, async ({ mount, page }) => {
    const slots = { ...SLOTS, title: LONG_TITLE };
    await mount(<QuizAt control={startView(ASSIGNED, 1000)} slots={slots} palette={palette} />);
    const drawn = page.getByTestId(IDS.wallName);
    await expect(drawn).toHaveText([...ASSIGNED].reverse());
    await expect(page.getByTestId(IDS.wallMore)).toHaveText('and 979 more');
    await page.evaluate(() => document.fonts.ready);
    const cut = await drawn.evaluateAll((items) =>
      items.filter((item) => item.scrollWidth > item.clientWidth).map((item) => item.textContent),
    );
    expect(cut).toEqual([]);
    const box = async (testId: string) => (await page.getByTestId(testId).boundingBox())!;
    const headline = await box(IDS.headline);
    const count = await box(IDS.questionCount);
    const more = await box(IDS.wallMore);
    const people = await box(IDS.people);
    const frame = await box('slide-frame');
    expect(headline.y + headline.height).toBeLessThanOrEqual(count.y);
    expect(more.y + more.height).toBeLessThanOrEqual(people.y);
    expect(people.y + people.height).toBeLessThanOrEqual(frame.y + (frame.height * 996) / 1080);
  });

  test(`screenshot: a full wall under the longest title, ${palette}`, async ({ mount, page }) => {
    const slots = { ...SLOTS, title: LONG_TITLE };
    await mount(<QuizAt control={startView(ASSIGNED, 1000)} slots={slots} palette={palette} />);
    await expect(page.getByTestId(IDS.wallName)).toHaveCount(21);
    await page.evaluate(() => document.fonts.ready);
    await expect(page).toHaveScreenshot(`start-longest-${palette}.png`);
  });
}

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
  expect(new Set(heights)).toEqual(new Set([52]));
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
