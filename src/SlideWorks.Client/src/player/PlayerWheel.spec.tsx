import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import type { DeckPlaySlide, DeckPlayView } from '../api/types';
import type { LiveView } from '../live/liveView';
import { LiveSessionProvider } from '../live/LiveSessionProvider';
import type { PresentationState } from '../presentation/types';
import { JoinProvider } from '../slides/JoinContext';
import { presentationState } from '../test-support/fixtures/presenting';
import { guestView } from '../test-support/fixtures/guestStates';
import { deckPlay } from '../test-support/fixtures/screens';
import { landedWheel, readyWheel, WHEEL_KEY } from '../test-support/fixtures/wheel';
import { gate } from '../test-support/gate';
import { mountPlayer } from '../test-support/mountPlayer';
import { stubDeckHub, type StubPresentationState } from '../test-support/stubDeckHub';
import type { Wheel } from '../wheel/types';
import { AudienceFollower } from './AudienceFollower';
import { Player } from './Player';

// The wheel in the player (SW-623 C10), drawn by the wheel layout. The route of C6 is answered here. The page's clock is
// held still and moved by hand.

const OTHER_KEY = 'b'.repeat(32);

const join = { ...deckPlay.join, live: true };
const notJoined = { ...deckPlay.join, live: false };
const liveView = (live: boolean): LiveView => ({
  sessionId: live ? 'session-1' : null,
  code: join.code,
  codeLabel: join.codeLabel,
  joinUrl: join.joinUrl,
  hostLabel: join.hostLabel,
  live,
  joinedCount: 0,
  joinBar: false,
  captions: false,
  screenCaptions: { language: null, languages: [] },
  readingIn: null,
});
const notLive = liveView(false);

const plain = (number: number): DeckPlaySlide => ({ ...deckPlay.slides[1], number });
const wheelSlide = (number: number, key: string): DeckPlaySlide => ({
  number,
  layout: 'wheel',
  part: null,
  deepDive: false,
  steps: 1,
  slots: { headline: 'Who goes first?', entries: ['Ploy', 'Noor', 'Mateo', 'Ben'] },
  wheel: { key },
});

// Slides 2 and 4 are wheels.
const deck: DeckPlayView = {
  ...deckPlay,
  slides: [plain(1), wheelSlide(2, WHEEL_KEY), plain(3), wheelSlide(4, OTHER_KEY), plain(5)],
};

const slide = (page: Page, number: number) => page.getByTestId(`player-slide-${number}`);
const wheelAt = (page: Page, number = 2) => slide(page, number).getByTestId('wheel-drawing');

// What the wheel says it shows (C8): the drawing is one image to a screen reader.
const UNSPUN = 'Wheel with 4 entries';
const SPINNING = 'Wheel, spinning';
const STOPPED = 'Wheel, stopped on Noor';
const shows = (page: Page, label: string, number = 2) =>
  expect(wheelAt(page, number)).toHaveAttribute('aria-label', label);

async function onSlide(page: Page, number: number, step = 0) {
  await expect(slide(page, number)).toHaveAttribute('data-active', 'true');
  // The address leaves step 0 out.
  await expect(page).toHaveURL(new RegExp(step === 0 ? `#${number}$` : `#${number}\\.${step}$`));
}

async function holdClock(page: Page, hash = '#2') {
  await page.clock.install({ time: 0 });
  await page.clock.pauseAt(1000);
  await page.evaluate((h) => (window.location.hash = h), hash);
}

const spun = (key: string, id: number): Wheel => ({
  ...landedWheel(),
  key,
  spin: { id, land: 0, clock: { closesAt: 6000, limitMs: 5000, now: 1000 } } as Wheel['spin'],
});

type Sent = { key: string; body: unknown };

// C6's route. Each answer is a wheel just spun; hold keeps it back until opened, and fail refuses it.
async function stubSpins(page: Page) {
  const sent: Sent[] = [];
  const how: { hold?: ReturnType<typeof gate>; fail?: boolean } = {};
  await page.route('**/api/decks/*/wheels/*/spin', async (route) => {
    const key = new URL(route.request().url()).pathname.split('/').at(-2)!;
    sent.push({ key, body: route.request().postDataJSON() });
    const { hold, fail } = how;
    await hold?.opened;
    if (fail) return route.fulfill({ status: 404, json: { error: 'No wheel' } });
    return route.fulfill({ json: spun(key, sent.length) });
  });
  return { sent, how };
}

