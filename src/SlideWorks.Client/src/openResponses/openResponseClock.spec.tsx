import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import type { ReactNode } from 'react';
import { AppRoutes } from '../AppRoutes';
import type { AudienceCurrent } from '../guest/audienceEvents';
import { JoinProvider } from '../slides/JoinContext';
import { SlideRenderer, type RenderableSlide } from '../slides/SlideRenderer';
import { guestView } from '../test-support/fixtures/guestStates';
import { LAYOUT_SLOTS } from '../test-support/fixtures/layoutSlots';
import { lookViewOf } from '../test-support/fixtures/lookViewOf';
import { deckPlay } from '../test-support/fixtures/screens';
import { stubApi } from '../test-support/stubApi';
import { settle } from '../test-support/gate';
import { stubDeckHub } from '../test-support/stubDeckHub';
import {
  GUEST_CLOCK_TEST_IDS as CLOCK,
  PRESENTER_CLOCK_TEST_IDS as PRESENTER,
  SLIDE_CLOCK_TEST_IDS as RING,
} from '../time/testIds';
import type { RoundClock } from '../time/types';
import { OpenAnswerCard } from './guest/OpenAnswerCard';
import { OpenResponseScreenLive } from './OpenResponseScreenLive';
import { OpenResponseControlLive } from './presenter/OpenResponseControlLive';
import { PresenterOpenPanel } from './presenter/PresenterOpenPanel';
import { SpeakerOpenStrip } from './presenter/SpeakerOpenStrip';
import { OPEN_PRESENTER_IDS as PANEL } from './presenter/testIds';
import { stubOpenResponses } from './stubOpenResponses';
import { OPEN_RESPONSE_TEST_IDS as IDS } from './testIds';
import type { GuestResponseView, OpenResponseControlView, OpenResponseKind } from './types';

type Mount = Parameters<Parameters<typeof test>[2]>[0]['mount'];

const KINDS = ['word-cloud', 'open-text'] as const;
const NOW = 1_798_300_000_000;
// What a route or the hub sends: the page stamps receivedAt over this one as it arrives.
const clockWith = (leftMs: number, limitMs = 60_000): RoundClock => ({
  closesAt: NOW + leftMs,
  limitMs,
  now: NOW,
  receivedAt: 0,
});

// 120 characters.
const LONG =
  'Thinking about the last three months of work, which of these would you fix first if the choice and the time were yours??';
const SLIDE = 3;
const ROUND = 'round_1';
const open = {
  phase: 'open',
  round: ROUND,
  number: 1,
  revision: 4,
  revealed: true,
  guests: 2,
} as const;
const closed = { ...open, phase: 'closed', revision: 5 } as const;

const viewOf = (
  kind: OpenResponseKind,
  round: typeof open | typeof closed,
  clock?: RoundClock,
): GuestResponseView => {
  const fields = { ...round, question: 'One word for today?', ...(clock ? { clock } : {}) };
  return kind === 'word-cloud'
    ? { ...fields, kind, mineWords: [] }
    : { ...fields, kind, mineText: '' };
};

const eventOf = (
  kind: OpenResponseKind,
  round: typeof open | typeof closed,
  clock?: RoundClock,
) => {
  const fields = { ...round, slide: SLIDE, ...(clock ? { clock } : {}) };
  return kind === 'word-cloud'
    ? { ...fields, type: 'wordCloud' as const, words: [] }
    : { ...fields, type: 'openText' as const, answers: [] };
};

const id = (page: Page, testId: string) => page.getByTestId(testId);
const fonts = (page: Page) => page.evaluate(() => document.fonts.ready.then(() => undefined));
const show = (page: Page) =>
  page.evaluate(() => void document.dispatchEvent(new Event('visibilitychange')));

// The guest page on a word-cloud or open-text slide.
async function phone(
  page: Page,
  mount: Mount,
  kind: OpenResponseKind,
  view: GuestResponseView,
  lang?: string,
) {
  await page.setViewportSize({ width: 390, height: 844 });
  const base = guestView('live');
  const current = {
    ...base.state.current!,
    layout: kind,
    slots: { question: view.question },
  } as AudienceCurrent;
  const guest = { ...base, state: { ...base.state, current } };
  const hub = await stubDeckHub(page, { audience: { state: guest.state } });
  await stubApi(page, { '**/api/join/482913': { json: guest } });
  const api = await stubOpenResponses(page, { slide: SLIDE, view });
  await mount(<AppRoutes />, {
    hooksConfig: { route: lang ? `/${lang}/j/482913` : '/j/482913', lang },
  });
  await expect(id(page, IDS.question)).toBeVisible();
  await fonts(page);
  // Answers every later read with next.
  const answer = (next: GuestResponseView) =>
    page.route(/\/api\/join\/482913\/slides\/3\/response$/, (route) =>
      route.fulfill({ json: next }),
    );
  return { hub, api, answer };
}

const box = (page: Page) => id(page, IDS.input).first();
// What was typed and not sent, as a closed card shows it.
const typedText = (page: Page) => page.locator('blockquote');

// A closed card has no box: opens the round once more and reads what was left in it.
async function expectBoxLeftEmpty(
  page: Page,
  hub: Awaited<ReturnType<typeof stubDeckHub>>,
  kind: OpenResponseKind,
) {
  await expect(typedText(page)).toHaveCount(0);
  hub.pushAudienceEvent(eventOf(kind, { ...open, revision: 9 } as unknown as typeof open));
  await expect(box(page)).toHaveValue('');
}

