import { expect, test } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { AppRoutes } from '../../AppRoutes';
import type { PresenterView as DeckView } from '../../api/types';
import type { PresentationState } from '../../presentation/types';
import { QA_STRIP_TEST_IDS } from '../../qa/testIds';
import { QUICK_STRIP_TEST_IDS as QUICK } from '../../quickPolls/remote/testIds';
import { QUICK_POLL_TEST_IDS } from '../../quickPolls/testIds';
import {
  presentationControl,
  presentationState,
  presenterView,
} from '../../test-support/fixtures/presenting';
import { quickPollControl } from '../../test-support/fixtures/quickPollStates';
import { me } from '../../test-support/fixtures/screens';
import {
  landedWheel,
  readyWheel,
  spinningWith,
  WHEEL_KEY,
} from '../../test-support/fixtures/wheel';
import {
  expectNoSidewaysScroll,
  expectTouchSize,
  expectUncovered,
  fontsLoaded,
  PHONE,
  SIDEWAYS,
  SMALL_PHONE,
} from '../../test-support/phone';
import { notesInView } from '../../test-support/remoteInView';
import { deckId as liveDeckId, POLL_SLIDE, stubRemote } from '../../test-support/remoteLive';
import { stubApi } from '../../test-support/stubApi';
import { stubDeckHub } from '../../test-support/stubDeckHub';
import { stubPollControlApi } from '../../test-support/stubPollControlApi';
import type { Wheel } from '../types';
import { WHEEL_PANEL_TEST_IDS as PANEL } from '../presenter/testIds';
import { WHEEL_STRIP_TEST_IDS as IDS } from './testIds';

const FAILED = "Couldn't change the wheel. Check your connection and try again.";
const LONG = 'Kittipongsrisuwanwongsrisuwanwongsriswan';
const ENTRIES = ['Ploy', 'Noor', 'Mateo', 'Yuki'];

test.use(PHONE);

// One slide is a wheel: slide 8, unless another is asked for.
function wheelDeck(slide = 8, entries: readonly string[] = ENTRIES): DeckView {
  const view = presenterView();
  view.slides[slide - 1] = {
    ...view.slides[slide - 1],
    layout: 'wheel',
    slots: { headline: 'Who shares their check first?', entries },
    steps: 1,
    wheel: { key: WHEEL_KEY },
    notes: 'Three people, two minutes each.\n'.repeat(12),
  } as DeckView['slides'][number];
  return view;
}

const stays = (): Wheel => ({ ...landedWheel(), stays: true });
const pickedAs = (index: number, name: string): Wheel => ({
  ...landedWheel(),
  last: { index, name },
});

type Mount = Parameters<Parameters<typeof test>[2]>[0]['mount'];
type Options = {
  wheel?: Wheel;
  state?: Partial<PresentationState>;
  holdJoin?: boolean;
  entries?: readonly string[];
  holdWheels?: boolean;
};

async function openRemote(
  mount: Mount,
  page: Page,
  { wheel = readyWheel(), state = {}, holdJoin, entries, holdWheels }: Options = {},
) {
  const view = wheelDeck(8, entries);
  await page.route(`**${view.look.logo!.url}`, (r) =>
    r.fulfill({ path: 'src/test-support/fixtures/sample-image.png', contentType: 'image/png' }),
  );
  const start = presentationState({
    slide: 8,
    step: 0,
    timer: { state: 'paused', elapsedMs: 760000 },
    wheel,
    ...state,
  });
  const hub = await stubDeckHub(page, { presentation: { state: start, holdJoin, holdWheels } });
  await stubApi(page, {
    '/api/me': { json: me },
    [`/api/decks/${view.id}/presenter`]: { json: view },
  });
  await stubPollControlApi(page, view.id, { polls: [] });
  await mount(<AppRoutes />, { hooksConfig: { route: `/remote/${view.id}` } });
  if (holdJoin) {
    await expect.poll(() => hub.presentationJoins.length).toBe(1);
    hub.releasePresentationJoins();
  }
  await expect(page.getByTestId('speaker-status')).toHaveAttribute('data-status', 'live');
  await fontsLoaded(page);
  const push = (to: Partial<PresentationState>) =>
    hub.pushState({ ...start, seq: undefined, ...to });
  return { hub, push };
}

