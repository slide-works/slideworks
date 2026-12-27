import { test, expect } from '@playwright/experimental-ct-react';
import type { PollControlView } from '../../polls/types';
import { PollScreenFixture } from '../../slides/PollScreenFixture';
import { SlideRenderer } from '../../slides/SlideRenderer';
import { quizControlView, type QuizSample } from '../../test-support/fixtures/quizStates';
import { stubApi } from '../../test-support/stubApi';
import { deckIn, player, slideOf, stepOf, THREE, viewOf, WIDE } from './placesSamples';
import { QUIZ_SLIDE_TEST_IDS as IDS } from './testIds';

test.use({ viewport: { width: 1920, height: 1080 } });

function winners(control: PollControlView, palette?: string) {
  return (
    <PollScreenFixture control={control}>
      <SlideRenderer
        slide={slideOf(THREE)}
        deck={deckIn(palette)}
        total={5}
        step={stepOf(control)}
      />
    </PollScreenFixture>
  );
}

// A name as the headline carries it, isolated from the words around it.
const iso = (name: string) => `\u2068${name}\u2069`;

const rowsOf = (sample: QuizSample) => quizControlView(sample).quiz!.podium!.rows;
const [gold, silver, bronze] = rowsOf('winnersDone').map((row) => row.name);

test.beforeEach(async ({ page }) => {
  await stubApi(page, {});
});

test('keeps an unrevealed name out of the page', async ({ mount, page }) => {
  const component = await mount(winners(viewOf('winnersRevealingNone')));
  const body = page.locator('body');
  await expect(page.getByTestId(IDS.podiumBlock)).toHaveText(['?2', '?1', '?3']);
  for (const name of [gold, silver, bronze]) await expect(body).not.toContainText(name!);
  // The one revealed is in the page, so the check above can see names; the other two still aren't.
  await component.update(winners(viewOf('winnersRevealingThird')));
  await expect(body).toContainText(bronze!);
  const html = await body.innerHTML();
  expect(html).toContain(bronze!);
  expect(html).not.toContain(silver!);
  expect(html).not.toContain(gold!);
});

test('reveals one place for each press', async ({ mount, page }) => {
  const names = page.getByTestId(IDS.podiumName);
  const headline = page.getByTestId('quiz-headline');
  const component = await mount(winners(viewOf('winnersRevealingNone')));
  await expect(page.getByTestId(IDS.podiumBlock)).toHaveCount(3);
  await expect(names).toHaveCount(0);
  await expect(headline).toHaveText('And the winners are…');
  await expect(page.getByTestId(IDS.people)).toHaveText(/ played$/);

  await component.update(winners(viewOf('winnersRevealingThird')));
  await expect(names).toHaveText([bronze!]);
  await expect(page.getByTestId(IDS.podiumPoints)).toHaveText(['2,110 points']);
  await expect(page.getByRole('img', { name: `3rd place: ${bronze}, 2,110 points` })).toBeVisible();
  await component.update(winners(viewOf('winnersRevealingSecond')));
  await expect(names).toHaveText([silver!, bronze!]);
  await expect(headline).toHaveText('And the winners are…');
  await component.update(winners(viewOf('winnersDone')));
  await expect(names).toHaveText([silver!, gold!, bronze!]);
  await expect(headline).toHaveText(`${iso(gold!)} wins`);

  // A step back hides the place again.
  await component.update(winners(viewOf('winnersRevealingSecond')));
  await expect(names).toHaveText([silver!, bronze!]);
  await expect(headline).toHaveText('And the winners are…');
});

test('raises only a place that is newly there, and nothing under reduced motion', async ({
  mount,
  page,
}) => {
  const rising = () => page.evaluate(() => document.getAnimations().length);
  const component = await mount(winners(viewOf('winnersRevealingThird')));
  await expect(page.getByTestId(IDS.podiumName)).toHaveCount(1);
  await expect.poll(rising).toBe(0);
  await page.evaluate(() => {
    const seen: string[] = [];
    Object.assign(window, { seen });
    document.addEventListener('animationstart', (event) =>
      seen.push((event.target as HTMLElement).textContent ?? ''),
    );
  });
  const started = () => page.evaluate(() => (window as unknown as { seen: string[] }).seen);
  await component.update(winners(viewOf('winnersRevealingSecond')));
  await expect.poll(started).toEqual([`${silver}2,220 points`]);

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await component.update(winners(viewOf('winnersDone')));
  await expect(page.getByTestId(IDS.podiumName)).toHaveCount(3);
  expect(await rising()).toBe(0);
});

test('names everyone who shares first place', async ({ mount, page }) => {
  const headline = page.getByTestId('quiz-headline');
  const blocks = page.getByTestId(IDS.podiumBlock);
  const [first, second] = rowsOf('winnersSharedFirst').map((row) => row.name);
  const component = await mount(winners(viewOf('winnersSharedFirst')));
  await expect(headline).toHaveText(`${iso(first!)} and ${iso(second!)} win`);
  await expect(blocks.locator('> :last-child')).toHaveText(['1', '1', '3']);

  await component.update(winners(viewOf('winnersThreeShareFirst')));
  await expect(headline).toHaveText('3 people share first place');
  await expect(blocks.locator('> :last-child')).toHaveText(['1', '1', '1']);
  await expect(page.getByTestId(IDS.podiumMore)).toHaveCount(0);

  await component.update(winners(viewOf('winnersFiveShareFirst')));
  await expect(headline).toHaveText('5 people share first place');
  await expect(page.getByTestId(IDS.podiumMore)).toHaveText(['and 2 more']);

  await component.update(winners(viewOf('winnersSharedThird')));
  await expect(headline).toHaveText(`${iso(gold!)} wins`);
  await expect(page.getByTestId(IDS.podiumMore)).toHaveText(['and 2 more']);
  await expect(
    page.getByRole('img', { name: `3rd place: ${bronze}, 2,110 points, and 2 more` }),
  ).toBeVisible();
});