for (const kind of KINDS) {
  test(`counts down on a word cloud and an open question: ${kind} card`, async ({
    mount,
    page,
  }) => {
    await page.clock.install({ time: 0 });
    await phone(page, mount, kind, viewOf(kind, open, clockWith(42_000)));

    await expect(id(page, CLOCK.seconds)).toHaveText(/^4[0-2] s$/);
    await page.clock.runFor(10_000);
    await expect(id(page, CLOCK.seconds)).toHaveText(/^3[0-2] s$/);
  });

  test(`keeps unsent text when time runs out: ${kind}`, async ({ mount, page }) => {
    const { hub } = await phone(page, mount, kind, viewOf(kind, open, clockWith(30_000)));
    await box(page).fill('Half a thought');

    hub.pushAudienceEvent(eventOf(kind, closed));

    await expect(id(page, IDS.submit)).toHaveCount(0);
    await expect(typedText(page)).toHaveText('Half a thought');
    await expect(id(page, IDS.error)).toHaveText('Your answer wasn’t sent.');
    await expect(id(page, CLOCK.clock)).toHaveCount(0);
  });

  test(`says an answer came too late until the next round: ${kind}`, async ({ mount, page }) => {
    const { hub, api, answer } = await phone(page, mount, kind, viewOf(kind, open, clockWith(400)));
    await answer(viewOf(kind, closed));
    api.reply({ status: 409, json: { error: 'too_late', message: 'Too late.' } });
    await box(page).fill('Late');

    await id(page, IDS.submit).click();

    await expect(id(page, CLOCK.late)).toHaveText(
      'Your answer arrived after time ran out, so it doesn’t count.',
    );
    await expect(id(page, IDS.submit)).toHaveCount(0);
    await expect(id(page, IDS.error)).toHaveCount(0);
    await expect(typedText(page)).toHaveText('Late');

    hub.pushAudienceEvent(
      eventOf(kind, { ...open, number: 2, round: 'round_2' } as unknown as typeof open),
    );
    await expect(id(page, IDS.submit)).toBeEnabled();
    await expect(id(page, CLOCK.late)).toHaveCount(0);
  });
}

for (const kind of KINDS) {
  // The first send was stored and its reply lost: sending again after the time is up is not late.
  test(`settles an entry the server already holds as sent: ${kind}`, async ({ mount, page }) => {
    const { hub, api, answer } = await phone(
      page,
      mount,
      kind,
      viewOf(kind, open, clockWith(30_000)),
    );
    const held = viewOf(kind, closed);
    await answer(
      held.kind === 'word-cloud' ? { ...held, mineWords: ['Calm'] } : { ...held, mineText: 'Calm' },
    );
    api.reply({ status: 409, json: { error: 'too_late', message: 'Too late.' } });
    await box(page).fill('calm'.replace('c', 'C'));

    await id(page, IDS.submit).click();

    await expect(id(page, IDS.mine)).toHaveText('Calm');
    await expectBoxLeftEmpty(page, hub, kind);
    await expect(id(page, CLOCK.late)).toHaveCount(0);
    await expect(id(page, IDS.error)).toHaveCount(0);
  });

  test(`drops the late line when the same round opens again: ${kind}`, async ({ mount, page }) => {
    const { hub, api, answer } = await phone(page, mount, kind, viewOf(kind, open, clockWith(400)));
    await answer(viewOf(kind, closed));
    api.reply({ status: 409, json: { error: 'too_late', message: 'Too late.' } });
    await box(page).fill('Late');
    await id(page, IDS.submit).click();
    await expect(id(page, CLOCK.late)).toBeVisible();

    const again = { ...open, revision: 6 } as unknown as typeof open;
    hub.pushAudienceEvent(eventOf(kind, again, { ...clockWith(60_000), closesAt: NOW + 90_000 }));

    await expect(id(page, IDS.submit)).toBeEnabled();
    await expect(id(page, CLOCK.late)).toHaveCount(0);
  });
}

test('moves focus to the text box when the time closes a round under Send', async ({
  mount,
  page,
}) => {
  const { hub } = await phone(
    page,
    mount,
    'open-text',
    viewOf('open-text', open, clockWith(30_000)),
  );
  await box(page).fill('Half a thought');
  await id(page, IDS.submit).focus();

  hub.pushAudienceEvent(eventOf('open-text', closed));

  await expect(id(page, IDS.submit)).toHaveCount(0);
  await expect(id(page, IDS.answerCard).getByText('Question closed')).toBeFocused();
});

test('reads the card again when the page shows again while a clock runs', async ({
  mount,
  page,
}) => {
  const { answer } = await phone(
    page,
    mount,
    'word-cloud',
    viewOf('word-cloud', open, clockWith(30_000)),
  );
  await box(page).fill('Calm');
  await answer(viewOf('word-cloud', closed));
  await expect(id(page, IDS.submit)).toBeEnabled();

  await show(page);

  await expect(id(page, IDS.submit)).toHaveCount(0);
  await expect(id(page, CLOCK.clock)).toHaveCount(0);
});

test('says an offline answer must arrive before time runs out', async ({ mount, page }) => {
  const view = viewOf('open-text', open, clockWith(30_000));
  await stubOpenResponses(page, { slide: SLIDE, view });
  const card = (status: 'live' | 'offline') => (
    <OpenAnswerCard code="482913" slide={SLIDE} status={status} />
  );
  const component = await mount(card('live'));
  await expect(id(page, CLOCK.clock)).toBeVisible();
  await expect(id(page, CLOCK.offline)).toHaveCount(0);

  await component.update(card('offline'));

  await expect(id(page, CLOCK.offline)).toHaveText(
    'You’re offline. Your answer counts only if it arrives before time runs out.',
  );
});

