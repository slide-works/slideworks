import { test, expect } from '@playwright/experimental-ct-react';
import type { DeckPageView, LooksView, SharingPeopleRequest } from '../api/types';
import { AppRoutes } from '../AppRoutes';
import { GoTo } from '../test-support/GoTo';
import { LocationProbe } from '../test-support/LocationProbe';
import {
  PALETTES,
  TEMPLATES,
  looksPaletteOf,
  looksTemplateOf,
} from '../test-support/fixtures/lookViewOf';
import { deckPage, me, sharing } from '../test-support/fixtures/screens';
import { longerDeckPage } from '../test-support/fixtures/longerDecks';
import { talkList } from '../test-support/fixtures/talkResults';
import { translationsSample } from '../test-support/fixtures/translationsView';
import { RESULTS_TEST_IDS as RESULTS } from './results/testIds';
import { feedbackStates } from '../test-support/feedbackStates';
import { stubApi } from '../test-support/stubApi';
import { gate, settle } from '../test-support/gate';
import { stubDeckHub } from '../test-support/stubDeckHub';
import { deckCorrectionsView } from '../test-support/fixtures/deckCorrections';

const route = { hooksConfig: { route: `/decks/${deckPage.id}` } };
const deckPath = `/api/decks/${deckPage.id}`;

// The owner's deck page shows the Look panel, which reads the catalogue from GET /api/looks
// and shows the deck's logo.
const looks: LooksView = {
  templates: TEMPLATES.map(looksTemplateOf),
  palettes: PALETTES.map(looksPaletteOf),
};

test.beforeEach(async ({ page }) => {
  await page.route(`**${deckPath}/corrections`, (route) =>
    route.fulfill({ json: deckCorrectionsView() }),
  );
  await page.route('**/api/looks', (route) => route.fulfill({ json: looks }));
  await page.route(`**${deckPage.look.logo!.url}`, (route) =>
    route.fulfill({ path: 'src/test-support/fixtures/sample-image.png', contentType: 'image/png' }),
  );
  // SW-2086: the slide list's badge (D12) and an open slide's AuthorFeedbackPanel both read GET .../feedback. Most
  // tests here have nothing to say about feedback, so this answers it with none; a test that cares overrides this
  // route itself (see the two feedback tests below).
  await page.route(`**${deckPath}/feedback`, (route) => route.fulfill({ json: { slides: [] } }));
});

test('deck page grid shows thumbnails and notes of clicked slide', async ({ mount, page }) => {
  await stubApi(page, { '/api/me': { json: me }, [deckPath]: { json: deckPage } });
  await mount(<AppRoutes />, route);

  await expect(page.getByTestId('deck-title')).toHaveText('Ship smaller');
  await expect(page.getByTestId('deck-slide-count')).toHaveText('3 slides');
  await expect(page.getByTestId('deck-sharing-level')).toHaveText('Anyone with the link');
  await expect(page.getByTestId('subtitle-corrections')).toBeVisible();

  const thumbs = page.getByTestId('deck-thumb');
  await expect(thumbs).toHaveCount(3);
  for (const slide of deckPage.slides) {
    await expect(thumbs.nth(slide.number - 1).getByTestId(`slide-${slide.number}`)).toHaveAttribute(
      'data-layout',
      slide.layout,
    );
  }

  // Thumbnail footers carry the deck's chrome, as the player's do: this
  // deck's template shows the server's date label in place of the author.
  await expect(thumbs.nth(1).getByTestId('slide-footer-text')).toHaveText(
    '2 / 3 · Ship smaller · 16 Nov 2026',
  );

  // A clicked thumbnail opens its slide in the dialog, with its notes and link.
  await thumbs.nth(1).getByTestId('deck-thumb-select').click();
  await expect(thumbs.nth(1).getByTestId('deck-thumb-select')).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(page.getByTestId('slide-dialog-title')).toHaveText('Slide 2 of 3');
  await expect(page.getByTestId('selected-layout')).toHaveText('practice');
  await expect(page.getByTestId('selected-steps')).toHaveText('0');
  await expect(page.getByTestId('selected-notes')).toHaveText(
    "Say: ask the room for last month's biggest story, and slice it live on the whiteboard.",
  );
  await expect(page.getByTestId('selected-link')).toHaveText('/d/7Kq2xYp9LmQa/ship-smaller#2');
  await expect(page.getByTestId('selected-link')).toHaveAttribute(
    'href',
    '/d/7Kq2xYp9LmQa/ship-smaller#2',
  );
});

