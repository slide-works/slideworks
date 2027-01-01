import { test, expect } from '@playwright/experimental-ct-react';
import type { Page, Route } from 'playwright/test';
import samples from '../../../../contracts/screens/quick-polls.json' with { type: 'json' };
import type { DeckPageView } from '../../api/types';
import { AppRoutes } from '../../AppRoutes';
import { deckPage, me } from '../../test-support/fixtures/screens';
import { gate, settle } from '../../test-support/gate';
import { stubApi } from '../../test-support/stubApi';
import { stubDeckHub } from '../../test-support/stubDeckHub';
import type { QuickPollItem, QuickPollList } from '../types';
import { QuickPollsCard } from './QuickPollsCard';
import { QUICK_DECK_TEST_IDS as IDS } from './testIds';

const list = samples.list as QuickPollList;
const deckPath = `/api/decks/${deckPage.id}`;
const listPath = `**${deckPath}/quick-polls`;
const savePath = `**${deckPath}/quick-polls/*/save`;
const [numberPoll, , ratingPoll] = list.polls;
const unasked: QuickPollItem = { ...ratingPoll, preset: 'abcd', question: '', summary: 'B 45%' };
const asSlide = (poll: QuickPollItem): QuickPollItem => ({
  ...poll,
  saved: 'slide',
  savedSlide: 12,
});

const card = <QuickPollsCard deckId={deckPage.id} revision={1} onSaved={() => {}} />;

// The list as the server has it: a save that worked shows in the next read.
async function serve(page: Page, polls: QuickPollItem[]) {
  const server = { polls, reads: 0, saves: [] as unknown[] };
  await page.route(listPath, (route) => {
    server.reads += 1;
    return route.fulfill({ json: { ...list, polls: server.polls } });
  });
  await page.route(savePath, (route) => {
    server.saves.push(route.request().postDataJSON());
    const id = route.request().url().split('/').at(-2);
    server.polls = server.polls.map((poll) => (poll.id === id ? asSlide(poll) : poll));
    return route.fulfill({ json: server.polls.find((poll) => poll.id === id) });
  });
  return server;
}

const refuse = (status: number, error: string) => (route: Route) =>
  route.fulfill({ status, json: { error } });

test('the card lists the polls', async ({ mount, page }) => {
  await serve(page, list.polls);
  const root = await mount(card);

  await expect(root.getByRole('heading')).toHaveText('Quick polls from your last talk');
  await expect(page.getByTestId(IDS.played)).toHaveText('2026-12-26 15:46 UTC · 41 joined');
  await expect(page.getByTestId(IDS.question)).toHaveText(list.polls.map((poll) => poll.question));
  await expect(page.getByTestId(IDS.details)).toHaveText([
    'Number · asked on slide 8 · 34 answers · Middle 38',
    'Yes / No · asked on slide 8 · 38 answers · Yes 68%',
    'Rating · asked on slide 8 · 35 answers · 3.7 of 5',
  ]);
  await expect(page.getByTestId(IDS.saved)).toHaveText([
    '✓ Now slide 9',
    'Added when the talk ends',
  ]);
  await expect(page.getByTestId(IDS.save)).toHaveCount(1);
});

test('the card draws a word cloud and a short text', async ({ mount, page }) => {
  const { cloud, text } = samples.quickOpen.items;
  await serve(page, [cloud, text] as QuickPollItem[]);
  await mount(card);

  await expect(page.getByTestId(IDS.details)).toHaveText([
    'Word cloud · asked on slide 8 · 3 answers · 2 words',
    'Short text · asked on slide 8 · 2 answers',
  ]);
  await expect(page.getByTestId(IDS.save)).toHaveCount(2);
});