// The words of the card that are cut: a part wider than its box or past the card's edge.
const cramped = (page: Page) =>
  id(page, IDS.answerCard).evaluate((card) => {
    const edge = card.getBoundingClientRect().right;
    return [...card.querySelectorAll<HTMLElement>('h2, p:not(.sr-only)')]
      .filter(
        (part) =>
          part.scrollWidth > part.clientWidth + 1 || part.getBoundingClientRect().right > edge,
      )
      .map((part) => `${part.scrollWidth} in ${part.clientWidth}: ${part.textContent}`);
  });

for (const lang of ['de', 'th', 'fr']) {
  test(`fits the clock and the late line at 320 px and 200 % in ${lang}`, async ({
    mount,
    page,
  }) => {
    const { api, answer } = await phone(
      page,
      mount,
      'open-text',
      viewOf('open-text', open, clockWith(600_000, 600_000)),
      lang,
    );
    await page.setViewportSize({ width: 320, height: 640 });
    await page.addStyleTag({ content: 'html { font-size: 200% }' });
    await fonts(page);
    await expect(id(page, CLOCK.seconds)).toBeVisible();
    expect(await cramped(page)).toEqual([]);

    await answer(viewOf('open-text', closed));
    api.reply({ status: 409, json: { error: 'too_late', message: 'Too late.' } });
    await box(page).fill('x');
    await id(page, IDS.submit).click();
    await expect(id(page, CLOCK.late)).toBeVisible();
    expect(await cramped(page)).toEqual([]);
  });
}

// The big screen.
const deck = {
  title: deckPlay.title,
  author: deckPlay.author,
  parts: [],
  deepDives: [],
  look: lookViewOf('talk', 'cobalt'),
};
const join = { ...deckPlay.join, live: true };
const WORDS = Array.from({ length: 40 }, (_, i) => ({
  number: i + 1,
  text: `Word${i + 1}`,
  count: (i % 5) + 1,
  hidden: false,
}));

function controlOf(kind: OpenResponseKind, clock?: RoundClock): OpenResponseControlView {
  return {
    ...open,
    kind,
    results: 'live',
    opens: 'arrival',
    entries:
      kind === 'word-cloud'
        ? WORDS
        : WORDS.slice(0, 4).map(({ number, text }) => ({ number, text, hidden: false })),
    ...(clock ? { clock } : {}),
  };
}

async function screen(
  page: Page,
  mount: Mount,
  kind: OpenResponseKind,
  clock: RoundClock | undefined,
  question: string = LAYOUT_SLOTS[kind].question,
) {
  await page.setViewportSize({ width: 1920, height: 1080 });
  const hub = await stubDeckHub(page, { audience: { state: guestView('live').state } });
  await page.route('**/api/decks/*/live', (route) =>
    route.fulfill({
      json: {
        sessionId: 'session-1',
        code: join.code,
        codeLabel: join.codeLabel,
        joinUrl: join.joinUrl,
        hostLabel: join.hostLabel,
        live: true,
        joinedCount: 3,
        joinBar: false,
        readingIn: null,
      },
    }),
  );
  await page.route('**/api/decks/*/slides/*/response', (route) =>
    route.fulfill({ json: controlOf(kind, clock) }),
  );
  const view = await mount(
    <JoinProvider deckId={deckPlay.id} join={join} owner>
      <OpenResponseScreenLive deckId={deckPlay.id} owner>
        <SlideRenderer
          slide={
            {
              number: SLIDE,
              layout: kind,
              part: null,
              deepDive: false,
              slots: { ...LAYOUT_SLOTS[kind], question },
            } as RenderableSlide
          }
          deck={deck}
          total={6}
          step={0}
        />
      </OpenResponseScreenLive>
    </JoinProvider>,
  );
  if (kind === 'word-cloud') await expect(id(page, 'word-cloud-word-0')).toBeVisible();
  else await expect(id(page, 'open-text-answer')).toHaveCount(4);
  await fonts(page);
  return { hub, view };
}

const rect = async (page: Page, testId: string) => (await id(page, testId).boundingBox())!;

for (const kind of KINDS) {
  test(`counts down on a word cloud and an open question: ${kind} slide`, async ({
    mount,
    page,
  }) => {
    const { hub } = await screen(page, mount, kind, clockWith(42_000), LONG);

    await expect(id(page, RING.ring)).toHaveAccessibleName(/^4[0-2] seconds left$/);
    const ring = await rect(page, RING.ring);
    const headline = await rect(page, `${kind}-headline`);
    const body = await rect(page, `${kind}-body`);
    expect(headline.x + headline.width).toBeLessThanOrEqual(ring.x);
    expect(body.y).toBeGreaterThanOrEqual(ring.y + ring.height);
    // The long question keeps a large size on two lines: it doesn't drop to the 48 px floor.
    const size = await id(page, `${kind}-headline`).evaluate((h) => parseFloat(h.style.fontSize));
    expect(size).toBeGreaterThanOrEqual(52);

    hub.pushAudienceEvent(eventOf(kind, closed));
    await expect(id(page, RING.ring)).toHaveCount(0);
  });
}

for (const kind of KINDS) {
  test(`starts the body below the ring under a one-line question: ${kind}`, async ({
    mount,
    page,
  }) => {
    await screen(page, mount, kind, clockWith(42_000), 'Which first?');

    const ring = await rect(page, RING.ring);
    const body = await rect(page, `${kind}-body`);
    expect(body.y).toBeGreaterThanOrEqual(ring.y + ring.height);
  });
}

test('shows nothing new without a limit: the slides', async ({ mount, page }) => {
  await screen(page, mount, 'word-cloud', undefined);

  await expect(id(page, 'word-cloud-headline')).toBeVisible();
  await expect(id(page, RING.ring)).toHaveCount(0);
});

