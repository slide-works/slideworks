import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { COUNTDOWN_KEY, pausedCountdown, runningWith } from '../test-support/fixtures/countdown';
import { presentationState } from '../test-support/fixtures/presenting';
import { landedWheel, readyWheel, spinningWheel } from '../test-support/fixtures/wheel';
import { PresentationHarness } from '../test-support/PresentationHarness';
import { stubDeckHub } from '../test-support/stubDeckHub';
import type { PresentationState } from './types';
import { settle } from '../test-support/gate';

const deckId = '7Kq2abcdEFGH';
const paused = (overrides: Partial<PresentationState> = {}) =>
  presentationState({ timer: { state: 'paused', elapsedMs: 760000 }, ...overrides });

const status = (page: Page) => page.getByTestId('status');
const position = (page: Page) => page.getByTestId('position');

test('usePresentation joins with its client id, role, label and time zone, and is live after the join', async ({
  mount,
  page,
}) => {
  const hub = await stubDeckHub(page, { presentation: { state: presentationState() } });
  await mount(<PresentationHarness deckId={deckId} role="phone" label="Safari on iPhone" />);

  await expect(status(page)).toHaveText('live');
  await expect(position(page)).toHaveText('8.0');
  await expect(page.getByTestId('clock')).toHaveText('14:32');
  const timeZone = await page.evaluate(() => Intl.DateTimeFormat().resolvedOptions().timeZone);
  expect(hub.presentationJoins).toHaveLength(1);
  const [join] = hub.presentationJoins;
  expect(join).toMatchObject({
    deckId,
    role: 'phone',
    label: 'Safari on iPhone',
    timeZone,
    resume: null,
  });
  expect(join.clientId).toMatch(/^[0-9a-f-]{32,36}$/);
});

test('usePresentation is refused on a refused join and does not try again', async ({
  mount,
  page,
}) => {
  const hub = await stubDeckHub(page, {
    presentation: { state: presentationState(), refuse: true },
  });
  await mount(<PresentationHarness deckId={deckId} />);

  await expect(status(page)).toHaveText('refused');
  await expect(position(page)).toHaveText('');

  // Even a reconnect does not ask again.
  hub.drop();
  await expect.poll(() => hub.sockets).toBe(2);
  await settle(page, 300);
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await settle(page, 300);
  expect(hub.presentationJoins).toHaveLength(1);
  await expect(status(page)).toHaveText('refused');
});

test('usePresentation drops a stale seq within an epoch and applies a new epoch', async ({
  mount,
  page,
}) => {
  const hub = await stubDeckHub(page, { presentation: { state: presentationState() } });
  await mount(<PresentationHarness deckId={deckId} />);
  await expect(page.getByTestId('version')).toHaveText('p-3f9c2a/42');

  hub.pushState(presentationState({ seq: 41, slide: 2 }));
  hub.pushState(presentationState({ seq: 42, slide: 3 }));
  hub.pushState(presentationState({ seq: 43, slide: 9 }));
  await expect(position(page)).toHaveText('9.0');
  hub.pushState(presentationState({ seq: 40, slide: 4 }));
  await settle(page, 300);
  await expect(position(page)).toHaveText('9.0');

  // A restarted server starts a new epoch, with a lower seq.
  hub.pushState(presentationState({ epoch: 'p-77aa01', seq: 1, slide: 5 }));
  await expect(page.getByTestId('version')).toHaveText('p-77aa01/1');
  await expect(position(page)).toHaveText('5.0');
});

test('usePresentation ignores a late join result older than a broadcast it has applied', async ({
  mount,
  page,
}) => {
  const hub = await stubDeckHub(page, {
    presentation: { state: presentationState(), holdJoin: true },
  });
  await mount(<PresentationHarness deckId={deckId} />);
  await expect.poll(() => hub.presentationJoins.length).toBe(1);

  hub.pushState(presentationState({ seq: 50, slide: 10 }));
  await expect(position(page)).toHaveText('10.0');
  await expect(status(page)).toHaveText('connecting');
  hub.releasePresentationJoins();

  await expect(status(page)).toHaveText('live');
  await settle(page, 300);
  await expect(page.getByTestId('version')).toHaveText('p-3f9c2a/50');
  await expect(position(page)).toHaveText('10.0');
});

