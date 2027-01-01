import { expect, test } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { AppRoutes } from '../../AppRoutes';
import type { PresenterSlide } from '../../api/types';
import { COUNTDOWN_PANEL_TEST_IDS } from '../../countdown/presenter/testIds';
import type { PresentationState } from '../../presentation/types';
import { runningWith } from '../../test-support/fixtures/countdown';
import { presenterView } from '../../test-support/fixtures/presenting';
import {
  landedWheel,
  readyWheel,
  spinningWith,
  spinningWheel,
  WHEEL_KEY,
} from '../../test-support/fixtures/wheel';
import { openPresenterWindow, presenterWindowRoute } from '../../test-support/openPresenterWindow';
import { pollControlView } from '../../test-support/fixtures/pollStates';
import { POLL_PANEL_TEST_IDS } from '../../polls/testIds';
import { settle } from '../../test-support/gate';
import { stubPollControlApi } from '../../test-support/stubPollControlApi';
import { fontsLoaded } from '../../test-support/phone';
import { TABLET_SIZES } from '../../test-support/tabletSizes';
import { wheelView, type WheelViewInput } from '../presenterView';
import type { Wheel } from '../types';
import { WheelPanel } from './WheelPanel';
import { WHEEL_PANEL_TEST_IDS as IDS } from './testIds';
import { WHEEL_FAILED } from './useWheelCommands';

const NONE: string[] = [];
const FOUR = ['Aiko', 'Noor', 'Mateo', 'Ploy'];
const TWELVE = [
  'Noor',
  'Aiko',
  'Ben',
  'Kittipong Srisuwanwong',
  'Farah',
  'Mateo',
  'Ploy',
  'Ingrid',
  'Chidi',
  'Yuki',
  'Tomasz',
  'Lucía',
];
const FIFTY = Array.from({ length: 50 }, (_, at) => `Person ${at + 1}`);

const ready = (entries: readonly string[]): Wheel => ({
  ...readyWheel(),
  total: entries.length,
  on: entries.length,
});
// Noor has just been picked; Ben and Ploy came off before.
const landed: Wheel = {
  ...landedWheel(),
  total: 12,
  on: 10,
  off: [2, 6],
  picked: [2, 6],
  last: { index: 0, name: 'Noor' },
  before: ['Ploy', 'Ben'],
};

const input = (wheel: Wheel, entries: readonly string[], more: Partial<WheelViewInput> = {}) => ({
  wheel,
  entries,
  spinning: false,
  connected: true,
  ...more,
});

const panel = (row: WheelViewInput) => (
  <div className="w-[420px] bg-[#0a0e16] p-4 text-[13px] text-[#e2e8f0]">
    <WheelPanel view={wheelView(row)} busy={NONE} error="" onCommand={() => {}} />
  </div>
);

