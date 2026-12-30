import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { AppRoutes } from '../../AppRoutes';
import {
  quickPollControl,
  quickPollControlState,
} from '../../test-support/fixtures/quickPollStates';
import { fontsLoaded } from '../../test-support/phone';
import {
  PLAIN_SLIDE,
  quickPollHarness,
  type QuickPollHarnessOptions,
} from '../../test-support/QuickPollHarness';
import { QUICK_POLL_REFUSAL_MESSAGES } from '../messages';
import { QUICK_POLL_TEST_IDS } from '../testIds';
import { QUICK_PANEL_TEST_IDS as IDS } from './testIds';

// SW-619's quick poll panel in the presenter window: C5's actions in each state, and Save as slide (C9).

type Mount = (
  component: React.JSX.Element,
  options: { hooksConfig: { route: string } },
) => Promise<unknown>;

async function open(page: Page, mount: unknown, options: Partial<QuickPollHarnessOptions> = {}) {
  const quick = await quickPollHarness(page, { screen: 'presenter', ...options });
  await (mount as Mount)(<AppRoutes />, quick.route);
  await quick.ready();
  return quick;
}

type Quick = Awaited<ReturnType<typeof quickPollHarness>>;

const panel = (page: Page) => page.getByTestId(QUICK_POLL_TEST_IDS.panel);
const askTool = (page: Page) => page.getByTestId(QUICK_POLL_TEST_IDS.presenterAsk);
const by = (page: Page, id: string) => panel(page).getByTestId(id);
const sent = (quick: Quick) =>
  quick.calls.filter((call) => call.action !== 'read' && call.action !== 'list');

const ACTIONS: string[] = [IDS.close, IDS.reveal, IDS.size, IDS.back, IDS.newRound, IDS.save];
const here = { slide: PLAIN_SLIDE };

const STATES = [
  {
    state: 'open',
    current: quickPollControl('yesNo', 'open', here),
    actions: [IDS.close, IDS.size] as string[],
    room: 'The room sees these results.',
  },
  {
    state: 'open with results hidden',
    current: quickPollControl('yesNo', 'hidden', here),
    actions: [IDS.close, IDS.reveal, IDS.size] as string[],
    room: 'Hidden from the room until you close it.',
  },
  {
    state: 'small',
    current: { ...quickPollControlState('small'), ...here },
    actions: [IDS.close, IDS.size] as string[],
    room: 'The room sees the small card.',
  },
  {
    state: 'closed',
    current: quickPollControl('yesNo', 'closed', here),
    actions: [IDS.back, IDS.newRound, IDS.save] as string[],
    room: 'The room sees the final result.',
  },
  {
    state: 'saved, waiting for the talk to end',
    current: { ...quickPollControlState('waiting'), ...here },
    actions: [IDS.back, IDS.newRound] as string[],
    room: `Saved. It becomes a slide after slide ${PLAIN_SLIDE} when the talk ends.`,
  },
  {
    state: 'saved as a slide',
    current: { ...quickPollControlState('slide'), ...here },
    actions: [IDS.back, IDS.newRound] as string[],
    room: `Saved. It's a slide after slide ${PLAIN_SLIDE}.`,
  },
];

for (const { state, current, actions, room } of STATES) {
  test(`${state}: only its own actions`, async ({ mount, page }) => {
    await open(page, mount, { current });
    await expect(by(page, IDS.room)).toHaveText(room);
    for (const action of ACTIONS)
      await expect(by(page, action)).toHaveCount(actions.includes(action) ? 1 : 0);
  });
}

test('the count, the rate and the bars; a Rating’s average and a Number’s middle answer', async ({
  mount,
  page,
}) => {
  const quick = await open(page, mount, { current: quickPollControl('yesNo', 'open', here) });
  await expect(by(page, IDS.answered)).toHaveText('38 answers');
  await expect(by(page, IDS.rate)).toHaveText('93% of 41 here now');
  await expect(by(page, IDS.question)).toHaveText('Who has tried this?');
  await expect(by(page, 'poll-panel-count-0')).toHaveText('26');

  quick.push(quickPollControl('rating', 'open', here));
  await expect(by(page, IDS.value)).toHaveText('Average 3.7 of 5');
  await expect(by(page, 'poll-panel-bars')).toHaveCount(0);

  const number = quickPollControl('number', 'closed', here);
  quick.push(number);
  await expect(by(page, IDS.value)).toHaveText(/^Middle answer \d+$/);
  await expect(by(page, IDS.rate)).toHaveText(/ here$/);
});

test('each button sends its own call, and focus stays in the panel', async ({ mount, page }) => {
  const quick = await open(page, mount, { current: quickPollControl('yesNo', 'hidden', here) });
  await by(page, IDS.reveal).click();
  await expect(by(page, IDS.reveal)).toHaveCount(0);
  await expect(panel(page)).toBeFocused();
  await by(page, IDS.size).click();
  await expect(by(page, IDS.size)).toHaveText('Show it big');
  await by(page, IDS.close).click();
  await expect(by(page, IDS.state)).toHaveText('Closed');
  // Close's place is not Back's button: a held Enter must not press it.
  await expect(panel(page)).toBeFocused();
  await by(page, IDS.newRound).click();
  await expect(by(page, IDS.state)).toHaveText('Open');
  await expect(by(page, IDS.answered)).toHaveText('0 answers');
  await expect(panel(page)).toBeFocused();
  expect(sent(quick).map((call) => call.action)).toEqual(['reveal', 'size', 'close', 'round']);
});

test('Back to the slide takes the panel and gives Ask the room the focus', async ({
  mount,
  page,
}) => {
  const quick = await open(page, mount, { current: quickPollControl('yesNo', 'closed', here) });
  await by(page, IDS.back).click();
  await expect(panel(page)).toHaveCount(0);
  await expect(askTool(page)).toBeFocused();
  expect(sent(quick).map((call) => call.action)).toEqual(['back']);
});