test('usePresentation applies a join result from a new epoch over an applied broadcast', async ({
  mount,
  page,
}) => {
  const hub = await stubDeckHub(page, {
    presentation: {
      state: presentationState({ epoch: 'p-new001', seq: 1, slide: 3 }),
      holdJoin: true,
    },
  });
  await mount(<PresentationHarness deckId={deckId} />);
  await expect.poll(() => hub.presentationJoins.length).toBe(1);

  hub.pushState(presentationState({ seq: 50, slide: 10 }));
  await expect(position(page)).toHaveText('10.0');
  hub.releasePresentationJoins();

  await expect(page.getByTestId('version')).toHaveText('p-new001/1');
  await expect(position(page)).toHaveText('3.0');
});

test('usePresentation update sends UpdatePresentation and shows the state it gets back', async ({
  mount,
  page,
}) => {
  const hub = await stubDeckHub(page, { presentation: { state: presentationState() } });
  await mount(<PresentationHarness deckId={deckId} />);
  await expect(status(page)).toHaveText('live');

  await page.getByTestId('next').click();

  await expect(position(page)).toHaveText('9.0');
  expect(hub.updates).toEqual([{ slide: 9, step: 0, black: false, skipDeepDives: false }]);
});

test('usePresentation lands on the step the server answers with and goes on from there', async ({
  mount,
  page,
}) => {
  const hub = await stubDeckHub(page, {
    presentation: { state: presentationState(), quizLeftAt: { slide: 9, step: 4 } },
  });
  await mount(<PresentationHarness deckId={deckId} />);
  await expect(status(page)).toHaveText('live');

  await page.getByTestId('next').click();
  await expect(position(page)).toHaveText('9.4');
  await page.getByTestId('forward').click();

  await expect(position(page)).toHaveText('9.5');
  expect(hub.updates.map((update) => [update.slide, update.step])).toEqual([
    [9, 0],
    [9, 5],
  ]);
});

test('usePresentation update does nothing until it is live', async ({ mount, page }) => {
  const hub = await stubDeckHub(page, {
    presentation: { state: presentationState(), holdJoin: true },
  });
  await mount(<PresentationHarness deckId={deckId} />);
  await expect.poll(() => hub.presentationJoins.length).toBe(1);
  hub.pushState(presentationState({ seq: 43 }));
  await expect(position(page)).toHaveText('8.0');

  await page.getByTestId('next').click();
  await settle(page, 300);

  expect(hub.updates).toEqual([]);
  await expect(position(page)).toHaveText('8.0');
});

test('usePresentation timer pause sends SetTimer', async ({ mount, page }) => {
  const hub = await stubDeckHub(page, { presentation: { state: presentationState() } });
  await mount(<PresentationHarness deckId={deckId} />);
  await expect(status(page)).toHaveText('live');

  await page.getByTestId('pause').click();

  await expect(page.getByTestId('timer')).toHaveText('paused');
  expect(hub.timers).toEqual(['pause']);
});

test('usePresentation elapsed advances while the timer runs and not while it is paused', async ({
  mount,
  page,
}) => {
  await page.clock.install();
  const hub = await stubDeckHub(page, { presentation: { state: presentationState() } });
  await mount(<PresentationHarness deckId={deckId} />);
  await expect(status(page)).toHaveText('live');
  await expect(page.getByTestId('elapsed')).toHaveText(/^12:4[01]$/);

  await page.clock.runFor(5000);
  await expect(page.getByTestId('elapsed')).toHaveText(/^12:4[56]$/);

  hub.pushState(paused({ seq: 43 }));
  await expect(page.getByTestId('elapsed')).toHaveText('12:40');
  await page.clock.runFor(5000);
  await expect(page.getByTestId('elapsed')).toHaveText('12:40');
});

test('usePresentation clockMinutes advances a minute after a minute has passed', async ({
  mount,
  page,
}) => {
  await page.clock.install();
  const hub = await stubDeckHub(page, { presentation: { state: presentationState() } });
  await mount(<PresentationHarness deckId={deckId} />);
  await expect(status(page)).toHaveText('live');
  await expect(page.getByTestId('clock')).toHaveText('14:32');

  // The stub sends no pings, so a state goes out before each 30 s of clock, or SignalR's server timeout drops it.
  await page.clock.runFor(25_000);
  hub.pushState(presentationState({ seq: 43 }));
  await expect(page.getByTestId('version')).toHaveText('p-3f9c2a/43');
  await page.clock.runFor(25_000);
  hub.pushState(presentationState({ seq: 44 }));
  await expect(page.getByTestId('version')).toHaveText('p-3f9c2a/44');
  // The clock carries whole minutes (D6), so 50 s on it still reads 14:32.
  await expect(page.getByTestId('clock')).toHaveText('14:32');

  await page.clock.runFor(10_000);
  await expect(page.getByTestId('clock')).toHaveText('14:33');
  await expect(status(page)).toHaveText('live');
  expect(hub.presentationJoins).toHaveLength(1);
});