// Every row of C9's table.
type Row = {
  name: string;
  row: WheelViewInput;
  chip: string;
  count: string;
  big: string;
  buttons: string[];
  // The buttons that work.
  on: string[];
  note: string;
};
const ON_FOUR = '3 of 4 on the wheel';
const AGAIN = ['Spin again', 'Keep Noor in', 'Put all back'];
const rows: Row[] = [
  {
    name: 'Ready',
    row: input(ready(FOUR), FOUR),
    chip: 'Ready',
    count: '4 of 4 on the wheel',
    big: 'Not spun yet',
    buttons: ['Spin'],
    on: ['Spin'],
    note: 'W spins',
  },
  {
    name: 'Spinning',
    row: input(spinningWheel(), FOUR, { spinning: true }),
    chip: 'Spinning',
    count: ON_FOUR,
    big: '…',
    buttons: ['Spin'],
    on: [],
    note: 'You see the name when the room does',
  },
  {
    name: 'Landed',
    row: input(landedWheel(), FOUR),
    chip: 'Landed',
    count: ON_FOUR,
    big: 'Noor',
    buttons: AGAIN,
    on: AGAIN,
    note: 'W spins · Noor comes off at the next spin',
  },
  {
    name: 'LandedAndStays',
    row: input({ ...landedWheel(), stays: true }, FOUR),
    chip: 'Landed',
    count: ON_FOUR,
    big: 'Noor',
    buttons: ['Spin again', 'Take Noor off', 'Put all back'],
    on: ['Spin again', 'Take Noor off', 'Put all back'],
    note: 'W spins · Noor stays on the wheel',
  },
  {
    name: 'OneLeft',
    row: input(
      { ...landedWheel(), on: 1, off: [0, 2, 3], picked: [0, 2, 3], canSpin: false },
      FOUR,
    ),
    chip: 'One left',
    count: '1 of 4 on the wheel',
    big: 'Noor',
    buttons: ['Spin', 'Put all back'],
    on: ['Put all back'],
    note: 'Only Noor is left, so there is nothing to spin',
  },
  {
    name: 'NoneOn',
    row: input({ ...ready(FOUR), on: 0, off: [0, 1, 2, 3], canSpin: false }, FOUR),
    chip: 'Ready',
    count: '0 of 4 on the wheel',
    big: 'Not spun yet',
    buttons: ['Spin', 'Put all back'],
    on: ['Put all back'],
    note: 'Put some back to spin',
  },
  {
    name: 'Offline',
    row: input(landedWheel(), FOUR, { connected: false }),
    chip: 'Offline',
    count: ON_FOUR,
    big: 'Noor',
    buttons: AGAIN,
    on: [],
    note: 'Reconnecting. Spin waits until it is back.',
  },
];

for (const { name, row, chip, count, big, buttons, on, note } of rows) {
  test(`WheelPanel_When${name}_ShouldSayItAndGiveItsButtons`, async ({ mount, page }) => {
    await mount(panel(row));
    await expect(page.getByTestId(IDS.heading)).toHaveText('Wheel');
    await expect(page.getByTestId(IDS.chip)).toHaveText(chip);
    await expect(page.locator('[aria-live="polite"]')).toHaveText(`${chip}${big}`);
    await expect(page.getByTestId(IDS.count)).toHaveText(count);
    await expect(page.getByTestId(IDS.big)).toHaveText(big);
    await expect(page.getByTestId(IDS.note)).toHaveText(note);
    const shown = page
      .getByTestId(IDS.panel)
      .locator('button[data-button]:not([data-button^=tick])');
    await expect(shown).toHaveText(buttons);
    await expect(shown.and(page.locator(':not([aria-disabled])'))).toHaveText(on);
    await expect(page.getByTestId(IDS.tick)).toHaveCount(FOUR.length);
  });
}

// The window on slide 8, made a wheel of these entries.
const WHEEL_SLIDE = 8;
function wheelDeck(entries: readonly string[]) {
  const view = presenterView();
  const at = WHEEL_SLIDE - 1;
  view.slides[at] = {
    ...view.slides[at],
    layout: 'wheel',
    steps: 1,
    slots: { headline: 'Who shares their check first?', entries: [...entries] },
    wheel: { key: WHEEL_KEY },
  } as PresenterSlide;
  return view;
}

type Mount = (component: React.JSX.Element, options: object) => Promise<unknown>;

// The presenter window with this wheel on screen, joined. push sends a newer state.
async function open(
  mount: Mount,
  page: Page,
  {
    entries = FOUR as readonly string[],
    wheel = ready(entries),
    holdJoin = false,
    longNotes = false,
  } = {},
) {
  const window = await openPresenterWindow(page, {
    view: wheelDeck(entries),
    holdJoin,
    longNotes,
  });
  await mount(<AppRoutes />, presenterWindowRoute);
  if (holdJoin) {
    await expect.poll(() => window.hub.presentationJoins.length).toBe(1);
    window.hub.releasePresentationJoins();
  }
  await expect(page.getByTestId('presenter-now')).toBeVisible();
  const push = (more: Partial<PresentationState>) =>
    window.hub.pushState({ ...window.state, seq: undefined, ...more });
  push({ wheel });
  await expect(page.getByTestId(IDS.panel)).toBeVisible();
  return { hub: window.hub, push };
}