for (const kind of KINDS) {
  test(`shows nothing new without a limit: the ${kind} card`, async ({ mount, page }) => {
    const { hub } = await phone(page, mount, kind, viewOf(kind, open));
    await box(page).fill('Half a thought');
    await expect(id(page, IDS.submit)).toBeEnabled();
    for (const testId of Object.values(CLOCK)) await expect(id(page, testId)).toHaveCount(0);

    hub.pushAudienceEvent(eventOf(kind, closed));

    await expect(id(page, IDS.submit)).toHaveCount(0);
    await expect(id(page, IDS.error)).toHaveCount(0);
  });
}

// The presenter's panel and remote.
const DECK = 'deck-clock';
const PRESENTER_UI = [
  ['panel', <PresenterOpenPanel key="panel" deckId={DECK} />],
  ['remote', <SpeakerOpenStrip key="strip" deckId={DECK} />],
] as const;

async function presenter(page: Page, mount: Mount, ui: ReactNode, clock?: RoundClock) {
  const hub = await stubDeckHub(page, { audience: { state: guestView('live').state } });
  let view: OpenResponseControlView = controlOf('word-cloud', clock);
  const added: unknown[] = [];
  await page.route('**/api/decks/*/slides/*/response', (route) => route.fulfill({ json: view }));
  await page.route('**/api/decks/*/slides/*/response/time', (route) => {
    added.push(route.request().postDataJSON());
    if (view.phase !== 'open' || !view.clock)
      return route.fulfill({ status: 409, json: { error: 'wrong_phase' } });
    view = { ...view, clock: clockWith(50_000, 70_000) };
    return route.fulfill({ json: view });
  });
  await mount(
    <OpenResponseControlLive deckId={DECK} slide={SLIDE}>
      {ui}
    </OpenResponseControlLive>,
  );
  // The remote's strip starts folded to one line.
  if (ui === PRESENTER_UI[1][1]) await id(page, PANEL.fold).click();
  await expect(id(page, PANEL.close)).toBeVisible();
  // The time runs out on the server.
  const end = () => {
    view = { ...controlOf('word-cloud'), ...closed };
  };
  return { hub, added, end };
}

for (const [name, ui] of PRESENTER_UI) {
  test(`adds ten seconds: ${name}`, async ({ mount, page }) => {
    const { added } = await presenter(page, mount, ui, clockWith(40_000));
    await expect(id(page, PRESENTER.left)).toHaveText(/^(3\d|40) s left$/);

    await id(page, PRESENTER.add).click();

    await expect(id(page, PRESENTER.left)).toHaveText(/^(4\d|50) s left$/);
    await expect(id(page, PRESENTER.add)).toBeFocused();
    expect(added).toEqual([{ seconds: 10 }]);
  });

  test(`keeps focus when the time closes the round: ${name}`, async ({ mount, page }) => {
    const { hub, end } = await presenter(page, mount, ui, clockWith(40_000));
    await id(page, PRESENTER.add).focus();
    end();

    hub.pushAudienceEvent(eventOf('word-cloud', closed));

    await expect(id(page, PANEL.newRound)).toBeVisible();
    await expect(id(page, PRESENTER.left)).toHaveCount(0);
    await expect(id(page, name === 'panel' ? PANEL.panel : PANEL.strip)).toBeFocused();
  });

  test(`leaves focus on the page when it had left the ${name} before the round ended`, async ({
    mount,
    page,
  }) => {
    const { hub, end } = await presenter(page, mount, ui, clockWith(40_000));
    await id(page, PRESENTER.add).focus();
    await id(page, PRESENTER.add).blur();
    end();

    hub.pushAudienceEvent(eventOf('word-cloud', closed));

    await expect(id(page, PANEL.newRound)).toBeVisible();
    await expect(page.locator('body')).toBeFocused();
  });

  test(`says why ten seconds could not be added: ${name}`, async ({ mount, page }) => {
    const { end } = await presenter(page, mount, ui, clockWith(40_000));
    end();

    await id(page, PRESENTER.add).click();

    await expect(id(page, PANEL.error)).toHaveText(
      "Couldn't add 10 seconds. The time was up or the question had closed.",
    );
    await expect(id(page, PRESENTER.add)).toHaveCount(0);
  });

  test(`reads the ${name} again when the page shows again`, async ({ mount, page }) => {
    const { end } = await presenter(page, mount, ui, clockWith(40_000));
    end();

    await show(page);

    await expect(id(page, PANEL.newRound)).toBeVisible();
  });

  test(`shows nothing new without a limit: ${name}`, async ({ mount, page }) => {
    await presenter(page, mount, ui);

    await expect(id(page, PRESENTER.left)).toHaveCount(0);
    await expect(id(page, PRESENTER.add)).toHaveCount(0);
  });
}

