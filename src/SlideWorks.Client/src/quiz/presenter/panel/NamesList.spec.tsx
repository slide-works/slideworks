import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import type { PresenterSlide } from '../../../api/types';
import { PollControlLive } from '../../../polls/presenter/PollControlLive';
import { PollPanel } from '../../../polls/presenter/PollPanel';
import type { PollControlView } from '../../../polls/types';
import { guestView } from '../../../test-support/fixtures/guestStates';
import { SLOTS } from '../../../test-support/fixtures/layoutSlots/quiz';
import { quizControlView, type QuizSample } from '../../../test-support/fixtures/quizStates';
import { stubDeckHub } from '../../../test-support/stubDeckHub';
import { pushPollControl, stubPollControlApi } from '../../../test-support/stubPollControlApi';
import { stubQuizApi } from '../../../test-support/stubQuizApi';
import { QuizShowProvider } from '../QuizShow';
import { QUIZ_PANEL_TEST_IDS as PANEL } from '../testIds';
import { QUIZ_PANEL_STAGE_TEST_IDS as IDS } from './testIds';

// The panel's start screen and its names, under the real control provider. Slide 4 is the quiz.
const DECK = 'deck-1';
const QUIZ = 4;

const SLIDES = [1, 2, 3, 4].map(
  (number) =>
    (number === QUIZ
      ? { number, layout: 'quiz', slots: SLOTS }
      : { number, layout: 'title', slots: {} }) as PresenterSlide,
);

function quiz(
  sample: QuizSample,
  ready: number,
  seq = 100,
  step = 0,
  wall = ['Noor'],
): PollControlView {
  const sent = quizControlView(sample, { slide: QUIZ, seq });
  return { ...sent, quiz: { ...sent.quiz!, step, of: 2, ready, wall } };
}

const names = (...list: string[]) => ({
  players: list.map((name) => ({ player: `id-${name}`, name })),
  more: 0,
});

function presenter(step = 0) {
  return (
    <div style={{ width: 380, background: '#0b1220', color: '#f1f5f9', padding: 12 }}>
      <PollControlLive deckId={DECK} slide={QUIZ}>
        <QuizShowProvider slides={SLIDES} slide={QUIZ} step={step} toStep={() => undefined}>
          <PollPanel deckId={DECK} />
        </QuizShowProvider>
      </PollControlLive>
    </div>
  );
}

// `list` answers each read of the names with what `held.list` is then.
async function stubs(page: Page, view: PollControlView, first = names('Noor', 'Aiko', 'Ploy')) {
  const hub = await stubDeckHub(page, { audience: { state: guestView('live').state } });
  await stubPollControlApi(page, DECK, { polls: [view] });
  const api = await stubQuizApi(page, { deckId: DECK, slide: QUIZ, control: view });
  const held = { list: first, reads: 0 };
  await page.route(/\/quiz\/4\/players$/, (route) => {
    held.reads++;
    return route.fulfill({ json: held.list });
  });
  return { hub, api, held };
}

const shown = (page: Page) => page.getByTestId(IDS.player).locator('span');

test('shows who is ready, the names and the way on', async ({ mount, page }) => {
  await stubs(page, quiz('startNamed', 3));
  await mount(presenter());
  await expect(page.getByTestId(IDS.ready)).toHaveText('3 ready');
  await expect(page.getByTestId(IDS.joined)).toHaveText('of 41 joined');
  await expect(shown(page)).toHaveText(['Noor', 'Aiko', 'Ploy']);
  await expect(page.getByTestId(PANEL.next)).toHaveText('First question');
  await expect(page.getByTestId(IDS.namesToggle)).toHaveCount(0);
});

