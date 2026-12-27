import { test, expect } from '@playwright/experimental-ct-react';
import type { PresenterSlide } from '../../api/types';
import type { AudienceState } from '../../guest/audienceEvents';
import { GuestFollowing } from '../../guest/GuestFollowing';
import { GUEST_TEST_IDS } from '../../guest/testIds';
import { NextPanel } from '../../presentation/presenter/NextPanel';
import { JoinProvider } from '../../slides/JoinContext';
import { guestView } from '../../test-support/fixtures/guestStates';
import { SLOTS } from '../../test-support/fixtures/layoutSlots/quiz';
import { presenterView } from '../../test-support/fixtures/presenting';
import { quizAudienceState } from '../../test-support/fixtures/quizStates';
import { deckPlayWithPoll } from '../../test-support/fixtures/screens';
import { stubApi } from '../../test-support/stubApi';

// The two pictures of a quiz's question that are drawn without live data while the deck is live (SW-11 C12): the
// presenter's Next preview, and a phone's mirror of the slide.

test.beforeEach(async ({ page }) => {
  await stubApi(page, {});
});

test('the presenter’s Next preview draws a question with its options', async ({ mount, page }) => {
  const view = presenterView();
  const quiz = { number: 1, layout: 'quiz', slots: SLOTS, steps: 7 } as unknown as PresenterSlide;
  await mount(
    <JoinProvider deckId="" join={{ ...deckPlayWithPoll().join, live: true }} owner={false}>
      <div style={{ width: 960 }}>
        <NextPanel
          view={{ ...view, slides: [{ ...view.slides[0], ...quiz }] }}
          preview={{ kind: 'step', slide: 1, step: 1 }}
          deepDivesAhead={0}
          skipDeepDives={false}
        />
      </div>
    </JoinProvider>,
  );
  await expect(page.getByTestId('quiz-question')).toBeVisible();
  await expect(page.getByTestId('quiz-tile')).toHaveCount(3);
});

test('a phone’s mirror shows the options once the question is open, and not before', async ({
  mount,
  page,
}) => {
  // Sideways: upright, the quiz's card takes the screen and the slide is hidden.
  await page.setViewportSize({ width: 844, height: 390 });
  const view = guestView('live');
  const sent = quizAudienceState('open');
  // The slots a phone gets: a question's options are blank until it opens.
  const mirror = (phase: 'ready' | 'open') => (
    <GuestFollowing
      view={view}
      state={
        {
          ...sent,
          activity: { ...sent.activity, quiz: { ...sent.activity!.quiz!, phase } },
        } as unknown as AudienceState
      }
      status="live"
      setListening={() => Promise.resolve()}
    />
  );
  const component = await mount(mirror('ready'));
  const slide = page.getByTestId(GUEST_TEST_IDS.slide);
  await expect(slide.getByTestId('quiz-question')).toBeVisible();
  await expect(slide.getByTestId('quiz-tile')).toHaveCount(0);
  await component.update(mirror('open'));
  await expect(slide.getByTestId('quiz-tile')).not.toHaveCount(0);
});