test('wraps the remote’s buttons at 320 px and 200 %', async ({ mount, page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await presenter(page, mount, PRESENTER_UI[1][1], clockWith(600_000, 600_000));
  await page.addStyleTag({ content: 'html { font-size: 200% }' });
  await fonts(page);

  const close = await rect(page, PANEL.close);
  const add = await rect(page, PRESENTER.add);
  const apart = add.y >= close.y + close.height || add.x >= close.x + close.width;
  expect(apart).toBe(true);
  expect(add.x + add.width).toBeLessThanOrEqual(320);
  expect(close.x + close.width).toBeLessThanOrEqual(320);
  // Nothing in the strip makes the page wider than the phone.
  await expect(id(page, PRESENTER.left)).toHaveText(/^(600|5\d\d) s left$/);
  const widest = await id(page, PANEL.strip).evaluate((strip) =>
    Math.max(
      document.documentElement.scrollWidth,
      ...[strip, ...strip.querySelectorAll('button, p')].map(
        (e) => e.getBoundingClientRect().right,
      ),
    ),
  );
  expect(widest).toBeLessThanOrEqual(320);
});

for (const kind of KINDS) {
  test(`screenshot: the ${kind} slide with a clock`, async ({ mount, page }) => {
    await page.clock.install({ time: 0 });
    await page.clock.pauseAt(1_000);
    const { view } = await screen(page, mount, kind, clockWith(42_000));
    await expect(id(page, RING.seconds)).toHaveText('42');

    await expect(view).toHaveScreenshot(`slide-clock-${kind}.png`);
  });

  test(`screenshot: the ${kind} card with a clock`, async ({ mount, page }) => {
    await page.clock.install({ time: 0 });
    const { hub } = await phone(page, mount, kind, viewOf(kind, open));
    await page.clock.pauseAt(10_000);
    hub.pushAudienceEvent(eventOf(kind, open, clockWith(42_000)));
    await page.clock.runFor(100);
    await expect(id(page, CLOCK.seconds)).toHaveText('42 s');

    await expect(page).toHaveScreenshot(`card-clock-${kind}.png`);
  });
}

// A PUT or GET held until release, then answered with what release is given.
async function held(page: Page, url: RegExp) {
  let release: (reply: { status?: number; json: unknown }) => void = () => {};
  const reply = new Promise<{ status?: number; json: unknown }>((resolve) => (release = resolve));
  let calls = 0;
  await page.route(url, async (route) => {
    calls += 1;
    if (calls > 1) return route.fallback();
    await route.fulfill(await reply);
  });
  return {
    release,
    get calls() {
      return calls;
    },
  };
}

const PUT_URL = { 'word-cloud': /\/slides\/3\/words$/, 'open-text': /\/slides\/3\/answer$/ };
const GET_URL = /\/api\/join\/482913\/slides\/3\/response$/;
const TOO_LATE = { status: 409, json: { error: 'too_late', message: 'Too late.' } };
const stored = (kind: OpenResponseKind, text: string) =>
  kind === 'word-cloud' ? { words: [text] } : { text };
const holding = (view: GuestResponseView, ...words: string[]): GuestResponseView =>
  view.kind === 'word-cloud'
    ? { ...view, mineWords: words }
    : { ...view, mineText: words.join(' ') };

for (const kind of KINDS) {
  test(`says nothing about unsent text while the send is under way: ${kind}`, async ({
    mount,
    page,
  }) => {
    const { hub } = await phone(page, mount, kind, viewOf(kind, open, clockWith(30_000)));
    const put = await held(page, PUT_URL[kind]);
    await box(page).fill('Calm');
    await id(page, IDS.submit).click();
    await expect.poll(() => put.calls).toBe(1);

    hub.pushAudienceEvent(eventOf(kind, closed));
    await expect(id(page, CLOCK.clock)).toHaveCount(0);
    await expect(id(page, IDS.error)).toHaveCount(0);

    put.release({ json: stored(kind, 'Calm') });
    await expectBoxLeftEmpty(page, hub, kind);
    await expect(id(page, IDS.error)).toHaveCount(0);
  });

  test(`says nothing about unsent text between too late and its re-read: ${kind}`, async ({
    mount,
    page,
  }) => {
    const { hub, api } = await phone(page, mount, kind, viewOf(kind, open, clockWith(30_000)));
    const reread = await held(page, GET_URL);
    api.reply(TOO_LATE);
    await box(page).fill('Calm');
    await id(page, IDS.submit).click();
    await expect.poll(() => reread.calls).toBe(1);

    hub.pushAudienceEvent(eventOf(kind, closed));
    await expect(id(page, CLOCK.clock)).toHaveCount(0);
    await expect(id(page, IDS.error)).toHaveCount(0);

    reread.release({ json: viewOf(kind, closed) });
    await expect(id(page, CLOCK.late)).toBeVisible();
    await expect(id(page, IDS.error)).toHaveCount(0);
  });

  test(`shows the late line alone when the re-read fails, and drops it once a view holds the entry: ${kind}`, async ({
    mount,
    page,
  }) => {
    const view = viewOf(kind, open, clockWith(30_000));
    const { api } = await phone(page, mount, kind, view);
    const reread = await held(page, GET_URL);
    api.reply(TOO_LATE);
    await box(page).fill('Calm');
    await id(page, IDS.submit).click();
    reread.release({ status: 500, json: { error: 'boom' } });
    await expect(id(page, CLOCK.late)).toBeVisible();
    await expect(id(page, IDS.error)).toHaveCount(0);

    await page.route(GET_URL, (route) =>
      route.fulfill({ json: holding(viewOf(kind, closed), 'Calm') }),
    );
    await show(page);

    await expect(id(page, IDS.mine)).toHaveText('Calm');
    await expect(id(page, CLOCK.late)).toHaveCount(0);
    await expect(id(page, IDS.error)).toHaveCount(0);
  });

  test(`does not bring the late line back at the second close: ${kind}`, async ({
    mount,
    page,
  }) => {
    const { hub, api, answer } = await phone(page, mount, kind, viewOf(kind, open, clockWith(400)));
    await answer(viewOf(kind, closed));
    api.reply(TOO_LATE);
    await box(page).fill('Calm');
    await id(page, IDS.submit).click();
    await expect(id(page, CLOCK.late)).toBeVisible();
    const again = { ...open, revision: 6 } as unknown as typeof open;
    hub.pushAudienceEvent(eventOf(kind, again, { ...clockWith(60_000), closesAt: NOW + 90_000 }));
    await expect(id(page, CLOCK.late)).toHaveCount(0);
    await id(page, IDS.submit).click();
    await expect(box(page)).toHaveValue('');

    hub.pushAudienceEvent(eventOf(kind, { ...closed, revision: 7 } as unknown as typeof closed));

    await expect(id(page, IDS.submit)).toHaveCount(0);
    await expect(id(page, IDS.mine)).toHaveText('Calm');
    await expect(id(page, CLOCK.late)).toHaveCount(0);
  });

  test(`keeps the stored entry when a re-read went out during the send: ${kind}`, async ({
    mount,
    page,
  }) => {
    await page.clock.install({ time: 0 });
    const view = viewOf(kind, open, clockWith(30_000));
    await phone(page, mount, kind, view);
    const put = await held(page, PUT_URL[kind]);
    await box(page).fill('Calm');
    await id(page, IDS.submit).click();
    await expect.poll(() => put.calls).toBe(1);
    const reread = await held(page, GET_URL);
    await show(page);
    await expect.poll(() => reread.calls).toBe(1);

    put.release({ json: stored(kind, 'Calm') });
    await expect(id(page, IDS.mine)).toHaveText('Calm');
    const answered = page.waitForResponse(GET_URL);
    reread.release({ json: view });
    await (await answered).finished();

    await expect(id(page, IDS.mine)).toHaveText('Calm');
  });

  test(`keeps the later clock when an older message or read arrives last: ${kind} card`, async ({
    mount,
    page,
  }) => {
    await page.clock.install({ time: 0 });
    const { hub, answer } = await phone(page, mount, kind, viewOf(kind, open, clockWith(59_000)));
    const sentAt = (now: number, closesAt: number): RoundClock => ({
      closesAt,
      limitMs: 70_000,
      now,
      receivedAt: 0,
    });
    // A re-read says 20 s are left; then a message from before it arrives.
    await answer(viewOf(kind, open, sentAt(NOW + 39_000, NOW + 59_000)));
    await show(page);
    await expect(id(page, CLOCK.seconds)).toHaveText(/^(1\d|20) s$/);
    hub.pushAudienceEvent(eventOf(kind, open, sentAt(NOW, NOW + 59_000)));
    // Ten seconds added; then a read from before that is answered.
    hub.pushAudienceEvent(eventOf(kind, open, sentAt(NOW + 40_000, NOW + 69_000)));
    await expect(id(page, CLOCK.seconds)).toHaveText(/^2\d s$/);
    const answered = page.waitForResponse(GET_URL);
    await show(page);
    await (await answered).finished();
    await settle(page, 100);

    // 29 s with the ten added; the read from before would say 20 s.
    await expect(id(page, CLOCK.seconds)).toHaveText(/^2[1-9] s$/);
  });

  test(`keeps the later clock when an older message or read arrives last: ${kind} slide`, async ({
    mount,
    page,
  }) => {
    const { hub } = await screen(page, mount, kind, clockWith(20_000, 70_000));
    await expect(id(page, RING.seconds)).toHaveText(/^(1\d|20)$/);

    // Sent before the read, with the same end: then ten seconds more; then the ones before again.
    hub.pushAudienceEvent(eventOf(kind, open, { ...clockWith(59_000), closesAt: NOW + 20_000 }));
    hub.pushAudienceEvent(eventOf(kind, open, { ...clockWith(30_000), closesAt: NOW + 30_000 }));
    await expect(id(page, RING.seconds)).toHaveText(/^(2\d|30)$/);
    hub.pushAudienceEvent(eventOf(kind, open, clockWith(20_000)));
    await settle(page, 300);

    await expect(id(page, RING.seconds)).toHaveText(/^(2[1-9]|30)$/);
  });
}

test('collapses whitespace before calling an answer late', async ({ mount, page }) => {
  const { hub, api, answer } = await phone(
    page,
    mount,
    'open-text',
    viewOf('open-text', open, clockWith(30_000)),
  );
  await answer(holding(viewOf('open-text', closed), 'Ship it now'));
  api.reply(TOO_LATE);
  await box(page).fill('Ship  it\nnow ');

  await id(page, IDS.submit).click();

  await expectBoxLeftEmpty(page, hub, 'open-text');
  await expect(id(page, CLOCK.late)).toHaveCount(0);
});

for (const [name, before, sent, kept, late] of [
  ['another guest’s spelling', [], 'colour', ['color'], false],
  ['only part of what was stored', ['a', 'b'], 'a', ['a', 'b'], true],
  ['an old word a typo away', ['tests'], 'test', ['tests'], true],
] as const) {
  test(`decides a late word from ${name}`, async ({ mount, page }) => {
    const view = holding(viewOf('word-cloud', open, clockWith(30_000)), ...before);
    const { hub, api, answer } = await phone(page, mount, 'word-cloud', view);
    await answer(holding(viewOf('word-cloud', closed), ...kept));
    api.reply(TOO_LATE);
    await box(page).fill(sent);

    await id(page, IDS.submit).click();

    await expect(id(page, IDS.submit)).toHaveCount(0);
    await expect(id(page, CLOCK.late)).toHaveCount(late ? 1 : 0);
    if (late) await expect(typedText(page)).toHaveText(sent);
    else await expectBoxLeftEmpty(page, hub, 'word-cloud');
    await expect(id(page, IDS.error)).toHaveCount(0);
  });
}

test('leaves focus alone once the guest has left Send and the box', async ({ mount, page }) => {
  const { hub } = await phone(
    page,
    mount,
    'open-text',
    viewOf('open-text', open, clockWith(30_000)),
  );
  await box(page).fill('Calm');
  await id(page, IDS.submit).click();
  await expect(id(page, IDS.mine)).toHaveText('Calm');
  await expect(box(page)).toBeFocused();
  await box(page).blur();

  hub.pushAudienceEvent(eventOf('open-text', closed));

  await expect(id(page, IDS.submit)).toHaveCount(0);
  await expect(page.locator('body')).toBeFocused();
});

const hide = (page: Page, hidden: boolean) =>
  page.evaluate((value) => {
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => (value ? 'hidden' : 'visible'),
    });
    document.dispatchEvent(new Event('visibilitychange'));
  }, hidden);