test('takes a name away and keeps the place in the list', async ({ mount, page }) => {
  const { api, held } = await stubs(page, quiz('startNamed', 3));
  await mount(presenter());
  const remove = page.getByRole('button', { name: 'Remove the name Aiko' });
  await expect(shown(page)).toHaveText(['Noor', 'Aiko', 'Ploy']);
  // The server now lists the renamed player first: the list keeps them where they stood.
  held.list = {
    players: [
      { player: 'id-Aiko', name: 'Calm Badger' },
      { player: 'id-Noor', name: 'Noor' },
      { player: 'id-Ploy', name: 'Ploy' },
    ],
    more: 0,
  };

  await remove.focus();
  await page.keyboard.press('Enter');

  await expect(shown(page)).toHaveText(['Noor', 'Calm Badger', 'Ploy']);
  await expect(page.getByRole('button', { name: 'Remove the name Calm Badger' })).toBeFocused();
  expect(api.calls).toEqual([{ call: 'rename', player: 'id-Aiko' }]);
});

test('takes one name for a double click', async ({ mount, page }) => {
  const { api } = await stubs(page, quiz('startNamed', 3));
  await mount(presenter());
  await page
    .getByRole('button', { name: 'Remove the name Aiko' })
    .dispatchEvent('click', { detail: 2 });
  // Another name's ✕ is heard, so the second click above was the only one passed over.
  await page.getByRole('button', { name: 'Remove the name Noor' }).click();
  await expect.poll(() => api.calls).toEqual([{ call: 'rename', player: 'id-Noor' }]);
});

test('keeps focus in the list when the name that had it goes', async ({ mount, page }) => {
  const { hub, held } = await stubs(page, quiz('startNamed', 3));
  await page.clock.install({ time: 0 });
  await mount(presenter());
  await page.getByRole('button', { name: 'Remove the name Aiko' }).focus();
  held.list = names('Noor', 'Ploy');
  pushPollControl(hub, quiz('startNamed', 2, 200));
  await expect(page.getByTestId(IDS.ready)).toHaveText('2 ready');
  await page.clock.runFor(2000);
  await expect(shown(page)).toHaveText(['Noor', 'Ploy']);
  await expect(page.getByRole('group', { name: 'Names' })).toBeFocused();
});

test('reads the names again as their number changes, at most every two seconds', async ({
  mount,
  page,
}) => {
  const { hub, held } = await stubs(page, quiz('startNamed', 3));
  await page.clock.install({ time: 0 });
  await mount(presenter());
  await expect(shown(page)).toHaveCount(3);
  await page.clock.pauseAt(10_000);
  const first = held.reads;

  // Long after the last read: at once.
  held.list = names('Mei', 'Noor', 'Aiko', 'Ploy');
  pushPollControl(hub, quiz('startNamed', 4, 200));
  await expect(page.getByTestId(IDS.ready)).toHaveText('4 ready');
  await page.clock.runFor(10);
  await expect(shown(page)).toHaveText(['Mei', 'Noor', 'Aiko', 'Ploy']);
  expect(held.reads).toBe(first + 1);

  // Two more changes straight after it wait, and are one read.
  pushPollControl(hub, quiz('startNamed', 5, 300));
  await expect(page.getByTestId(IDS.ready)).toHaveText('5 ready');
  await page.clock.runFor(1000);
  pushPollControl(hub, quiz('startNamed', 6, 400));
  await expect(page.getByTestId(IDS.ready)).toHaveText('6 ready');
  expect(held.reads).toBe(first + 1);
  await page.clock.runFor(1100);
  await expect.poll(() => held.reads).toBe(first + 2);
});

test('lists a new name a guest chose, though no more are ready', async ({ mount, page }) => {
  const { hub, held } = await stubs(page, quiz('startNamed', 3));
  await page.clock.install({ time: 0 });
  await mount(presenter());
  await expect(shown(page)).toHaveText(['Noor', 'Aiko', 'Ploy']);
  await page.clock.pauseAt(10_000);
  const first = held.reads;
  held.list = {
    players: [
      { player: 'id-Noor', name: 'Noor' },
      { player: 'id-Aiko', name: 'Marcus' },
      { player: 'id-Ploy', name: 'Ploy' },
    ],
    more: 0,
  };

  const view = quiz('startNamed', 3, 200, 0, ['Marcus', 'Noor']);
  // One more joins too, which shows that the view has reached the page.
  pushPollControl(hub, { ...view, quiz: { ...view.quiz!, joined: 42 } });
  await expect(page.getByTestId(IDS.joined)).toHaveText('of 42 joined');
  await page.clock.runFor(10);

  await expect(shown(page)).toHaveText(['Noor', 'Marcus', 'Ploy']);
  expect(held.reads).toBe(first + 1);
});