test('a slide without notes says so', async ({ mount, page }) => {
  const view = {
    ...deckPage,
    slides: deckPage.slides.map((slide) => ({ ...slide, notes: null })),
  } as DeckPageView;
  await stubApi(page, { '/api/me': { json: me }, [deckPath]: { json: view } });
  await mount(<AppRoutes />, route);
  await page.getByTestId('deck-thumb-select').first().click();

  await expect(page.getByTestId('selected-notes')).toHaveText('No speaker notes.');
});

test('activity shows agent entries', async ({ mount, page }) => {
  await stubApi(page, { '/api/me': { json: me }, [deckPath]: { json: deckPage } });
  await mount(<AppRoutes />, route);

  const rows = page.getByTestId('activity-row');
  await expect(rows).toHaveCount(4);
  await expect(rows.nth(0)).toContainText(
    'Claude added slide 3 close · 2 min ago · via MCP add_slide',
  );
  await expect(rows.nth(1)).toContainText(
    'Claude changed sharing: Private → Anyone with the link · 5 min ago · via MCP set_sharing',
  );
  await expect(rows.nth(2)).toContainText(
    'You renamed the deck to “Ship smaller” · 7 min ago · in the browser',
  );
  await expect(rows.nth(3)).toContainText('Claude created the deck · 9 min ago · via MCP');
});

test("a person's own change reads You and another person's reads their name", async ({
  mount,
  page,
}) => {
  const view: DeckPageView = {
    ...deckPage,
    activity: [
      {
        actor: 'Sam Rivera',
        actorKind: 'person',
        via: 'web',
        tool: null,
        summary: 'created the deck',
        atLabel: 'just now',
        isMe: true,
        avatar: null,
      },
      {
        actor: 'Alex Chen',
        actorKind: 'person',
        via: 'web',
        tool: null,
        summary: 'changed the palette to Midnight',
        atLabel: '1 min ago',
        isMe: false,
        avatar: null,
      },
    ],
  };
  await stubApi(page, { '/api/me': { json: me }, [deckPath]: { json: view } });
  await mount(<AppRoutes />, route);

  const rows = page.getByTestId('activity-row');
  await expect(rows.nth(0)).toContainText('You created the deck · just now · in the browser');
  await expect(rows.nth(1)).toContainText(
    'Alex Chen changed the palette to Midnight · 1 min ago · in the browser',
  );
  await expect(rows.nth(1)).not.toContainText('You');
});

test('deck page re-reads on DeckChanged', async ({ mount, page }) => {
  const hub = await stubDeckHub(page);
  let reads = 0;
  await stubApi(page, { '/api/me': { json: me } });
  await page.route(`**${deckPath}`, (route) => {
    reads += 1;
    return route.fulfill({ json: reads <= 2 ? deckPage : longerDeckPage });
  });
  await mount(<AppRoutes />, route);

  await expect(page.getByTestId('deck-thumb')).toHaveCount(3);
  await expect.poll(() => hub.joined).toEqual([deckPage.id]);
  // The join's own re-read comes first.
  await expect.poll(() => reads).toBe(2);
  await page.getByTestId('deck-thumb-select').nth(1).click();

  hub.push({ type: 'deckChanged', deckId: 'Zz9OtherDeck' });
  hub.push({ type: 'deckChanged', deckId: deckPage.id });

  await expect(page.getByTestId('deck-thumb')).toHaveCount(4);
  await expect(page.getByTestId('deck-slide-count')).toHaveText('4 slides');
  expect(reads).toBe(3);
  // The open slide survives the re-read.
  await expect(page.getByTestId('slide-dialog-title')).toHaveText('Slide 2 of 4');
});