// One round of the page's task queue, which the held clock leaves running.
const tick = (page: Page) =>
  page.evaluate(
    () =>
      new Promise((done) => {
        const channel = new MessageChannel();
        channel.port1.onmessage = done;
        channel.port2.postMessage(null);
      }),
  );

// Waits until the turn is over, by the page's clock.
const land = (page: Page) => page.clock.runFor(5000);

const alone = async (mount: Parameters<typeof mountPlayer>[0], page: Page, hash = '#2') => {
  await holdClock(page, hash);
  const spins = await stubSpins(page);
  await mountPlayer(mount, page, <Player deck={deck} />);
  return spins;
};

test('Player_WhenNextIsPressedAloneOnAWheel_ShouldSpinAndThenGoOn', async ({ mount, page }) => {
  const { sent } = await alone(mount, page);

  await page.keyboard.press('ArrowRight');

  await onSlide(page, 2, 1);
  await shows(page, SPINNING);
  expect(sent).toEqual([{ key: WHEEL_KEY, body: { off: [], picked: [], last: null, before: [] } }]);
  await land(page);
  await shows(page, STOPPED);
  await page.keyboard.press('ArrowRight');
  await onSlide(page, 3);
  expect(sent).toHaveLength(1);
});

test('Player_WhenNextIsPressedTwiceQuickly_ShouldAskOnceAndStay', async ({ mount, page }) => {
  const { sent, how } = await alone(mount, page);
  how.hold = gate();

  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('w');
  await expect.poll(() => sent.length).toBe(1);
  await onSlide(page, 2);
  how.hold.release();

  await onSlide(page, 2, 1);
  // W during the turn.
  await shows(page, SPINNING);
  await page.keyboard.press('w');
  await wheelAt(page).click();
  // Once it has landed, W spins again with what the last answer held.
  await land(page);
  await page.keyboard.press('W');
  await expect.poll(() => sent.length).toBe(2);
  expect(sent[1].body).toEqual({
    off: [2],
    picked: [2],
    last: { index: 1, name: 'Noor' },
    before: ['Ploy'],
  });
});

test('Player_WhenALandedPickIsComeBackTo_ShouldNotSpinOnNext', async ({ mount, page }) => {
  const { sent } = await alone(mount, page);
  await page.keyboard.press('ArrowRight');
  await onSlide(page, 2, 1);
  await land(page);

  await page.keyboard.press('ArrowLeft');
  await onSlide(page, 2, 0);
  await shows(page, STOPPED);
  await page.keyboard.press('ArrowRight');
  await onSlide(page, 2, 1);
  await page.keyboard.press('ArrowRight');
  await onSlide(page, 3);
  // Back, a jump and the address all arrive on the step of the pick.
  await page.keyboard.press('ArrowLeft');
  await onSlide(page, 2, 1);
  await page.keyboard.press('1');
  await page.keyboard.press('Enter');
  await page.keyboard.press('2');
  await page.keyboard.press('Enter');
  await onSlide(page, 2, 1);
  await page.keyboard.press('Home');
  await onSlide(page, 1);
  await page.evaluate(() => (window.location.hash = '#2'));
  await onSlide(page, 2, 1);
  expect(sent).toHaveLength(1);
});

test('Player_WhenBackComesToAnUnspunWheel_ShouldLandOnStep0AndSpinOnNext', async ({
  mount,
  page,
}) => {
  // The address says step 1, but this page holds no pick.
  const { sent } = await alone(mount, page, '#3');
  await page.evaluate(() => (window.location.hash = '#2.1'));
  await onSlide(page, 2, 0);
  await page.keyboard.press('3');
  await page.keyboard.press('Enter');
  await onSlide(page, 3);

  await page.keyboard.press('ArrowLeft');
  await onSlide(page, 2, 0);
  await page.keyboard.press('ArrowRight');

  await onSlide(page, 2, 1);
  expect(sent).toHaveLength(1);
});

