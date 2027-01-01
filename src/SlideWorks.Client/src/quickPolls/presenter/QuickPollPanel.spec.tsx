import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { AppRoutes } from '../../AppRoutes';
import {
  quickPollControl,
  quickPollControlState,
} from '../../test-support/fixtures/quickPollStates';
import { settle } from '../../test-support/gate';
import { fontsLoaded } from '../../test-support/phone';
import { TABLET_SIZES } from '../../test-support/tabletSizes';
import {
  PLAIN_SLIDE,
  quickPollHarness,
  type QuickPollHarnessOptions,
} from '../../test-support/QuickPollHarness';
import { QUICK_POLL_REFUSAL_MESSAGES } from '../messages';
import { QUICK_POLL_TEST_IDS } from '../testIds';
import { QUICK_PANEL_TEST_IDS as IDS } from './testIds';
import { quickOpenControl } from '../../test-support/fixtures/quickOpenStates';
import { openEntries, stubQuickOpen } from '../../test-support/stubQuickOpen';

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

test('after Back to the slide, Space moves the talk', async ({ mount, page }) => {
  const quick = await open(page, mount, { current: quickPollControl('yesNo', 'closed', here) });
  await by(page, IDS.back).click();
  await expect(panel(page)).toHaveCount(0);
  await expect(page.getByTestId('presenter-page')).toBeFocused();
  await page.keyboard.press(' ');
  await expect.poll(() => quick.hub.updates.length).toBe(1);
  await expect(page.getByTestId(QUICK_POLL_TEST_IDS.menu)).toHaveCount(0);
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

test('a question of spaces is not taken, and says why', async ({ mount, page }) => {
  const quick = await open(page, mount, { current: bare() });
  await by(page, IDS.save).click();
  await expect(by(page, IDS.saveQuestion)).toBeFocused();
  await page.keyboard.type('   ');
  await page.keyboard.press('Enter');
  await expect(by(page, IDS.saveBlank)).toHaveText("Type a question: spaces alone don't count.");
  expect(sent(quick)).toEqual([]);
  await page.keyboard.type('Ready?');
  await expect(by(page, IDS.saveBlank)).toHaveCount(0);
});

test('an Esc that ends an IME composition keeps the question field', async ({ mount, page }) => {
  await open(page, mount, { current: bare() });
  await by(page, IDS.save).click();
  await by(page, IDS.saveQuestion).fill('準備');
  await by(page, IDS.saveQuestion).dispatchEvent('keydown', { key: 'Escape', isComposing: true });
  await settle(page, 200);
  await expect(by(page, IDS.saveQuestion)).toHaveValue('準備');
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

test('the remote closes the result while Save asks: focus goes to the window', async ({
  mount,
  page,
}) => {
  const quick = await open(page, mount, { current: bare() });
  await by(page, IDS.save).click();
  await expect(by(page, IDS.saveQuestion)).toBeFocused();
  quick.dismiss();
  await expect(panel(page)).toHaveCount(0);
  await expect(page.getByTestId('presenter-page')).toBeFocused();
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

  test('Save as slide opens with its buttons on screen', async ({ mount, page }) => {
    await open(page, mount, { current: bare() });
    await by(page, IDS.save).click();
    await expect(by(page, IDS.saveCancel)).toBeInViewport({ ratio: 0.9 });
    await expect(by(page, IDS.saveConfirm)).toBeInViewport({ ratio: 0.9 });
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

for (const name of ['duoSideways', 'ipad11Sideways'] as const) {
  test.describe(`on a short tablet, ${name}`, () => {
    test.use({ hasTouch: true, viewport: TABLET_SIZES[name] });

    test('the buttons lie over neither the answers nor what the room sees', async ({
      mount,
      page,
    }) => {
      await open(page, mount, { current: quickPollControl('agree', 'hidden', here) });
      await expect(by(page, IDS.room)).toHaveText('Hidden from the room until you close it.');
      await fontsLoaded(page);
      const room = (await by(page, IDS.room).boundingBox())!;
      const close = (await by(page, IDS.close).boundingBox())!;
      expect(close.y).toBeGreaterThanOrEqual(room.y + room.height);
    });
  });
}

// SW-619 C11: the same panel for a word cloud and short text.
async function openWords(page: Page, mount: unknown, view: Parameters<typeof stubQuickOpen>[2]) {
  const quick = await quickPollHarness(page, { screen: 'presenter' });
  const words = await stubQuickOpen(page, quick, view);
  await (mount as Mount)(<AppRoutes />, quick.route);
  await quick.ready();
  return { quick, words };
}

const entry = (page: Page, text: string) => page.getByTestId(IDS.entry).filter({ hasText: text });

const OPEN_STATES = [
  { state: 'open', sample: 'open', size: {}, actions: [IDS.close, IDS.size] as string[] },
  {
    state: 'small',
    sample: 'open',
    size: { small: true },
    actions: [IDS.close, IDS.size] as string[],
  },
  {
    state: 'closed',
    sample: 'closed',
    size: {},
    actions: [IDS.back, IDS.newRound, IDS.save] as string[],
  },
] as const;

for (const { state, sample, size, actions } of OPEN_STATES)
  test(`each state of C5 shows only its own actions, with no Reveal: words ${state}`, async ({
    mount,
    page,
  }) => {
    const view = quickOpenControl('cloud', sample);
    await openWords(page, mount, { ...view, quick: { ...view.quick!, ...size } });
    for (const id of actions) await expect(page.getByTestId(id)).toBeVisible();
    const all = [IDS.close, IDS.reveal, IDS.size, IDS.back, IDS.newRound, IDS.save] as string[];
    for (const id of all.filter((other) => !actions.includes(other)))
      await expect(page.getByTestId(id)).toHaveCount(0);
    await expect(page.getByTestId(IDS.askedOn)).toHaveText(`asked on slide ${PLAIN_SLIDE}`);
    await expect(page.getByTestId(IDS.answered)).toHaveText('27 answers');
    await expect(page.getByTestId(IDS.rate)).toHaveCount(0);
  });

test('a hidden word stays, marked, with focus on its Restore, and comes back', async ({
  mount,
  page,
}) => {
  const { words } = await openWords(page, mount, quickOpenControl('cloud'));
  await expect(page.getByTestId(IDS.entry)).toHaveCount(3);
  const toggle = entry(page, 'Excited').getByTestId(IDS.entryToggle);
  await toggle.click();
  await expect(toggle).toHaveText('Restore');
  await expect(entry(page, 'Excited')).toContainText('Hidden');
  await expect(toggle).toBeFocused();
  await toggle.press('Enter');
  await expect(toggle).toHaveText('Hide');
  await expect(toggle).toBeFocused();
  expect(words.changes.map((change) => change.action)).toEqual(['hide', 'restore']);
  expect(words.changes[0].round).toBe(quickOpenControl('cloud').round);
});

test('answers are newest first, 200 of them scroll, and none says so', async ({ mount, page }) => {
  const view = quickOpenControl('text');
  const { words } = await openWords(page, mount, {
    ...view,
    guests: 200,
    entries: openEntries(200, 'text'),
  });
  await expect(page.getByTestId(IDS.entry)).toHaveCount(200);
  await expect(page.getByTestId(IDS.entry).first()).toContainText('answer200');
  // The buttons stay on screen under a long list.
  await expect(page.getByTestId(IDS.close)).toBeInViewport();

  words.set({ guests: 1, entries: openEntries(1, 'text') });
  await expect(page.getByTestId(IDS.entry)).toHaveCount(1);
  await expect(page.getByTestId(IDS.answered)).toHaveText('1 answer');

  words.set({ guests: 0, entries: [] });
  await expect(page.getByTestId(IDS.noEntries)).toHaveText('No answers yet');
});

test('a refused hide says why in the panel', async ({ mount, page }) => {
  const { words } = await openWords(page, mount, quickOpenControl('cloud'));
  words.refuseChange();
  await entry(page, 'Excited').getByTestId(IDS.entryToggle).click();
  await expect(page.getByTestId(IDS.error)).toHaveText('That changed on another screen.');
  await expect(entry(page, 'Excited').getByTestId(IDS.entryToggle)).toHaveText('Hide');
});

// The rows stay put while the list is in use, so a press reaches the entry aimed at.
const firstAnswers = () => ({
  ...quickOpenControl('text'),
  guests: 3,
  entries: openEntries(3, 'text'),
});
const fourAnswers = { guests: 4, entries: openEntries(4, 'text') };

test('an answer that arrives while the mouse aims does not move the row under it', async ({
  mount,
  page,
}) => {
  const { words } = await openWords(page, mount, firstAnswers());
  const rows = page.getByTestId(IDS.entry);
  await expect(rows).toHaveText([/answer3/, /answer2/, /answer1/]);
  const aimed = entry(page, 'answer2').getByTestId(IDS.entryToggle);
  await aimed.scrollIntoViewIfNeeded();
  await expect(aimed).toBeInViewport({ ratio: 1 });
  const box = (await aimed.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);

  words.set(fourAnswers);
  // Held back from the list, and counted above it.
  await expect(page.getByTestId(IDS.answered)).toHaveText('4 answers');
  await expect(rows).toHaveText([/answer3/, /answer2/, /answer1/]);
  await page.mouse.down();
  await page.mouse.up();

  await expect(entry(page, 'answer2')).toContainText('Hidden');
  expect(words.changes.map((change) => change.number)).toEqual([2]);
  // Once the mouse has left, the new answer comes in, though the press left its focus on the button.
  await page.mouse.move(0, 0);
  await expect(rows).toHaveText([/answer4/, /answer3/, /answer2/, /answer1/]);
  await expect(aimed).toBeFocused();
});

test('a word that goes while the list is held keeps its place and sends nothing', async ({
  mount,
  page,
}) => {
  const view = quickOpenControl('cloud');
  const { words } = await openWords(page, mount, { ...view, entries: openEntries(2) });
  const toggle = entry(page, 'word2').getByTestId(IDS.entryToggle);
  await toggle.hover();

  words.set({ entries: openEntries(1) });

  await expect(toggle).toHaveAttribute('aria-disabled', 'true');
  await toggle.click({ force: true });
  await settle(page);
  expect(words.changes).toEqual([]);
});

test('after a press by keyboard focus stays, and leaving brings the new rows in', async ({
  mount,
  page,
}) => {
  const { words } = await openWords(page, mount, firstAnswers());
  const rows = page.getByTestId(IDS.entry);
  const toggle = entry(page, 'answer2').getByTestId(IDS.entryToggle);
  await toggle.press('Enter');
  await expect(toggle).toHaveText('Restore');
  await expect(toggle).toBeFocused();

  words.set(fourAnswers);
  await expect(page.getByTestId(IDS.answered)).toHaveText('4 answers');
  await expect(rows).toHaveCount(3);
  await page.getByTestId(IDS.close).focus();

  await expect(rows).toHaveCount(4);
});

test('H hides the focused entry, and only that', async ({ mount, page }) => {
  const { words } = await openWords(page, mount, quickOpenControl('cloud'));
  const toggle = entry(page, 'Excited').getByTestId(IDS.entryToggle);
  await toggle.focus();

  await page.keyboard.press('h');
  await expect(toggle).toHaveText('Restore');
  // A hidden one stays hidden.
  await page.keyboard.press('h');
  await settle(page);

  expect(words.changes.map((change) => change.action)).toEqual(['hide']);
});

test('words that differ only in a final sigma keep their own rows', async ({ mount, page }) => {
  const view = quickOpenControl('cloud');
  const entries = ['ΦΩΣ', 'φως'].map((text, at) => ({
    number: at + 1,
    text,
    count: 2 - at,
    hidden: false,
  }));
  const { words } = await openWords(page, mount, { ...view, entries });
  // Exact: a role's name otherwise matches whatever the case.
  await page.getByRole('button', { name: 'Hide ΦΩΣ', exact: true }).hover();
  await expect(page.getByTestId(IDS.entry)).toHaveText([/ΦΩΣ/, /φως/]);

  await page.mouse.down();
  await page.mouse.up();

  await expect(page.getByRole('button', { name: 'Restore ΦΩΣ', exact: true })).toBeVisible();
  expect(words.changes.map((change) => change.number)).toEqual([1]);
});

test('a hide of an entry that has gone says so', async ({ mount, page }) => {
  await openWords(page, mount, quickOpenControl('cloud'));
  await page.route(/\/response\/entries\/\d+\/hide$/, (route) =>
    route.fulfill({ status: 404, json: { error: 'no_entry' } }),
  );

  await entry(page, 'Excited').getByTestId(IDS.entryToggle).click();

  await expect(page.getByTestId(IDS.error)).toHaveText('That entry is no longer there.');
});