test('deck page keeps the newest deck when an older re-read answers last', async ({
  mount,
  page,
}) => {
  const hub = await stubDeckHub(page);
  const held = gate();
  let reads = 0;
  await stubApi(page, { '/api/me': { json: me } });
  await page.route(`**${deckPath}`, async (route) => {
    reads += 1;
    if (reads === 3) {
      // The older re-read: the deck before slide 4 was added, answering last.
      await held.opened;
      return route.fulfill({ json: deckPage });
    }
    return route.fulfill({ json: reads <= 2 ? deckPage : longerDeckPage });
  });
  await mount(<AppRoutes />, route);
  await expect(page.getByTestId('deck-thumb')).toHaveCount(3);
  await expect.poll(() => hub.joined).toEqual([deckPage.id]);
  // The join's own re-read comes first.
  await expect.poll(() => reads).toBe(2);

  hub.push({ type: 'deckChanged', deckId: deckPage.id });
  await expect.poll(() => reads).toBe(3);
  hub.push({ type: 'deckChanged', deckId: deckPage.id });
  await expect(page.getByTestId('deck-thumb')).toHaveCount(4);

  held.release();
  await expect.poll(() => reads).toBe(4);
  await settle(page);

  await expect(page.getByTestId('deck-thumb')).toHaveCount(4);
  await expect(page.getByTestId('deck-slide-count')).toHaveText('4 slides');
});

test('deck page ignores a re-read for the deck it moved away from', async ({ mount, page }) => {
  const hub = await stubDeckHub(page);
  const other: DeckPageView = { ...deckPage, id: 'Bb3OtherDeck', slug: 'other', title: 'Other' };
  const held = gate();
  let released = false;
  let reads = 0;
  await stubApi(page, { '/api/me': { json: me }, [`/api/decks/${other.id}`]: { json: other } });
  await page.route(`**${deckPath}`, async (route) => {
    reads += 1;
    if (reads === 3) {
      await held.opened;
      await route.fulfill({ json: deckPage });
      released = true;
      return;
    }
    return route.fulfill({ json: deckPage });
  });
  await mount(
    <GoTo>
      <AppRoutes />
    </GoTo>,
    route,
  );
  await expect(page.getByTestId('deck-title')).toHaveText(deckPage.title);
  await expect.poll(() => hub.joined).toEqual([deckPage.id]);
  // The join's own re-read comes first.
  await expect.poll(() => reads).toBe(2);

  // The deck changes, and while its re-read is still out, the owner opens another deck.
  hub.push({ type: 'deckChanged', deckId: deckPage.id });
  await expect.poll(() => reads).toBe(3);
  await page.getByTestId('goto-path').fill(`/decks/${other.id}`);
  await page.getByTestId('goto').click();
  await expect(page.getByTestId('deck-title')).toHaveText('Other');

  held.release();
  await expect.poll(() => released).toBe(true);
  await settle(page);

  await expect(page.getByTestId('deck-page')).toHaveAttribute('data-deck-id', other.id);
  await expect(page.getByTestId('deck-title')).toHaveText('Other');
});

// A change that lands after the first read but before JoinDeck completes sends
// no event to this page, so the page re-reads once it has joined.
test('deck page re-reads once it has joined, showing a change made before the join', async ({
  mount,
  page,
}) => {
  const hub = await stubDeckHub(page, { holdJoins: true });
  let reads = 0;
  await stubApi(page, { '/api/me': { json: me } });
  await page.route(`**${deckPath}`, (route) => {
    reads += 1;
    return route.fulfill({ json: reads === 1 ? deckPage : longerDeckPage });
  });
  await mount(<AppRoutes />, route);
  await expect(page.getByTestId('deck-thumb')).toHaveCount(3);
  await expect.poll(() => hub.joined).toEqual([deckPage.id]);

  // An agent adds slide 4 now: the join is still out, so no event reaches the page.
  await settle(page);
  expect(reads).toBe(1);
  hub.releaseJoins();

  await expect(page.getByTestId('deck-thumb')).toHaveCount(4);
  await expect(page.getByTestId('deck-slide-count')).toHaveText('4 slides');
  expect(reads).toBe(2);
});

test('deck page waits for its first read before the join re-reads', async ({ mount, page }) => {
  const hub = await stubDeckHub(page);
  const first = gate();
  let reads = 0;
  await stubApi(page, { '/api/me': { json: me } });
  await page.route(`**${deckPath}`, async (route) => {
    reads += 1;
    if (reads === 1) {
      await first.opened;
      return route.fulfill({ json: deckPage });
    }
    return route.fulfill({ json: longerDeckPage });
  });
  await mount(<AppRoutes />, route);
  await expect.poll(() => hub.joined).toEqual([deckPage.id]);

  // Joined while the first read is still out: nothing is thrown away for a re-read.
  await settle(page);
  expect(reads).toBe(1);
  first.release();

  await expect(page.getByTestId('deck-thumb')).toHaveCount(4);
  expect(reads).toBe(2);
});