test('reads the names every 15 seconds while they are shown', async ({ mount, page }) => {
  const { held } = await stubs(page, quiz('startNamed', 3));
  await page.clock.install({ time: 0 });
  await mount(presenter());
  await expect(shown(page)).toHaveCount(3);
  await page.clock.pauseAt(10_000);
  const first = held.reads;
  held.list = names('Noor', 'Aiko', 'Mei');
  await page.clock.runFor(15_100);
  await expect(shown(page)).toHaveText(['Mei', 'Noor', 'Aiko']);
  expect(held.reads).toBe(first + 1);
});

test('takes one name for two quick presses of Enter, or a held one', async ({ mount, page }) => {
  const { api } = await stubs(page, quiz('startNamed', 3));
  await page.clock.install({ time: 0 });
  await mount(presenter());
  const remove = page.getByRole('button', { name: 'Remove the name Aiko' });
  await expect(remove).toBeVisible();
  await page.clock.pauseAt(10_000);
  await remove.focus();
  await page.keyboard.press('Enter');
  await expect.poll(() => api.calls.length).toBe(1);
  await expect(remove).not.toHaveAttribute('aria-disabled', 'true');
  await page.keyboard.press('Enter');
  // Past the guard: a key held down sends one press only.
  await page.clock.runFor(600);
  await page.keyboard.down('Enter');
  await expect.poll(() => api.calls.length).toBe(2);
  await expect(remove).not.toHaveAttribute('aria-disabled', 'true');
  await page.clock.runFor(600);
  await page.keyboard.down('Enter');
  await page.keyboard.up('Enter');
  // Another name's ✕ is heard at once.
  await page.getByRole('button', { name: 'Remove the name Noor' }).click();
  await expect
    .poll(() => api.calls.map((call) => call.player))
    .toEqual(['id-Aiko', 'id-Aiko', 'id-Noor']);
});

for (const by of ['pointer', 'focus'] as const) {
  test(`keeps newcomers out while the ${by} is in the list`, async ({ mount, page }) => {
    const { hub, held } = await stubs(page, quiz('startNamed', 3));
    await page.clock.install({ time: 0 });
    await mount(presenter());
    await expect(shown(page)).toHaveCount(3);
    await page.clock.pauseAt(10_000);
    const first = held.reads;
    const remove = page.getByRole('button', { name: 'Remove the name Aiko' });
    if (by === 'pointer') await remove.hover();
    else await remove.focus();

    held.list = names('Mei', 'Noor', 'Aiko', 'Ploy');
    pushPollControl(hub, quiz('startNamed', 4, 200));
    await expect(page.getByTestId(IDS.ready)).toHaveText('4 ready');
    await page.clock.runFor(10);
    await expect.poll(() => held.reads).toBe(first + 1);
    await expect(shown(page)).toHaveText(['Noor', 'Aiko', 'Ploy']);

    if (by === 'pointer') await page.mouse.move(0, 0);
    else await remove.blur();
    await expect(shown(page)).toHaveText(['Mei', 'Noor', 'Aiko', 'Ploy']);
  });
}

test('leaves focus alone once it has left the list', async ({ mount, page }) => {
  const { hub, held } = await stubs(page, quiz('startNamed', 3));
  await page.clock.install({ time: 0 });
  await mount(presenter());
  const remove = page.getByRole('button', { name: 'Remove the name Aiko' });
  await remove.focus();
  await remove.blur();
  held.list = names('Noor', 'Ploy');
  pushPollControl(hub, quiz('startNamed', 2, 200));
  await expect(page.getByTestId(IDS.ready)).toHaveText('2 ready');
  await page.clock.runFor(2000);
  await expect(shown(page)).toHaveText(['Noor', 'Ploy']);
  await expect(page.locator('body')).toBeFocused();
});