test('keeps one chain of retries on the card, and none once hidden, closed or gone', async ({
  mount,
  page,
}) => {
  await page.clock.install({ time: 0 });
  await stubOpenResponses(page, {
    slide: SLIDE,
    view: viewOf('open-text', open, clockWith(600_000, 600_000)),
  });
  const card = <OpenAnswerCard code="482913" slide={SLIDE} status="live" />;
  const component = await mount(card);
  await expect(id(page, CLOCK.clock)).toBeVisible();
  let reads = 0;
  await page.route(GET_URL, (route) => {
    reads += 1;
    return route.fulfill({ status: 500, json: { error: 'boom' } });
  });
  const readsReach = async (count: number) => {
    await expect.poll(() => reads).toBe(count);
    await settle(page, 100);
  };

  await show(page);
  await readsReach(1);
  await show(page);
  await readsReach(2);
  await page.clock.runFor(2_000);
  await readsReach(3);
  await hide(page, true);
  await page.clock.runFor(10_000);
  await readsReach(3);
  await hide(page, false);
  await readsReach(4);
  await component.update(<OpenAnswerCard code="482913" slide={SLIDE} status="offline" />);
  await page.clock.runFor(10_000);
  await readsReach(4);
  await component.update(card);
  await component.unmount();
  const atEnd = reads;
  await show(page);
  await page.clock.runFor(10_000);
  await readsReach(atEnd);
});