for (const [preset, name] of [
  ['cloud', 'Save as a word cloud slide'],
  ['text', 'Save as a short text slide'],
  ['abcd', 'Save as a poll slide'],
] as const) {
  test(`the form for a ${preset} poll is named for its slide`, async ({ mount, page }) => {
    await serve(page, [{ ...unasked, preset }]);
    await mount(card);
    await page.getByTestId(IDS.save).click();

    await expect(page.getByTestId(IDS.form)).toHaveAccessibleName(name);
  });
}

test('the card is absent when there were none', async ({ mount, page }) => {
  let reads = 0;
  await page.route(listPath, (route) => {
    reads += 1;
    return route.fulfill({ json: samples.emptyList });
  });
  const answered = page.waitForResponse(listPath);
  await mount(card);
  await (await answered).finished();
  await settle(page);

  expect(reads).toBeGreaterThan(0);
  await expect(page.getByTestId(IDS.card)).toHaveCount(0);
  await expect(page.locator('#quick-polls')).toHaveCount(0);
});

test('saving one shows its slide number, and focus goes to it', async ({ mount, page }) => {
  const server = await serve(page, [ratingPoll]);
  await mount(card);
  await page.getByTestId(IDS.save).click();

  await expect(page.getByTestId(IDS.saved)).toHaveText('✓ Now slide 12');
  await expect(page.getByTestId(IDS.saved)).toBeFocused();
  await expect(page.getByTestId(IDS.save)).toHaveCount(0);
  expect(server.saves).toEqual([{}]);
  await expect.poll(() => server.reads).toBe(2);
});

test('a waiting save reads that it is added when the talk ends', async ({ mount, page }) => {
  const waiting: QuickPollItem = { ...ratingPoll, saved: 'waiting' };
  await page.route(listPath, (route) => route.fulfill({ json: { ...list, polls: [ratingPoll] } }));
  await page.route(savePath, async (route) => {
    await page.unroute(listPath);
    await page.route(listPath, (next) => next.fulfill({ json: { ...list, polls: [waiting] } }));
    await route.fulfill({ json: waiting });
  });
  await mount(card);
  await page.getByTestId(IDS.save).click();

  await expect(page.getByTestId(IDS.saved)).toHaveText('Added when the talk ends');
  await expect(page.getByTestId(IDS.saved)).toBeFocused();
});

test('a double click saves once', async ({ mount, page }) => {
  const held = gate();
  let saves = 0;
  const server = await serve(page, [ratingPoll]);
  // Held here, then answered by `serve`, whose next read has the save.
  await page.route(savePath, async (route) => {
    saves += 1;
    await held.opened;
    await route.fallback();
  });
  await mount(card);
  const save = page.getByTestId(IDS.save);
  await save.dblclick();
  await expect(save).toHaveAttribute('aria-disabled', 'true');
  // A press by key while it runs sends nothing either.
  await save.press('Enter');
  await settle(page);
  expect(saves).toBe(1);

  held.release();
  await expect.poll(() => server.reads).toBe(2);
  await settle(page);
  await expect(page.getByTestId(IDS.saved)).toBeVisible();
  expect(saves).toBe(1);
});