const spin = { command: 'spin', key: WHEEL_KEY };

test('PresenterWindow_WhenOnAWheelSlide_ShouldDrawTheNowPictureFromTheState', async ({
  mount,
  page,
}) => {
  await open(mount, page, { wheel: landedWheel() });
  const now = page.getByTestId('presenter-now');
  await expect(now.locator('[aria-label="Wheel, stopped on Noor"]')).toHaveCount(1);
  // A preview never spins it.
  await expect(now.locator('[data-wheel-spin]')).toHaveCount(0);
});

test('PresenterWindow_WhenWIsPressedAndHeld_ShouldSpinOnce', async ({ mount, page }) => {
  const { hub } = await open(mount, page);

  await page.keyboard.down('w');
  await expect.poll(() => hub.wheels).toEqual([spin]);
  // The answer has left the wheel ready, so only the held key's being ignored stops another spin.
  await expect(page.getByTestId(IDS.spin)).not.toHaveAttribute('aria-busy');
  await page.keyboard.down('w');
  await page.keyboard.down('w');
  await page.keyboard.up('w');
  // A later key that does go out, so anything sent before it has arrived.
  await page.keyboard.press('b');
  await expect.poll(() => hub.updates.length).toBe(1);
  expect(hub.wheels).toEqual([spin]);
});

test('PresenterWindow_WhenWIsPressedWhileItCannotSpin_ShouldSendNothing', async ({
  mount,
  page,
}) => {
  const { hub, push } = await open(mount, page);
  await page.keyboard.press('w');
  await expect.poll(() => hub.wheels).toEqual([spin]);

  // While it spins.
  push({ wheel: spinningWheel() });
  await expect(page.getByTestId(IDS.chip)).toHaveText('Spinning');
  await page.keyboard.press('w');
  await page.getByTestId(IDS.spin).click({ force: true });
  // With one entry left.
  push({ wheel: { ...landedWheel(), on: 1, off: [0, 2, 3], canSpin: false } });
  await expect(page.getByTestId(IDS.chip)).toHaveText('One left');
  await page.keyboard.press('w');
  // While someone types.
  push({ wheel: ready(FOUR) });
  await expect(page.getByTestId(IDS.chip)).toHaveText('Ready');
  for (const held of ['Control', 'Meta', 'Alt']) await page.keyboard.press(`${held}+w`);
  await page.evaluate(() => {
    const field = document.body.appendChild(document.createElement('input'));
    field.id = 'typing';
  });
  await page.locator('#typing').press('w');
  await expect(page.locator('#typing')).toHaveValue('w');
  await page.locator('#typing').evaluate((field) => field.remove());
  // While a dialog is open.
  await page.keyboard.press('?');
  await expect(page.getByTestId('keys-help-row').first()).toBeVisible();
  await page.keyboard.press('w');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('keys-help-row')).toHaveCount(0);

  expect(hub.wheels).toEqual([spin]);
  await page.keyboard.press('W');
  await expect.poll(() => hub.wheels).toEqual([spin, spin]);
});

test('PresenterWindow_WhileTheWheelSpins_ShouldTellNothingOfThePick', async ({ mount, page }) => {
  await page.clock.install();
  const { push } = await open(mount, page);
  const everything = () => page.getByTestId(IDS.panel).evaluate((el) => el.outerHTML);
  const picking = (index: number): Wheel => ({
    ...spinningWheel(),
    last: { index, name: FOUR[index] },
  });

  push({ wheel: picking(1) });
  await expect(page.getByTestId(IDS.chip)).toHaveText('Spinning');
  const forNoor = await everything();
  // The blackout comes in the same state, so it shows that this one has been drawn.
  push({ wheel: picking(3), black: true });
  await expect(page.getByTestId('presenter-tool-black')).toHaveAttribute('aria-pressed', 'true');
  expect(await everything()).toBe(forNoor);

  // It does tell, once the wheel has stopped.
  await page.clock.fastForward(5000);
  await expect(page.getByTestId(IDS.big)).toHaveText('Ploy');
  await expect(page.getByTestId(IDS.tick).nth(3)).toHaveText('Ploy · just picked');
  expect(await everything()).not.toBe(forNoor);
});