test('Player_WhenAnotherWheelIsSpun_ShouldKeepEachWheelsPicks', async ({ mount, page }) => {
  const { sent } = await alone(mount, page);
  await page.keyboard.press('w');
  await onSlide(page, 2, 1);
  await land(page);

  await page.keyboard.press('4');
  await page.keyboard.press('Enter');
  await onSlide(page, 4);
  await shows(page, UNSPUN, 4);
  await page.keyboard.press('ArrowRight');
  await onSlide(page, 4, 1);

  expect(sent.map((s) => s.key)).toEqual([WHEEL_KEY, OTHER_KEY]);
  expect(sent[1].body).toEqual({ off: [], picked: [], last: null, before: [] });
  await page.keyboard.press('2');
  await page.keyboard.press('Enter');
  await onSlide(page, 2, 1);
  await shows(page, STOPPED);
});

test('Player_WhenTheAnswerComesAfterTheSlideIsLeft_ShouldKeepThePickAndStayPut', async ({
  mount,
  page,
}) => {
  const { sent, how } = await alone(mount, page);
  how.hold = gate();
  await page.keyboard.press('ArrowRight');
  await expect.poll(() => sent.length).toBe(1);

  await page.keyboard.press('ArrowLeft');
  await onSlide(page, 1);
  const answered = page.waitForResponse('**/spin');
  how.hold.release();
  await (await answered).finished();
  await tick(page);
  await onSlide(page, 1);
  await page.keyboard.press('ArrowRight');

  await onSlide(page, 2, 1);
  expect(sent).toHaveLength(1);
});

const FAILED = "Couldn't change the wheel. Check your connection and try again.";

// The owner's player alone, with the live chip that shows a failure, on the wheel of slide 2.
async function aloneWithChip(mount: Parameters<typeof mountPlayer>[0], page: Page) {
  await holdClock(page);
  const spins = await stubSpins(page);
  // The hub answers the chip's watch of the joined count, whose failure would otherwise take the error's place.
  await stubDeckHub(page, { audience: { state: guestView('live').state } });
  await page.route(`**/api/decks/${deck.id}/live`, (route) => route.fulfill({ json: notLive }));
  // The chip reads the live view as it mounts, and a read that succeeds clears the error, so it is waited for.
  const read = page.waitForResponse(`**/api/decks/${deck.id}/live`);
  await mountPlayer(
    mount,
    page,
    <LiveSessionProvider deckId={deck.id} initial={notLive}>
      <Player deck={deck} />
    </LiveSessionProvider>,
  );
  await (await read).finished();
  await tick(page);
  return spins;
}

test('Player_WhenTheSpinFails_ShouldSayItAndLetOneNextGoOn', async ({ mount, page }) => {
  const spins = await aloneWithChip(mount, page);
  spins.how.fail = true;

  await page.keyboard.press('ArrowRight');
  await expect.poll(() => spins.sent.length).toBe(1);
  await expect(page.getByText(FAILED)).toBeVisible();
  await onSlide(page, 2, 0);

  await page.keyboard.press('ArrowRight');
  await onSlide(page, 3);
  expect(spins.sent).toHaveLength(1);

  // Coming back, Next tries the spin again.
  spins.how.fail = false;
  await page.keyboard.press('ArrowLeft');
  await onSlide(page, 2);
  await page.keyboard.press('ArrowRight');
  await onSlide(page, 2, 1);
  expect(spins.sent).toHaveLength(2);
});

test('Player_WhenASpinFailsOnTheLastSlide_ShouldStayOnItAtNext', async ({ mount, page }) => {
  await holdClock(page);
  const spins = await stubSpins(page);
  spins.how.fail = true;
  await mountPlayer(mount, page, <Player deck={{ ...deck, slides: deck.slides.slice(0, 2) }} />);
  const answered = page.waitForResponse('**/spin');
  await page.keyboard.press('ArrowRight');
  await (await answered).finished();
  await tick(page);

  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');

  await onSlide(page, 2, 0);
  expect(spins.sent).toHaveLength(1);
  // W still tries again.
  spins.how.fail = false;
  await page.keyboard.press('w');
  await onSlide(page, 2, 1);
});

