import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import type { SharingTeamView } from '../../api/types';
import {
  itemSharing,
  sharingWithTeams,
  teamPeople,
  teamSearch,
} from '../../test-support/fixtures/screens';
import { ShareListHarness } from '../../test-support/ShareListHarness';
import { SharingDialogHarness } from '../../test-support/SharingDialogHarness';
import { stubTeamsApi } from '../../test-support/stubTeamsApi';

const deckId = '7Kq2xYp9LmQa';
const payments = itemSharing.teams[0];
const [alex, mira] = itemSharing.people;
const supportId = teamSearch.teams[1].id;

const overlapOf = (...emails: string[]) => ({
  json: { overlap: emails.map((email) => ({ team: payments.id, email })) },
});

// The deck dialog on a deck with a team directory; returns the bodies of each PUT.
async function openDeckDialog(page: Page, mount: (jsx: React.JSX.Element) => Promise<unknown>) {
  const puts: unknown[] = [];
  await page.route(`**/api/decks/${deckId}/sharing`, (route) => {
    const request = route.request();
    if (request.method() === 'PUT') puts.push(request.postDataJSON());
    return route.fulfill({ json: sharingWithTeams });
  });
  await mount(<SharingDialogHarness deckId={deckId} />);
  await page.getByTestId('open-sharing').click();
  return puts;
}

test('ShareList_WhenATeamIsPickedByKeyboard_ShouldAddItAsAViewer', async ({ mount, page }) => {
  await stubTeamsApi(page);
  const component = await mount(<ShareListHarness teams={[]} />);
  const input = component.getByRole('combobox', {
    name: 'Add a team by name, or a person by their full email',
  });
  await expect(input).toHaveAttribute('placeholder', 'Team name or full email');
  await expect(component.getByTestId('sharing-people-count')).toHaveText('3 people');

  await input.fill('pay');
  const options = component.getByRole('listbox').getByRole('option');
  await expect(options).toHaveText(['Payments platform14 people', 'Payments support6 people']);
  await expect(component.getByTestId('sharing-suggestions')).toContainText('From Team directory');
  await expect(options.first()).toHaveAttribute('aria-selected', 'true');
  await input.press('ArrowDown');
  await expect(options.nth(1)).toHaveAttribute('aria-selected', 'true');
  await expect(input).toHaveAttribute(
    'aria-activedescendant',
    (await options.nth(1).getAttribute('id'))!,
  );
  await input.press('ArrowDown');
  await expect(options.first()).toHaveAttribute('aria-selected', 'true');
  await input.press('ArrowUp');
  await input.press('Enter');

  await expect(component.getByRole('listbox')).toHaveCount(0);
  await expect(input).toBeFocused();
  await expect(input).toHaveValue('');
  const team = component.getByTestId('sharing-team');
  await expect(team.getByTestId('sharing-team-name')).toHaveText('Payments support');
  await expect(team.getByTestId('sharing-team-count')).toHaveText('6 people');
  await expect(team.getByTestId('sharing-team-new')).toHaveText('New');
  await expect(team.getByLabel('Access for Payments support')).toHaveValue('read');
  await expect(component.getByTestId('sharing-people-count')).toHaveText('3 people, 1 team');
  await expect(component.getByTestId('sharing-new-note')).toHaveText(
    "The team isn't emailed, so send them the link.",
  );
  await expect(component.getByTestId('share-list-request')).toContainText(
    `"teams":[{"id":"${supportId}","access":"read"}]`,
  );
});

test('ShareList_WhenATeamIsClicked_ShouldAddItOnceAndCountTheEmails', async ({ mount, page }) => {
  await stubTeamsApi(page);
  const component = await mount(<ShareListHarness teams={[]} />);
  const input = component.getByTestId('sharing-email-input');

  await input.fill('pay');
  await component
    .getByRole('listbox')
    .getByRole('option', { name: /Payments support/ })
    .click();
  await expect(input).toBeFocused();
  await input.fill('pay');
  await component
    .getByRole('listbox')
    .getByRole('option', { name: /Payments platform/ })
    .click();
  await input.fill('kai@team.example');
  await expect(component.getByTestId('sharing-new-note')).toHaveText(
    "Saving emails 1 new person. Teams aren't emailed, so send them the link.",
  );

  await input.fill('pay');
  const listed = component.getByRole('listbox').getByRole('option', { name: /Payments support/ });
  await expect(listed).toContainText('Added');
  await listed.click();
  await expect(component.getByTestId('sharing-person-notice')).toHaveText(
    'Payments support is already on the list.',
  );
  await expect(component.getByTestId('sharing-team')).toHaveCount(2);
});