test('keeps one chain of retries on the remote, with three tries for each show', async ({
  mount,
  page,
}) => {
  await page.clock.install({ time: 0 });
  const hub = await stubDeckHub(page, { audience: { state: guestView('live').state } });
  let fail = false;
  let reads = 0;
  await page.route('**/api/decks/*/slides/*/response', (route) => {
    if (!fail) return route.fulfill({ json: controlOf('word-cloud', clockWith(600_000, 600_000)) });
    reads += 1;
    return route.fulfill({ status: 500, json: { error: 'boom' } });
  });
  const component = await mount(
    <OpenResponseControlLive deckId={DECK} slide={SLIDE}>
      <SpeakerOpenStrip deckId={DECK} />
    </OpenResponseControlLive>,
  );
  await expect(id(page, PRESENTER.left)).toBeVisible();
  fail = true;
  const step = async (ms: number, count: number) => {
    // A message for another slide, so the hub connection isn't silent long enough to time out and join again.
    hub.pushAudienceEvent({ ...eventOf('word-cloud', open), slide: 99 });
    await settle(page, 100);
    await page.clock.runFor(ms);
    await expect.poll(() => reads).toBe(count);
    await settle(page, 100);
  };

  await show(page);
  await step(0, 1);
  await show(page);
  await step(0, 2);
  await step(2_000, 3);
  await step(5_000, 4);
  await step(15_000, 5);
  await step(20_000, 5);
  // A later show has its own tries.
  await show(page);
  await step(0, 6);
  await step(2_000, 7);
  await hide(page, true);
  await step(20_000, 7);
  await hide(page, false);
  await step(0, 8);
  await component.unmount();
  await step(20_000, 8);
});

test('keeps the later clock on the panel when an older read arrives last', async ({
  mount,
  page,
}) => {
  const { hub } = await presenter(page, mount, PRESENTER_UI[0][1], clockWith(40_000));
  await id(page, PRESENTER.add).click();
  await expect(id(page, PRESENTER.left)).toHaveText(/^(4\d|50) s left$/);
  // A read on show, then one an event starts, each answered with the clock from before the ten seconds.
  await page.route('**/api/decks/*/slides/*/response', (route) =>
    route.fulfill({ json: controlOf('word-cloud', clockWith(20_000)) }),
  );
  for (const read of [
    () => show(page),
    async () => void hub.pushAudienceEvent(eventOf('word-cloud', open)),
  ]) {
    const answered = page.waitForResponse('**/api/decks/*/slides/*/response');
    await read();
    await (await answered).finished();
    await settle(page, 100);
    await expect(id(page, PRESENTER.left)).toHaveText(/^(4\d|50) s left$/);
  }
});

for (const [limit, line] of [
  [60, 'Live · Opens on arrival · 60 s'],
  [undefined, 'Live · Opens on arrival'],
] as const) {
  test(`ends the panel’s settings line with the limit, when there is one: ${limit}`, async ({
    mount,
    page,
  }) => {
    await stubDeckHub(page, { audience: { state: guestView('live').state } });
    // In every phase: a round that isn't open has no clock.
    await page.route('**/api/decks/*/slides/*/response', (route) =>
      route.fulfill({
        json: { ...controlOf('word-cloud'), ...closed, ...(limit ? { limit } : {}) },
      }),
    );
    await mount(
      <OpenResponseControlLive deckId={DECK} slide={SLIDE}>
        <PresenterOpenPanel deckId={DECK} />
      </OpenResponseControlLive>,
    );

    await expect(id(page, PANEL.panel).getByText(/Opens on arrival/)).toHaveText(line);
  });
}