for (const how of ['W', 'AClick'] as const) {
  test(`Player_WhenAFailedSpinIsTriedAgainBy${how}_ShouldSpinAndDropTheMessage`, async ({
    mount,
    page,
  }) => {
    const spins = await aloneWithChip(mount, page);
    spins.how.fail = true;
    await page.keyboard.press('w');
    await expect(page.getByText(FAILED)).toBeVisible();

    spins.how.fail = false;
    if (how === 'W') await page.keyboard.press('w');
    else await wheelAt(page).click();

    await onSlide(page, 2, 1);
    await shows(page, SPINNING);
    await expect(page.getByText(FAILED)).toHaveCount(0);
    expect(spins.sent).toHaveLength(2);
  });
}

test('Player_WhenASpinIsUnansweredFor10s_ShouldFailItAndDropTheLateAnswer', async ({
  mount,
  page,
}) => {
  const spins = await aloneWithChip(mount, page);
  spins.how.hold = gate();
  await page.keyboard.press('ArrowRight');
  await expect.poll(() => spins.sent.length).toBe(1);

  await page.clock.runFor(9_000);
  await expect(page.getByText(FAILED)).toHaveCount(0);
  await page.clock.runFor(1_000);
  await expect(page.getByText(FAILED)).toBeVisible();

  const late = page.waitForResponse('**/spin');
  spins.how.hold.release();
  await (await late).finished();
  await tick(page);
  await shows(page, UNSPUN);
  await onSlide(page, 2, 0);
  await expect(page.getByText(FAILED)).toBeVisible();
  await page.keyboard.press('ArrowRight');
  await onSlide(page, 3);
  expect(spins.sent).toHaveLength(1);
});

// A template's own layout named `wheel`: the server gives such a slide no wheel when it can't read its slots.
const noWheel = (slots: object, steps = 1): DeckPlayView => ({
  ...deck,
  slides: [
    plain(1),
    {
      number: 2,
      layout: 'wheel',
      part: null,
      deepDive: false,
      steps,
      // Not a wheel's slots, which is the point.
      slots: slots as never,
    },
    plain(3),
  ],
});

for (const { name, slots } of [
  { name: 'NoEntries', slots: { headline: 'Who goes first?' } },
  { name: 'EntriesThatArentTexts', slots: { headline: 'Who goes first?', entries: [{ a: 1 }, 2] } },
]) {
  test(`Player_WhenAWheelSlideHas${name}_ShouldDrawItAndGoPastItAlone`, async ({ mount, page }) => {
    await holdClock(page);
    const spins = await stubSpins(page);
    await mountPlayer(mount, page, <Player deck={noWheel(slots)} />);

    await expect(wheelAt(page)).toBeVisible();
    await page.keyboard.press('ArrowRight');
    await onSlide(page, 2, 1);
    await page.keyboard.press('ArrowRight');

    await onSlide(page, 3);
    expect(spins.sent).toEqual([]);
  });

  test(`Player_WhenAWheelSlideHas${name}_ShouldDrawItAndGoPastItInATalk`, async ({
    mount,
    page,
  }) => {
    await holdClock(page);
    const hub = await stubDeckHub(page, {
      presentation: { state: { ...roomState(presenter()), wheel: undefined } },
    });
    const live = liveView(true);
    await page.route(`**/api/decks/${deck.id}/live`, (route) => route.fulfill({ json: live }));
    await mountPlayer(
      mount,
      page,
      <LiveSessionProvider deckId={deck.id} initial={live}>
        <Player deck={noWheel(slots)} />
      </LiveSessionProvider>,
    );
    await expect(page.getByTestId('player')).toHaveAttribute('data-driving', 'true');

    await expect(wheelAt(page)).toBeVisible();
    await page.keyboard.press('ArrowRight');
    await onSlide(page, 2, 1);
    await page.keyboard.press('ArrowRight');

    await onSlide(page, 3);
    expect(hub.updates.map((u) => `${u.slide}.${u.step}`)).toEqual(['2.1', '3.0']);
  });
}

test('Player_WhenTheLeftOfAWheelIsClicked_ShouldSpinAndNotGoBack', async ({ mount, page }) => {
  const { sent } = await alone(mount, page);

  // The wheel's middle is in the stage's left third, where a click goes back.
  await wheelAt(page).click();

  await onSlide(page, 2, 1);
  expect(sent).toHaveLength(1);
  // The click left the keys alone: the space bar is still Next.
  await page.keyboard.press('Space');
  await onSlide(page, 3);
});