test('ShareList_WhenTyping_ShouldAskOnce200msAfterTheLastKeyAndNeverForAnEmail', async ({
  mount,
  page,
}) => {
  const requests = await stubTeamsApi(page);
  await page.clock.install({ time: 0 });
  const component = await mount(<ShareListHarness people={[]} teams={[]} />);
  await page.clock.pauseAt(60_000);
  const input = component.getByTestId('sharing-email-input');

  await input.fill('pa');
  await page.clock.runFor(150);
  await input.fill('pay');
  await page.clock.runFor(199);
  await expect(component.getByTestId('sharing-team-looking')).toHaveText('Looking for teams…');
  expect(requests).toHaveLength(0);
  await page.clock.runFor(1);
  await expect(component.getByRole('listbox').getByRole('option')).toHaveCount(2);
  expect(requests.map((request) => request.query)).toEqual(['pay']);

  await input.fill('pay@');
  await page.clock.runFor(1000);
  await expect(component.getByTestId('sharing-email-hint')).toHaveText(
    'Type their full email to share this playbook with them.',
  );
  await expect(component.getByRole('listbox')).toHaveCount(0);
  expect(requests).toHaveLength(1);
});

test('ShareList_WhenAnOlderAnswerLandsLast_ShouldKeepTheNewerOne', async ({ mount, page }) => {
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  const asked: string[] = [];
  await page.route(/\/api\/teams\?/, async (route) => {
    const query = new URL(route.request().url()).searchParams.get('query')!;
    asked.push(query);
    if (query === 'pay') await held;
    const teams = query === 'pay' ? teamSearch.teams : [teamSearch.teams[1]];
    await route.fulfill({ json: { ...teamSearch, teams } });
  });
  const component = await mount(<ShareListHarness people={[]} teams={[]} />);
  const input = component.getByTestId('sharing-email-input');

  await input.fill('pay');
  await expect.poll(() => asked).toEqual(['pay']);
  await input.fill('payments s');
  const options = component.getByRole('listbox').getByRole('option');
  await expect(options).toHaveText(['Payments support6 people']);

  const late = page.waitForResponse((response) => response.url().endsWith('query=pay'));
  release();
  await (await late).finished();
  // Lets the page run what the late answer would.
  await page.evaluate(() => new Promise((done) => setTimeout(done, 50)));
  await expect(options).toHaveText(['Payments support6 people']);
});

test('ShareList_WhenNoTeamMatchesOrTheSearchFails_ShouldStillAddPeople', async ({
  mount,
  page,
}) => {
  await stubTeamsApi(page, {
    search: [{ json: { ...teamSearch, teams: [] } }, { status: 500 }],
  });
  const component = await mount(<ShareListHarness people={[]} teams={[]} />);
  const input = component.getByTestId('sharing-email-input');

  await input.fill('paymnts');
  await expect(component.getByTestId('sharing-team-none')).toHaveText(
    'No team matches "paymnts". To add a person, type their full email.',
  );
  await input.fill('design');
  await expect(component.getByTestId('sharing-team-search-error')).toHaveText(
    "Couldn't look for teams. Try again.",
  );

  await input.fill('kai@team.example');
  await input.press('Enter');
  await expect(component.getByTestId('sharing-person-email')).toHaveText(['kai@team.example']);
  await expect(component.getByTestId('sharing-team-search-error')).toHaveCount(0);
});

test('ShareList_WhenEscIsPressed_ShouldCloseTheSuggestionsThenTheDialog', async ({
  mount,
  page,
}) => {
  await stubTeamsApi(page);
  const puts = await openDeckDialog(page, mount);
  const input = page.getByTestId('sharing-email-input');

  await input.fill('pay');
  await expect(page.getByRole('listbox').getByRole('option')).toHaveCount(2);
  await input.press('Escape');
  await expect(page.getByRole('listbox')).toHaveCount(0);
  await expect(input).toHaveValue('pay');
  await expect(page.getByTestId('sharing-dialog')).toBeVisible();

  // The half-typed name stops Save, keeps focus and shows its matches again.
  await page.getByTestId('sharing-save').click();
  await expect(input).toBeFocused();
  await expect(input).toHaveValue('pay');
  await expect(page.getByRole('listbox').getByRole('option')).toHaveCount(2);
  expect(puts).toHaveLength(0);

  await input.press('Escape');
  await input.press('Escape');
  await expect(page.getByTestId('sharing-dialog')).toHaveCount(0);
});

