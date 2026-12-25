import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { PollChip } from '../../guest/listen/PollChip';
import { LISTEN_TEST_IDS } from '../../guest/listen/testIds';
import type { PollActivity } from '../../polls/types';
import { GuestQa } from '../../qa/guest/GuestQa';
import { QA_POLL_OPENED_TEST_IDS as BANNER, QA_TABS_TEST_IDS as TABS } from '../../qa/testIds';
import { AskSheetProbe } from '../../test-support/AskSheetProbe';
import { audienceState } from '../../test-support/fixtures/guestStates';
import { pollActivity } from '../../test-support/fixtures/pollStates';
import { guestQuestions, qaRoom } from '../../test-support/fixtures/qaStates';
import { questionActivity } from '../../test-support/fixtures/questionStates';
import { stubQuestionsApi } from '../../test-support/stubQuestionsApi';

// What says a question is open while the guest isn't looking at its card: the landscape chip, and the Questions tab's
// dot, switch and banner.
test.use({ viewport: { width: 360, height: 740 } });

const question = questionActivity('scales');
const poll = pollActivity('open');

test.describe('the chip over a slide in landscape', () => {
  test.use({ viewport: { width: 844, height: 390 } });
  const chip = (activity: PollActivity) => (
    <PollChip
      state={audienceState({ activity, room: { ...audienceState().room!, questions: 'open' } })}
    />
  );

  test('says a question is open, and keeps the poll’s words for a poll', async ({
    mount,
    page,
  }) => {
    const component = await mount(chip(question));
    const shown = page.getByTestId(LISTEN_TEST_IDS.pollChip);
    await expect(shown).toHaveText('Question open · turn upright to answer');

    await component.update(chip(poll));
    await expect(shown).toHaveText('Poll open · turn upright to vote');

    // Only the audience's questions are open: a closed question to answer is not called open.
    await component.update(chip({ ...question, phase: 'closed' }));
    await expect(shown).toHaveText('Poll open · turn upright to vote');
  });
});

const guest = (activity: PollActivity | null) => (
  <GuestQa
    code="482913"
    state={audienceState({ room: qaRoom(), activity })}
    status="live"
    presenter="Sam Rivera"
  >
    <AskSheetProbe />
  </GuestQa>
);

async function onQuestionsTab(page: Page) {
  await stubQuestionsApi(page, { view: guestQuestions('view') });
}

for (const [kind, activity, dot, note, banner, go] of [
  [
    'a question',
    question,
    'A question to answer is open',
    'There’s a new question to answer. Showing the Slide tab.',
    'There’s a new question to answer. It is on the Slide tab.',
    'Go to slide',
  ],
  [
    'a poll',
    poll,
    'A poll is open',
    'A poll just opened. Showing the Slide tab.',
    'A poll just opened. It is on the Slide tab.',
    'Go to poll',
  ],
] as const) {
  test(`switches to the Slide tab for ${kind}, and says so in its words`, async ({
    mount,
    page,
  }) => {
    await onQuestionsTab(page);
    const component = await mount(guest(null));
    await page.getByTestId(TABS.questionsTab).click();

    await component.update(guest(activity));

    await expect(page.getByTestId(TABS.slideTab)).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByRole('status').filter({ hasText: note })).toHaveCount(1);
  });

  test(`puts ${kind}’s dot on the Slide tab`, async ({ mount, page }) => {
    await onQuestionsTab(page);
    const component = await mount(guest(activity));
    await page.getByTestId(TABS.questionsTab).click();

    await expect(page.getByTestId(TABS.slideDot)).toHaveAccessibleName(dot);
    await component.unmount();
  });

  test(`shows ${kind}’s banner in the ask sheet`, async ({ mount, page }) => {
    await onQuestionsTab(page);
    const component = await mount(guest(null));
    await page.getByTestId(TABS.questionsTab).click();
    await page.getByTestId('probe-sheet-show').dispatchEvent('click');

    await component.update(guest(activity));

    await expect(page.getByTestId(BANNER.message)).toHaveText(banner);
    await expect(page.getByTestId(BANNER.goToPoll)).toHaveText(go);
    // The sheet's own live region says the same.
    await expect(page.getByRole('status').filter({ hasText: banner })).toHaveCount(1);
    await page.getByTestId(BANNER.goToPoll).click();
    await expect(page.getByTestId(TABS.slideTab)).toHaveAttribute('aria-selected', 'true');
  });
}