// A join that lands while the first read is out must not re-read once the page
// has gone: the first read answering after unmount starts nothing.
test('deck page sends no re-read after it unmounts with a join waiting on its first read', async ({
  mount,
  page,
}) => {
  const hub = await stubDeckHub(page);
  const first = gate();
  let answered = false;
  let reads = 0;
  let meReads = 0;
  await page.route('**/api/me', (route) => {
    meReads += 1;
    return route.fulfill({ json: me });
  });
  await page.route(`**${deckPath}`, async (route) => {
    reads += 1;
    if (reads === 1) {
      await first.opened;
      await route.fulfill({ json: deckPage });
      answered = true;
      return;
    }
    return route.fulfill({ json: longerDeckPage });
  });
  const component = await mount(<AppRoutes />, route);
  await expect.poll(() => hub.joined).toEqual([deckPage.id]);
  await settle(page);
  expect(reads).toBe(1);
  const meBefore = meReads;

  await component.unmount();
  first.release();
  await expect.poll(() => answered).toBe(true);
  await settle(page);

  expect(reads).toBe(1);
  expect(meReads).toBe(meBefore);
});

test('deck page re-reads when a reconnect joins again', async ({ mount, page }) => {
  const hub = await stubDeckHub(page);
  let reads = 0;
  await stubApi(page, { '/api/me': { json: me } });
  await page.route(`**${deckPath}`, (route) => {
    reads += 1;
    return route.fulfill({ json: reads <= 2 ? deckPage : longerDeckPage });
  });
  await mount(<AppRoutes />, route);
  await expect.poll(() => hub.joined).toEqual([deckPage.id]);
  await expect.poll(() => reads).toBe(2);
  await expect(page.getByTestId('deck-thumb')).toHaveCount(3);

  // The connection drops, slide 4 is added while it is down, and SignalR reconnects.
  hub.drop();

  await expect.poll(() => hub.joined).toEqual([deckPage.id, deckPage.id]);
  await expect(page.getByTestId('deck-thumb')).toHaveCount(4);
  expect(reads).toBe(3);
});

test('saving in the sharing dialog re-reads the deck page once', async ({ mount, page }) => {
  const after: DeckPageView = {
    ...deckPage,
    sharing: { level: 'named', viewerCount: 2, teamCount: 0 },
  };
  const puts: SharingPeopleRequest[] = [];
  let reads = 0;
  await stubApi(page, { '/api/me': { json: me } });
  await page.route(`**${deckPath}`, (route) => {
    reads += 1;
    return route.fulfill({ json: reads === 1 ? deckPage : after });
  });
  await page.route(`**${deckPath}/sharing`, (route) => {
    if (route.request().method() !== 'PUT') {
      return route.fulfill({ json: { ...sharing, level: 'link' } });
    }
    const body = route.request().postDataJSON() as SharingPeopleRequest;
    puts.push(body);
    return route.fulfill({ json: { ...sharing, ...body } });
  });
  await mount(<AppRoutes />, route);
  await expect(page.getByTestId('deck-sharing-level')).toHaveText('Anyone with the link');

  await page.getByTestId('deck-share').click();
  const dialog = page.getByTestId('sharing-dialog');
  await dialog.getByRole('radio', { name: 'Only people below' }).check();
  await dialog.getByTestId('sharing-save').click();

  await expect(page.getByTestId('deck-sharing-level')).toHaveText('Shared with 2 people');
  await expect(dialog).toHaveCount(0);
  await expect(page.getByTestId('deck-share')).toBeFocused();
  expect(puts).toEqual([
    { level: 'named', people: sharing.people.map(({ email, access }) => ({ email, access })) },
  ]);
  await settle(page);
  expect(reads).toBe(2);
});

test('share button opens dialog', async ({ mount, page }) => {
  await stubApi(page, { '/api/me': { json: me }, [deckPath]: { json: deckPage } });
  await mount(<AppRoutes />, route);

  await expect(page.getByTestId('sharing-dialog')).toHaveCount(0);
  await page.getByTestId('deck-share').click();
  await expect(page.getByTestId('sharing-dialog')).toBeVisible();
});

