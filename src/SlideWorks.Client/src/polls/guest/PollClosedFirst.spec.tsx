import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { ActivitySlot } from '../../guest/ActivitySlot';
import { RANKING_INPUT_TEST_IDS } from '../../questions/guest/ranking/testIds';
import { QUESTION_CARD_TEST_IDS as QUESTION } from '../../questions/guest/testIds';
import { AudienceHarness } from '../../test-support/AudienceHarness';
import { guestView } from '../../test-support/fixtures/guestStates';
import { pollActivity } from '../../test-support/fixtures/pollStates';
import { questionActivity } from '../../test-support/fixtures/questionStates';
import { stubDeckHub } from '../../test-support/stubDeckHub';
import { stubPollApi } from '../../test-support/stubPollApi';
import { POLL_CARD_TEST_IDS as POLL, pollOptionTestId } from '../testIds';
import type { GuestPollView, PollActivity } from '../types';

// An answer the server refuses because the round closed before it was saved, by hand or by its limit, without saying
// late. The card says the round closed, and never asks to send again.

test.use({ viewport: { width: 390, height: 844 } });

type Mount = Parameters<Parameters<typeof test>[2]>[0]['mount'];

const viewOf = (activity: PollActivity): GuestPollView => ({
  activity,
  mine: null,
  tally: null,
  joinedLate: false,
});

const slot = (activity: PollActivity) => (
  <AudienceHarness code="482913" view={guestView('live')}>
    <div style={{ display: 'flex', flexDirection: 'column', height: 600 }}>
      <ActivitySlot
        code="482913"
        activity={activity}
        status="live"
        presenter="Sam Rivera"
        slide={3}
      />
    </div>
  </AudienceHarness>
);

const id = (page: Page, testId: string) => page.getByTestId(testId);

type Card = {
  name: string;
  open: PollActivity;
  // Sends an answer from the card.
  answer(page: Page): Promise<void>;
  testIds: { closed: string; failed: string; conflict: string; sent: string };
  words: string;
  sent(api: Awaited<ReturnType<typeof stubPollApi>>): number;
};

const poll = {
  testIds: POLL,
  words: 'The poll closed before your answer could be sent.',
  sent: (api: Awaited<ReturnType<typeof stubPollApi>>) => api.answers.length,
};

const CARDS: Card[] = [
  {
    ...poll,
    name: 'a poll with one pick',
    open: pollActivity('open', { pick: 'one', max: null }),
    answer: (page) => id(page, pollOptionTestId(1)).click(),
  },
  {
    ...poll,
    name: 'a poll with several picks',
    open: pollActivity('open', { pick: 'upTo', max: 2 }),
    answer: async (page) => {
      await id(page, pollOptionTestId(1)).click();
      await id(page, POLL.send).click();
    },
  },
  {
    name: 'a ranking',
    open: questionActivity('ranking'),
    answer: async (page) => {
      const items = id(page, RANKING_INPUT_TEST_IDS.item);
      await expect(items.first()).toBeEnabled();
      for (let i = 0; i < (await items.count()); i++) await items.nth(i).click();
      await id(page, QUESTION.send).click();
    },
    testIds: QUESTION,
    words: 'The question closed before your answer could be sent.',
    sent: (api) => api.questionAnswers.length,
  },
];

// The card with an answer on its way, held until release() answers 409 as the server does for a closed round.
async function answering(page: Page, mount: Mount, card: Card) {
  const closed: PollActivity = { ...card.open, phase: 'closed' };
  const hub = await stubDeckHub(page, { audience: { state: guestView('live').state } });
  const api = await stubPollApi(page, { view: viewOf(card.open), hub });
  const component = await mount(slot(card.open));
  api.queueAnswer({
    hold: true,
    status: 409,
    json: { error: 'stale', current: viewOf(closed) },
  });
  await card.answer(page);
  await expect.poll(() => card.sent(api)).toBe(1);
  const close = async () => {
    api.setView(viewOf(closed));
    await component.update(slot(closed));
  };
  return { api, component, close };
}

async function expectClosedFirst(page: Page, card: Card) {
  await expect(id(page, card.testIds.closed)).toBeVisible();
  await expect(id(page, card.testIds.failed)).toHaveText(card.words);
  await expect(id(page, card.testIds.conflict)).toHaveCount(0);
  await expect(id(page, card.testIds.sent)).toHaveCount(0);
  // Nothing stays ticked as if it had been sent.
  await expect(page.locator('[aria-checked="true"], input:checked')).toHaveCount(0);
}

for (const card of CARDS) {
  test(`says ${card.name} closed first when the refusal comes before the closed state`, async ({
    mount,
    page,
  }) => {
    const { api, close } = await answering(page, mount, card);

    await api.release();
    // The hub has not said closed yet; a poll takes the refusal's word for it.
    if (card.testIds === POLL) await expect(id(page, POLL.failed)).toHaveText(card.words);
    await close();

    await expectClosedFirst(page, card);
  });

  test(`says ${card.name} closed first when the refusal comes after the closed state`, async ({
    mount,
    page,
  }) => {
    const { api, close } = await answering(page, mount, card);
    await close();

    await api.release();

    await expectClosedFirst(page, card);
  });

  test(`starts a new round of ${card.name} clean after one that closed first`, async ({
    mount,
    page,
  }) => {
    const { api, component, close } = await answering(page, mount, card);
    await api.release();
    await close();
    await expectClosedFirst(page, card);
    const next = { ...card.open, round: '9a1f0c2e-5b7d-4e8a-9c3f-2d6b4a8e1f05', number: 2 };
    api.setView(viewOf(next));

    await component.update(slot(next));

    await expect(id(page, card.testIds.failed)).toHaveCount(0);
    await card.answer(page);
    await expect(id(page, card.testIds.sent)).toBeVisible();
  });
}

// Open and refused stays the conflict screen; the close is what ends it.
for (const card of CARDS.filter((card) => card.testIds === POLL)) {
  test(`ends the conflict on ${card.name} when the round then closes`, async ({ mount, page }) => {
    const hub = await stubDeckHub(page, { audience: { state: guestView('live').state } });
    const api = await stubPollApi(page, { view: viewOf(card.open), hub });
    const component = await mount(slot(card.open));
    api.queueAnswer({ status: 409, json: { error: 'stale', current: viewOf(card.open) } });
    await card.answer(page);
    await expect(id(page, POLL.conflict)).toBeVisible();

    const closed: PollActivity = { ...card.open, phase: 'closed' };
    api.setView(viewOf(closed));
    await component.update(slot(closed));

    await expect(id(page, POLL.closed)).toBeVisible();
    await expectClosedFirst(page, card);
  });
}
