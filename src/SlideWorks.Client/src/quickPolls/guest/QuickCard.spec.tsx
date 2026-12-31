import { test, expect } from '@playwright/experimental-ct-react';
import type { ReactNode } from 'react';
import { ActivitySlot } from '../../guest/ActivitySlot';
import type { PollActivity } from '../../polls/types';
import { POLL_CARD_TEST_IDS } from '../../polls/testIds';
import { QUESTION_CARD_TEST_IDS } from '../../questions/guest/testIds';
import { AudienceHarness } from '../../test-support/AudienceHarness';
import { guestView } from '../../test-support/fixtures/guestStates';
import { pollActivity } from '../../test-support/fixtures/pollStates';
import { quickPollActivity } from '../../test-support/fixtures/quickPollStates';
import { PollRenderCardProbe, QuestionRenderCardProbe } from '../../test-support/QuickCardProbes';
import { stubDeckHub } from '../../test-support/stubDeckHub';
import { stubPollApi } from '../../test-support/stubPollApi';
import { QUICK_CARD_TEST_IDS } from './testIds';

const view = guestView('live');
const inAudience = (child: ReactNode) => (
  <AudienceHarness code="482913" view={view}>
    {child}
  </AudienceHarness>
);
const slot = (activity: PollActivity) =>
  inAudience(
    <ActivitySlot
      code="482913"
      activity={activity}
      status="live"
      presenter="Sam"
      slide={8}
      questionScroll="page"
    />,
  );

test.beforeEach(async ({ page }) => {
  await stubDeckHub(page, { audience: { state: view.state } });
});

test('an activity with quick shows the quick card, and one without shows the poll card', async ({
  mount,
  page,
}) => {
  await stubPollApi(page);
  const component = await mount(slot(quickPollActivity('yesNo')));

  await expect(page.getByTestId(QUICK_CARD_TEST_IDS.choice)).toHaveCount(1);
  await expect(page.getByTestId(POLL_CARD_TEST_IDS.card)).toHaveCount(0);

  await component.update(slot(pollActivity('open')));

  await expect(page.getByTestId(POLL_CARD_TEST_IDS.card)).toBeVisible();
  await expect(page.getByTestId(QUICK_CARD_TEST_IDS.choice)).toHaveCount(0);
});

for (const [preset, body] of [
  ['yesNoNotSure', 'choice'],
  ['agree', 'choice'],
  ['abcd', 'choice'],
  ['rating', 'rating'],
  ['number', 'number'],
] as const) {
  test(`${preset} takes the ${body} body`, async ({ mount, page }) => {
    await stubPollApi(page);
    await mount(slot(quickPollActivity(preset)));

    await expect(page.getByTestId(QUICK_CARD_TEST_IDS[body])).toHaveCount(1);
    await expect(page.getByTestId(QUESTION_CARD_TEST_IDS.card)).toHaveCount(0);
    await expect(page.getByTestId(POLL_CARD_TEST_IDS.card)).toHaveCount(0);
  });
}

test('going from a quick poll to the slide’s own poll keeps no state', async ({ mount, page }) => {
  const quick = quickPollActivity('yesNo');
  const own = pollActivity('open', { round: quick.round });
  const api = await stubPollApi(page, {
    view: { activity: quick, mine: { picks: [0], revision: 1 }, tally: null, joinedLate: false },
  });
  const read = page.waitForResponse(/\/poll$/);
  const component = await mount(slot(quick));
  await read;

  api.setView({ activity: own, mine: null, tally: null, joinedLate: false });
  await component.update(slot(own));

  await expect(page.getByTestId(POLL_CARD_TEST_IDS.pickCount)).toContainText('0 of 2 picked');
  await expect(page.getByTestId(POLL_CARD_TEST_IDS.sent)).toHaveCount(0);
});

test('the poll session’s renderCard gets the props of its own card, which it draws instead', async ({
  mount,
  page,
}) => {
  const activity = quickPollActivity('yesNo');
  const api = await stubPollApi(page, {
    view: { activity, mine: null, tally: null, joinedLate: false },
  });
  const read = page.waitForResponse(/\/poll$/);
  await mount(inAudience(<PollRenderCardProbe activity={activity} />));
  await read;

  const given = JSON.parse((await page.getByTestId('given').textContent())!);
  expect(given).toEqual({ activity, presenter: 'Sam', code: '482913' });
  await expect(page.getByTestId(POLL_CARD_TEST_IDS.card)).toHaveCount(0);
  await page.getByRole('button', { name: 'Pick the second' }).click();
  await expect.poll(() => api.answers.map(({ picks }) => picks)).toEqual([[1]]);
});

test('the question session’s renderCard gets the props of its own card, which it draws instead', async ({
  mount,
  page,
}) => {
  const activity = quickPollActivity('rating');
  const api = await stubPollApi(page, {
    view: { activity, mine: null, tally: null, joinedLate: false },
  });
  await mount(inAudience(<QuestionRenderCardProbe activity={activity} />));

  await expect(page.getByTestId('given')).toHaveText(
    'onChange,onClear,onEdit,onSend,presenter,scroll,status,view',
  );
  await expect(page.getByTestId('given-values')).toHaveText(
    JSON.stringify({ presenter: 'Sam', status: 'live', scroll: 'page' }),
  );
  await expect(page.getByTestId(QUESTION_CARD_TEST_IDS.card)).toHaveCount(0);
  await expect(page.getByTestId('given-state')).toHaveText('choosing');
  await page.getByRole('button', { name: 'Fill in 4' }).click();
  await page.getByRole('button', { name: 'Send it' }).click();
  await expect.poll(() => api.questionAnswers.map(({ values }) => values)).toEqual([[4]]);
});