test('Player_WhenAViewerPressesNextOnAWheel_ShouldGoPastItInOnePress', async ({ mount, page }) => {
  await holdClock(page, '#1');
  const spins = await stubSpins(page);
  await mountPlayer(mount, page, <Player deck={{ ...deck, isOwner: false }} />);

  await page.keyboard.press('ArrowRight');
  await onSlide(page, 2);
  await expect(wheelAt(page)).not.toHaveAttribute('data-wheel-spin');
  await page.keyboard.press('w');
  await page.keyboard.press('ArrowRight');

  await onSlide(page, 3);
  expect(spins.sent).toEqual([]);
  await page.keyboard.press('?');
  await expect(page.getByTestId('keys-help-row').first()).toBeVisible();
  await expect(page.getByTestId('keys-help-row').filter({ hasText: 'Spin the wheel' })).toHaveCount(
    0,
  );
});

test('Player_WhenTheDeckHasAWheel_ShouldListW', async ({ mount, page }) => {
  await alone(mount, page);

  await page.keyboard.press('?');

  await expect(page.getByTestId('keys-help-row').filter({ hasText: 'Spin the wheel' })).toHaveCount(
    1,
  );
});

test('Player_WhenWIsTypedAsFeedback_ShouldSpinNothing', async ({ mount, page }) => {
  await holdClock(page);
  const spins = await stubSpins(page);
  await page.route(`**/api/decks/${deck.id}/feedback`, (route) =>
    route.fulfill({ json: { slides: [] } }),
  );
  await mountPlayer(mount, page, <Player deck={{ ...deck, isOwner: false, canComment: true }} />);
  await page.getByTestId('player-feedback-button').click();
  const box = page.getByTestId('player-feedback-panel').getByRole('textbox');

  await box.press('w');

  await expect(box).toHaveValue('w');
  expect(spins.sent).toEqual([]);
});

test('Player_WhenTheDeckGoesLiveAndEnds_ShouldForgetWhatWasSpunAlone', async ({ mount, page }) => {
  await holdClock(page);
  const { sent } = await stubSpins(page);
  await stubDeckHub(page, {
    presentation: {
      state: presentationState({ slide: 2, step: 0, wheel: readyWheel(), connected: [] }),
    },
  });
  const owned = (live: boolean) => (
    <JoinProvider deckId={deck.id} join={live ? join : notJoined} owner>
      <Player deck={deck} />
    </JoinProvider>
  );
  const player = await mountPlayer(mount, page, owned(false));
  await page.keyboard.press('ArrowRight');
  await onSlide(page, 2, 1);
  await land(page);
  await shows(page, STOPPED);

  await player.update(owned(true));
  await player.update(owned(false));

  await shows(page, UNSPUN);
  await page.keyboard.press('w');
  await expect.poll(() => sent.length).toBe(2);
  expect(sent[1].body).toEqual({ off: [], picked: [], last: null, before: [] });
});

// Going live forgets the rehearsal's picks, so the room comes to the wheel unspun (SW-623 C4). A move saying step 1
// would make a Next inside a second of it read as the same move sent again.
test('Player_WhenGoingLiveFromASpunWheel_ShouldSayStep0InTheOpeningMove', async ({
  mount,
  page,
}) => {
  await holdClock(page);
  await stubSpins(page);
  const untouched: StubPresentationState = {
    ...presentationState({ deckId: deck.id, slide: 1, step: 0, connected: [] }),
    timer: { state: 'notStarted', elapsedMs: 0 },
    seq: undefined,
  };
  const hub = await stubDeckHub(page, { presentation: { state: untouched } });
  let live = false;
  await page.route(`**/api/decks/${deck.id}/live`, (route) =>
    route.fulfill({ json: liveView(live) }),
  );
  const owned = (initial: LiveView) => (
    <LiveSessionProvider deckId={deck.id} initial={initial}>
      <Player deck={deck} />
    </LiveSessionProvider>
  );
  const player = await mountPlayer(mount, page, owned(notLive));
  await page.keyboard.press('ArrowRight');
  await onSlide(page, 2, 1);

  live = true;
  await player.update(owned(liveView(true)));

  await expect
    .poll(() => hub.updates)
    .toEqual([{ slide: 2, step: 0, black: false, skipDeepDives: false, opening: true }]);
});

