import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { guestView } from '../../test-support/fixtures/guestStates';
import { questionControlView } from '../../test-support/fixtures/questionStates';
import { stubDeckHub } from '../../test-support/stubDeckHub';
import { stubPollControlApi } from '../../test-support/stubPollControlApi';
import { PollControlFixture } from '../../polls/presenter/PollControlFixture';
import { PollControlLive } from '../../polls/presenter/PollControlLive';
import { PollPanel } from '../../polls/presenter/PollPanel';
import { PollStrip } from '../../polls/presenter/PollStrip';
import { POLL_PANEL_TEST_IDS as IDS, POLL_STRIP_TEST_IDS as STRIP } from '../../polls/testIds';
import type { PollControlView, PollPhase } from '../../polls/types';

// The presenter's panel and phone remote on a grid, a guess and a pin (SW-10, C9 and C6).

const DECK = 'deck-1';
const KEYS_WITH_A = 'Keys: P open or close, R reveal, A show the answer';
const KEYS = 'Keys: P open or close, R reveal';

const panel = (control: PollControlView) => (
  <PollControlFixture deckId={DECK} control={control}>
    <PollPanel deckId={DECK} />
  </PollControlFixture>
);

const live = (child: 'panel' | 'strip') => (
  <PollControlLive deckId={DECK} slide={7}>
    {child === 'panel' ? <PollPanel deckId={DECK} /> : <PollStrip deckId={DECK} />}
  </PollControlLive>
);

// The guess sample with its real number replaced; undefined leaves it off, as the server does while none is set.
function guess(answer: number | undefined, phase: PollPhase = 'open'): PollControlView {
  const view = questionControlView('guess', {
    phase,
    revealed: false,
    roomSeesCounts: phase === 'closed',
  });
  return { ...view, settings: { ...view.settings, answer } };
}

async function stubLive(page: Page, control: PollControlView) {
  await stubDeckHub(page, { audience: { state: guestView('live').state } });
  return stubPollControlApi(page, DECK, { polls: [control] });
}

async function expectLine(page: Page, settings: string, summary: string) {
  await expect(page.getByTestId(IDS.settings)).toHaveText(settings);
  await expect(page.getByTestId(IDS.summary)).toHaveText(summary);
  await expect(page.getByTestId(IDS.bars)).toHaveCount(0);
}

// Their phones show no results, so a guest who has answered sees none either.
test('says whether guests see results after answering', async ({ mount, page }) => {
  const waiting = (layout: 'scales' | 'grid' | 'guess' | 'pin') => {
    const view = questionControlView(layout, {
      phase: 'open',
      revealed: false,
      roomSeesCounts: false,
    });
    return panel({ ...view, settings: { ...view.settings, results: 'afterAnswer' } });
  };
  const view = await mount(waiting('scales'));
  await expect(page.getByTestId(IDS.room)).toHaveText(
    'Hidden from the room. Each guest sees them after answering.',
  );
  for (const layout of ['grid', 'guess', 'pin'] as const) {
    await view.update(waiting(layout));
    await expect(page.getByTestId(IDS.room)).toHaveText(
      'Hidden from the room until the question closes.',
    );
  }
});