test('keeps a right-to-left name whole in the headline', async ({ mount, page }) => {
  const sent = quizControlView('winnersDone').quiz!.podium!;
  const rows = sent.rows.map((row, position) => (position === 0 ? { ...row, name: 'יעל!' } : row));
  await mount(winners(viewOf('winnersDone', { podium: { ...sent, rows } })));
  await expect(page.getByTestId('quiz-headline')).toHaveText(`${iso('יעל!')} wins`);
});

test('changes a named block on a correction and keeps the hidden ones', async ({ mount, page }) => {
  const sent = quizControlView('winnersRevealingThird').quiz!.podium!;
  const rows = sent.rows.map((row, position) =>
    position === 2 ? { ...row, name: 'Noor', points: 2150 } : row,
  );
  const component = await mount(winners(viewOf('winnersRevealingThird')));
  await expect(page.getByTestId(IDS.podiumName)).toHaveText([bronze!]);
  await component.update(winners(viewOf('winnersRevealingThird', { podium: { ...sent, rows } })));
  await expect(page.getByTestId(IDS.podiumName)).toHaveText(['Noor']);
  await expect(page.getByTestId(IDS.podiumBlock)).toHaveText(['?2', '?1', 'Noor2,150 points3']);
  const html = await page.locator('body').innerHTML();
  expect(html).toContain('Noor');
  for (const name of [gold, silver, bronze]) expect(html).not.toContain(name!);
});

test('adds the time to the podium in accuracy scoring', async ({ mount, page }) => {
  await mount(winners(viewOf('winnersDoneAccuracy')));
  await expect(page.getByTestId(IDS.podiumPoints)).toHaveText([
    '3 right in 15.6 s',
    '3 right in 9.0 s',
    '3 right in 17.8 s',
  ]);
});

test('says when nobody scored', async ({ mount, page }) => {
  await mount(winners(viewOf('winnersNobodyScored')));
  await expect(page.getByTestId(IDS.nobodyScored)).toHaveText('Nobody scored this time');
  await expect(page.getByTestId('quiz-headline')).toHaveText(THREE.title);
  await expect(page.getByTestId(IDS.podiumBlock)).toHaveCount(0);
});

test('has an empty third place with two players', async ({ mount, page }) => {
  await mount(winners(viewOf('winnersTwoPlayers')));
  await expect(page.getByTestId(IDS.podiumName)).toHaveCount(2);
  await expect(page.getByTestId(IDS.podiumBlock).nth(2)).toHaveText('–3');
  await expect(page.getByRole('img', { name: '3rd place: nobody' })).toBeVisible();
});

const wide = WIDE.map((name, position) => player(name, position + 1, 20000 - position));
const long = { rows: wide, tiedMore: 0, sharedFirst: 1 };
const two = quizControlView('winnersTwoPlayers').quiz!.podium!;
// The fullest heading: two wide names sharing first.
const level = {
  rows: wide.map((row, position) => (position < 2 ? { ...row, place: 1, points: 20000 } : row)),
  tiedMore: 0,
  sharedFirst: 2,
};
const one = { ...two, rows: two.rows.slice(0, 1) };

test('cuts a long name on one line', async ({ mount, page }) => {
  await mount(winners(viewOf('winnersDone', { podium: long })));
  const names = page.getByTestId(IDS.podiumName);
  await expect(names).toHaveCount(3);
  const cuts = await names.evaluateAll((all) =>
    all.map((name) => name.scrollWidth > name.clientWidth && name.clientHeight === 75),
  );
  expect(cuts).toEqual([true, true, true]);
});

const SHOTS: {
  name: string;
  sample: QuizSample;
  podium?: typeof long;
  palette?: string;
  playing?: number;
}[] = [
  { name: 'none', sample: 'winnersRevealingNone' },
  { name: 'third', sample: 'winnersRevealingThird' },
  { name: 'second', sample: 'winnersRevealingSecond' },
  { name: 'all', sample: 'winnersDone' },
  { name: 'all-midnight', sample: 'winnersDone', palette: 'midnight' },
  { name: 'accuracy', sample: 'winnersDoneAccuracy' },
  { name: 'shared-first-two', sample: 'winnersSharedFirst' },
  { name: 'shared-first-five', sample: 'winnersFiveShareFirst' },
  { name: 'shared-third', sample: 'winnersSharedThird' },
  { name: 'two-players', sample: 'winnersTwoPlayers' },
  { name: 'one-player', sample: 'winnersTwoPlayers', podium: one, playing: 1 },
  { name: 'shared-first-wide', sample: 'winnersDone', podium: level },
  { name: 'long-names', sample: 'winnersDone', podium: long },
  { name: 'nobody-scored', sample: 'winnersNobodyScored' },
];

for (const { name, sample, podium, palette, playing } of SHOTS) {
  test(`screenshot: the winners, ${name}`, async ({ mount, page }) => {
    const control = viewOf(sample, {
      ...(podium ? { podium } : {}),
      ...(playing ? { playing } : {}),
    });
    await mount(winners(control, palette));
    await expect(page.getByTestId(IDS.people)).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    await expect(page.getByTestId('slide-frame')).toHaveScreenshot(`quiz-winners-${name}.png`);
  });
}