test('PresenterWindow_WhenOneOfTwoSameNamesIsTakenOffAndPutBack_ShouldSendItsIndex', async ({
  mount,
  page,
}) => {
  const entries = ['Noor', 'Ben', 'Noor'];
  const { hub } = await open(mount, page, { entries });
  const tick = page.getByTestId(IDS.tick).nth(2);
  await expect(tick).toHaveText('✓ Noor');
  hub.setWheelReply({ ...ready(entries), on: 2, off: [2] });

  await tick.click();
  await expect(tick).toHaveText('Noor');
  await expect(tick).toHaveAttribute('aria-pressed', 'false');
  await expect(tick).toHaveCSS('text-decoration-line', 'line-through');
  await expect(tick).toBeFocused();
  await expect(page.getByTestId(IDS.tick).nth(0)).toHaveText('✓ Noor');
  hub.setWheelReply(ready(entries));
  await tick.click();
  await expect(tick).toHaveText('✓ Noor');

  expect(hub.wheels).toEqual([
    { command: 'takeOff', key: WHEEL_KEY, index: 2 },
    { command: 'putBack', key: WHEEL_KEY, index: 2 },
  ]);
});

test('PresenterWindow_WhenTakeNoorOffIsPressed_ShouldSendNoIndex', async ({ mount, page }) => {
  const { hub } = await open(mount, page, { wheel: { ...landedWheel(), stays: true } });
  await page.getByTestId(IDS.takeOff).click();
  await expect.poll(() => hub.wheels).toStrictEqual([{ command: 'takeOff', key: WHEEL_KEY }]);
});

test('PresenterWindow_WhenAWheelCallFails_ShouldSayItAndWorkAgain', async ({ mount, page }) => {
  const { hub } = await open(mount, page);
  hub.fail('SetWheel', 'Not presenting');

  await page.getByTestId(IDS.spin).click();
  const error = page.getByTestId(IDS.panel).getByRole('alert');
  await expect(error).toHaveText(WHEEL_FAILED);
  await expect(page.getByTestId(IDS.spin)).not.toHaveAttribute('aria-busy');

  await page.getByTestId(IDS.spin).click();
  await expect(error).toHaveCount(0);
  expect(hub.wheels).toEqual([spin, spin]);
});

test('PresenterWindow_WhenAFocusedButtonGoes_ShouldFocusSpinOrThePanel', async ({
  mount,
  page,
}) => {
  const { hub, push } = await open(mount, page, { wheel: landedWheel() });

  // Keep goes.
  hub.setWheelReply(ready(FOUR));
  await page.getByTestId(IDS.keepIn).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId(IDS.keepIn)).toHaveCount(0);
  await expect(page.getByTestId(IDS.spin)).toBeFocused();

  // The tick of the entry a spin lands on stops being a button.
  await page.getByTestId(IDS.tick).nth(1).focus();
  push({ wheel: landedWheel() });
  await expect(page.getByTestId(IDS.tick).nth(1)).toHaveText('Noor · just picked');
  await expect(page.getByTestId(IDS.spin)).toBeFocused();

  // Put all back goes while Spin is off.
  push({ wheel: { ...landedWheel(), on: 1, off: [0, 2, 3], canSpin: false } });
  await page.getByTestId(IDS.reset).focus();
  push({ wheel: { ...ready(FOUR), on: 1, canSpin: false } });
  await expect(page.getByTestId(IDS.reset)).toHaveCount(0);
  await expect(page.getByTestId(IDS.panel)).toBeFocused();
});