// The remote with a quick poll, the wheel, questions and the join code, all at once.
async function openBesideAll(mount: Mount, page: Page) {
  const hub = await stubRemote(page, true);
  const view = wheelDeck(POLL_SLIDE);
  await page.route(`**/api/decks/${liveDeckId}/presenter`, (r) => r.fulfill({ json: view }));
  await stubPollControlApi(page, liveDeckId, {
    polls: [quickPollControl('yesNo', 'open', { slide: POLL_SLIDE })],
  });
  await mount(<AppRoutes />, { hooksConfig: { route: `/remote/${liveDeckId}` } });
  await expect(page.getByTestId('speaker-join-bar')).toBeVisible();
  hub.pushState({
    ...presentationState({ slide: POLL_SLIDE, timer: { state: 'paused', elapsedMs: 760000 } }),
    seq: undefined,
    wheel: landedWheel(),
  });
  await expect(fold(page)).toHaveText('Wheel · Noor');
  await expect(page.getByTestId(QUICK.fold)).toHaveAttribute('aria-expanded', 'false');
  await expect(page.getByTestId(QA_STRIP_TEST_IDS.fold)).toContainText('3 open · 1 to review');
  await fontsLoaded(page);
  return hub;
}

const strip = (page: Page) => page.getByTestId(IDS.strip);
const fold = (page: Page) => page.getByTestId(IDS.fold);
const unfold = async (page: Page) => {
  await fold(page).click();
  await expect(fold(page)).toHaveAttribute('aria-expanded', 'true');
};
const labels = (page: Page) => strip(page).locator('button[data-button]');
// Stops the page's clock, so the guard's and the spin's time pass only when the test says so. The clock is installed at
// 0, and this is past anything the mount takes, short of the 30 s without a word after which SignalR drops the stub.
const holdClock = (page: Page) => page.clock.pauseAt(20_000);
// A press that was taken would be in flight and marked busy, so once nothing is, what was sent has arrived.
const answered = (page: Page) => expect(strip(page).locator('[aria-busy]')).toHaveCount(0);

test('WheelStrip_WhenNothingHasSpun_ShouldFoldToOneLineAndOpenToSpin', async ({ mount, page }) => {
  await openRemote(mount, page);
  await expect(fold(page)).toHaveText('Wheel · 4 on it');
  await expect(fold(page)).toHaveAttribute('aria-expanded', 'false');
  await expect(labels(page)).toHaveCount(0);
  await expectTouchSize(fold(page));

  await unfold(page);

  await expect(labels(page)).toHaveText(['Spin']);
  await expectTouchSize(page.getByTestId(IDS.spin));
});

test('WheelStrip_WhenTheWheelTurns_ShouldSaySpinningThenThePick', async ({ mount, page }) => {
  await page.clock.install({ time: 0 });
  const { push } = await openRemote(mount, page);
  await unfold(page);
  await holdClock(page);

  push({ wheel: spinningWith(3_000) });

  await expect(fold(page)).toHaveText('Wheel · Spinning');
  await expect(fold(page)).toHaveAccessibleName('Wheel · Spinning');
  await expect(page.getByTestId(IDS.spin)).toHaveAttribute('aria-disabled', 'true');
  await expect(labels(page)).toHaveText(['Spin']);

  await page.clock.runFor(3_000);

  await expect(fold(page)).toHaveText('Wheel · Noor');
  await expect(labels(page)).toHaveText(['Spin again', 'Keep Noor in', 'Put all back']);
  for (const button of await labels(page).all()) await expectTouchSize(button);
});

test('WheelStrip_WhenItTurnsFoldedOrOpen_ShouldNotTellThePick', async ({ mount, page }) => {
  await page.clock.install({ time: 0 });
  const { push } = await openRemote(mount, page);
  await holdClock(page);
  const drawn: string[] = [];

  for (const open of [false, true]) {
    if (open) {
      await page.clock.runFor(500);
      await unfold(page);
    }
    for (const [turn, [index, name]] of [
      [1, 'Noor'],
      [3, 'Yuki'],
    ].entries()) {
      const id = (open ? 10 : 20) + turn;
      push({ wheel: spinningWith(3_000, pickedAs(index as number, name as string), id) });
      await expect(fold(page)).toHaveText('Wheel · Spinning');
      drawn.push(await strip(page).evaluate((node) => node.outerHTML));
      // The state that was compared is the one that lands on this name.
      await page.clock.runFor(3_000);
      await expect(fold(page)).toHaveText(`Wheel · ${name}`);
    }
  }

  expect(drawn[1]).toBe(drawn[0]);
  expect(drawn[3]).toBe(drawn[2]);
});

const COMMANDS = [
  {
    press: 'Spin again',
    wheel: landedWheel,
    id: IDS.spin,
    sent: { command: 'spin', key: WHEEL_KEY },
  },
  {
    press: 'Keep Noor in',
    wheel: landedWheel,
    id: IDS.keepIn,
    sent: { command: 'keepIn', key: WHEEL_KEY, index: 1 },
  },
  {
    press: 'Take Noor off',
    wheel: stays,
    id: IDS.takeOff,
    sent: { command: 'takeOff', key: WHEEL_KEY },
  },
  {
    press: 'Put all back',
    wheel: landedWheel,
    id: IDS.reset,
    sent: { command: 'reset', key: WHEEL_KEY },
  },
];

