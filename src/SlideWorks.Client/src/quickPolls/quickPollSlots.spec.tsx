import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import type { DeckPlaySlide } from '../api/types';
import { AppRoutes } from '../AppRoutes';
import { COUNTDOWN_PANEL_TEST_IDS } from '../countdown/presenter/testIds';
import { COUNTDOWN_STRIP_TEST_IDS } from '../countdown/remote/testIds';
import { POLL_PANEL_TEST_IDS, POLL_STRIP_TEST_IDS } from '../polls/testIds';
import { JoinProvider } from '../slides/JoinContext';
import { PollScreenLive } from '../slides/PollScreenLive';
import { SlideRenderer } from '../slides/SlideRenderer';
import type { SlideDeck } from '../slides/slots';
import { runningWith } from '../test-support/fixtures/countdown';
import { lookViewOf } from '../test-support/fixtures/lookViewOf';
import { presentationControl, presentationState } from '../test-support/fixtures/presenting';
import { quickPollControl } from '../test-support/fixtures/quickPollStates';
import { fontsLoaded, PHONE, SMALL_PHONE } from '../test-support/phone';
import { settle } from '../test-support/gate';
import {
  OWN_POLL_SLIDE,
  PLAIN_SLIDE,
  quickPollHarness,
  type QuickPollHarnessOptions,
} from '../test-support/QuickPollHarness';
import { QUICK_POLL_TEST_IDS as IDS } from './testIds';

// SW-619's places for quick polls: the slots, the P key and the rule by id (C3, C6, C7). The parts in the slots are
// each tested by their own specs.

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

const askTool = (page: Page) => page.getByTestId(IDS.presenterAsk);
const reason = (page: Page) => page.getByTestId(IDS.presenterAskReason);
const count = (page: Page) => page.getByTestId('presenter-count');
const actions = (quick: { calls: { action: string }[] }) =>
  quick.calls.map((call) => call.action).filter((action) => action !== 'read');

test('P opens the menu on a plain slide, and the keys below it do nothing', async ({
  mount,
  page,
}) => {
  const quick = await open(page, mount);
  await expect(askTool(page)).not.toHaveAttribute('aria-disabled', 'true');
  await expect(page.getByTestId(IDS.menu)).toHaveCount(0);

  await page.keyboard.press('p');
  await expect(page.getByTestId(IDS.menu)).toBeAttached();
  await expect(askTool(page)).toHaveAttribute('aria-pressed', 'true');

  // 7 is a digit the menu takes no preset for (1 to 6 are its own).
  for (const key of ['ArrowRight', '7', 'Enter', 'b', 'n']) await page.keyboard.press(key);
  await settle(page, 300);
  await expect(count(page)).toHaveText(`${PLAIN_SLIDE} / 16`);
  await expect(page.getByTestId('typed-slide')).toHaveCount(0);
  expect(quick.hub.updates).toEqual([]);

  await page.keyboard.press('Escape');
  await expect(page.getByTestId(IDS.menu)).toHaveCount(0);
  await expect(askTool(page)).toBeFocused();
  // And the window's keys are back.
  await page.keyboard.press('ArrowRight');
  await expect.poll(() => quick.hub.updates.length).toBe(1);
});

test('P closes an open quick poll, and does nothing while its result shows', async ({
  mount,
  page,
}) => {
  const quick = await open(page, mount, {
    current: quickPollControl('yesNo', 'open', { slide: PLAIN_SLIDE }),
  });
  await expect(page.getByTestId(IDS.panel)).toBeAttached();

  await page.keyboard.press('p');
  await expect.poll(() => quick.current()?.phase).toBe('closed');
  await expect(reason(page)).toHaveText('A quick poll is showing');
  await expect(page.getByTestId(IDS.panel)).toBeAttached();

  await page.keyboard.press('p');
  await settle(page, 300);
  await expect(page.getByTestId(IDS.menu)).toHaveCount(0);
  expect(actions(quick)).toEqual(['close']);
});