// A key held down: its first press does the button's work, focus moves on, and the repeats land on the button there.
for (const [name, id, command] of [
  ['Keep', IDS.keepIn, { command: 'keepIn', key: WHEEL_KEY, index: 1 }],
  ['PutAllBack', IDS.reset, { command: 'reset', key: WHEEL_KEY }],
] as const) {
  test(`PresenterWindow_WhenEnterIsHeldOn${name}_ShouldNotSpin`, async ({ mount, page }) => {
    const { hub } = await open(mount, page, { wheel: landedWheel() });
    hub.setWheelReply(ready(FOUR));
    await page.getByTestId(id).focus();

    await page.keyboard.down('Enter');
    await expect(page.getByTestId(id)).toHaveCount(0);
    await expect(page.getByTestId(IDS.spin)).toBeFocused();
    await page.keyboard.down('Enter');
    await page.keyboard.up('Enter');
    // A later key that does go out, so anything sent before it has arrived.
    await page.keyboard.press('b');

    await expect.poll(() => hub.updates.length).toBe(1);
    expect(hub.wheels).toEqual([command]);
  });
}

test('PresenterWindow_WhenSpaceIsHeldAsFocusMovesToSpin_ShouldNotSpin', async ({ mount, page }) => {
  const { hub, push } = await open(mount, page);
  await page.getByTestId(IDS.tick).nth(1).focus();
  await page.keyboard.down(' ');
  // The spin lands on the tick under the key, which stops being a button.
  push({ wheel: landedWheel() });
  await expect(page.getByTestId(IDS.spin)).toBeFocused();
  await page.keyboard.down(' ');
  await page.keyboard.up(' ');
  await page.keyboard.press('b');

  await expect.poll(() => hub.updates.length).toBe(1);
  expect(hub.wheels).toEqual([]);

  // A press of its own still spins.
  await page.keyboard.press(' ');
  await expect.poll(() => hub.wheels).toEqual([spin]);
});

test('PresenterWindow_WhenTheWheelLands_ShouldReadOutTheNameOnce', async ({ mount, page }) => {
  await page.clock.install();
  const { push } = await open(mount, page);
  const panelRegion = page.getByTestId(IDS.panel).locator('[aria-live]');
  push({ wheel: spinningWheel() });
  await expect(panelRegion).toHaveText('Spinning…');

  await page.clock.fastForward(5000);

  await expect(panelRegion).toHaveText('LandedNoor');
  // No other part of the window reads it out as well.
  await expect(
    page.locator('[aria-live], [role=alert], [role=status]').filter({ hasText: 'Noor' }),
  ).toHaveCount(1);
});

test('PresenterWindow_WhenNextFromElsewhereTakesThePanelUnderThePointer_ShouldSendNothing', async ({
  mount,
  page,
}) => {
  const { hub, push } = await open(mount, page, { wheel: landedWheel() });
  const again = page.getByTestId(IDS.spin);
  await again.click();
  await expect.poll(() => hub.wheels).toEqual([spin]);
  await again.hover();
  await page.mouse.down();

  push({ slide: 9, wheel: undefined });
  await expect(page.getByTestId(IDS.panel)).toHaveCount(0);
  await page.mouse.up();
  await page.mouse.down();
  await page.mouse.up();
  await page.keyboard.press('w');
  await page.keyboard.press('b');

  await expect.poll(() => hub.updates.length).toBe(1);
  expect(hub.wheels).toEqual([spin]);
});

test('PresenterWindow_WhenTheSlideChangesMidSpin_ShouldDropThePanel', async ({ mount, page }) => {
  const { push } = await open(mount, page);
  push({ wheel: spinningWheel() });
  await page.getByTestId(IDS.spin).focus();
  await expect(page.getByTestId(IDS.chip)).toHaveText('Spinning');

  push({ slide: 7, wheel: undefined });

  await expect(page.getByTestId(IDS.panel)).toHaveCount(0);
  await expect(page.getByTestId('presenter-page')).toBeFocused();
});