test('usePresentation shows reconnecting after a drop, then rejoins resuming from the last state', async ({
  mount,
  page,
}) => {
  const hub = await stubDeckHub(page, { presentation: { state: paused(), holdJoin: true } });
  await mount(<PresentationHarness deckId={deckId} />);
  await expect.poll(() => hub.presentationJoins.length).toBe(1);
  hub.releasePresentationJoins();
  await expect(status(page)).toHaveText('live');
  hub.pushState(paused({ seq: 43, slide: 10, step: 1, black: true, skipDeepDives: true }));
  await expect(position(page)).toHaveText('10.1');

  hub.drop();

  await expect(status(page)).toHaveText('reconnecting');
  await expect.poll(() => hub.presentationJoins.length).toBe(2);
  expect(hub.presentationJoins[1].resume).toEqual({
    slide: 10,
    step: 1,
    black: true,
    skipDeepDives: true,
    timer: { state: 'paused', elapsedMs: 760000 },
  });
  expect(hub.presentationJoins[1].clientId).toBe(hub.presentationJoins[0].clientId);
  hub.releasePresentationJoins();
  await expect(status(page)).toHaveText('live');
});

test('usePresentation resumes a running timer from the time it shows', async ({ mount, page }) => {
  const hub = await stubDeckHub(page, { presentation: { state: presentationState() } });
  await mount(<PresentationHarness deckId={deckId} />);
  await expect(status(page)).toHaveText('live');

  hub.drop();

  await expect.poll(() => hub.presentationJoins.length).toBe(2);
  const resume = hub.presentationJoins[1].resume as { timer: { state: string; elapsedMs: number } };
  expect(resume.timer.state).toBe('running');
  expect(resume.timer.elapsedMs).toBeGreaterThanOrEqual(760000);
});

// The presenter window and the phone's speaker mode both rejoin through this hook.
for (const role of ['presenter', 'phone'] as const) {
  test(`usePresentation resumes a running timer with a whole number of milliseconds as ${role}`, async ({
    mount,
    page,
  }) => {
    // The hub's elapsedMs is a whole number (P1), and a fraction fails the join. performance.now() has a fraction of a
    // millisecond on a real page, but Playwright's clock keeps whole ones, so from 2 s on the paused clock this page's
    // performance.now() reads 0.4 ms later: the time since the state that arrived at 1 s has a fraction.
    await page.clock.install({ time: 0 });
    await page.addInitScript(() => {
      const now = performance.now.bind(performance);
      performance.now = () => {
        const t = now();
        return t >= 2000 ? t + 0.4 : t;
      };
    });
    const hub = await stubDeckHub(page, { presentation: { state: presentationState() } });
    await page.clock.pauseAt(1000);
    await mount(<PresentationHarness deckId={deckId} role={role} />);
    await expect(status(page)).toHaveText('live');
    await page.clock.runFor(4415);
    await expect(page.getByTestId('elapsed')).toHaveText('12:44');

    hub.drop();
    await expect(status(page)).toHaveText('reconnecting');
    // The reconnect's first attempt waits 0 ms, on the paused clock.
    await page.clock.runFor(1);

    await expect.poll(() => hub.presentationJoins.length).toBe(2);
    expect(hub.presentationJoins[1]).toMatchObject({
      role,
      resume: { timer: { state: 'running', elapsedMs: 764416 } },
    });
    await expect(status(page)).toHaveText('live');
    await expect(page.getByTestId('elapsed')).toHaveText('12:44');
  });
}

test('usePresentation rejoins when the page becomes visible again', async ({ mount, page }) => {
  const hub = await stubDeckHub(page, { presentation: { state: presentationState() } });
  await mount(<PresentationHarness deckId={deckId} />);
  await expect(status(page)).toHaveText('live');

  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));

  await expect.poll(() => hub.presentationJoins.length).toBe(2);
  expect(hub.presentationJoins[1].resume).toMatchObject({ slide: 8, step: 0 });
  await expect(status(page)).toHaveText('live');
});