test("P on a poll slide still belongs to that slide's poll", async ({ mount, page }) => {
  const quick = await open(page, mount, { slide: OWN_POLL_SLIDE });
  await expect(page.getByTestId(POLL_PANEL_TEST_IDS.state)).toHaveText('Open');

  await page.keyboard.press('p');
  await expect(page.getByTestId(POLL_PANEL_TEST_IDS.state)).toHaveText('Closed');
  expect(quick.polls.calls.filter((c) => c.call === 'close')).toHaveLength(1);
  await expect(page.getByTestId(IDS.menu)).toHaveCount(0);
  expect(actions(quick)).toEqual([]);
});

test('a dismissed view removes the poll, and an older view after it does not bring it back', async ({
  mount,
  page,
}) => {
  const quick = await open(page, mount);
  const shown = quick.push(quickPollControl('yesNo', 'open', { slide: PLAIN_SLIDE }));
  await expect(page.getByTestId(IDS.panel)).toBeAttached();
  await expect(page.getByTestId(IDS.overlay)).toBeAttached();

  quick.dismiss();
  await expect(page.getByTestId(IDS.panel)).toHaveCount(0);
  await expect(page.getByTestId(IDS.overlay)).toHaveCount(0);

  // The same poll again, older and then newer than the dismissal: gone for good.
  quick.hub.pushAudienceEvent({ type: 'pollControl', control: shown } as never);
  quick.hub.pushAudienceEvent({
    type: 'pollControl',
    control: { ...shown, seq: 1_000_000 },
  } as never);
  await settle(page, 300);
  await expect(page.getByTestId(IDS.panel)).toHaveCount(0);
  await expect(page.getByTestId(IDS.overlay)).toHaveCount(0);
});

test("a late dismissal leaves the slide's own poll in place", async ({ mount, page }) => {
  const quick = await open(page, mount, { slide: OWN_POLL_SLIDE });
  await expect(page.getByTestId(POLL_PANEL_TEST_IDS.state)).toHaveText('Open');
  const gone = quickPollControl('yesNo', 'open', { slide: OWN_POLL_SLIDE, seq: 1_000_000 });

  quick.hub.pushAudienceEvent({
    type: 'pollControl',
    control: { ...gone, quick: { ...gone.quick!, dismissed: true } },
  } as never);
  await settle(page, 300);
  await expect(page.getByTestId(POLL_PANEL_TEST_IDS.state)).toHaveText('Open');
  await expect(page.getByTestId(IDS.panel)).toHaveCount(0);
});

const OFF = [
  {
    when: 'the slide has its own question',
    options: { slide: OWN_POLL_SLIDE },
    says: 'This slide has its own question',
  },
  { when: 'the deck is not live', options: { live: false }, says: 'Go live to ask the room' },
  {
    when: 'a quick poll shows',
    options: { current: quickPollControl('yesNo', 'open', { slide: PLAIN_SLIDE }) },
    says: 'A quick poll is showing',
  },
  {
    when: 'its result shows',
    options: { current: quickPollControl('yesNo', 'closed', { slide: PLAIN_SLIDE }) },
    says: 'A quick poll is showing',
  },
];

for (const { when, options, says } of OFF) {
  test(`Ask the room is off with its reason while ${when}: presenter window`, async ({
    mount,
    page,
  }) => {
    await open(page, mount, options);
    await expect(askTool(page)).toHaveAttribute('aria-disabled', 'true');
    await expect(askTool(page)).toHaveAccessibleDescription(says);
    await askTool(page).click({ force: true });
    await settle(page, 200);
    await expect(page.getByTestId(IDS.menu)).toHaveCount(0);
  });

  test.describe(() => {
    test.use(PHONE);

    test(`Ask the room is off with its reason while ${when}: remote`, async ({ mount, page }) => {
      await open(page, mount, { ...options, screen: 'remote' });
      const button = page.getByTestId(IDS.remoteAsk);
      await expect(button).toHaveAttribute('aria-disabled', 'true');
      await expect(button).toHaveAccessibleDescription(says);
      await button.click({ force: true });
      await settle(page, 200);
      await expect(page.getByTestId(IDS.sheet)).toHaveCount(0);
    });
  });
}