test('saving without a question asks for it, and keeps the text on an error', async ({
  mount,
  page,
}) => {
  const server = await serve(page, [unasked]);
  await page.route(savePath, refuse(400, 'question: no line breaks or control characters'));
  await mount(card);
  await expect(page.getByTestId(IDS.question)).toHaveText('No question typed');
  // A double click opens the form and saves nothing.
  await page.getByTestId(IDS.save).dblclick();

  const input = page.getByTestId(IDS.input);
  await expect(input).toBeFocused();
  await expect(input).toHaveAttribute('placeholder', 'What did you ask?');
  await expect(page.getByTestId(IDS.blank)).toHaveCount(0);
  await input.fill('   ');
  await input.press('Enter');
  await expect(page.getByTestId(IDS.blank)).toHaveText('Type the question this slide asks.');
  expect(server.saves).toEqual([]);

  await input.fill('  Which would you pick?  ');
  await page.getByTestId(IDS.confirm).click();
  await expect(page.getByTestId(IDS.saveError)).toHaveText(
    'question: no line breaks or control characters',
  );
  await expect(input).toHaveValue('  Which would you pick?  ');

  await page.unroute(savePath);
  const sent: unknown[] = [];
  await page.route(savePath, (route) => {
    sent.push(route.request().postDataJSON());
    return route.fulfill({ json: asSlide(unasked) });
  });
  await page.unroute(listPath);
  await page.route(listPath, (route) =>
    route.fulfill({ json: { ...list, polls: [asSlide(unasked)] } }),
  );
  await page.getByTestId(IDS.confirm).click();
  await expect(page.getByTestId(IDS.saved)).toHaveText('✓ Now slide 12');
  await expect(page.getByTestId(IDS.saved)).toBeFocused();
  await expect(page.getByTestId(IDS.form)).toHaveCount(0);
  await expect(page.getByTestId(IDS.saveError)).toHaveCount(0);
  expect(sent).toEqual([{ question: 'Which would you pick?' }]);
});

test('Esc and Cancel close the form back to its button, but not an Esc that ends a composition', async ({
  mount,
  page,
}) => {
  await serve(page, [unasked]);
  await mount(card);
  const save = page.getByTestId(IDS.save);
  const input = page.getByTestId(IDS.input);

  await save.click();
  await input.dispatchEvent('keydown', { key: 'Escape', isComposing: true });
  await expect(input).toBeFocused();
  await input.press('Escape');
  await expect(page.getByTestId(IDS.form)).toHaveCount(0);
  await expect(save).toBeFocused();

  await save.click();
  await page.getByTestId(IDS.cancel).click();
  await expect(save).toBeFocused();
});

test('a poll saved on another screen shows where it went', async ({ mount, page }) => {
  const server = await serve(page, [ratingPoll]);
  await page.route(savePath, (route) => {
    server.polls = [asSlide(ratingPoll)];
    return refuse(409, 'already_saved')(route);
  });
  await mount(card);
  await page.getByTestId(IDS.save).click();

  await expect(page.getByTestId(IDS.saved)).toHaveText('✓ Now slide 12');
  await expect(page.getByTestId(IDS.saved)).toBeFocused();
});

test('a refusal shows beside the button, which stays', async ({ mount, page }) => {
  await serve(page, [ratingPoll]);
  await page.route(savePath, refuse(409, 'no_answers'));
  await mount(card);
  await page.getByTestId(IDS.save).click();

  await expect(page.getByTestId(IDS.saveError)).toHaveText('Nobody answered this poll.');
  await expect(page.getByTestId(IDS.save)).toBeFocused();
});

test('a list that fails to load says so, and Try again brings it', async ({ mount, page }) => {
  await page.route(listPath, refuse(500, 'boom'));
  await mount(card);
  await expect(page.getByTestId(IDS.loadError)).toHaveText("Couldn't load your quick polls.");

  await page.unroute(listPath);
  await serve(page, list.polls);
  await page.getByTestId(IDS.retry).click();

  await expect(page.getByTestId(IDS.row)).toHaveCount(3);
  await expect(page.getByRole('heading')).toBeFocused();
  await expect(page.getByTestId(IDS.loadError)).toHaveCount(0);
});

test('Try again that finds none says so', async ({ mount, page }) => {
  await page.route(listPath, refuse(500, 'boom'));
  await mount(card);
  await expect(page.getByTestId(IDS.retry)).toBeVisible();

  await page.unroute(listPath);
  await page.route(listPath, (route) => route.fulfill({ json: samples.emptyList }));
  await page.getByTestId(IDS.retry).click();

  await expect(page.getByTestId(IDS.none)).toHaveText('Your last talk had no quick polls.');
  await expect(page.getByTestId(IDS.none)).toBeFocused();
});

const atDeck = { hooksConfig: { route: `/decks/${deckPage.id}` } };

