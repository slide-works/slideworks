import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import type { DeckPlayView } from '../api/types';
import type { LiveView } from '../live/liveView';
import type { PresentationState } from '../presentation/types';
import { JoinProvider } from '../slides/JoinContext';
import { runningWith, slideTimer } from '../test-support/fixtures/countdown';
import { guestView } from '../test-support/fixtures/guestStates';
import { presentationState } from '../test-support/fixtures/presenting';
import { deckPlay } from '../test-support/fixtures/screens';
import { PHONE } from '../test-support/phone';
import { stubDeckHub, type StubPresentationState } from '../test-support/stubDeckHub';
import { AudienceFollower } from './AudienceFollower';
import { Player } from './Player';

// The big screen's chime in the player (SW-614 C7, D10). The browser's AudioContext is a fake that counts, and the
// page's clock is held still and moved by hand.

const CHIME = { ...slideTimer(), chime: true, limitMs: 10_000 };
const withTimer = (timer: typeof CHIME | undefined): DeckPlayView => ({
  ...deckPlay,
  slides: Array.from({ length: 3 }, (_, i) => ({
    ...deckPlay.slides[1],
    number: i + 1,
    ...(i === 1 && timer && { timer }),
  })),
});
const deck = withTimer(CHIME);

type Sound = { allowed: boolean; contexts: number; notes: number };

async function setUp(page: Page, allowed = true) {
  await page.addInitScript((start) => {
    const sound = { allowed: start, contexts: 0, notes: 0 };
    class FakeAudioContext extends EventTarget {
      state = 'suspended';
      currentTime = 0;
      destination = {};
      constructor() {
        super();
        sound.contexts += 1;
      }
      resume() {
        if (!sound.allowed) return new Promise<void>(() => {});
        this.state = 'running';
        return Promise.resolve();
      }
      close() {
        return Promise.resolve();
      }
      createOscillator() {
        return {
          frequency: { value: 0 },
          connect: () => {},
          start: () => (sound.notes += 1),
          stop: () => {},
        };
      }
      createGain() {
        const ramp = () => {};
        return {
          gain: {
            setValueAtTime: ramp,
            linearRampToValueAtTime: ramp,
            exponentialRampToValueAtTime: ramp,
          },
          connect: () => {},
        };
      }
    }
    Object.assign(window, { AudioContext: FakeAudioContext, sound });
  }, allowed);
  await page.reload();
  await page.clock.install({ time: 0 });
  await page.clock.pauseAt(1000);
  await page.evaluate(() => (window.location.hash = '#2'));
}

const sound = (page: Page) => page.evaluate(() => (window as unknown as { sound: Sound }).sound);
// Two notes make one chime.
const chimes = async (page: Page) => (await sound(page)).notes / 2;
const allow = (page: Page) =>
  page.evaluate(() => ((window as unknown as { sound: Sound }).sound.allowed = true));
const notice = (page: Page) => page.getByTestId('player-chime-blocked');

// The room on slide 3, blacked out, with slide 2's countdown this far from zero.
const room = (leftMs: number): StubPresentationState => {
  const state: PresentationState = presentationState({
    deckId: deck.id,
    slide: 3,
    step: 0,
    black: true,
    connected: [{ clientId: 'k-1', role: 'presenter', label: 'Laptop' }],
    countdown: runningWith(leftMs, { chime: true }),
  });
  return { ...state, seq: undefined };
};

test('AudienceFollower_WhenAnotherSlidesTimeRunsOutBehindABlackout_ShouldChimeOnce', async ({
  mount,
  page,
}) => {
  await setUp(page);
  const hub = await stubDeckHub(page, { presentation: { state: room(3000) } });

  await mount(<AudienceFollower deck={deck} />);
  await expect(page.getByTestId('blackout')).toBeVisible();
  await expect.poll(() => hub.soundReports).toEqual([false]);
  await page.clock.runFor(4000);
  await expect.poll(() => chimes(page)).toBe(1);
  await page.clock.runFor(4000);

  expect(await chimes(page)).toBe(1);
  await expect(notice(page)).toHaveCount(0);
});