test('goes on reading after failed reads, and reads at once on a reconnect', async ({
  mount,
  page,
}) => {
  const { hub, held } = await stubs(page, quiz('startNamed', 3));
  let failing = true;
  let failed = 0;
  await page.route(/\/quiz\/4\/players$/, (route) => {
    if (!failing) return route.fallback();
    failed++;
    return route.abort('connectionrefused');
  });
  await page.clock.install({ time: 0 });
  await mount(presenter());
  await expect.poll(() => failed).toBe(1);
  await page.clock.pauseAt(1_000);
  // Past the first read and its three retries. The clock goes on in steps, as each failure has to reach the page before
  // the next read is planned.
  await expect
    .poll(
      async () => {
        await page.clock.runFor(5_000);
        return failed;
      },
      { timeout: 30_000 },
    )
    .toBeGreaterThanOrEqual(6);
  await expect(page.getByText("Couldn't load the names.")).toBeVisible();

  failing = false;
  hub.drop();
  // The client's wait before it connects again is run on, stopping well short of the next read, 10 s or more away.
  let ran = 0;
  await expect
    .poll(
      async () => {
        if (ran < 8_000) await page.clock.runFor(500);
        ran += 500;
        return held.reads;
      },
      { timeout: 20_000 },
    )
    .toBeGreaterThan(0);
  await expect(shown(page)).toHaveCount(3);
});

test('says when the names could not be read, and reads them again', async ({ mount, page }) => {
  const { api } = await stubs(page, quiz('startNamed', 3));
  await page.unroute(/\/quiz\/4\/players$/);
  api.drop('players');
  await page.clock.install({ time: 0 });
  await mount(presenter());
  await expect(page.getByText("Couldn't load the names.")).toBeVisible();
  await page.clock.runFor(2000);
  await expect(shown(page)).toHaveText(['Aiko', 'Ploy']);
  await expect(page.getByText("Couldn't load the names.")).toHaveCount(0);
});

test('lists 200 names and counts the rest', async ({ mount, page }) => {
  const many = names(...Array.from({ length: 200 }, (_, i) => `Guest ${i + 1}`));
  await stubs(page, quiz('startNamed', 212), { ...many, more: 12 });
  await mount(presenter());
  await expect(page.getByTestId(IDS.player)).toHaveCount(200);
  await expect(page.getByTestId(IDS.playersMore)).toHaveText('and 12 more');
  // They scroll in their own box, so the way on stays near.
  const box = await page.getByRole('group', { name: 'Names' }).boundingBox();
  expect(box!.height).toBeLessThan(240);
});

test('says when nobody has a name', async ({ mount, page }) => {
  await stubs(page, quiz('startNobodyNamed', 0), names());
  await mount(presenter());
  await expect(page.getByText('Nobody has a name yet.')).toBeVisible();
});

test('keeps the names behind a button after the start', async ({ mount, page }) => {
  const { held } = await stubs(page, quiz('open', 38, 100, 1));
  await mount(presenter(1));
  const toggle = page.getByTestId(IDS.namesToggle);
  await expect(toggle).toHaveText('Names (38)');
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  expect(held.reads).toBe(0);
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect(shown(page)).toHaveText(['Noor', 'Aiko', 'Ploy']);
  await toggle.click();
  await expect(page.getByTestId(IDS.player)).toHaveCount(0);
});

test('screenshot: the panel on start', async ({ mount, page }) => {
  await stubs(page, quiz('startNamed', 3));
  const component = await mount(presenter());
  await expect(shown(page)).toHaveCount(3);
  await expect(component).toHaveScreenshot('quiz-panel-start.png');
});

test('screenshot: the names on a question', async ({ mount, page }) => {
  await stubs(page, quiz('closedAnswered', 38, 100, 1));
  const component = await mount(presenter(1));
  await page.getByTestId(IDS.namesToggle).click();
  await expect(shown(page)).toHaveCount(3);
  await expect(component).toHaveScreenshot('quiz-panel-names.png');
});