for (const { press, wheel, id, sent } of COMMANDS) {
  test(`WheelStrip_When${press.replaceAll(' ', '')}IsTapped_ShouldSendItsCommand`, async ({
    mount,
    page,
  }) => {
    const { hub } = await openRemote(mount, page, { wheel: wheel() });
    await unfold(page);
    await expect(page.getByTestId(id)).toHaveText(press);

    await page.getByTestId(id).click();

    await expect.poll(() => hub.wheels).toEqual([sent]);
  });
}

test('WheelStrip_WhenSpinIsTappedTwice_ShouldSendOneCall', async ({ mount, page }) => {
  await page.clock.install({ time: 0 });
  const { hub } = await openRemote(mount, page);
  await unfold(page);
  await holdClock(page);
  await page.clock.runFor(500);

  // Both in one task, so neither waits for an answer.
  await page.getByTestId(IDS.spin).evaluate((spin: HTMLElement) => {
    spin.click();
    spin.click();
  });

  await answered(page);
  expect(hub.wheels).toEqual([{ command: 'spin', key: WHEEL_KEY }]);
});

test('WheelStrip_WhenSpinIsTappedAgainAsKeepAppears_ShouldNotKeep', async ({ mount, page }) => {
  await page.clock.install({ time: 0 });
  const { hub } = await openRemote(mount, page);
  await unfold(page);
  await holdClock(page);
  await page.clock.runFor(500);
  hub.setWheelReply(landedWheel());
  const box = (await page.getByTestId(IDS.spin).boundingBox())!;
  // The right half of Spin, where Keep comes up.
  const tap = () => page.touchscreen.tap(box.x + box.width * 0.75, box.y + box.height / 2);

  await tap();
  await expect(page.getByTestId(IDS.keepIn)).toBeVisible();
  await tap();
  await answered(page);

  expect(hub.wheels).toEqual([{ command: 'spin', key: WHEEL_KEY }]);

  await page.clock.runFor(500);
  await tap();
  await expect.poll(() => hub.wheels.map((w) => w.command)).toEqual(['spin', 'keepIn']);
});

test('WheelStrip_WhenEnterIsHeldOnSpin_ShouldSpinOnce', async ({ mount, page }) => {
  await page.clock.install({ time: 0 });
  const { hub } = await openRemote(mount, page);
  await unfold(page);
  await holdClock(page);
  await page.clock.runFor(500);
  hub.setWheelReply(landedWheel());
  await page.getByTestId(IDS.spin).focus();

  await page.keyboard.down('Enter');
  await expect(page.getByTestId(IDS.spin)).toHaveText('Spin again');
  await expect(page.getByTestId(IDS.spin)).toBeFocused();
  await page.clock.runFor(500);
  // The key's repeat: Playwright marks a second down of a held key as one.
  await page.keyboard.down('Enter');
  await page.keyboard.up('Enter');
  await answered(page);

  expect(hub.wheels).toEqual([{ command: 'spin', key: WHEEL_KEY }]);
});

test('WheelStrip_WhenAPressedButtonGoes_ShouldKeepFocusInTheStrip', async ({ mount, page }) => {
  const { hub } = await openRemote(mount, page, { wheel: landedWheel() });
  await unfold(page);
  hub.setWheelReply(readyWheel());
  await page.getByTestId(IDS.reset).focus();

  await page.keyboard.press('Enter');

  await expect(labels(page)).toHaveText(['Spin']);
  await expect(page.getByTestId(IDS.spin)).toBeFocused();
});

test('WheelStrip_WhenNextIsPressed_ShouldSendTheWheelsStep', async ({ mount, page }) => {
  const { hub } = await openRemote(mount, page);

  await page.getByTestId('speaker-next').click();

  // The server spins as the talk takes the wheel's step; the remote sends no wheel command of its own.
  await expect
    .poll(() => hub.updates.map(({ slide, step }) => ({ slide, step })))
    .toEqual([{ slide: 8, step: 1 }]);
  expect(hub.wheels).toEqual([]);
});

test('WheelStrip_WhenAnotherPhoneTakesControlWhileOpen_ShouldKeepTheLineAndDropTheButtons', async ({
  mount,
  page,
}) => {
  const { hub } = await openRemote(mount, page, { wheel: landedWheel() });
  await unfold(page);
  await expect(labels(page)).toHaveCount(3);
  await page.getByTestId(IDS.spin).focus();

  hub.pushPresentationControl(presentationControl());

  await expect(labels(page)).toHaveCount(0);
  await expect(fold(page)).toHaveText('Wheel · Noor');
  await expect(fold(page)).toBeDisabled();
  await expect(fold(page)).toHaveAttribute('aria-expanded', 'false');
  await expect(page.getByTestId('captions-control-take-control')).toBeFocused();
});

