import { test, expect } from '@playwright/experimental-ct-react';
import type { ActivityRow, DeckPageView, LooksView } from '../api/types';
import { AppRoutes } from '../AppRoutes';
import {
  PALETTES,
  TEMPLATES,
  looksPaletteOf,
  looksTemplateOf,
} from '../test-support/fixtures/lookViewOf';
import { deckPage, me } from '../test-support/fixtures/screens';
import { translationsSample } from '../test-support/fixtures/translationsView';
import { deckCorrectionsView } from '../test-support/fixtures/deckCorrections';
import { stubApi } from '../test-support/stubApi';
import { stubDeckHub } from '../test-support/stubDeckHub';

const route = { hooksConfig: { route: `/decks/${deckPage.id}` } };
const deckPath = `/api/decks/${deckPage.id}`;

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
});

const stubs = (view: DeckPageView) => ({
  '/api/me': { json: me },
  [deckPath]: { json: view },
  [`${deckPath}/translations`]: { json: translationsSample },
});

// count changes, newest first: "change <count>" down to "change 1".
const changes = (count: number): ActivityRow[] =>
  Array.from({ length: count }, (_, index) => ({
    ...deckPage.activity[0],
    summary: `change ${count - index}`,
  }));

test('DeckPage_SideColumn_ShouldEndWhereTheHeaderEnds', async ({ mount, page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await stubApi(page, stubs(deckPage));
  await mount(<AppRoutes />, route);
  await expect(page.getByTestId('look-panel')).toBeVisible();
  await expect(page.getByTestId('translations-row')).toHaveCount(3);

  const right = async (locator: ReturnType<typeof page.getByTestId>) => {
    const box = (await locator.boundingBox())!;
    return box.x + box.width;
  };
  const edge = await right(page.getByTestId('deck-title').locator('..'));
  for (const card of ['look-panel', 'deck-activity']) {
    expect(await right(page.getByTestId(card)), card).toBeLessThanOrEqual(edge + 0.5);
  }
  // The file input is what reached past its card: it stays inside the panel's padding.
  expect(await right(page.getByTestId('logo-field-file'))).toBeLessThanOrEqual(
    (await right(page.getByTestId('look-panel'))) - 12,
  );
});

test('DeckPage_Activity_WhenNoChangesYet_ShouldSaySoWithNothingToOpen', async ({ mount, page }) => {
  await stubApi(page, stubs({ ...deckPage, activity: [] }));
  await mount(<AppRoutes />, route);

  await expect(page.getByTestId('deck-activity')).toContainText('Nothing yet.');
  await expect(page.getByTestId('activity-all')).toHaveCount(0);
});

test('DeckPage_Activity_WhenExactlyTheShortList_ShouldShowAllWithoutADialog', async ({
  mount,
  page,
}) => {
  await stubApi(page, stubs({ ...deckPage, activity: changes(5) }));
  await mount(<AppRoutes />, route);

  await expect(page.getByTestId('activity-row')).toHaveCount(5);
  await expect(page.getByTestId('activity-all')).toHaveCount(0);
});

test('DeckPage_Activity_ShouldSitAboveTheLookPanel', async ({ mount, page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await stubApi(page, stubs(deckPage));
  await mount(<AppRoutes />, route);

  const activity = (await page.getByTestId('deck-activity').boundingBox())!;
  const look = (await page.getByTestId('look-panel').boundingBox())!;
  expect(activity.y + activity.height).toBeLessThanOrEqual(look.y);
});

for (const width of [1280, 360]) {
  test(`DeckPage_Activity_WhenMore_ShouldOpenTheFullListInADialog at ${width}px`, async ({
    mount,
    page,
  }) => {
    await page.setViewportSize({ width, height: 640 });
    await stubApi(page, stubs({ ...deckPage, activity: changes(30) }));
    await mount(<AppRoutes />, route);
    const side = page.getByTestId('deck-activity');
    await expect(side.getByTestId('activity-row')).toHaveCount(5);
    await expect(side.getByTestId('activity-row').first()).toContainText('change 30');

    // A click on a change, not only on the button, opens the list.
    await side.getByTestId('activity-row').first().click({ force: true });
    const dialog = page.getByRole('dialog', { name: 'Activity' });
    await expect(dialog.getByTestId('activity-row')).toHaveCount(30);
    await expect(dialog.getByTestId('activity-dialog-close')).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(dialog.getByTestId('activity-dialog-list')).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(dialog.getByTestId('activity-dialog-close')).toBeFocused();

    const list = dialog.getByTestId('activity-dialog-list');
    expect(await list.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);
    await dialog.getByTestId('activity-row').last().scrollIntoViewIfNeeded();
    await expect(dialog.getByTestId('activity-row').last()).toBeInViewport();
    await expect(dialog.getByTestId('activity-dialog-close')).toBeInViewport();
    const box = (await dialog.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(width);

    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(side.getByTestId('activity-all')).toBeFocused();
  });
}

test('DeckPage_Activity_WhenTheDeckChangesUnderTheDialog_ShouldShowTheNewChange', async ({
  mount,
  page,
}) => {
  const hub = await stubDeckHub(page);
  let view: DeckPageView = { ...deckPage, activity: changes(6) };
  await stubApi(page, stubs(view));
  await page.route(`**${deckPath}`, (route) => route.fulfill({ json: view }));
  await mount(<AppRoutes />, route);
  await expect.poll(() => hub.joined).toEqual([deckPage.id]);
  await page.getByTestId('activity-all').click();
  const dialog = page.getByTestId('activity-dialog');
  await expect(dialog.getByTestId('activity-row')).toHaveCount(6);

  view = { ...view, activity: changes(7) };
  hub.push({ type: 'deckChanged', deckId: deckPage.id });

  await expect(dialog.getByTestId('activity-row')).toHaveCount(7);
  await expect(dialog.getByTestId('activity-row').first()).toContainText('change 7');
  await expect(dialog.getByTestId('activity-dialog-close')).toBeFocused();
  await dialog.getByTestId('activity-dialog-close').click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByTestId('activity-all')).toBeFocused();
});

test('Activity_WhenTheDeckChangesUnderTheDialog_ShouldRaiseTheCount', async ({ mount, page }) => {
  const hub = await stubDeckHub(page);
  const repeated: ActivityRow = { ...deckPage.activity[0]!, summary: 'added a slide' };
  let view: DeckPageView = { ...deckPage, activity: [repeated, ...changes(6)] };
  await stubApi(page, stubs(view));
  await page.route(`**${deckPath}`, (route) => route.fulfill({ json: view }));
  await mount(<AppRoutes />, route);
  await expect.poll(() => hub.joined).toEqual([deckPage.id]);
  await page.getByTestId('activity-all').click();
  const dialog = page.getByTestId('activity-dialog');
  const newest = dialog.getByTestId('activity-row').first();
  await expect(dialog.getByTestId('activity-row')).toHaveCount(7);
  await expect(newest).not.toContainText('×');

  view = { ...view, activity: [{ ...repeated, atLabel: 'just now' }, ...view.activity] };
  hub.push({ type: 'deckChanged', deckId: deckPage.id });

  await expect(newest).toContainText('added a slide ×2');
  await expect(newest).toContainText('just now');
  await expect(dialog.getByTestId('activity-row')).toHaveCount(7);
});

test('DeckPage_Activity_ShouldShowPeoplesAvatarsAndAnAiTileForAgents', async ({ mount, page }) => {
  const person: ActivityRow = {
    actor: 'Ada Brooks',
    actorKind: 'person',
    via: 'web',
    tool: null,
    summary: 'edited slide 2',
    atLabel: 'just now',
    isMe: false,
    avatar: { initials: 'AB', colour: 'violet', pictureUrl: null },
  };
  await stubApi(page, stubs({ ...deckPage, activity: [person, deckPage.activity[0]] }));
  await mount(<AppRoutes />, route);

  const rows = page.getByTestId('activity-row');
  await expect(rows.nth(0).getByTestId('activity-avatar')).toHaveAttribute('data-colour', 'violet');
  await expect(rows.nth(0).getByTestId('activity-avatar')).toHaveText('AB');
  await expect(rows.nth(1).getByTestId('activity-avatar')).toHaveCount(0);
  await expect(rows.nth(1)).toContainText('AI');
});

test('DeckPage_WhenSomeoneElsesDeck_ShouldSayWhoseItIs', async ({ mount, page }) => {
  await stubApi(
    page,
    stubs({
      ...deckPage,
      isOwner: false,
      access: 'write',
      ownerName: 'Ada Brooks',
      ownerAvatar: { initials: 'AB', colour: 'violet', pictureUrl: null },
    }),
  );
  await mount(<AppRoutes />, route);

  await expect(page.getByTestId('deck-owner')).toContainText("Ada Brooks's deck");
  await expect(page.getByTestId('deck-owner-avatar')).toHaveText('AB');
});

test('DeckPage_WhenMyOwnDeck_ShouldShowNoOwnerChip', async ({ mount, page }) => {
  await stubApi(page, stubs(deckPage));
  await mount(<AppRoutes />, route);

  await expect(page.getByTestId('deck-title')).toBeVisible();
  await expect(page.getByTestId('deck-owner')).toHaveCount(0);
});

const sharings = [
  { level: 'private', people: 0, teams: 0, says: 'Private', tone: /bg-panel-2/ },
  { level: 'link', people: 0, teams: 0, says: 'Anyone with the link', tone: /bg-accent-soft/ },
  { level: 'named', people: 1, teams: 0, says: 'Shared with 1 person', tone: /bg-ok-soft/ },
  { level: 'named', people: 2, teams: 1, says: 'Shared with 1 team and 2 people', tone: /ok/ },
  { level: 'named', people: 0, teams: 0, says: 'Only you', tone: /bg-ok-soft/ },
] as const;

for (const { level, people, teams, says, tone } of sharings) {
  test(`DeckPage_SharingPill_ShouldSay ${says}`, async ({ mount, page }) => {
    const sharing = { level, viewerCount: people, teamCount: teams };
    await stubApi(page, stubs({ ...deckPage, sharing }));
    await mount(<AppRoutes />, route);

    await expect(page.getByTestId('deck-sharing-level')).toHaveText(says);
    await expect(page.getByTestId('deck-sharing-level')).toHaveClass(tone);
  });
}

test('DeckPage_DeepDiveSlide_ShouldBeTaggedOnItsThumbnailAndInTheDialog', async ({
  mount,
  page,
}) => {
  await stubApi(page, stubs(deckPage));
  await mount(<AppRoutes />, route);
  const thumbs = page.getByTestId('deck-thumb');

  await expect(thumbs.nth(2).getByTestId('deep-dive-tag')).toHaveText(/deep dive/i);
  await expect(thumbs.nth(0).getByTestId('deep-dive-tag')).toHaveCount(0);
  await thumbs.nth(2).getByRole('button', { name: 'Slide 3, close, deep dive' }).click();
  // The title row, beside the layout name: it shows without scrolling past the checks.
  const titleRow = page.locator('#slide-dialog-title').locator('..');
  await expect(titleRow.getByTestId('deep-dive-tag')).toBeVisible();
});

test('DeckPage_ActivityDialogAt200PercentText_ShouldShowTheWholeCloseButton', async ({
  mount,
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await stubApi(page, stubs({ ...deckPage, activity: changes(30) }));
  await mount(<AppRoutes />, route);
  await expect(page.getByTestId('activity-all')).toBeVisible();
  await page.addStyleTag({ content: 'html { font-size: 200% }' });

  await page.getByTestId('activity-all').click();

  const dialog = page.getByTestId('activity-dialog');
  await expect(dialog).toBeVisible();
  expect(await dialog.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
  const box = (await dialog.boundingBox())!;
  const close = (await dialog.getByTestId('activity-dialog-close').boundingBox())!;
  expect(close.x + close.width).toBeLessThanOrEqual(box.x + box.width - 1);
});

test('DeckPage_Thumbnail_ShouldLightUpOnHoverAndExplainItsBadge', async ({ mount, page }) => {
  await stubApi(page, stubs(deckPage));
  await mount(<AppRoutes />, route);
  const thumb = page.getByTestId('deck-thumb').nth(1);
  const badge = thumb.getByTestId('slide-checks-badge');
  await expect(badge).toHaveAttribute('title', /^\d+ problems?$/);
  await expect(badge.locator('svg')).toHaveCount(1);

  const frame = thumb.getByTestId('deck-thumb-select').locator('..');
  const colour = () => frame.evaluate((el) => getComputedStyle(el).borderTopColor);
  const before = await colour();
  // The badge is what the pointer is over, so its title shows, and a click on it opens the slide.
  await badge.hover();
  await expect.poll(colour).not.toBe(before);
  await badge.click();
  await expect(page.getByTestId('slide-dialog-title')).toHaveText('Slide 2 of 3');
});

test('screenshot: the full Activity list', async ({ mount, page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const agent = deckPage.activity[0]!;
  const person: ActivityRow = {
    ...agent,
    actor: 'Maximiliane Vanderbergen-Oyelaran',
    actorKind: 'person',
    via: 'web',
    tool: null,
    summary: 'changed the order of the slides in the part about the rollout plan',
    avatar: { initials: 'MV', colour: 'violet', pictureUrl: null },
  };
  const activity: ActivityRow[] = [
    { ...agent, summary: 'added slide 16', atLabel: '2 min ago' },
    { ...person, atLabel: '12 min ago' },
    { ...agent, summary: 'rewrote the notes on slide 8', tool: 'set_notes', atLabel: '1 h ago' },
    { ...agent, summary: 'added a poll to slide 9', tool: 'open_poll', atLabel: '2 h ago' },
    { ...person, summary: 'set the talk length to 30 minutes', atLabel: '3 h ago' },
    { ...agent, summary: 'added slides 5 to 12', tool: 'add_slides', atLabel: 'Yesterday' },
    { ...agent, summary: 'created the deck', tool: 'create_deck', atLabel: 'Yesterday' },
  ];
  await stubApi(page, stubs({ ...deckPage, activity }));
  await mount(<AppRoutes />, route);

  await page.getByTestId('activity-all').click();
  const dialog = page.getByTestId('activity-dialog');
  await expect(dialog.getByTestId('activity-row')).toHaveCount(activity.length);
  await page.evaluate(() => document.fonts.ready);
  await expect(dialog).toHaveScreenshot('activity-dialog.png');
});