test('the deck page shows the slide a save added', async ({ mount, page }) => {
  const added: DeckPageView = {
    ...deckPage,
    revision: deckPage.revision + 1,
    slides: [
      ...deckPage.slides,
      { ...deckPage.slides[2], id: '6f1d2c3b-0000-4000-8000-000000000004', number: 4 },
    ],
  };
  let view: DeckPageView = deckPage;
  await stubApi(page, { '/api/me': { json: me } });
  await page.route(`**${deckPath}`, (route) => route.fulfill({ json: view }));
  const server = await serve(page, [ratingPoll]);
  await page.route(savePath, (route) => {
    view = added;
    server.polls = [asSlide(ratingPoll)];
    return route.fulfill({ json: asSlide(ratingPoll) });
  });
  await mount(<AppRoutes />, atDeck);
  await expect(page.getByTestId('deck-thumb')).toHaveCount(3);
  await page.getByTestId(IDS.save).click();

  await expect(page.getByTestId('deck-thumb')).toHaveCount(4);
  await expect(page.getByTestId(IDS.saved)).toBeFocused();
});

test('a failed list leaves the rest of the deck page working', async ({ mount, page }) => {
  await stubApi(page, {
    '/api/me': { json: me },
    [deckPath]: { json: deckPage },
    [`${deckPath}/quick-polls`]: 'network-down',
  });
  await mount(<AppRoutes />, atDeck);

  await expect(page.getByTestId(IDS.loadError)).toBeVisible();
  await page.getByTestId('deck-thumb-select').first().click();
  await expect(page.getByTestId('slide-dialog-title')).toHaveText('Slide 1 of 3');
});

test("a person who can't present gets no card, and the page asks for none", async ({
  mount,
  page,
}) => {
  const asked: string[] = [];
  page.on('request', (request) => asked.push(new URL(request.url()).pathname));
  await stubApi(page, {
    '/api/me': { json: me },
    [deckPath]: { json: { ...deckPage, canEdit: false, isOwner: false } },
  });
  await mount(<AppRoutes />, atDeck);
  await expect(page.getByTestId('deck-thumb')).toHaveCount(3);
  await settle(page);

  expect(asked).toContain(deckPath);
  expect(asked.filter((path) => path.includes('quick-polls'))).toEqual([]);
  await expect(page.getByTestId(IDS.card)).toHaveCount(0);
});

// The deck page open on a deck whose last talk had no quick polls, once it has joined the deck and read again.
async function openDeck(page: Page, mount: () => Promise<unknown>) {
  const hub = await stubDeckHub(page);
  const deck = { view: deckPage, reads: 0 };
  await stubApi(page, { '/api/me': { json: me } });
  await page.route(`**${deckPath}`, (route) => {
    deck.reads += 1;
    return route.fulfill({ json: deck.view });
  });
  const server = await serve(page, []);
  await mount();
  await expect.poll(() => hub.joined).toEqual([deckPage.id]);
  await expect.poll(() => deck.reads).toBe(2);
  await expect.poll(() => server.reads).toBeGreaterThan(0);
  await settle(page);
  await expect(page.getByTestId(IDS.card)).toHaveCount(0);
  return { hub, deck, server };
}

test('the deck page shows the card when a talk ends while it is open', async ({ mount, page }) => {
  const { hub, server } = await openDeck(page, () => mount(<AppRoutes />, atDeck));
  server.polls = list.polls;
  hub.push({ type: 'liveChanged', deckId: deckPage.id });

  await expect(page.getByTestId(IDS.row)).toHaveCount(3);
});

test('the deck page reads the list again for a changed deck', async ({ mount, page }) => {
  const { hub, deck, server } = await openDeck(page, () => mount(<AppRoutes />, atDeck));
  server.polls = list.polls;
  deck.view = { ...deckPage, revision: deckPage.revision + 1 };
  hub.push({ type: 'deckChanged', deckId: deckPage.id });

  await expect(page.getByTestId(IDS.row)).toHaveCount(3);
});