test('AudienceFollower_WhenBlocked_ShouldReportItOnEveryJoinAndAgainOnceClicked', async ({
  mount,
  page,
}) => {
  await setUp(page, false);
  const hub = await stubDeckHub(page, { presentation: { state: room(600_000) } });
  await mount(<AudienceFollower deck={deck} />);
  await expect.poll(() => hub.presentationJoins.length).toBe(1);
  await page.clock.runFor(1000);
  await expect.poll(() => hub.soundReports).toEqual([true]);

  hub.drop();
  await expect
    .poll(async () => {
      await page.clock.runFor(1000);
      return hub.soundReports;
    })
    .toEqual([true, true]);
  await allow(page);
  await page.getByTestId('player').click({ position: { x: 5, y: 5 } });

  await expect.poll(() => hub.soundReports).toEqual([true, true, false]);
  // In the room, the presenter's screens say it, not this one.
  await expect(notice(page)).toHaveCount(0);
});

test('AudienceFollower_WhenOpenedAfterZero_ShouldNotChime', async ({ mount, page }) => {
  await setUp(page);
  const hub = await stubDeckHub(page, { presentation: { state: room(0) } });

  await mount(<AudienceFollower deck={deck} />);
  await expect.poll(() => hub.soundReports).toEqual([false]);
  await page.clock.runFor(4000);

  expect(await chimes(page)).toBe(0);
});

test('Player_WhenTheOwnersPlayerIsLive_ShouldReportAndChime', async ({ mount, page }) => {
  await setUp(page);
  const live: LiveView = {
    sessionId: 'session-1',
    code: deckPlay.join.code,
    codeLabel: deckPlay.join.codeLabel,
    joinUrl: deckPlay.join.joinUrl,
    hostLabel: deckPlay.join.hostLabel,
    live: true,
    joinedCount: 0,
    joinBar: false,
    captions: false,
    screenCaptions: { language: null, languages: [] },
    readingIn: null,
  };
  await page.route(`**/api/decks/${deck.id}/live`, (route) => route.fulfill({ json: live }));
  const hub = await stubDeckHub(page, {
    presentation: { state: room(3000) },
    audience: { state: guestView('live').state },
  });

  await mount(
    <JoinProvider deckId={deck.id} join={{ ...deckPlay.join, live: true }} owner>
      <Player deck={deck} />
    </JoinProvider>,
  );
  await expect.poll(() => hub.soundReports).toEqual([false]);
  await page.clock.runFor(4000);

  await expect.poll(() => chimes(page)).toBe(1);
});

test('Player_WhenAloneAndBlocked_ShouldAskForAClickAndThenChime', async ({ mount, page }) => {
  await setUp(page, false);
  await mount(<Player deck={deck} />);
  await page.clock.runFor(1000);
  await expect(notice(page)).toHaveText('Click once so the chime can play.');

  await allow(page);
  await page.getByTestId('player').click({ position: { x: 5, y: 5 } });
  await expect(notice(page)).toHaveCount(0);
  await page.clock.runFor(10_000);

  await expect.poll(() => chimes(page)).toBe(1);
});

test('Player_WhenAnEditTakesTheOnlyTimerWhileCountingAlone_ShouldNotChime', async ({
  mount,
  page,
}) => {
  await setUp(page);
  const player = await mount(<Player deck={deck} />);
  await page.clock.runFor(1000);

  await player.update(<Player deck={withTimer(undefined)} />);
  await page.clock.runFor(12_000);

  expect(await chimes(page)).toBe(0);
});

test('Player_WhenTheDeckHasNoChime_ShouldAskForNoAudio', async ({ mount, page }) => {
  await setUp(page, false);
  await mount(<Player deck={withTimer({ ...CHIME, chime: false })} />);
  await page.clock.runFor(12_000);

  expect((await sound(page)).contexts).toBe(0);
  await expect(notice(page)).toHaveCount(0);
});

test('Player_WhenTheViewerDoesNotOwnTheDeck_ShouldAskForNoAudio', async ({ mount, page }) => {
  await setUp(page, false);
  await mount(<Player deck={{ ...deck, isOwner: false }} />);
  await page.clock.runFor(12_000);

  expect((await sound(page)).contexts).toBe(0);
  await expect(notice(page)).toHaveCount(0);
});

test.describe('on a phone', () => {
  test.use(PHONE);

  test('Player_WhenOnAPhone_ShouldAskForNoAudio', async ({ mount, page }) => {
    await setUp(page, false);
    await mount(<Player deck={deck} />);
    await page.clock.runFor(12_000);

    expect((await sound(page)).contexts).toBe(0);
    await expect(notice(page)).toHaveCount(0);
  });
});