test('present opens the player, and nothing is marked as coming later', async ({ mount, page }) => {
  // Without a hub, leaving the deck page throws from its LeaveDeck cleanup while the player mounts, and that can unmount the
  // whole tree (the location probe included) before the assertion reads it.
  await stubDeckHub(page);
  await stubApi(page, { '/api/me': { json: me }, [deckPath]: { json: deckPage } });
  await mount(
    <LocationProbe>
      <AppRoutes />
    </LocationProbe>,
    route,
  );

  await expect(page.getByTestId('deck-present')).toBeVisible();
  // Nothing on the page is kept for later, and nothing names a ticket.
  await expect(page.getByTestId('deck-later')).toHaveCount(0);
  await expect(page.locator('body')).not.toContainText(/coming later|later on this page|SW-\d/i);

  await expect(page.getByTestId('deck-present')).toHaveAttribute('href', deckPage.playUrl);
  await page.getByTestId('deck-present').click();
  await expect(page.getByTestId('location')).toHaveText(deckPage.playUrl);
});

test('deck not found', async ({ mount, page }) => {
  await stubApi(page, {
    '/api/me': { json: me },
    [deckPath]: { status: 404, json: { error: 'Deck not found.' } },
  });
  await mount(<AppRoutes />, route);

  await expect(page.getByTestId('deck-not-found')).toHaveText('Deck not found');
  await expect(page.getByTestId('deck-thumb')).toHaveCount(0);
});

test('api error shows message', async ({ mount, page }) => {
  await stubApi(page, {
    '/api/me': { json: me },
    [deckPath]: { status: 500, json: { error: 'Something went wrong.' } },
  });
  await mount(<AppRoutes />, route);

  await expect(page.getByTestId('deck-error')).toHaveText('Something went wrong.');
});

