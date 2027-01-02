import { test, expect } from '@playwright/experimental-ct-react';
import { AppRoutes } from '../../AppRoutes';
import { deckPage, me } from '../../test-support/fixtures/screens';
import { talk, talkList } from '../../test-support/fixtures/talkResults';
import { LocationProbe } from '../../test-support/LocationProbe';
import { stubApi } from '../../test-support/stubApi';
import { RESULTS_TEST_IDS as IDS } from './testIds';

const [newest, older] = talkList.talks;
const deckPath = `/api/decks/${deckPage.id}`;
const listPath = `${deckPath}/results`;

test('ResultsPage_WhenARunningTalkEnds_ShouldReadTheListAndKeepThePlace', async ({
  mount,
  page,
}) => {
  await page.clock.install({ time: 0 });
  await page.clock.pauseAt(1_000);
  let live = true;
  let lists = 0;
  await stubApi(page, {
    '/api/me': { json: me },
    [deckPath]: { json: { ...deckPage, slides: [] } },
  });
  // A newer talk has started by the time the list is read again.
  const later = { id: 'later', startedOn: '2027-01-02 12:00 UTC+07', joined: 1, live: true };
  await page.route(`**${listPath}`, (route) => {
    lists += 1;
    const talks = [{ ...newest, live }, older];
    return route.fulfill({ json: { ...talkList, talks: live ? talks : [later, ...talks] } });
  });
  await page.route(`**${listPath}/${newest.id}`, (route) =>
    route.fulfill({ json: { ...talk, live } }),
  );
  await mount(
    <LocationProbe>
      <AppRoutes />
    </LocationProbe>,
    { hooksConfig: { route: `/decks/${deckPage.id}/results` } },
  );
  await expect(page.getByTestId(IDS.card)).toHaveCount(talk.questions.length);
  await page.clock.runFor(100);
  await expect(page.getByTestId(IDS.liveNote)).toBeVisible();
  await expect(page.getByTestId(IDS.csv)).toHaveAttribute('aria-disabled', 'true');
  // Question 5 of the sample has two rounds of a poll.
  const first = page.getByTestId(IDS.card).nth(4).getByRole('button', { name: 'Round 1' });
  await first.click();
  expect(lists).toBe(1);

  live = false;
  await page.clock.runFor(10_000);

  await expect(page.getByTestId(IDS.liveNote)).toHaveCount(0);
  await expect(page.getByTestId(IDS.csv)).not.toHaveAttribute('aria-disabled');
  await expect(page.getByTestId(IDS.talk).locator('option')).toHaveCount(3);
  expect(lists).toBe(2);
  await expect(page.getByTestId(IDS.talk)).toHaveValue(newest.id);
  await expect(page.getByTestId(IDS.card)).toHaveCount(talk.questions.length);
  await expect(first).toHaveAttribute('aria-pressed', 'true');
  await expect(first).toBeFocused();
  await expect(page.getByTestId('location')).toHaveText(`/decks/${deckPage.id}/results`);
});