test('WheelStrip_WhenAnotherPhoneHasControl_ShouldShowTheLineOnly', async ({ mount, page }) => {
  const { hub } = await openRemote(mount, page);

  hub.pushPresentationControl(presentationControl());

  await expect(fold(page)).toBeDisabled();
  await expect(fold(page)).toHaveText('Wheel · 4 on it');
  await expect(labels(page)).toHaveCount(0);
});

test('WheelStrip_WhenTheConnectionIsDown_ShouldTurnTheButtonsOff', async ({ mount, page }) => {
  // The rejoin is held, so the connection stays down.
  const { hub } = await openRemote(mount, page, { wheel: landedWheel(), holdJoin: true });
  await unfold(page);

  hub.drop();

  await expect(page.getByTestId('speaker-reconnecting')).toBeVisible();
  await expect(labels(page)).toHaveCount(3);
  for (const button of await labels(page).all()) {
    await expect(button).toHaveAttribute('aria-disabled', 'true');
  }
});

test('WheelStrip_WhenAPressFails_ShouldSaySoAndClearItAtTheNextPress', async ({ mount, page }) => {
  const { hub } = await openRemote(mount, page);
  await unfold(page);
  hub.fail('SetWheel', 'Not presenting');

  await page.getByTestId(IDS.spin).click();

  await expect(page.getByTestId('speaker-error')).toHaveText(FAILED);
  await page.getByTestId(IDS.spin).click();
  await expect(page.getByTestId('speaker-error')).toHaveCount(0);
});

test('WheelStrip_WhenSpinIsTappedWhileTheWheelTurns_ShouldSendNothing', async ({ mount, page }) => {
  await page.clock.install({ time: 0 });
  const { hub, push } = await openRemote(mount, page);
  await unfold(page);
  await holdClock(page);
  push({ wheel: spinningWith(3_000) });
  await expect(fold(page)).toHaveText('Wheel · Spinning');
  // Past the guard, so only the button being off holds this tap back.
  await page.clock.runFor(500);
  const box = (await page.getByTestId(IDS.spin).boundingBox())!;

  await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
  await answered(page);

  expect(hub.wheels).toEqual([]);
});

test('WheelStrip_WhenSpinIsTappedAsItsSpinLands_ShouldWaitHalfASecond', async ({ mount, page }) => {
  await page.clock.install({ time: 0 });
  const { hub, push } = await openRemote(mount, page);
  await unfold(page);
  await holdClock(page);
  push({ wheel: spinningWith(3_000) });
  await expect(fold(page)).toHaveText('Wheel · Spinning');
  await page.clock.runFor(3_000);
  await expect(page.getByTestId(IDS.spin)).toHaveText('Spin again');
  const tap = async () => {
    const box = (await page.getByTestId(IDS.spin).boundingBox())!;
    await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
    await answered(page);
  };

  await tap();
  expect(hub.wheels).toEqual([]);

  await page.clock.runFor(500);
  await tap();
  await expect.poll(() => hub.wheels).toEqual([{ command: 'spin', key: WHEEL_KEY }]);
});

const who = (page: Page) => page.getByTestId(IDS.who);
const list = (page: Page) => page.getByTestId(IDS.ticks);
const ticks = (page: Page) => list(page).getByTestId(PANEL.tick);
const openList = async (page: Page) => {
  await unfold(page);
  await who(page).click();
  await expect(who(page)).toHaveAttribute('aria-expanded', 'true');
};
const TWICE = ['Ploy', 'Noor', 'Noor', 'Yuki'];
const without = (off: number[]): Wheel => ({ ...readyWheel(), off, on: 4 - off.length });

test('WheelStrip_WhenTheStripOpens_ShouldKeepTheListClosed', async ({ mount, page }) => {
  await openRemote(mount, page);
  await unfold(page);
  await expect(who(page)).toHaveText('Who is on the wheel');
  await expect(who(page)).toHaveAttribute('aria-expanded', 'false');
  await expect(list(page)).toHaveCount(0);
  await expectTouchSize(who(page));

  await who(page).click();
  await expect(ticks(page)).toHaveText(['✓ Ploy', '✓ Noor', '✓ Mateo', '✓ Yuki']);
  for (const tick of await ticks(page).all()) await expectTouchSize(tick);

  await who(page).click();
  await expect(list(page)).toHaveCount(0);
});