test('the deck page reads the list again after a reconnect', async ({ mount, page }) => {
  const { hub, server } = await openDeck(page, () => mount(<AppRoutes />, atDeck));
  // The talk ends while the connection is down, so its liveChanged is never heard.
  server.polls = list.polls;
  hub.drop();

  await expect.poll(() => hub.joined).toEqual([deckPage.id, deckPage.id]);
  await expect(page.getByTestId(IDS.row)).toHaveCount(3);
});

test('a later read that fails keeps the list that is shown', async ({ mount, page }) => {
  await serve(page, list.polls);
  const root = await mount(card);
  await expect(page.getByTestId(IDS.row)).toHaveCount(3);

  await page.route(listPath, refuse(503, 'unavailable'));
  const answered = page.waitForResponse(listPath);
  await root.update(<QuickPollsCard deckId={deckPage.id} revision={2} onSaved={() => {}} />);
  await (await answered).finished();
  await settle(page);

  await expect(page.getByTestId(IDS.row)).toHaveCount(3);
  await expect(page.getByTestId(IDS.loadError)).toHaveCount(0);
});

test('a later read that fails on a talk with no quick polls shows nothing', async ({
  mount,
  page,
}) => {
  const server = await serve(page, []);
  const root = await mount(card);
  await expect.poll(() => server.reads).toBe(1);
  await settle(page);

  await page.route(listPath, refuse(503, 'unavailable'));
  const answered = page.waitForResponse(listPath);
  await root.update(<QuickPollsCard deckId={deckPage.id} revision={2} onSaved={() => {}} />);
  await (await answered).finished();
  await settle(page);

  await expect(page.getByTestId(IDS.card)).toHaveCount(0);
});

const sample = (change: Partial<QuickPollItem>, index: number): QuickPollItem => ({
  ...ratingPoll,
  id: `sample-${index}`,
  saved: 'none',
  savedSlide: null,
  ...change,
});

const every = (
  [
    { preset: 'yesNo', question: 'Who has tried this?', summary: 'Yes 68%' },
    { preset: 'yesNoNotSure', question: 'Would you use it?', summary: 'Not sure 40%' },
    { preset: 'agree', question: 'We ship often enough', summary: 'Strongly disagree 31%' },
    { preset: 'rating', question: 'How confident are you?', summary: '4.0 of 5' },
    { preset: 'abcd', question: '', summary: 'B 45%' },
    {
      preset: 'number',
      question:
        'How many pull requests did your whole team merge in the last week, counting the small ones nobody wanted to review?',
      summary: numberPoll.summary,
    },
    {
      preset: 'yesNo',
      question: 'Shipped on Friday?',
      summary: 'Yes 68%',
      saved: 'slide',
      savedSlide: 12,
    },
    { preset: 'yesNo', question: 'Again next week?', summary: 'No 57%', saved: 'waiting' },
  ] satisfies Partial<QuickPollItem>[]
).map(sample);

test('screenshot: card', async ({ mount, page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await serve(page, every);
  const root = await mount(card);
  await page.getByRole('button', { name: 'Quick polls from your last talk' }).click();
  await expect(page.getByTestId(IDS.row)).toHaveCount(every.length);
  await expect(root).toHaveScreenshot('quick-polls-card-360.png');
});

test('screenshot: form', async ({ mount, page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await serve(page, [unasked]);
  await page.route(savePath, refuse(409, 'no_answers'));
  const root = await mount(card);
  await page.getByRole('button', { name: 'Quick polls from your last talk' }).click();
  await page.getByTestId(IDS.save).click();
  await page.getByTestId(IDS.input).fill('Which would you pick?');
  await page.getByTestId(IDS.confirm).click();
  await expect(page.getByTestId(IDS.saveError)).toBeVisible();
  await expect(root).toHaveScreenshot('quick-polls-form-360.png');
});