test('usePresentation shares one WebSocket with useDeckRealtime on the same page', async ({
  mount,
  page,
}) => {
  const hub = await stubDeckHub(page, { presentation: { state: presentationState() } });
  await mount(<PresentationHarness deckId={deckId} followDeck />);

  await expect(status(page)).toHaveText('live');
  await expect.poll(() => hub.joined).toEqual([deckId]);
  await settle(page, 300);
  expect(hub.sockets).toBe(1);
  expect(hub.presentationJoins).toHaveLength(1);
});

test('usePresentation leaves the presentation when it unmounts while the page keeps the connection', async ({
  mount,
  page,
}) => {
  const hub = await stubDeckHub(page, { presentation: { state: presentationState() } });
  const component = await mount(<PresentationHarness deckId={deckId} followDeck />);
  await expect(status(page)).toHaveText('live');
  await expect.poll(() => hub.joined).toEqual([deckId]);

  await component.update(<PresentationHarness deckId={deckId} followDeck present={false} />);

  await expect.poll(() => hub.leaves).toEqual([deckId]);
  await settle(page, 300);
  expect(hub.sockets).toBe(1);
  expect(hub.leftDecks).toEqual([]);
});

test('usePresentation does not leave a presentation whose join was refused', async ({
  mount,
  page,
}) => {
  const hub = await stubDeckHub(page, {
    presentation: { state: presentationState(), refuse: true },
  });
  const component = await mount(<PresentationHarness deckId={deckId} followDeck />);
  await expect(status(page)).toHaveText('refused');
  await expect.poll(() => hub.joined).toEqual([deckId]);

  await component.update(<PresentationHarness deckId={deckId} followDeck present={false} />);

  await settle(page, 300);
  expect(hub.leaves).toEqual([]);
  expect(hub.sockets).toBe(1);
});

test('usePresentation keeps the presentation when the deck events stop, and the page leaves the deck', async ({
  mount,
  page,
}) => {
  const hub = await stubDeckHub(page, { presentation: { state: presentationState() } });
  const component = await mount(<PresentationHarness deckId={deckId} followDeck />);
  await expect(status(page)).toHaveText('live');
  await expect.poll(() => hub.joined).toEqual([deckId]);

  await component.update(<PresentationHarness deckId={deckId} followDeck={false} />);

  await expect.poll(() => hub.leftDecks).toEqual([deckId]);
  await settle(page, 300);
  expect(hub.leaves).toEqual([]);
  expect(hub.sockets).toBe(1);
  await expect(status(page)).toHaveText('live');
});

test('usePresentation retries a join that fails with a server error until it is live', async ({
  mount,
  page,
}) => {
  const hub = await stubDeckHub(page, { presentation: { state: presentationState() } });
  hub.fail('JoinPresentation', 'Something broke');
  await mount(<PresentationHarness deckId={deckId} />);

  await expect(status(page)).toHaveText('live');
  expect(hub.presentationJoins).toHaveLength(2);
  await expect(position(page)).toHaveText('8.0');
});

test('usePresentation joins again when the page becomes visible after a failed join', async ({
  mount,
  page,
}) => {
  // The clock is paused, so the 2-second retry cannot fire before the visibility event.
  await page.clock.install({ time: 0 });
  const hub = await stubDeckHub(page, { presentation: { state: presentationState() } });
  await page.clock.pauseAt(1000);
  hub.fail('JoinPresentation', 'Something broke', { sticky: true });
  await mount(<PresentationHarness deckId={deckId} />);
  // The first join fails and the immediate retry (0 ms) fails; the next retry waits 2 seconds, which never comes.
  await expect.poll(() => hub.presentationJoins.length).toBe(1);
  await page.clock.runFor(1);
  await expect.poll(() => hub.presentationJoins.length).toBe(2);
  await expect(status(page)).toHaveText('connecting');
  hub.stopFailing('JoinPresentation');

  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));

  await expect(status(page)).toHaveText('live');
  expect(hub.presentationJoins).toHaveLength(3);
});