test('the slots mount in the presenter window: menu, panel and overlay', async ({
  mount,
  page,
}) => {
  const quick = await open(page, mount);
  await askTool(page).click();
  await expect(page.getByTestId(IDS.menu)).toBeAttached();
  await askTool(page).click();
  await expect(page.getByTestId(IDS.menu)).toHaveCount(0);
  await expect(askTool(page)).toBeFocused();

  quick.push(quickPollControl('rating', 'open', { slide: PLAIN_SLIDE }));
  await expect(page.getByTestId(IDS.panel)).toBeAttached();
  await expect(page.getByTestId('presenter-now').getByTestId(IDS.overlay)).toHaveCount(1);
  await expect(page.getByTestId(POLL_PANEL_TEST_IDS.panel)).toHaveCount(0);
});

test('a running countdown and a quick poll both have their panel', async ({ mount, page }) => {
  await open(page, mount, {
    current: quickPollControl('yesNo', 'open', { slide: PLAIN_SLIDE }),
    state: { countdown: runningWith(90_000) },
  });
  await expect(page.getByTestId(IDS.panel)).toBeAttached();
  await expect(page.getByTestId(COUNTDOWN_PANEL_TEST_IDS.panel)).toBeVisible();
});

// The presenter is going on: Space moves the talk, as after a slide's own poll.
test('a poll that goes with focus in its panel leaves it on the window', async ({
  mount,
  page,
}) => {
  const quick = await open(page, mount, {
    current: quickPollControl('yesNo', 'closed', { slide: PLAIN_SLIDE }),
  });
  await page.getByTestId(IDS.panel).focus();
  quick.dismiss();
  await expect(page.getByTestId(IDS.panel)).toHaveCount(0);
  await expect(page.getByTestId('presenter-page')).toBeFocused();
  await page.keyboard.press(' ');
  await expect.poll(() => quick.hub.updates.length).toBe(1);
  await expect(page.getByTestId(IDS.menu)).toHaveCount(0);
});

// Focus that was in what a move takes away goes to the page, so Space moves the talk and presses nothing.
for (const [to, from] of [
  ['a plain slide', PLAIN_SLIDE + 2],
  ['a slide with its own poll', OWN_POLL_SLIDE - 1],
] as const) {
  test(`after a move from the focused panel to ${to}, Space moves the talk`, async ({
    mount,
    page,
  }) => {
    const quick = await open(page, mount, {
      slide: from,
      current: quickPollControl('yesNo', 'open', { slide: from }),
    });
    await page.getByTestId(IDS.panel).focus();
    await page.keyboard.press('ArrowRight');
    await expect(count(page)).toHaveText(`${from + 1} / 16`);
    await expect(page.getByTestId(IDS.panel)).toHaveCount(0);

    await page.keyboard.press(' ');
    await expect.poll(() => quick.hub.updates.length).toBe(2);
    await expect(page.getByTestId(IDS.menu)).toHaveCount(0);
  });
}

test('after a move to a slide with its own poll closes the menu, Space moves the talk', async ({
  mount,
  page,
}) => {
  const quick = await open(page, mount);
  await askTool(page).click();
  await expect(page.getByTestId(IDS.menu)).toBeAttached();

  quick.moveTo(OWN_POLL_SLIDE);
  await expect(count(page)).toHaveText(`${OWN_POLL_SLIDE} / 16`);
  await expect(page.getByTestId(IDS.menu)).toHaveCount(0);
  await page.keyboard.press(' ');
  await expect.poll(() => quick.hub.updates.length).toBe(1);
});

