import { test, expect } from '@playwright/experimental-ct-react';
import { AppRoutes } from '../../AppRoutes';
import { GUEST_TEST_IDS } from '../../guest/testIds';
import { POLL_CARD_TEST_IDS } from '../../polls/testIds';
import { QA_TABS_TEST_IDS } from '../../qa/testIds';
import { guestView } from '../../test-support/fixtures/guestStates';
import { guestPoll, pollActivity } from '../../test-support/fixtures/pollStates';
import { quizActivity, quizGuestView } from '../../test-support/fixtures/quizStates';
import { stubApi } from '../../test-support/stubApi';
import { stubDeckHub } from '../../test-support/stubDeckHub';
import { stubPollApi } from '../../test-support/stubPollApi';
import { QUIZ_NAME_TEST_IDS } from './name/testIds';
import { QUIZ_PLACE_TEST_IDS } from './place/testIds';
import { QUIZ_QUESTION_TEST_IDS } from './question/testIds';
import { QUIZ_CARD_TEST_IDS } from './testIds';

test.use({ viewport: { width: 360, height: 740 } });

test('switches to the quiz and back to a poll', async ({ mount, page }) => {
  const view = guestView('live');
  const hub = await stubDeckHub(page, { audience: { state: view.state } });
  await stubApi(page, { '/api/join/482913': { json: view } });
  await stubPollApi(page, { view: quizGuestView('startNoName') });
  await mount(<AppRoutes />, { hooksConfig: { route: '/j/482913' } });
  await expect(page.getByTestId(GUEST_TEST_IDS.activityWaiting)).toBeVisible();

  hub.pushActivity(quizActivity('startNoName'));

  const card = page.getByTestId(QUIZ_CARD_TEST_IDS.card);
  await expect(card).toHaveAttribute('data-row', 'naming');
  await expect(page.getByTestId(QUIZ_NAME_TEST_IDS.root)).toBeAttached();
  await expect(page.getByTestId(POLL_CARD_TEST_IDS.card)).toHaveCount(0);

  hub.pushActivity(quizActivity('open'));

  await expect(card).toHaveAttribute('data-row', 'open');
  await expect(page.getByTestId(QUIZ_QUESTION_TEST_IDS.root)).toHaveAttribute('data-state', 'open');
  await expect(page.getByTestId(QUIZ_NAME_TEST_IDS.root)).toHaveCount(0);

  hub.pushActivity(quizActivity('boardUp'));

  await expect(page.getByTestId(QUIZ_PLACE_TEST_IDS.root)).toHaveAttribute('data-state', 'board');

  await stubPollApi(page, { view: guestPoll('notAnswered') });
  hub.pushActivity(pollActivity('open'));

  await expect(page.getByTestId(POLL_CARD_TEST_IDS.card)).toBeVisible();
  await expect(card).toHaveCount(0);
});

test('a quiz opening while Questions is showing switches to Slide and says so', async ({
  mount,
  page,
}) => {
  const view = guestView('live');
  const hub = await stubDeckHub(page, { audience: { state: view.state } });
  await stubApi(page, { '/api/join/482913': { json: view } });
  await stubPollApi(page, { view: quizGuestView('open') });
  await mount(<AppRoutes />, { hooksConfig: { route: '/j/482913' } });
  await page.getByTestId(QA_TABS_TEST_IDS.questionsTab).click();

  hub.pushActivity(quizActivity('open'));

  await expect(page.getByTestId(QA_TABS_TEST_IDS.slideTab)).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expect(page.getByRole('status').filter({ hasText: 'quiz' })).toHaveText(
    'A quiz just opened. Showing the Slide tab.',
  );
  await page.getByTestId(QA_TABS_TEST_IDS.questionsTab).click();
  await expect(page.getByTestId(QA_TABS_TEST_IDS.slideDot)).toHaveAccessibleName('A quiz is open');
});
