import { test, expect } from '@playwright/experimental-ct-react';
import type { FeedbackThread } from '../../../feedback/useFeedback';
import { feedbackThreadRowTestId } from '../../../feedback/testIds';
import { feedbackStates } from '../../../test-support/feedbackStates';
import { stubApi } from '../../../test-support/stubApi';
import { stubDeckHub } from '../../../test-support/stubDeckHub';
import { AuthorFeedbackPanel } from './AuthorFeedbackPanel';

const DECK = 'deck-sw2086';
const PATH = `/api/decks/${DECK}/feedback`;

function thread(overrides: Partial<FeedbackThread> = {}): FeedbackThread {
  return {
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
    ...overrides,
  };
}

// A thin integration test: AuthorFeedbackPanel calls useFeedback(deckId) itself (src/feedback/useFeedback.ts, "do
// not touch") and passes its result into the shared FeedbackThreadList. useFeedback's own read/write/refetch
// behaviour has its own tests (useFeedback.test.tsx); this only checks the panel wires the two together correctly
// for the open slide.

test('AuthorFeedbackPanel_WhenTheOpenSlideHasThreads_ShouldShowThemOnly', async ({
  mount,
  page,
}) => {
  await stubApi(page, {
    [PATH]: {
      json: {
        slides: [
          { slide: 1, threads: [thread({ id: 'fb-1' })] },
          { slide: 2, threads: [thread({ id: 'fb-2' })] },
        ],
      },
    },
  });
  await mount(<AuthorFeedbackPanel deckId={DECK} slide={1} canEdit />);
  await expect(page.getByTestId(feedbackThreadRowTestId('fb-1'))).toBeVisible();
  await expect(page.getByTestId(feedbackThreadRowTestId('fb-2'))).toHaveCount(0);
});

test('AuthorFeedbackPanel_WhenTheOpenSlideHasNoThreads_ShouldSayNoFeedbackYet', async ({
  mount,
  page,
}) => {
  await stubApi(page, {
    [PATH]: { json: { slides: [{ slide: 1, threads: [thread()] }] } },
  });
  await mount(<AuthorFeedbackPanel deckId={DECK} slide={2} canEdit />);
  await expect(page.getByTestId('feedback-list-empty')).toHaveText('No feedback yet.');
});

test('AuthorFeedbackPanel_WhenPosted_ShouldCallCreateWithTheOpenSlideNumber', async ({
  mount,
  page,
}) => {
  await stubApi(page, { [PATH]: { json: { slides: [] } } });
  await mount(<AuthorFeedbackPanel deckId={DECK} slide={5} canEdit />);

  let createBody: unknown;
  await page.route(`**${PATH}`, (route) => {
    if (route.request().method() === 'POST') {
      createBody = JSON.parse(route.request().postData() ?? '{}') as unknown;
      return route.fulfill({ json: { slides: [] } });
    }
    return route.fulfill({ json: { slides: [] } });
  });

  await page.getByTestId('feedback-composer-new-field').fill('Please fix the chart colours');
  await page.getByTestId('feedback-composer-new-submit').click();

  await expect.poll(() => createBody).toEqual({ slide: 5, body: 'Please fix the chart colours' });
});

test('AuthorFeedbackPanel_WhenApproved_ShouldCallThroughToFeedback', async ({ mount, page }) => {
  await stubApi(page, {
    [PATH]: { json: { slides: [{ slide: 1, threads: [thread({ id: 'fb-1' })] }] } },
  });
  let approved = false;
  await page.route(`**${PATH}/fb-1/approve`, (route) => {
    approved = true;
    return route.fulfill({ json: {} });
  });
  await mount(<AuthorFeedbackPanel deckId={DECK} slide={1} canEdit />);

  await page.getByTestId('feedback-thread-fb-1-approve').click();

  await expect.poll(() => approved).toBe(true);
});

test('AuthorFeedbackPanel_WhenReopened_ShouldCallThroughToFeedback', async ({ mount, page }) => {
  // Starts already approved and resolved: the reopen button only renders in that state.
  await stubApi(page, {
    [PATH]: {
      json: {
        slides: [
          {
            slide: 1,
            threads: [thread({ id: 'fb-1', approvalStatus: 'approved', resolved: true })],
          },
        ],
      },
    },
  });
  let reopened = false;
  await page.route(`**${PATH}/fb-1/reopen`, (route) => {
    reopened = true;
    return route.fulfill({ json: {} });
  });
  await mount(<AuthorFeedbackPanel deckId={DECK} slide={1} canEdit />);

  await page.getByTestId('feedback-thread-fb-1-reopen').click();

  await expect.poll(() => reopened).toBe(true);
});

test('AuthorFeedbackPanel_WhenCanEditIsFalse_ShouldHideApproveAndReject', async ({
  mount,
  page,
}) => {
  await stubApi(page, {
    [PATH]: { json: { slides: [{ slide: 1, threads: [thread({ id: 'fb-1' })] }] } },
  });
  await mount(<AuthorFeedbackPanel deckId={DECK} slide={1} canEdit={false} />);
  await expect(page.getByTestId('feedback-thread-fb-1-approve')).toHaveCount(0);
  await expect(page.getByTestId('feedback-thread-fb-1-reject')).toHaveCount(0);
});

test('AuthorFeedbackPanel_WhenTheReadFails_ShouldShowAnErrorMessage', async ({ mount, page }) => {
  await stubApi(page, { [PATH]: { status: 500 } });
  await mount(<AuthorFeedbackPanel deckId={DECK} slide={1} canEdit />);
  await expect(page.getByTestId('author-feedback-error')).toHaveText(
    "Couldn't load feedback. Check your connection and try again.",
  );
});

test('AuthorFeedbackPanel_WhileOpen_ShouldJoinTheDeckOnce', async ({ mount, page }) => {
  const hub = await stubDeckHub(page);
  await stubApi(page, { [PATH]: { json: { slides: [] } } });
  await mount(<AuthorFeedbackPanel deckId={DECK} slide={1} canEdit />);
  await expect.poll(() => hub.joined).toEqual([DECK]);
});

// How the author sees each state under the speaker notes (D1), against the light deck page.
test('screenshot: author feedback panel with every state', async ({ mount, page }) => {
  await page.setViewportSize({ width: 480, height: 1200 });
  await stubApi(page, { [PATH]: { json: { slides: [{ slide: 1, threads: feedbackStates }] } } });
  const panel = await mount(<AuthorFeedbackPanel deckId={DECK} slide={1} canEdit />);
  await expect(page.getByTestId(feedbackThreadRowTestId('fb-resolved'))).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  await expect(panel).toHaveScreenshot('author-feedback-states.png');
});

test('screenshot: author feedback panel while rejecting a comment', async ({ mount, page }) => {
  await page.setViewportSize({ width: 480, height: 800 });
  await stubApi(page, {
    [PATH]: { json: { slides: [{ slide: 1, threads: feedbackStates.slice(0, 1) }] } },
  });
  const panel = await mount(<AuthorFeedbackPanel deckId={DECK} slide={1} canEdit />);
  await page.getByTestId('feedback-thread-fb-waiting-reject').click();
  await page
    .getByTestId('feedback-thread-fb-waiting-reject-reason')
    .fill('We only show this on a laptop');
  await page.evaluate(() => document.fonts.ready);
  await expect(panel).toHaveScreenshot('author-feedback-rejecting.png');
});