test('sums up the grid, the guess and the pin', async ({ mount, page }) => {
  const view = await mount(panel(questionControlView('grid')));
  await expectLine(page, '4 ideas · Live', 'Big gain: Faster test runs. Hard: Deploy in one step.');

  // Labels of 24 characters and ideas of 60 are cut, and have all of themselves as their titles.
  await page.setViewportSize({ width: 450, height: 640 });
  const label = 'A very large gain indeed';
  const idea = 'Run every test on every push and tell the author within ten!';
  expect([label.length, idea.length]).toEqual([24, 60]);
  const long = questionControlView('grid', {
    ask: { type: 'grid', x: ['Easy', label], y: ['Small gain', label] },
  });
  long.options[0] = idea;
  await view.update(panel(long));
  await expect(page.getByTestId(IDS.summary)).toHaveText(
    `${label}: ${idea}. ${label}: Deploy in one step.`,
  );
  const box = (await page.getByTestId(IDS.panel).boundingBox())!;
  const summary = (await page.getByTestId(IDS.summary).boundingBox())!;
  expect(summary.x + summary.width).toBeLessThanOrEqual(box.x + box.width);
  const end = (await page
    .getByTestId(IDS.summary)
    .getByText('.', { exact: true })
    .last()
    .boundingBox())!;
  expect(end.x + end.width).toBeLessThanOrEqual(box.x + box.width);
  await expect(page.getByTestId(IDS.summary).getByTitle(idea)).toHaveCSS(
    'text-overflow',
    'ellipsis',
  );

  // Hidden from the room, the presenter reads it all the same, real number and all.
  await view.update(panel(guess(137)));
  await expectLine(page, '0 to 500 · After close', 'Middle guess 156. The real number is 137.');
  await expect(page.getByTestId(IDS.room)).toHaveText(
    'Hidden from the room until the question closes.',
  );
  await view.update(panel(guess(0)));
  await expectLine(page, '0 to 500 · After close', 'Middle guess 156. The real number is 0.');
  await view.update(panel(guess(undefined)));
  await expectLine(page, '0 to 500 · After close', 'Middle guess 156.');

  await view.update(panel(questionControlView('pin')));
  await expectLine(page, '1 pin · Live', 'Busiest spot: middle, 15 of 38 pins.');
  await view.update(
    panel(
      questionControlView('pin', {
        answered: 1,
        results: { type: 'pin', dots: [], busiest: { region: 'bottomRight', count: 1 } },
      }),
    ),
  );
  await expectLine(page, '1 pin · Live', 'Busiest spot: bottom right, 1 of 1 pin.');

  // Nobody has answered: the panel is there, with no line.
  for (const empty of [
    questionControlView('grid', {
      answered: 0,
      results: { type: 'grid', rows: [null, null, null, null], dots: [] },
    }),
    { ...guess(137), answered: 0, results: { type: 'guess' as const, bins: [], middle: null } },
    questionControlView('pin', {
      answered: 0,
      results: { type: 'pin', dots: [], busiest: null },
    }),
  ]) {
    await view.update(panel(empty));
    await expect(page.getByTestId(IDS.answered)).toHaveText('0 answers');
    await expect(page.getByTestId(IDS.settings)).toBeVisible();
    await expect(page.getByTestId(IDS.summary)).toHaveCount(0);
  }
});

test('shows the answer once, after the question closes', async ({ mount, page }) => {
  const api = await stubLive(page, guess(137));
  await mount(live('panel'));
  const shown = () => api.calls.filter(({ call }) => call === 'showAnswer').length;

  await expect(page.getByTestId(IDS.close)).toBeVisible();
  await expect(page.getByTestId(IDS.keys)).toHaveText(KEYS_WITH_A);
  await expect(page.getByTestId(IDS.showAnswer)).toHaveCount(0);
  // A does nothing while the question is open; R, pressed after it, does.
  await page.keyboard.press('a');
  await page.keyboard.press('r');
  await expect(page.getByTestId(IDS.reveal)).toHaveCount(0);
  expect(shown()).toBe(0);

  await page.keyboard.press('p');
  await expect(page.getByTestId(IDS.showAnswer)).toHaveText('Show the answer');
  await page.keyboard.press('a');
  await expect(page.getByTestId(IDS.showAnswer)).toHaveCount(0);
  await expect(page.getByTestId(IDS.newRound)).toBeVisible();
  expect(shown()).toBe(1);
  expect(api.poll(7)!.answerShown).toBe(true);
  await page.keyboard.press('a');
  await page.keyboard.press('p');
  expect(shown()).toBe(1);
});

test('offers no answer for a guess without a real number', async ({ mount, page }) => {
  const api = await stubLive(page, guess(undefined, 'closed'));
  const view = await mount(live('panel'));

  await expect(page.getByTestId(IDS.newRound)).toBeVisible();
  await expect(page.getByTestId(IDS.keys)).toHaveText(KEYS);
  await expect(page.getByTestId(IDS.showAnswer)).toHaveCount(0);
  await page.keyboard.press('a');

  await view.update(live('strip'));
  await page.getByTestId(STRIP.fold).click();
  await expect(page.getByTestId(STRIP.newRound)).toBeVisible();
  await expect(page.getByTestId(STRIP.showAnswer)).toHaveCount(0);
  expect(api.calls.map(({ call }) => call)).not.toContain('showAnswer');
});

test('offers it when the real number is 0', async ({ mount, page }) => {
  const api = await stubLive(page, guess(0, 'closed'));
  const view = await mount(live('strip'));
  await page.getByTestId(STRIP.fold).click();

  await expect(page.getByTestId(STRIP.showAnswer)).toHaveText('Show the answer');
  await view.update(live('panel'));
  await expect(page.getByTestId(IDS.keys)).toHaveText(KEYS_WITH_A);
  await expect(page.getByTestId(IDS.showAnswer)).toHaveText('Show the answer');
  await page.getByTestId(IDS.showAnswer).click();

  await expect(page.getByTestId(IDS.showAnswer)).toHaveCount(0);
  await expect(page.getByTestId(IDS.error)).toHaveCount(0);
  expect(api.poll(7)!.answerShown).toBe(true);
});