test('PresenterWindow_WhenItReconnectsMidSpin_ShouldStayQuietAndThenLand', async ({
  mount,
  page,
}) => {
  await page.clock.install();
  const { hub, push } = await open(mount, page, { holdJoin: true });
  push({ wheel: spinningWheel() });
  await expect(page.getByTestId(IDS.chip)).toHaveText('Spinning');

  hub.drop();
  await expect(page.getByTestId(IDS.chip)).toHaveText('Offline');
  await expect(page.getByTestId(IDS.big)).toHaveText('…');
  await expect(page.getByTestId(IDS.spin)).toHaveAttribute('aria-disabled', 'true');
  for (const tick of [0, 1]) {
    await expect(page.getByTestId(IDS.tick).nth(tick)).toHaveAttribute('aria-disabled', 'true');
  }
  await page.keyboard.press('w');

  await expect.poll(() => hub.presentationJoins.length).toBe(2);
  hub.releasePresentationJoins();
  // The same spin, with less of it left.
  push({ wheel: spinningWith(2000) });
  await expect(page.getByTestId(IDS.chip)).toHaveText('Spinning');
  await expect(page.getByTestId(IDS.big)).toHaveText('…');
  await page.clock.fastForward(2000);
  await expect(page.getByTestId(IDS.big)).toHaveText('Noor');
  expect(hub.wheels).toEqual([]);
});

const LONG = [
  'Writing the acceptance checks in pairs..',
  'Averyveryveryverylongtopicwithnospacesxx',
  'การทบทวนผลลัพธ์ของทีมก่อนปล่อยงานจริง',
  'Noor',
];

test('WheelPanel_WhenTopicsAreLongAndTextIsTwiceTheSize_ShouldCutNothing', async ({
  mount,
  page,
}) => {
  await mount(panel(input({ ...landedWheel(), last: { index: 0, name: LONG[0] } }, LONG)));
  await page.addStyleTag({ content: 'html { font-size: 200% }' });
  await expect(page.getByTestId(IDS.tick)).toHaveCount(4);
  await expect(page.getByTestId(IDS.keepIn)).toHaveText('Keep it in');
  await fontsLoaded(page);
  const cut = await page
    .getByTestId(IDS.panel)
    .evaluate((panel) =>
      [panel, ...panel.querySelectorAll<HTMLElement>('*')]
        .filter((el) => el.clientWidth > 0 && el.scrollWidth > el.clientWidth + 1)
        .map((el) => el.dataset.testid ?? el.tagName),
    );
  expect(cut).toEqual([]);
});