test('usePresentation does not join again after a retry was pending when a join succeeded', async ({
  mount,
  page,
}) => {
  await page.clock.install({ time: 0 });
  const hub = await stubDeckHub(page, {
    presentation: { state: presentationState(), holdJoin: true },
  });
  await page.clock.pauseAt(1000);
  await mount(<PresentationHarness deckId={deckId} />);
  await expect.poll(() => hub.presentationJoins.length).toBe(1);
  // A second join starts while the first is still unanswered, and fails: it schedules a retry (0 ms, paused).
  hub.fail('JoinPresentation', 'Something broke');
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect.poll(() => hub.presentationJoins.length).toBe(2);
  await page.waitForTimeout(300); // real time: the page's clock is paused

  // The first join is answered: live, and the pending retry must not fire. (Under 30 s, or SignalR's keep-alive drops the silent stub.)
  hub.releasePresentationJoins();
  await expect(status(page)).toHaveText('live');
  await page.clock.runFor(5000);
  await page.waitForTimeout(300); // real time: the page's clock is paused

  expect(hub.presentationJoins).toHaveLength(2);
  await expect(status(page)).toHaveText('live');
});

test('usePresentation update rejects with the hub error when the hub fails the call', async ({
  mount,
  page,
}) => {
  const hub = await stubDeckHub(page, { presentation: { state: presentationState() } });
  await mount(<PresentationHarness deckId={deckId} />);
  await expect(status(page)).toHaveText('live');
  hub.fail('UpdatePresentation', 'Not presenting');

  await page.getByTestId('next').click();

  await expect(page.getByTestId('error')).toHaveText(/HubException: Not presenting$/);
  await expect(position(page)).toHaveText('8.0');
  expect(hub.updates).toHaveLength(1);
});

test('usePresentation is refused when a rejoin is refused mid-talk', async ({ mount, page }) => {
  const hub = await stubDeckHub(page, { presentation: { state: presentationState() } });
  await mount(<PresentationHarness deckId={deckId} />);
  await expect(status(page)).toHaveText('live');

  hub.refuseJoins(true);
  hub.drop();

  await expect(status(page)).toHaveText('refused');
  expect(hub.presentationJoins).toHaveLength(2);
});

// SW-614: the countdown is stamped where a state arrives, and handed back with what is left of it.
const counting = (label: string, overrides: Partial<PresentationState> = {}) =>
  presentationState({ countdown: runningWith(90_000, { label }), ...overrides });
const countdown = (page: Page) => page.getByTestId('countdown');
const stamped = (page: Page) => page.getByTestId('countdown-stamped');

test('usePresentation stamps a countdown from a join and from a push, and an older seq never replaces it', async ({
  mount,
  page,
}) => {
  const hub = await stubDeckHub(page, { presentation: { state: counting('joined') } });
  await mount(<PresentationHarness deckId={deckId} />);
  await expect(countdown(page)).toHaveText('running joined');
  await expect(stamped(page)).toHaveText('number');

  hub.pushState(counting('pushed', { seq: 43 }));
  await expect(countdown(page)).toHaveText('running pushed');
  await expect(stamped(page)).toHaveText('number');

  hub.pushState(counting('older', { seq: 42 }));
  hub.pushState(counting('newer', { seq: 44 }));
  await expect(countdown(page)).toHaveText('running newer');
});

test('usePresentation setCountdown sends the request and stamps the state it gets back', async ({
  mount,
  page,
}) => {
  const hub = await stubDeckHub(page, {
    presentation: { state: presentationState({ countdown: pausedCountdown() }) },
  });
  await mount(<PresentationHarness deckId={deckId} />);
  await expect(countdown(page)).toHaveText('paused Lab 1');
  await expect(stamped(page)).toHaveText('');
  hub.setCountdownReply(runningWith(90_000, { label: 'answered' }));

  await page.getByTestId('countdown-pause').click();

  await expect(countdown(page)).toHaveText('running answered');
  await expect(stamped(page)).toHaveText('number');
  expect(hub.countdowns).toEqual([{ command: 'pause', key: COUNTDOWN_KEY }]);
});

test('usePresentation setCountdown does nothing until it is live', async ({ mount, page }) => {
  const hub = await stubDeckHub(page, {
    presentation: { state: presentationState(), holdJoin: true },
  });
  await mount(<PresentationHarness deckId={deckId} />);
  await expect.poll(() => hub.presentationJoins.length).toBe(1);

  await page.getByTestId('countdown-pause').click();
  await settle(page, 300);

  expect(hub.countdowns).toEqual([]);
});