test('Player_WhenGoingLiveFromASlideThatOnlyNamesItsLayoutWheel_ShouldKeepItsStep', async ({
  mount,
  page,
}) => {
  await holdClock(page);
  const untouched: StubPresentationState = {
    ...presentationState({ deckId: deck.id, slide: 1, step: 0, connected: [] }),
    timer: { state: 'notStarted', elapsedMs: 0 },
    seq: undefined,
  };
  const hub = await stubDeckHub(page, { presentation: { state: untouched } });
  let live = false;
  await page.route(`**/api/decks/${deck.id}/live`, (route) =>
    route.fulfill({ json: liveView(live) }),
  );
  const owned = (initial: LiveView) => (
    <LiveSessionProvider deckId={deck.id} initial={initial}>
      <Player deck={noWheel({ headline: 'Who goes first?' }, 3)} />
    </LiveSessionProvider>
  );
  const player = await mountPlayer(mount, page, owned(notLive));
  await page.keyboard.press('ArrowRight');
  await onSlide(page, 2, 1);
  await page.keyboard.press('ArrowRight');
  await onSlide(page, 2, 2);

  live = true;
  await player.update(owned(liveView(true)));

  await expect.poll(() => hub.updates.map((u) => `${u.slide}.${u.step}`)).toEqual(['2.2']);
});

// A talk already on the wheel, which this player follows.
const roomState = (connected: PresentationState['connected']): StubPresentationState => ({
  ...presentationState({ deckId: deck.id, slide: 2, step: 0, wheel: readyWheel(), connected }),
  seq: undefined,
});

const presenter = (): PresentationState['connected'] => [
  { clientId: 'other', role: 'presenter', label: 'Laptop' },
];

async function follow(
  mount: Parameters<typeof mountPlayer>[0],
  page: Page,
  who: 'window' | 'owner',
  connected: PresentationState['connected'],
) {
  await holdClock(page);
  const hub = await stubDeckHub(page, { presentation: { state: roomState(connected) } });
  if (who === 'window') {
    await mountPlayer(mount, page, <AudienceFollower deck={deck} />);
    await expect(page.getByTestId('audience-mode')).toHaveAttribute('data-following', 'true');
  } else {
    const live = liveView(true);
    await page.route(`**/api/decks/${deck.id}/live`, (route) => route.fulfill({ json: live }));
    await mountPlayer(
      mount,
      page,
      <LiveSessionProvider deckId={deck.id} initial={live}>
        <Player deck={deck} />
      </LiveSessionProvider>,
    );
    await expect(page.getByTestId('player')).toHaveAttribute('data-driving', 'true');
  }
  await shows(page, UNSPUN);
  return hub;
}

const spinCommand = { command: 'spin', key: WHEEL_KEY };

for (const who of ['window', 'owner'] as const) {
  test(`Player_WhenFollowingAloneAsThe${who}_ShouldSpinByWAndByAClick`, async ({ mount, page }) => {
    const hub = await follow(mount, page, who, []);

    await page.keyboard.press('w');
    await expect.poll(() => hub.wheels).toEqual([spinCommand]);
    await wheelAt(page).click();

    await expect.poll(() => hub.wheels).toEqual([spinCommand, spinCommand]);
    await onSlide(page, 2);
  });
}

for (const who of ['window', 'owner'] as const) {
  test(`Player_WhenAnotherDeviceIsConnectedAsThe${who}_ShouldSpinByAClickAndNotMove`, async ({
    mount,
    page,
  }) => {
    const hub = await follow(mount, page, who, presenter());

    // The wheel's middle is in the stage's left third, where a click goes back.
    await wheelAt(page).click();

    await expect.poll(() => hub.wheels).toEqual([spinCommand]);
    await onSlide(page, 2);
    expect(hub.updates).toEqual([]);
  });
}

test('Player_WhenTheOwnersLiveSpinFails_ShouldDropTheMessageAfterOneThatWorks', async ({
  mount,
  page,
}) => {
  const hub = await follow(mount, page, 'owner', []);
  hub.fail('SetWheel', 'no');
  await page.keyboard.press('w');
  await expect(page.getByText(FAILED)).toBeVisible();

  await page.keyboard.press('w');

  await expect.poll(() => hub.wheels).toEqual([spinCommand, spinCommand]);
  await expect(page.getByText(FAILED)).toHaveCount(0);
});