test('ShareList_WhenADirectoryIsSetUp_ShouldWordTheLevelsForTeams', async ({ mount, page }) => {
  await stubTeamsApi(page);
  await openDeckDialog(page, mount);
  const dialog = page.getByTestId('sharing-dialog');

  await expect(
    dialog.getByRole('radio', { name: 'Only people and teams below' }),
  ).toHaveAccessibleDescription('They sign in with their own email.');
  await expect(dialog.getByRole('radio', { name: 'Private' })).toHaveAccessibleDescription(
    "Only you, and agents signed in as you. People and teams below can't open it until you switch back.",
  );
  await expect(
    dialog.getByRole('radio', { name: 'Anyone with the link' }),
  ).toHaveAccessibleDescription(
    'Anyone can view and present. People and teams below with Can edit can still edit.',
  );
});

test('ShareList_WhenPeopleAreAlsoOnATeam_ShouldSayWhatTheyGet', async ({ mount, page }) => {
  const requests = await stubTeamsApi(page, { overlap: overlapOf(alex.email, mira.email) });
  const component = await mount(<ShareListHarness />);
  const also = component.getByTestId('sharing-person-also');
  const access = component.getByLabel('Access for Payments platform');

  // Alex has Can edit and Mira Can view, by email.
  await expect(also).toHaveText([
    'Also in Payments platform. Keeps Can edit.',
    'Also in Payments platform',
  ]);
  await access.selectOption('write');
  await expect(also).toHaveText([
    'Also in Payments platform',
    'Can edit through Payments platform',
  ]);

  const asked = requests.filter((request) => request.call === 'overlap').length;
  await component.getByTestId('sharing-email-input').fill('kai@team.example');
  await component.getByTestId('sharing-email-input').press('Enter');
  await expect
    .poll(() => requests.filter((request) => request.call === 'overlap').length)
    .toBe(asked + 1);
  expect(requests.at(-1)!.body).toEqual({
    teams: [payments.id],
    emails: [alex.email, 'kai@team.example', mira.email],
  });
});

test('ShareList_WhenSomeoneStillInATeamIsRemoved_ShouldSayTheyKeepAccess', async ({
  mount,
  page,
}) => {
  await stubTeamsApi(page, { overlap: overlapOf(alex.email, mira.email) });
  const component = await mount(<ShareListHarness />);
  await expect(component.getByTestId('sharing-person-also')).toHaveCount(2);
  const notice = component.getByTestId('sharing-person-notice');

  await component.getByRole('button', { name: `Remove ${alex.email}` }).click();
  await expect(notice).toHaveText(
    'Alex Chen is still in Payments platform, so they keep Can view.',
  );
  await expect(component.getByTestId('sharing-email-input')).toBeFocused();

  await component.getByRole('button', { name: 'Remove Payments platform' }).click();
  await expect(notice).toHaveText(
    `Payments platform removed. ${mira.email} was also added by email and keeps Can view.`,
  );
  await expect(component.getByTestId('sharing-person-also')).toHaveCount(0);
});

test('ShareList_WhenMoreThan50AreListed_ShouldAskAboutThemIn50s', async ({ mount, page }) => {
  const requests = await stubTeamsApi(page);
  const people = Array.from({ length: 51 }, (_, i) => ({
    ...mira,
    email: `p${i}@team.example`,
  }));
  await mount(<ShareListHarness people={people} />);

  await expect
    .poll(() =>
      requests
        .map((request) => (request.body as { emails: string[] }).emails.length)
        .sort((a, b) => a - b),
    )
    .toEqual([1, 50]);
});