test('the answer to a start whose slide has changed stays off the new slide', async ({
  mount,
  page,
}) => {
  // An action whose answer names the old slide: P's close stands for any of them, the menu's start included.
  const quick = await open(page, mount, {
    current: quickPollControl('yesNo', 'open', { slide: PLAIN_SLIDE }),
  });
  await expect(page.getByTestId(IDS.panel)).toBeAttached();
  const held = quick.hold('close');
  await page.keyboard.press('p');
  await expect.poll(() => actions(quick)).toEqual(['close']);

  quick.moveTo(PLAIN_SLIDE + 2);
  await expect(count(page)).toHaveText(`${PLAIN_SLIDE + 2} / 16`);
  await expect(page.getByTestId(IDS.panel)).toHaveCount(0);
  held.release();
  await settle(page, 300);
  await expect(page.getByTestId(IDS.panel)).toHaveCount(0);
  await expect(page.getByTestId(IDS.overlay)).toHaveCount(0);
});

test('two screens press Close: the loser is told once and sees the newer view', async ({
  mount,
  page,
}) => {
  const quick = await open(page, mount, {
    current: quickPollControl('yesNo', 'open', { slide: PLAIN_SLIDE }),
  });
  await expect(page.getByTestId(IDS.panel)).toBeAttached();
  // The other screen closed it, and this one hasn't heard.
  quick.set({ ...quick.current()!, phase: 'closed' });

  await page.keyboard.press('p');
  // The panel tells it, and the page's line leaves it out.
  await expect(page.getByRole('alert')).toHaveText('That changed on another screen.');
  await expect(page.getByTestId('presenter-error')).toHaveCount(0);
  // The view was read again: P has nothing left to close.
  await expect(reason(page)).toHaveText('A quick poll is showing');
  await page.keyboard.press('p');
  await settle(page, 300);
  expect(actions(quick)).toEqual(['close']);
});

test.describe('on a tablet', () => {
  test.use({ hasTouch: true, viewport: { width: 820, height: 1180 } });

  test('Ask the room is in the More panel and opens the sheet', async ({ mount, page }) => {
    await open(page, mount);
    await expect(askTool(page)).toHaveCount(0);
    await page.getByTestId('presenter-more').click();
    await askTool(page).click();
    await expect(page.getByTestId('presenter-more-panel')).toHaveCount(0);
    await expect(page.getByTestId(IDS.menu)).toBeAttached();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId(IDS.menu)).toHaveCount(0);
    await expect(page.getByTestId('presenter-more')).toBeFocused();
  });

  test('the More panel says why it is off', async ({ mount, page }) => {
    await open(page, mount, { live: false });
    await page.getByTestId('presenter-more').click();
    await expect(askTool(page)).toHaveAccessibleDescription('Go live to ask the room');
  });
});

test.describe('on the remote', () => {
  test.use(PHONE);

  test('the button opens the sheet, Esc closes it, and the strip takes the poll strip place', async ({
    mount,
    page,
  }) => {
    const quick = await open(page, mount, { screen: 'remote' });
    const button = page.getByTestId(IDS.remoteAsk);
    await button.click();
    await expect(page.getByTestId(IDS.sheet)).toBeAttached();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId(IDS.sheet)).toHaveCount(0);
    await expect(button).toBeFocused();

    quick.push(quickPollControl('yesNo', 'open', { slide: PLAIN_SLIDE }));
    await expect(page.getByTestId(IDS.strip)).toBeAttached();
    await expect(page.getByTestId(POLL_STRIP_TEST_IDS.strip)).toHaveCount(0);
  });

  test('a running countdown and a quick poll both have their strip', async ({ mount, page }) => {
    await open(page, mount, {
      screen: 'remote',
      current: quickPollControl('yesNo', 'open', { slide: PLAIN_SLIDE }),
      state: { countdown: runningWith(90_000) },
    });
    await expect(page.getByTestId(IDS.strip)).toBeAttached();
    await expect(page.getByTestId(COUNTDOWN_STRIP_TEST_IDS.strip)).toBeVisible();
  });

  test('the sheet closes once a poll shows and when another phone takes control', async ({
    mount,
    page,
  }) => {
    const quick = await open(page, mount, { screen: 'remote' });
    const button = page.getByTestId(IDS.remoteAsk);
    await button.click();
    await expect(page.getByTestId(IDS.sheet)).toBeAttached();
    quick.push(quickPollControl('yesNo', 'open', { slide: PLAIN_SLIDE }));
    await expect(page.getByTestId(IDS.sheet)).toHaveCount(0);

    quick.dismiss();
    await button.click();
    await expect(page.getByTestId(IDS.sheet)).toBeAttached();
    quick.hub.pushPresentationControl({ ...presentationControl(), deckId: quick.deckId });
    await expect(page.getByTestId(IDS.sheet)).toHaveCount(0);
    await expect(button).toBeDisabled();
  });
});