const RESPONSE_URL = /\/api\/decks\/[^/]+\/slides\/3\/response$/;
const TIME_URL = /\/slides\/3\/response\/time$/;

test('shows the closed round when an action’s older reply arrives before the read', async ({
  mount,
  page,
}) => {
  const { hub, end } = await presenter(page, mount, PRESENTER_UI[0][1], clockWith(40_000));
  const add = await held(page, TIME_URL);
  await id(page, PRESENTER.add).click();
  await expect.poll(() => add.calls).toBe(1);
  end();
  const read = await held(page, RESPONSE_URL);
  hub.pushAudienceEvent(eventOf('word-cloud', closed));
  await expect.poll(() => read.calls).toBe(1);

  const added = page.waitForResponse(TIME_URL);
  add.release({ json: controlOf('word-cloud', clockWith(50_000, 70_000)) });
  await (await added).finished();
  await settle(page, 100);
  read.release({ json: { ...controlOf('word-cloud'), ...closed } });

  await expect(id(page, PANEL.newRound)).toBeVisible();
});

test('keeps the new round when a read of the one before answers last', async ({ mount, page }) => {
  const { hub } = await presenter(page, mount, PRESENTER_UI[0][1], clockWith(40_000));
  const next = {
    ...controlOf('word-cloud', clockWith(100_000, 120_000)),
    number: 2,
    round: 'round_2',
  };
  await page.route(RESPONSE_URL, (route) => route.fulfill({ json: next }));
  const onShow = await held(page, RESPONSE_URL);
  await show(page);
  await expect.poll(() => onShow.calls).toBe(1);
  hub.pushAudienceEvent(eventOf('word-cloud', open));
  await expect(id(page, PRESENTER.left)).toHaveText(/^(9\d|100) s left$/);

  const answered = page.waitForResponse(RESPONSE_URL);
  onShow.release({ json: controlOf('word-cloud', clockWith(40_000)) });
  await (await answered).finished();
  await settle(page, 100);

  await expect(id(page, PRESENTER.left)).toHaveText(/^(9\d|100) s left$/);
});

for (const kind of KINDS) {
  test(`keeps a stored answer when the close overtakes the re-read: ${kind}`, async ({
    mount,
    page,
  }) => {
    const view = viewOf(kind, open, clockWith(30_000));
    const { hub, api } = await phone(page, mount, kind, view);
    const reread = await held(page, GET_URL);
    api.reply(TOO_LATE);
    await box(page).fill('Calm');
    await id(page, IDS.submit).click();
    await expect.poll(() => reread.calls).toBe(1);
    hub.pushAudienceEvent(eventOf(kind, closed));
    await expect(id(page, IDS.submit)).toHaveCount(0);

    reread.release({ json: holding(view, 'Calm') });

    await expect(id(page, IDS.mine)).toHaveText('Calm');
    await expectBoxLeftEmpty(page, hub, kind);
    await expect(id(page, IDS.error)).toHaveCount(0);
  });

  test(`keeps an answer stored after the connection came back: ${kind}`, async ({
    mount,
    page,
  }) => {
    const { hub } = await phone(page, mount, kind, viewOf(kind, open, clockWith(30_000)));
    const put = await held(page, PUT_URL[kind]);
    await box(page).fill('Calm');
    await id(page, IDS.submit).click();
    await expect.poll(() => put.calls).toBe(1);
    const reread = page.waitForResponse(GET_URL);
    hub.drop();
    await (await reread).finished();
    await expect(id(page, IDS.submit)).toBeEnabled();

    put.release({ json: stored(kind, 'Calm') });
    await expect(id(page, IDS.mine)).toHaveText('Calm');
    hub.pushAudienceEvent(eventOf(kind, closed));

    await expect(id(page, IDS.submit)).toHaveCount(0);
    await expect(id(page, IDS.error)).toHaveCount(0);
  });

  test(`takes the late line away when another send starts: ${kind}`, async ({ mount, page }) => {
    const { api } = await phone(page, mount, kind, viewOf(kind, open, clockWith(30_000)));
    api.reply(TOO_LATE);
    await box(page).fill('Calm');
    await id(page, IDS.submit).click();
    await expect(id(page, CLOCK.late)).toBeVisible();
    const put = await held(page, PUT_URL[kind]);

    await id(page, IDS.submit).click();
    await expect.poll(() => put.calls).toBe(1);
    await expect(id(page, CLOCK.late)).toHaveCount(0);
    put.release({ status: 500, json: { error: 'boom' } });

    await expect(id(page, IDS.error)).toBeVisible();
    await expect(id(page, CLOCK.late)).toHaveCount(0);
  });
}

test('counts a near match whose reply was lost as sent, after a re-read showed it', async ({
  mount,
  page,
}) => {
  const view = viewOf('word-cloud', open, clockWith(30_000));
  const { hub, api, answer } = await phone(page, mount, 'word-cloud', view);
  api.reply({ status: 500, json: { error: 'boom' } });
  await box(page).fill('runing');
  await id(page, IDS.submit).click();
  await expect(id(page, IDS.error)).toBeVisible();
  await answer(holding(view, 'running'));
  await show(page);
  await expect(id(page, IDS.mine)).toHaveText('running');
  await answer(holding(viewOf('word-cloud', closed), 'running'));
  api.reply(TOO_LATE);

  await id(page, IDS.submit).click();

  await expect(id(page, IDS.submit)).toHaveCount(0);
  await expectBoxLeftEmpty(page, hub, 'word-cloud');
  await expect(id(page, CLOCK.late)).toHaveCount(0);
});