for (const [message, shown] of [
  ['Not presenting', /HubException: Not presenting$/],
  ['not_in_control', ''],
] as const) {
  test(`usePresentation setCountdown on ${message} shows ${shown === '' ? 'no error' : 'the error'}`, async ({
    mount,
    page,
  }) => {
    const hub = await stubDeckHub(page, { presentation: { state: presentationState() } });
    await mount(<PresentationHarness deckId={deckId} />);
    await expect(status(page)).toHaveText('live');
    hub.fail('SetCountdown', message);

    await page.getByTestId('countdown-pause').click();

    await expect.poll(() => hub.countdowns.length).toBe(1);
    await settle(page, 300);
    await expect(page.getByTestId('error')).toHaveText(shown);
  });
}

test('usePresentation setWheel sends the command and the key, and an index only when given', async ({
  mount,
  page,
}) => {
  const hub = await stubDeckHub(page, { presentation: { state: presentationState() } });
  await mount(<PresentationHarness deckId={deckId} />);
  await expect(status(page)).toHaveText('live');

  await page.getByTestId('wheel-spin').click();
  // Index 0 is given, so it is sent.
  await page.getByTestId('wheel-take-off').click();

  await expect.poll(() => hub.wheels.length).toBe(2);
  expect(hub.wheels).toStrictEqual([
    { command: 'spin', key: 'slide-key' },
    { command: 'takeOff', key: 'slide-key', index: 0 },
  ]);
});

test('usePresentation resumes a running countdown with what is left now, not when it arrived', async ({
  mount,
  page,
}) => {
  await page.clock.install();
  const hub = await stubDeckHub(page, { presentation: { state: counting('Lab 1') } });
  await mount(<PresentationHarness deckId={deckId} />);
  await expect(status(page)).toHaveText('live');
  await page.clock.runFor(30_000);

  hub.drop();
  await page.clock.runFor(1000);

  await expect.poll(() => hub.presentationJoins.length).toBe(2);
  const resume = hub.presentationJoins[1].resume as { countdown: Record<string, unknown> };
  const left = resume.countdown.leftMs as number;
  expect(left).toBeGreaterThan(40_000);
  expect(left).toBeLessThanOrEqual(60_000);
  expect(Number.isInteger(left)).toBe(true);
  expect(resume.countdown).not.toHaveProperty('clock');
  expect(resume.countdown).toMatchObject({ key: COUNTDOWN_KEY, state: 'running', setMs: 1500000 });
});

const wheel = (page: Page) => page.getByTestId('wheel');
const wheelStamped = (page: Page) => page.getByTestId('wheel-stamped');

test('usePresentation stamps a wheel’s spin from a join, a push and the answer to a call', async ({
  mount,
  page,
}) => {
  const hub = await stubDeckHub(page, {
    presentation: { state: presentationState({ wheel: spinningWheel() }) },
  });
  await mount(<PresentationHarness deckId={deckId} />);
  await expect(wheel(page)).toHaveText('3 on, spinning');
  await expect(wheelStamped(page)).toHaveText('number');

  hub.pushState(presentationState({ wheel: readyWheel(), seq: 43 }));
  await expect(wheel(page)).toHaveText('4 on, still');
  hub.pushState(presentationState({ wheel: spinningWheel(), seq: 44 }));
  await expect(wheelStamped(page)).toHaveText('number');

  // From a wheel with no spin, so only the answer to the call can bring the stamped one.
  hub.pushState(presentationState({ wheel: readyWheel(), seq: 45 }));
  await expect(wheel(page)).toHaveText('4 on, still');
  hub.setWheelReply(spinningWheel());
  await page.getByTestId('wheel-spin').click();

  await expect(wheel(page)).toHaveText('3 on, spinning');
  await expect(wheelStamped(page)).toHaveText('number');
});

test('usePresentation lands a spin when a rejoin answers the same seq without it', async ({
  mount,
  page,
}) => {
  const hub = await stubDeckHub(page, {
    presentation: { state: presentationState({ wheel: spinningWheel(), seq: 42 }) },
  });
  await mount(<PresentationHarness deckId={deckId} />);
  await expect(wheel(page)).toHaveText('3 on, spinning');

  // Not newer, so the window ignores the push; the stub answers the next join with it.
  hub.pushState(presentationState({ wheel: { ...landedWheel(), on: 2 }, seq: 42 }));
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));

  // The spin is over, and nothing else was taken.
  await expect(wheel(page)).toHaveText('3 on, still');
});