test('saving a poll that has a question saves at once and says when', async ({ mount, page }) => {
  const quick = await open(page, mount, { current: quickPollControl('yesNo', 'closed', here) });
  await by(page, IDS.save).click();
  await expect(by(page, IDS.room)).toHaveText(
    `Saved. It becomes a slide after slide ${PLAIN_SLIDE} when the talk ends.`,
  );
  await expect(by(page, IDS.save)).toHaveCount(0);
  await expect(panel(page)).toBeFocused();
  expect(sent(quick).map((call) => call.action)).toEqual(['save']);
});

const bare = () => quickPollControl('yesNo', 'closed', { ...here, question: '' });

test('saving with no question asks for one', async ({ mount, page }) => {
  const quick = await open(page, mount, { current: bare() });
  await by(page, IDS.save).click();
  await expect(by(page, IDS.saveQuestion)).toBeFocused();
  await page.keyboard.press('Enter');
  expect(sent(quick)).toEqual([]);

  await page.keyboard.type('Who has tried 2 of these?');
  await page.keyboard.press('Enter');
  await expect(by(page, IDS.room)).toContainText('when the talk ends');
  await expect(by(page, IDS.saveQuestion)).toHaveCount(0);
  await expect(panel(page)).toBeFocused();
  expect(sent(quick)).toEqual([
    {
      action: 'save',
      id: quick.current()!.quick!.id,
      body: { question: 'Who has tried 2 of these?' },
    },
  ]);
});

test('Cancel and Esc leave the question unasked', async ({ mount, page }) => {
  await open(page, mount, { current: bare() });
  for (const leave of [
    () => by(page, IDS.saveCancel).click(),
    () => page.keyboard.press('Escape'),
  ]) {
    await by(page, IDS.save).click();
    await expect(by(page, IDS.saveQuestion)).toBeFocused();
    await leave();
    await expect(by(page, IDS.saveQuestion)).toHaveCount(0);
    await expect(panel(page)).toBeFocused();
  }
});

test('the remote starts a new round while Save asks: the field goes, focus stays', async ({
  mount,
  page,
}) => {
  const quick = await open(page, mount, { current: bare() });
  await by(page, IDS.save).click();
  await expect(by(page, IDS.saveQuestion)).toBeFocused();
  quick.push({ ...quickPollControlState('newRound'), ...here });
  await expect(by(page, IDS.close)).toBeVisible();
  await expect(by(page, IDS.saveQuestion)).toHaveCount(0);
  await expect(panel(page)).toBeFocused();
});

test('the remote closes the result while Save asks: focus returns to Ask the room', async ({
  mount,
  page,
}) => {
  const quick = await open(page, mount, { current: bare() });
  await by(page, IDS.save).click();
  await expect(by(page, IDS.saveQuestion)).toBeFocused();
  quick.dismiss();
  await expect(panel(page)).toHaveCount(0);
  await expect(askTool(page)).toBeFocused();
});

test('a move while Save asks leaves Space to the talk', async ({ mount, page }) => {
  const quick = await open(page, mount, { current: bare() });
  await by(page, IDS.save).click();
  await expect(by(page, IDS.saveQuestion)).toBeFocused();
  quick.moveTo(PLAIN_SLIDE + 2);
  await expect(panel(page)).toHaveCount(0);
  await page.keyboard.press(' ');
  await expect.poll(() => quick.hub.updates.length).toBe(1);
});

test.describe('on a laptop screen', () => {
  test.use({ viewport: { width: 1280, height: 720 } });

  test('a refused action is told once, by the buttons and on screen', async ({ mount, page }) => {
    const quick = await open(page, mount, { current: quickPollControl('agree', 'open', here) });
    quick.refuse('close', 'wrong_phase');
    await by(page, IDS.close).click();
    await expect(by(page, IDS.error)).toHaveText(QUICK_POLL_REFUSAL_MESSAGES.wrong_phase);
    await expect(by(page, IDS.error)).toBeInViewport({ ratio: 1 });
    await expect(page.getByRole('alert')).toHaveCount(1);
  });

  test('P’s close is refused: the message scrolls into view', async ({ mount, page }) => {
    const quick = await open(page, mount, { current: quickPollControl('agree', 'open', here) });
    await expect(by(page, IDS.close)).toBeAttached();
    await expect(by(page, IDS.close)).not.toBeInViewport();
    quick.refuse('close', 'wrong_phase');
    await page.keyboard.press('p');
    // Not 1: the scroll stops on a fraction of a pixel.
    await expect(by(page, IDS.error)).toBeInViewport({ ratio: 0.9 });
  });

  const long = quickPollControl('abcd', 'open', {
    ...here,
    question:
      'Which of these would you choose first for a team starting on small merge requests today, and keep for a year after that?',
    options: ['A', 'B', 'C', 'D'].map(
      (letter) => `${letter}: ship it behind a flag to one team, then widen it slowly`,
    ),
  });
  const pictures = [
    ['open', quickPollControl('yesNo', 'open', here)],
    ['results hidden', quickPollControl('abcd', 'hidden', here)],
    ['closed', quickPollControl('agree', 'closed', here)],
    ['longest texts', long],
  ] as const;

  for (const [name, current] of pictures) {
    test(`screenshot: quick poll panel, ${name}`, async ({ mount, page }) => {
      await open(page, mount, { current });
      await expect(by(page, IDS.room)).toBeVisible();
      await fontsLoaded(page);
      await expect(panel(page)).toHaveScreenshot(`quick-panel-${name.replaceAll(' ', '-')}.png`);
    });
  }
});