test('WheelStrip_WhenANameIsThereTwice_ShouldTickTheOneTapped', async ({ mount, page }) => {
  await page.clock.install({ time: 0 });
  const { hub } = await openRemote(mount, page, { entries: TWICE });
  await openList(page);
  await holdClock(page);
  hub.setWheelReply(without([2]));

  await ticks(page).nth(2).click();
  await expect(ticks(page)).toHaveText(['✓ Ploy', '✓ Noor', 'Noor', '✓ Yuki']);
  await page.clock.runFor(500);
  hub.setWheelReply(readyWheel());
  await ticks(page).nth(2).click();

  await expect
    .poll(() => hub.wheels)
    .toEqual([
      { command: 'takeOff', key: WHEEL_KEY, index: 2 },
      { command: 'putBack', key: WHEEL_KEY, index: 2 },
    ]);
});

test('WheelStrip_WhenANameMovesUnderAFinger_ShouldIgnoreTheTap', async ({ mount, page }) => {
  await page.clock.install({ time: 0 });
  const { hub, push } = await openRemote(mount, page, { wheel: without([3]) });
  await openList(page);
  await holdClock(page);
  const before = (await ticks(page).nth(1).boundingBox())!;

  // Picked in the presenter window: the first name grows by its " · picked" and pushes the next one along.
  push({ wheel: { ...without([0, 3]), picked: [0] } });
  await expect(ticks(page)).toHaveText(['Ploy · picked', '✓ Noor', '✓ Mateo', 'Yuki']);
  expect((await ticks(page).nth(1).boundingBox())!.x).toBeGreaterThan(before.x);
  await ticks(page).nth(1).click();
  await answered(page);
  expect(hub.wheels).toEqual([]);

  await page.clock.runFor(500);
  await ticks(page).nth(1).click();
  await expect.poll(() => hub.wheels).toEqual([{ command: 'takeOff', key: WHEEL_KEY, index: 1 }]);
});

const SIX = ['Ploy', 'Noor', 'Mateo', 'Yuki', 'Ann', 'Joe'];
// The wheel of six with the first `count` names taken off.
const sixWithout = (count: number): Wheel => ({
  ...readyWheel(),
  total: 6,
  on: 6 - count,
  off: [0, 1, 2].slice(0, count),
});

for (const delay of [60, 200, 400]) {
  test(`WheelStrip_WhenThreeNamesThenSpinAreTappedAndAnswersTake${delay}Ms_ShouldSendAllFour`, async ({
    mount,
    page,
  }) => {
    await page.clock.install({ time: 0 });
    const { hub } = await openRemote(mount, page, {
      entries: SIX,
      wheel: sixWithout(0),
      holdWheels: true,
    });
    await openList(page);
    await holdClock(page);
    let now = 0;
    const until = async (at: number) => {
      await page.clock.runFor(at - now);
      now = at;
    };
    let answers = 0;
    let free = 0;
    // The calls go one after the other, so each is answered `delay` after its tap or after the answer before it.
    const dueAt = (tap: number) => Math.max(tap * 300, free) + delay;
    const answerUpTo = async (at: number, taps: number) => {
      while (answers < taps && dueAt(answers) <= at) {
        free = dueAt(answers);
        await until(free);
        await expect.poll(() => hub.wheels.length).toBe(answers + 1);
        hub.setWheelReply(sixWithout(Math.min(answers + 1, 3)));
        hub.releaseWheel();
        answers++;
        await expect(fold(page)).toHaveText(`Wheel · ${6 - Math.min(answers, 3)} on it`);
      }
    };
    const controls = [0, 1, 2].map((i) => ticks(page).nth(i)).concat(page.getByTestId(IDS.spin));

    for (const [tap, control] of controls.entries()) {
      await answerUpTo(tap * 300, tap);
      await until(tap * 300);
      await control.click();
    }
    await answerUpTo(Infinity, 4);

    expect(hub.wheels).toEqual([
      ...[0, 1, 2].map((index) => ({ command: 'takeOff', key: WHEEL_KEY, index })),
      { command: 'spin', key: WHEEL_KEY },
    ]);
  });
}

test('WheelStrip_WhenANameIsTappedTwice_ShouldSendOneCall', async ({ mount, page }) => {
  await page.clock.install({ time: 0 });
  const { hub } = await openRemote(mount, page);
  await openList(page);
  await holdClock(page);
  hub.setWheelReply(without([0]));

  await ticks(page).first().click();
  await expect(ticks(page).first()).toHaveText('Ploy');
  await page.clock.runFor(300);
  await ticks(page).first().click();
  await answered(page);

  expect(hub.wheels).toEqual([{ command: 'takeOff', key: WHEEL_KEY, index: 0 }]);
});