// The baseline comes from CI's playwright job (never from a dev machine); E2
// refreshes the baselines from its report.
test('deck page screenshot', async ({ mount, page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await stubApi(page, {
    '/api/me': { json: me },
    [deckPath]: { json: deckPage },
    [`${deckPath}/translations`]: { json: translationsSample },
  });
  await mount(<AppRoutes />, route);
  await expect(page.getByTestId('deck-thumb')).toHaveCount(3);
  await expect(page.getByTestId('activity-row')).toHaveCount(4);
  await expect(page.getByTestId('translations-row')).toHaveCount(3);
  await expect(page).toHaveScreenshot('deck-page.png');
});

// SW-2070 D1, D12: the author panel under a slide's speaker notes, and the slide list's open-feedback-count badge.
test('the slide list shows each slide its open feedback count, and the open slide its own threads', async ({
  mount,
  page,
}) => {
  await stubApi(page, {
    '/api/me': { json: me },
    [deckPath]: { json: deckPage },
    [`${deckPath}/feedback`]: {
      json: {
        slides: [
          {
            slide: 1,
            threads: [
              {
                id: 'fb-1',
                authorName: 'Riley',
                byAgent: false,
                isMe: false,
                body: 'Hard to read from the back row.',
                approvalStatus: 'pending',
                rejectionReason: null,
                resolved: false,
                atLabel: 'just now',
                replies: [],
              },
              {
                id: 'fb-2',
                authorName: 'Riley',
                byAgent: false,
                isMe: false,
                body: 'Already fixed, thanks.',
                approvalStatus: 'approved',
                rejectionReason: null,
                resolved: true,
                atLabel: 'yesterday',
                replies: [],
              },
            ],
          },
        ],
      },
    },
  });
  await mount(<AppRoutes />, route);

  const thumbs = page.getByTestId('deck-thumb');
  // Slide 1 has one open thread (fb-2 is resolved, so it does not count); slide 2 has none.
  await expect(thumbs.nth(0).getByTestId('feedback-count-badge')).toHaveText('1');
  await expect(thumbs.nth(1).getByTestId('feedback-count-badge')).toHaveCount(0);

  await thumbs.nth(0).getByTestId('deck-thumb-select').click();
  await page.getByTestId('slide-details-tab-feedback').click();
  await expect(page.getByTestId('feedback-thread-fb-1')).toBeVisible();
  await expect(page.getByTestId('feedback-thread-fb-2')).toBeVisible();
});

test('the open slide feedback panel refetches on a feedbackChanged event', async ({
  mount,
  page,
}) => {
  const hub = await stubDeckHub(page);
  let feedbackReads = 0;
  await stubApi(page, { '/api/me': { json: me }, [deckPath]: { json: deckPage } });
  await page.route(`**${deckPath}/feedback`, (r) => {
    feedbackReads += 1;
    return r.fulfill({ json: { slides: [] } });
  });
  await mount(<AppRoutes />, route);
  await page.getByTestId('deck-thumb').first().getByTestId('deck-thumb-select').click();
  await page.getByTestId('slide-details-tab-feedback').click();
  await expect(page.getByTestId('feedback-list-empty')).toBeVisible();
  // One read for the slide list's badge (mount) and one for AuthorFeedbackPanel when the Feedback tab is clicked
  // (SW-2184: the panel is lazy-mounted and reads on first mount, same count as before the tab bar).
  await expect.poll(() => feedbackReads).toBe(2);

  await page.route(`**${deckPath}/feedback`, (r) => {
    feedbackReads += 1;
    return r.fulfill({
      json: {
        slides: [
          {
            slide: 1,
            threads: [
              {
                id: 'fb-3',
                authorName: 'Riley',
                byAgent: false,
                isMe: false,
                body: 'New comment just now.',
                approvalStatus: 'pending',
                rejectionReason: null,
                resolved: false,
                atLabel: 'just now',
                replies: [],
              },
            ],
          },
        ],
      },
    });
  });
  hub.push({ type: 'feedbackChanged', deckId: deckPage.id });

  await expect(page.getByTestId('feedback-thread-fb-3')).toBeVisible();
});

// The slide list's badges (D12), as in SW-2070's mock-up: blue for open feedback, amber where the author must approve
// some, on light and dark slides, beside a checks badge, and none for a slide whose feedback is all rejected or resolved.
test('screenshot: slide list with feedback badges in both colours', async ({ mount, page }) => {
  const [waiting, approved, rejected, resolved] = feedbackStates;
  const sixSlides = {
    ...deckPage,
    slides: [...deckPage.slides, ...deckPage.slides].map((slide, index) => ({
      ...slide,
      id: `${slide.id}-${index}`,
      number: index + 1,
    })),
  };
  await stubApi(page, {
    '/api/me': { json: me },
    [deckPath]: { json: sixSlides },
    [`${deckPath}/feedback`]: {
      json: {
        slides: [
          { slide: 1, threads: [approved] },
          { slide: 2, threads: [approved] },
          { slide: 3, threads: [waiting] },
          { slide: 5, threads: [waiting, approved] },
          { slide: 6, threads: [rejected, resolved] },
        ],
      },
    },
  });
  await mount(<AppRoutes />, route);
  const badge = (slide: number) =>
    page
      .getByTestId('deck-thumb')
      .nth(slide - 1)
      .getByTestId('feedback-count-badge');
  await expect(badge(1)).toHaveAttribute('title', '1 open comment');
  await expect(badge(3)).toHaveAttribute('title', '1 open comment, 1 needs your approval');
  await expect(badge(5)).toHaveText('2');
  await expect(badge(4)).toHaveCount(0);
  await expect(badge(6)).toHaveCount(0);
  await expect(page.getByTestId('deck-thumbs')).toHaveAttribute('data-checks-measured', 'true');
  await page.evaluate(() => document.fonts.ready);
  await expect(page.getByTestId('deck-thumbs')).toHaveScreenshot('deck-feedback-badges.png');
});

test('DeckPage_WhenTheViewerCannotEdit_ShouldAskForNoResults', async ({ mount, page }) => {
  const asked: string[] = [];
  page.on('request', (request) => asked.push(new URL(request.url()).pathname));
  await stubApi(page, {
    '/api/me': { json: me },
    [deckPath]: { json: { ...deckPage, canEdit: false, isOwner: false, access: 'view' } },
    [`${deckPath}/results`]: { json: talkList },
  });
  await mount(<AppRoutes />, route);
  await expect(page.getByTestId('deck-thumb')).toHaveCount(3);
  await settle(page);

  expect(asked).toContain(deckPath);
  expect(asked).not.toContain(`${deckPath}/results`);
  await expect(page.getByTestId(RESULTS.link)).toHaveCount(0);
});