test('offers the answer again after a new round closes', async ({ mount, page }) => {
  const api = await stubLive(page, guess(137, 'closed'));
  await mount(live('panel'));

  await page.getByTestId(IDS.showAnswer).click();
  await expect(page.getByTestId(IDS.showAnswer)).toHaveCount(0);
  await page.getByTestId(IDS.newRound).click();
  await expect(page.getByTestId(IDS.round)).toHaveText('round 2');
  await expect(page.getByTestId(IDS.showAnswer)).toHaveCount(0);
  await page.getByTestId(IDS.close).click();

  await expect(page.getByTestId(IDS.showAnswer)).toHaveText('Show the answer');
  await page.keyboard.press('a');
  await expect(page.getByTestId(IDS.showAnswer)).toHaveCount(0);
  expect(api.calls.filter(({ call }) => call === 'showAnswer')).toHaveLength(2);
});

test('keeps a guess of a billion inside the panel', async ({ mount, page }) => {
  const billion = guess(1_000_000_000);
  billion.ask = { type: 'guess', lowest: 0, highest: 1_000_000_000 };
  billion.results = { type: 'guess', bins: [], middle: 1_000_000_000 };
  await page.setViewportSize({ width: 450, height: 640 });
  const view = await mount(panel(billion));

  for (const width of [450, 390]) {
    await page.setViewportSize({ width, height: 640 });
    await expectLine(
      page,
      '0 to 1,000,000,000 · After close',
      'Middle guess 1,000,000,000. The real number is 1,000,000,000.',
    );
    const box = (await page.getByTestId(IDS.panel).boundingBox())!;
    for (const text of ['Middle guess', 'The real number']) {
      const part = (await view.getByText(text).boundingBox())!;
      expect(part.x + part.width).toBeLessThanOrEqual(box.x + box.width);
    }
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      ),
    ).toBe(0);
  }
});

test('says a guess has no real number when showing it is refused', async ({ mount, page }) => {
  await stubDeckHub(page, { audience: { state: guestView('live').state } });
  await stubPollControlApi(page, DECK, {
    polls: [guess(137, 'closed')],
    routes: { showAnswer: { status: 409, json: { error: 'no_correct' } } },
  });
  await mount(live('panel'));

  await page.getByTestId(IDS.showAnswer).click();

  await expect(page.getByTestId(IDS.error)).toHaveText('This question has no real number to show.');
});

test('keeps the real number off the phone remote', async ({ mount, page }) => {
  const strip = (control: PollControlView) => (
    <PollControlFixture deckId={DECK} control={control}>
      <PollStrip deckId={DECK} />
    </PollControlFixture>
  );
  const view = await mount(<div>{strip(guess(48213))}</div>);
  const root = page.getByTestId(STRIP.strip);
  await page.getByTestId(STRIP.fold).click();

  for (const [phase, button] of [
    ['open', STRIP.close],
    ['closed', STRIP.showAnswer],
  ] as const) {
    await view.update(<div>{strip(guess(48213, phase))}</div>);
    // The remote has drawn the question: its count and the phase's control.
    await expect(page.getByTestId(STRIP.answered)).toHaveText('38');
    await expect(page.getByTestId(button)).toBeVisible();
    // Text, names, titles and every other attribute.
    const markup = await root.evaluate((element) => element.outerHTML);
    expect(markup).toContain('How many pull requests');
    expect(markup).not.toMatch(/48.?213/);
  }
});

test('screenshot: the panel for the grid, the guess and the pin', async ({ mount, page }) => {
  await page.setViewportSize({ width: 520, height: 420 });
  const framed = (control: PollControlView) => (
    <div style={{ background: '#0b1020', color: '#f1f5f9', padding: 12, width: 496 }}>
      {panel(control)}
    </div>
  );
  const view = await mount(framed(questionControlView('grid')));
  await expect(page.getByTestId(IDS.summary)).toBeVisible();
  await expect(view).toHaveScreenshot('question-panel-grid.png');

  await view.update(framed(guess(137, 'closed')));
  await expect(page.getByTestId(IDS.showAnswer)).toBeVisible();
  await expect(view).toHaveScreenshot('question-panel-guess.png');

  await view.update(framed(questionControlView('pin')));
  await expect(page.getByTestId(IDS.settings)).toHaveText('1 pin · Live');
  await expect(view).toHaveScreenshot('question-panel-pin.png');
});