test('WheelStrip_WhenTheWheelTurns_ShouldTurnEveryTickOffAndNotTellThePick', async ({
  mount,
  page,
}) => {
  await page.clock.install({ time: 0 });
  const { hub, push } = await openRemote(mount, page);
  await openList(page);
  await holdClock(page);
  const drawn: string[] = [];

  for (const [turn, [index, name]] of [
    [1, 'Noor'],
    [3, 'Yuki'],
  ].entries()) {
    push({ wheel: spinningWith(3_000, pickedAs(index as number, name as string), 10 + turn) });
    await expect(fold(page)).toHaveText('Wheel · Spinning');
    await expect(ticks(page)).toHaveCount(4);
    for (const tick of await ticks(page).all())
      await expect(tick).toHaveAttribute('aria-disabled', 'true');
    // Past the guard, so only the tick being off holds this tap back.
    await page.clock.runFor(500);
    const box = (await ticks(page).first().boundingBox())!;
    await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
    await answered(page);
    // Attribute by attribute: React adds them in another order to a tick that has just become a button again.
    drawn.push(
      await list(page).evaluate((root) =>
        [root, ...root.querySelectorAll('*')]
          .map((e) => {
            const attributes = [...e.attributes].map((at) => `${at.name}=${at.value}`).sort();
            const words = e.children.length === 0 ? e.textContent : '';
            return `${e.tagName} ${attributes.join(' ')} ${words}`;
          })
          .join('\n'),
      ),
    );
    // The list that was compared is the one of the spin that lands on this name.
    await page.clock.runFor(2_500);
    await expect(ticks(page).nth(index as number)).toHaveText(`${name} · just picked`);
  }

  expect(drawn[0]).toContain('✓ Yuki');
  expect(drawn[1]).toBe(drawn[0]);
  expect(hub.wheels).toEqual([]);
});

test('WheelStrip_WhenAnEntryWasJustPicked_ShouldGiveItNoButton', async ({ mount, page }) => {
  await openRemote(mount, page, { wheel: landedWheel() });
  await openList(page);

  await expect(ticks(page).nth(1)).toHaveText('Noor · just picked');
  await expect(list(page).locator('button')).toHaveCount(3);
});

test('WheelStrip_WhenTheConnectionIsDown_ShouldTurnTheTicksOff', async ({ mount, page }) => {
  const { hub } = await openRemote(mount, page, { holdJoin: true });
  await openList(page);

  hub.drop();

  await expect(page.getByTestId('speaker-reconnecting')).toBeVisible();
  await expect(ticks(page)).toHaveCount(4);
  for (const tick of await ticks(page).all())
    await expect(tick).toHaveAttribute('aria-disabled', 'true');
});

test('WheelStrip_WhenControlGoesWithTheListOpen_ShouldDropTheList', async ({ mount, page }) => {
  const { hub } = await openRemote(mount, page);
  await openList(page);
  await expect(ticks(page)).toHaveCount(4);

  hub.pushPresentationControl(presentationControl());

  await expect(fold(page)).toBeDisabled();
  await expect(who(page)).toHaveCount(0);
  await expect(list(page)).toHaveCount(0);
});

// A finger's swipe up the screen from (x, y). A mouse wheel would not show that the list keeps the swipe to itself.
async function swipeUp(page: Page, x: number, y: number, by: number) {
  const touch = await page.context().newCDPSession(page);
  const send = (type: string, touchPoints: { x: number; y: number }[]) =>
    touch.send('Input.dispatchTouchEvent', { type: type as 'touchStart', touchPoints });
  await send('touchStart', [{ x, y }]);
  for (let step = 1; step <= 20; step++) {
    await send('touchMove', [{ x, y: y - (by * step) / 20 }]);
    await page.waitForTimeout(8);
  }
  await send('touchEnd', []);
  await touch.detach();
}