test('ShareList_WhenShowPeopleIsOpened_ShouldLoadThemOnce', async ({ mount, page }) => {
  const requests = await stubTeamsApi(page, {
    people: { json: { ...teamPeople, total: 512 } },
  });
  const component = await mount(<ShareListHarness />);
  const show = component.getByRole('button', { name: 'Show people in Payments platform' });
  await expect(show).toHaveAttribute('aria-expanded', 'false');

  await show.click();
  await expect(component.getByTestId('sharing-team-person')).toHaveText([
    'Alex Chenalex@team.example',
    'lena@team.example',
  ]);
  await expect(component.getByTestId('sharing-team-people')).toContainText(
    'From Team directory, read 20 minutes ago',
  );
  await expect(component.getByTestId('sharing-team-more')).toHaveText('and 510 more');
  await component.getByRole('button', { name: 'Hide people in Payments platform' }).click();
  await expect(component.getByTestId('sharing-team-people')).toHaveCount(0);
  await show.click();
  await expect(component.getByTestId('sharing-team-person')).toHaveCount(2);
  expect(requests.filter((request) => request.call === 'people')).toHaveLength(1);
});

test('ShareList_WhenShowPeopleFails_ShouldSaySoAndTryAgainNextTime', async ({ mount, page }) => {
  await stubTeamsApi(page, { people: [{ status: 500 }, { json: teamPeople }] });
  const component = await mount(<ShareListHarness />);

  await component.getByTestId('sharing-team-show').click();
  await expect(component.getByTestId('sharing-team-people-error')).toHaveText(
    "Couldn't load the people on this team.",
  );
  await component.getByTestId('sharing-team-show').click();
  await component.getByTestId('sharing-team-show').click();
  await expect(component.getByTestId('sharing-team-person')).toHaveCount(2);
  await expect(component.getByTestId('sharing-team-people-error')).toHaveCount(0);
});

test('ShareList_WhenEveryoneIsListed_ShouldNotSayMore', async ({ mount, page }) => {
  await stubTeamsApi(page, { people: { json: { ...teamPeople, total: 2 } } });
  const component = await mount(<ShareListHarness />);

  await component.getByTestId('sharing-team-show').click();
  await expect(component.getByTestId('sharing-team-person')).toHaveCount(2);
  await expect(component.getByTestId('sharing-team-more')).toHaveCount(0);
});

test('ShareList_WhenAListedEmailIsTypedInAnotherCase_ShouldNotAddItAgain', async ({
  mount,
  page,
}) => {
  await stubTeamsApi(page);
  const component = await mount(
    <ShareListHarness teams={[]} people={[{ ...mira, email: 'Mira@Team.example' }]} />,
  );
  const input = component.getByTestId('sharing-email-input');

  await input.fill('mira@team.example');
  await expect(component.getByTestId('sharing-new-note')).toHaveCount(0);
  await input.press('Enter');
  await expect(component.getByTestId('sharing-person-notice')).toHaveText(
    'mira@team.example is already on the list.',
  );
  await expect(component.getByTestId('sharing-person')).toHaveCount(1);
});

test('ShareList_WhenATeamIsGone_ShouldOnlyOfferRemove', async ({ mount, page }) => {
  await stubTeamsApi(page);
  const gone: SharingTeamView = { ...payments, gone: true };
  const component = await mount(<ShareListHarness teams={[gone]} />);
  const team = component.getByTestId('sharing-team');

  await expect(team.getByTestId('sharing-team-gone')).toHaveText(
    'No longer in Team directory. Nobody gets in through it.',
  );
  await expect(team.getByRole('button')).toHaveCount(1);
  await expect(team.getByRole('combobox')).toHaveCount(0);
  await team.getByRole('button', { name: 'Remove Payments platform' }).click();
  await expect(component.getByTestId('sharing-team')).toHaveCount(0);
  await expect(component.getByTestId('sharing-email-input')).toBeFocused();
});

test('ShareList_WhenTheDirectoryIsStaleAndPaused_ShouldSayBoth', async ({ mount, page }) => {
  await stubTeamsApi(page);
  const component = await mount(
    <ShareListHarness
      paused
      directory={{ name: 'Team directory', lastRead: '2 days ago', stale: true }}
    />,
  );
  const team = component.getByTestId('sharing-team');

  await expect(team.getByTestId('sharing-team-count')).toHaveText('14 people');
  await expect(team.getByTestId('sharing-team-was')).toHaveText(', 12 when you shared');
  await expect(team.getByTestId('sharing-team-stale')).toHaveText('Last read 2 days ago');
  await expect(team.getByTestId('sharing-team-paused')).toHaveText('paused');
});