for (const { name, size } of [
  { name: '320 px', size: '100%' },
  { name: '320 px and 200 % text', size: '200%' },
]) {
  test.describe(() => {
    test.use(SMALL_PHONE);

    test(`five buttons in the remote's row cut no word at ${name}`, async ({ mount, page }) => {
      await open(page, mount, {
        screen: 'remote',
        view: (view) => (view.look = { ...view.look, joinBar: false }),
      });
      await page.evaluate((size) => (document.documentElement.style.fontSize = size), size);
      await fontsLoaded(page);
      const buttons = [
        'speaker-slides',
        IDS.remoteAsk,
        'speaker-skip',
        'speaker-blackout',
        'speaker-join-bar',
      ];
      for (const id of buttons) {
        const button = page.getByTestId(id);
        await expect(button).toBeVisible();
        const cut = await button.evaluate((el) => {
          // Each word on its own must fit between the button's edges.
          const text = el.querySelector('span')!.firstChild!;
          const box = el.getBoundingClientRect();
          const range = document.createRange();
          let worst = 0;
          for (const word of text.textContent!.matchAll(/\S+/g)) {
            range.setStart(text, word.index);
            range.setEnd(text, word.index + word[0].length);
            const at = range.getBoundingClientRect();
            worst = Math.max(worst, box.left - at.left, at.right - box.right);
          }
          return worst;
        });
        expect(cut, id).toBeLessThanOrEqual(0.5);
        const box = (await button.boundingBox())!;
        expect(box.width).toBeGreaterThanOrEqual(44);
        expect(box.height).toBeGreaterThanOrEqual(44);
      }
    });
  });
}

test('a big screen reloaded on a plain slide asks for that slide and draws the overlay', async ({
  mount,
  page,
}) => {
  const quick = await quickPollHarness(page, {
    screen: 'presenter',
    current: quickPollControl('yesNo', 'open', { slide: PLAIN_SLIDE }),
  });
  const { view } = quick;
  const deck: SlideDeck = {
    title: view.title,
    author: 'Sam Rivera',
    parts: [],
    look: lookViewOf('talk', 'cobalt'),
    deepDives: [],
  };
  await mount(
    <JoinProvider deckId={view.id} join={view.join} owner>
      <PollScreenLive deckId={view.id} owner>
        <SlideRenderer
          slide={view.slides[PLAIN_SLIDE - 1] as DeckPlaySlide}
          deck={deck}
          total={16}
          step={0}
        />
      </PollScreenLive>
    </JoinProvider>,
  );
  await expect.poll(() => quick.hub.watches.length).toBeGreaterThanOrEqual(2);
  quick.hub.pushState(presentationState({ deckId: view.id, seq: 900, slide: PLAIN_SLIDE }));

  await expect(page.getByTestId(IDS.overlay)).toHaveCount(1);
  expect(quick.calls).toEqual([{ action: 'read', slide: PLAIN_SLIDE }]);
});