for (const [height, scale] of [
  [844, 100],
  [664, 200],
]) {
  test(`WheelStrip_WhenASwipeStartsOnANameAt${height}HighAnd${scale}PercentText_ShouldScrollThePage`, async ({
    mount,
    page,
  }) => {
    await page.setViewportSize({ width: 390, height });
    // Landed, with its three buttons, the strip and its list are taller than the room even on the tall screen.
    await openRemote(mount, page, { wheel: landedWheel() });
    await page.addStyleTag({ content: `html { font-size: ${scale}% }` });
    await fontsLoaded(page);
    await openList(page);
    await expect(ticks(page)).toHaveCount(4);
    await expect(who(page)).toBeInViewport({ ratio: 1 });
    const middle = page.getByTestId('speaker-middle');
    const scrolled = () => middle.evaluate((e) => Math.round(e.scrollTop));
    expect(await middle.evaluate((e) => e.scrollHeight - e.clientHeight)).toBeGreaterThan(0);
    const start = await scrolled();
    const name = (await ticks(page).first().boundingBox())!;

    const x = name.x + name.width / 2;
    const y = name.y + name.height / 2;
    // At large text opening the list moves Spin out of sight: one swipe down the screen, from a name, brings it back.
    // At plain text the swipe goes whichever way the page still has room.
    if (scale === 200) await expect(page.getByTestId(IDS.spin)).not.toBeInViewport({ ratio: 1 });
    const down = scale === 200 ? height - y - 2 : start ? 250 : -250;

    await swipeUp(page, x, y, -down);

    await expect.poll(scrolled).not.toBe(start);
    if (scale === 200) await expect(page.getByTestId(IDS.spin)).toBeInViewport({ ratio: 1 });
  });
}