test('ShareList_WhenNoDirectoryIsSetUp_ShouldSayTeamsLetNobodyIn', async ({ mount, page }) => {
  const requests = await stubTeamsApi(page);
  const component = await mount(<ShareListHarness directory={null} />);

  await expect(component.getByTestId('sharing-team-off')).toHaveText(
    'No team directory is set up. Nobody gets in through it.',
  );
  await expect(component.getByTestId('sharing-team-show')).toHaveCount(0);
  await expect(component.getByRole('combobox', { name: /Add a team/ })).toHaveCount(0);
  await component.getByTestId('sharing-email-input').fill('pay');
  await expect(component.getByTestId('sharing-email-hint')).toBeVisible();
  expect(requests).toHaveLength(0);
});

test('ShareList_WhenANameHasMarkup_ShouldDrawItAsText', async ({ mount, page }) => {
  const name = '<b>Payments</b>';
  await stubTeamsApi(page, {
    search: { json: { ...teamSearch, teams: [{ ...teamSearch.teams[0], name }] } },
    people: { json: { ...teamPeople, people: [{ email: 'alex@team.example', name }] } },
  });
  const component = await mount(<ShareListHarness teams={[]} />);

  await component.getByTestId('sharing-email-input').fill('pay');
  await expect(component.getByRole('listbox').getByRole('option')).toContainText(name);
  await component.getByRole('listbox').getByRole('option').click();
  await expect(component.getByTestId('sharing-team-name')).toHaveText(name);
  await component.getByRole('button', { name: `Show people in ${name}` }).click();
  await expect(component.getByTestId('sharing-team-person')).toContainText(name);
});

// Stubs the avatars and answers each teams read by what it asks for.
async function stubForScreenshot(page: Page) {
  await page.route('**/avatars/*.png', (route) =>
    route.fulfill({ path: 'src/test-support/fixtures/sample-image.png', contentType: 'image/png' }),
  );
  await stubTeamsApi(page, { overlap: overlapOf(alex.email) });
  await page.route(/\/api\/teams(\?|\/grp_)/, (route) => {
    const url = new URL(route.request().url());
    if (url.searchParams.get('query') === 'pay') return route.fulfill({ json: teamSearch });
    if (url.pathname === `/api/teams/${payments.id}/people`)
      return route.fulfill({ json: teamPeople });
    return route.fulfill({ status: 404, json: { error: 'Not stubbed' } });
  });
}

test('screenshot: share list team suggestions', async ({ mount, page }) => {
  await page.setViewportSize({ width: 900, height: 900 });
  await stubForScreenshot(page);
  await openDeckDialog(page, mount);

  await page.getByTestId('sharing-email-input').fill('pay');
  await expect(page.getByRole('listbox').getByRole('option')).toHaveCount(2);
  await expect(page.getByTestId('sharing-person-also')).toHaveCount(1);
  await expect(page.getByTestId('sharing-dialog')).toHaveScreenshot('share-team-suggestions.png');
});

test('screenshot: share list team row with its people', async ({ mount, page }) => {
  await page.setViewportSize({ width: 900, height: 900 });
  await stubForScreenshot(page);
  await openDeckDialog(page, mount);

  await page.getByTestId('sharing-team-show').click();
  await expect(page.getByTestId('sharing-team-person')).toHaveCount(2);
  await expect(page.getByTestId('sharing-person-also')).toHaveCount(1);
  await expect(page.getByTestId('sharing-dialog')).toHaveScreenshot('share-team-people.png');
});

test('screenshot: share list at phone width', async ({ mount, page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await stubForScreenshot(page);
  await openDeckDialog(page, mount);
  await expect(page.getByTestId('sharing-person-also')).toHaveCount(1);

  // Access and Remove sit under the name.
  const name = (await page.getByTestId('sharing-team-name').boundingBox())!;
  const access = (await page.getByTestId('sharing-team-access').boundingBox())!;
  expect(access.y).toBeGreaterThan(name.y + name.height);
  await expect(page.getByTestId('sharing-dialog')).toHaveScreenshot('share-phone.png');
});

test('the open list of people starts under the team name and stays inside the box', async ({
  mount,
  page,
}) => {
  await stubForScreenshot(page);
  await openDeckDialog(page, mount);

  await page.getByTestId('sharing-team-show').click();
  const people = (await page.getByTestId('sharing-team-people').boundingBox())!;
  const name = (await page.getByTestId('sharing-team-name').boundingBox())!;
  const box = (await page.getByRole('list', { name: /on this deck/ }).boundingBox())!;

  expect(people.x).toBeCloseTo(name.x, 0);
  expect(box.x + box.width - (people.x + people.width)).toBeGreaterThanOrEqual(8);
});