test.describe('on a tablet', () => {
  test.use({ hasTouch: true, viewport: TABLET_SIZES.ipad11Sideways });

  test('PresenterWindow_WhenFiftyEntriesAreOnATablet_ShouldScrollThePanelAndKeepTheNotes', async ({
    mount,
    page,
  }) => {
    await open(mount, page, { entries: FIFTY, longNotes: true });
    await fontsLoaded(page);
    await expect(page.getByTestId(IDS.tick)).toHaveCount(50);
    await expect(page.getByTestId('presenter-notes')).toBeInViewport({ ratio: 1 });
    // The box of panels scrolls, and the page doesn't.
    const box = await page.getByTestId(IDS.panel).evaluate((panel) => {
      const parent = panel.parentElement!;
      return {
        scrolls: parent.scrollHeight > parent.clientHeight,
        pageScrolls: document.documentElement.scrollHeight > window.innerHeight,
      };
    });
    expect(box).toEqual({ scrolls: true, pageScrolls: false });
    expect((await page.getByTestId(IDS.spin).boundingBox())!.height).toBeGreaterThanOrEqual(44);
    expect((await page.getByTestId(IDS.tick).first().boundingBox())!.height).toBeGreaterThanOrEqual(
      44,
    );
  });

  test('PresenterWindow_WhenTheCountdownIsBelowTheWheel_ShouldLeadDownToIt', async ({
    mount,
    page,
  }) => {
    const { push } = await open(mount, page, { entries: FIFTY, longNotes: true });
    await fontsLoaded(page);
    push({ wheel: ready(FIFTY), countdown: runningWith(90_000) });
    const countdown = page.getByTestId(COUNTDOWN_PANEL_TEST_IDS.panel);
    await expect(countdown).toHaveCount(1);
    await expect(countdown).not.toBeInViewport();
    const lead = page.getByTestId('presenter-panel-open');
    await expect(lead).toHaveText('Countdown running ↓');
    // At the bottom of the box, clear of Spin.
    await expect(lead).toBeInViewport({ ratio: 1 });
    const spinBox = (await page.getByTestId(IDS.spin).boundingBox())!;
    expect((await lead.boundingBox())!.y).toBeGreaterThan(spinBox.y + spinBox.height);

    await lead.focus();
    await page.keyboard.press('Enter');

    await expect(page.getByTestId(COUNTDOWN_PANEL_TEST_IDS.heading)).toBeInViewport();
    await expect(countdown).toBeFocused();
    await expect(lead).toHaveCount(0);
    await expect(page.getByTestId('presenter-notes')).toBeInViewport({ ratio: 1 });
  });

  // The way down to the countdown is the wheel's alone, and only while a countdown runs.
  test('PresenterWindow_WhenTheCountdownUnderTheWheelEnds_ShouldStopLeadingDownToIt', async ({
    mount,
    page,
  }) => {
    const { push } = await open(mount, page, { entries: FIFTY, longNotes: true });
    await fontsLoaded(page);
    const lead = page.getByTestId('presenter-panel-open');
    push({ wheel: ready(FIFTY), countdown: runningWith(90_000) });
    await expect(lead).toHaveText('Countdown running ↓');

    push({ wheel: ready(FIFTY) });

    await expect(page.getByTestId(COUNTDOWN_PANEL_TEST_IDS.panel)).toHaveCount(0);
    await expect(page.getByTestId(IDS.tick)).toHaveCount(50);
    await expect(lead).toHaveCount(0);
  });

  test('PresenterWindow_WhenTheCountdownIsOutOfSightWithoutAWheel_ShouldNotLeadDownToIt', async ({
    mount,
    page,
  }) => {
    await page.setViewportSize(TABLET_SIZES.duoSideways);
    const opened = await openPresenterWindow(page, { longNotes: true });
    // A closed poll's panel is above the countdown's and pushes it out of the low box.
    await stubPollControlApi(page, presenterView().id, {
      polls: [pollControlView('closed', { slide: 9 })],
    });
    await mount(<AppRoutes />, presenterWindowRoute);
    await expect(page.getByTestId('presenter-now')).toBeVisible();
    opened.hub.pushState({
      ...opened.state,
      seq: undefined,
      slide: 9,
      countdown: runningWith(90_000),
    });
    await expect(page.getByTestId(POLL_PANEL_TEST_IDS.panel)).toBeVisible();
    await fontsLoaded(page);
    const countdown = page.getByTestId(COUNTDOWN_PANEL_TEST_IDS.panel);
    await expect(countdown).toHaveCount(1);
    await expect(countdown).not.toBeInViewport();
    await settle(page);

    await expect(page.getByTestId('presenter-panel-open')).toHaveCount(0);
  });

  test('screenshot: WheelPanel in the window on a tablet', async ({ mount, page }) => {
    await open(mount, page, { entries: TWELVE, wheel: landed });
    await fontsLoaded(page);
    await expect(page.getByTestId('presenter-thumb').first()).toBeVisible();
    await expect(page).toHaveScreenshot('wheel-panel-tablet.png');
  });
});

const shots: [name: string, row: WheelViewInput][] = [
  ['ready', input(ready(TWELVE), TWELVE)],
  ['landed', input(landed, TWELVE)],
  ['fifty', input(ready(FIFTY), FIFTY)],
  ['offline', input(landed, TWELVE, { connected: false })],
];

for (const [name, row] of shots) {
  test(`screenshot: WheelPanel ${name}`, async ({ mount, page }) => {
    const shown = await mount(panel(row));
    await fontsLoaded(page);
    await expect(shown).toHaveScreenshot(`wheel-panel-${name}.png`);
  });
}