test('WheelStrip_WhenControlGoesWhileOpen_ShouldTakeItsFoldedWidth', async ({ mount, page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  const hub = await openBesideAll(mount, page);
  const rows = () =>
    page
      .locator('fieldset > section')
      .evaluateAll((strips) => new Set(strips.map((s) => (s as HTMLElement).offsetTop)).size);
  const folded = await rows();
  expect(folded).toBe(2);
  // The strip has just arrived, so its line is held for a moment.
  await page.waitForTimeout(600);
  await unfold(page);
  expect(await rows()).toBe(3);

  hub.pushPresentationControl(presentationControl());

  await expect(labels(page)).toHaveCount(0);
  await expect.poll(rows).toBe(folded);
});

test('WheelStrip_WhenTheSlideIsNotAWheel_ShouldDrawNothing', async ({ mount, page }) => {
  const { push } = await openRemote(mount, page);
  await expect(strip(page)).toHaveCount(1);

  push({ slide: 7, wheel: undefined });

  await expect(strip(page)).toHaveCount(0);
});

test('WheelStrip_WhenTheRemoteDrawsTheNowSlide_ShouldGiveItTheWheel', async ({ mount, page }) => {
  await openRemote(mount, page, { wheel: landedWheel() });

  await expect(page.getByTestId('speaker-now').getByTestId('wheel-headline')).toBeVisible();
});

test.describe('320x568', () => {
  test.use(SMALL_PHONE);

  test('WheelStrip_WhenThePickIsFortyCharacters_ShouldWrapInTheFoldedLine', async ({
    mount,
    page,
  }) => {
    await openRemote(mount, page, { wheel: pickedAs(1, LONG) });

    await expect(fold(page)).toHaveText(`Wheel · ${LONG}`);
    await expectNoSidewaysScroll(page);
    await expectTouchSize(fold(page));
    await expect(page.getByTestId('speaker-next')).toBeInViewport({ ratio: 1 });
    expect((await notesInView(page)).lines).toBeGreaterThanOrEqual(2);

    await unfold(page);
    await expect(labels(page)).toHaveText(['Spin again', 'Keep it in', 'Put all back']);
    await expectNoSidewaysScroll(page);
    for (const button of await labels(page).all()) await expectTouchSize(button);
  });

  for (const [width, name] of [
    [320, 'Noor'],
    [320, 'Alexandra'],
    [390, 'Alexandra'],
  ] as const) {
    test(`WheelStrip_WhenTwiceTheSizeAt${width}With${name}_ShouldCutNoWordInTwo`, async ({
      mount,
      page,
    }) => {
      await page.setViewportSize({ width, height: 640 });
      await openRemote(mount, page, { wheel: pickedAs(1, name) });
      await page.addStyleTag({ content: 'html { font-size: 200% }' });
      await fontsLoaded(page);
      await unfold(page);

      // The status bar's timer is wider than this screen at this size, so the strip is measured by itself.
      const over = await strip(page).evaluate((root) =>
        [root, ...root.querySelectorAll('*')]
          .filter((e) => {
            const box = e.getBoundingClientRect();
            return box.right > window.innerWidth || e.scrollWidth > e.clientWidth + 1;
          })
          .map((e) => e.outerHTML.slice(0, 120)),
      );
      expect(over).toEqual([]);
      // Every word of every button sits on one line.
      const cut = await strip(page).evaluate((root) => {
        const found: string[] = [];
        let words = 0;
        for (const node of root.querySelectorAll('button')) {
          // The fold button's words are in a span, a button's are its own.
          const text = (node.querySelector('span') ?? node).firstChild!;
          for (const match of text.textContent!.matchAll(/\S+/g)) {
            const range = document.createRange();
            range.setStart(text, match.index);
            range.setEnd(text, match.index + match[0].length);
            words++;
            if (range.getClientRects().length > 1) found.push(match[0]);
          }
        }
        return { found, words };
      });
      expect(cut.words).toBeGreaterThanOrEqual(10);
      expect(cut.found).toEqual([]);
    });
  }

  test('WheelStrip_WhenFiftyEntriesAreListed_ShouldScrollThemAndLeaveNext', async ({
    mount,
    page,
  }) => {
    const entries = Array.from({ length: 50 }, (_, index) => `Person ${index + 1}`);
    await openRemote(mount, page, {
      entries,
      wheel: { ...readyWheel(), total: 50, on: 50 },
    });
    await openList(page);

    await expect(ticks(page)).toHaveCount(50);
    // Opening it brings it into view by itself.
    await expect(ticks(page).first()).toBeInViewport({ ratio: 1 });
    const size = await list(page).evaluate((box) => ({
      shown: box.clientHeight,
      all: box.scrollHeight,
    }));
    expect(size.shown).toBeLessThanOrEqual(0.4 * 568 + 1);
    expect(size.all).toBeGreaterThan(size.shown);
    await expect(page.getByTestId('speaker-next')).toBeInViewport({ ratio: 1 });
    await expectUncovered(page.getByTestId('speaker-next'));
    await expectNoSidewaysScroll(page);
    await ticks(page).last().scrollIntoViewIfNeeded();
    await expect(ticks(page).last()).toBeInViewport({ ratio: 1 });
  });

  // A quick poll's strip, the wheel's and the questions': the most a wheel's slide has.
  for (const [width, height] of [
    [320, 568],
    [360, 640],
    [390, 664],
  ]) {
    test(`WheelStrip_WhenBesideAPollAndTheQuestionsAt${width}x${height}_ShouldLeaveTwoLinesOfNotes`, async ({
      mount,
      page,
    }) => {
      await page.setViewportSize({ width, height });
      await openBesideAll(mount, page);

      await expect(page.locator('fieldset > section')).toHaveCount(3);
      expect((await notesInView(page)).lines).toBeGreaterThanOrEqual(2);
      await expectTouchSize(fold(page));
      await expectUncovered(page.getByTestId('speaker-next'));
      await expectNoSidewaysScroll(page);
    });
  }
});

test('WheelStrip_WhenBesideAPollAndTheQuestions_ShouldStandBetweenThem', async ({
  mount,
  page,
}) => {
  await openBesideAll(mount, page);

  await expect
    .poll(() =>
      page
        .locator('fieldset > section')
        .evaluateAll((strips) => strips.map((s) => s.getAttribute('data-testid'))),
    )
    .toEqual([QUICK_POLL_TEST_IDS.strip, IDS.strip, QA_STRIP_TEST_IDS.strip]);
});

test.describe('held sideways', () => {
  test.use(SIDEWAYS);

  test('WheelStrip_WhenHeldSideways_ShouldShowItsButtonsBesideTheSlide', async ({
    mount,
    page,
  }) => {
    await openRemote(mount, page, { wheel: landedWheel() });
    await unfold(page);

    await expect(labels(page)).toHaveCount(3);
    const slide = (await page.getByTestId('speaker-now').boundingBox())!;
    const box = (await strip(page).boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(slide.x + slide.width);
    await expectNoSidewaysScroll(page);
    for (const button of await labels(page).all()) await expectTouchSize(button);
  });
});

for (const [name, viewport, scale] of [
  ['390', { width: 390, height: 844 }, 100],
  ['320', { width: 320, height: 568 }, 100],
  ['large-text', { width: 390, height: 844 }, 200],
] as const) {
  test.describe(`at ${name}`, () => {
    test.use({ viewport });

    for (const open of [false, true]) {
      const shot = `${open ? 'open' : 'folded'}-${name}`;
      test(`screenshot: WheelStrip ${shot}`, async ({ mount, page }) => {
        await openRemote(mount, page, { wheel: landedWheel() });
        await page.addStyleTag({ content: `html { font-size: ${scale}% }` });
        await fontsLoaded(page);
        if (open) await unfold(page);
        await expect(fold(page)).toHaveText('Wheel · Noor');
        await expect(strip(page)).toHaveScreenshot(`wheel-strip-${shot}.png`);
      });
    }
  });
}

test('screenshot: WheelStrip list-390', async ({ mount, page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openRemote(mount, page, {
    wheel: { ...landedWheel(), off: [3], on: 2, picked: [2] },
  });
  await openList(page);
  await expect(ticks(page)).toHaveText(['✓ Ploy', 'Noor · just picked', 'Mateo · picked', 'Yuki']);
  await expect(strip(page)).toHaveScreenshot('wheel-strip-list-390.png');
});
