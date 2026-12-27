import { test, expect } from '@playwright/experimental-ct-react';
import { pollControlView } from '../../test-support/fixtures/pollStates';
import { questionControlView } from '../../test-support/fixtures/questionStates';
import { PollControlFixture } from '../../polls/presenter/PollControlFixture';
import { PollStrip } from '../../polls/presenter/PollStrip';
import { POLL_PANEL_TEST_IDS, POLL_STRIP_TEST_IDS as IDS } from '../../polls/testIds';
import type { PollControlView } from '../../polls/types';

// The phone remote's strip on a question (SW-10, C9). A poll's strip has its own spec, PollStrip.spec.tsx.

const QUESTION = 'How true is this of our team today?';

const strip = (control: PollControlView, error: string | null = null) => (
  <PollControlFixture deckId="deck-1" control={control} error={error}>
    <div style={{ marginTop: 200 }}>
      <PollStrip deckId="deck-1" />
    </div>
  </PollControlFixture>
);

test("uses the question's words on the phone remote", async ({ mount, page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  const open = questionControlView('scales', { roomSeesCounts: false });
  const view = await mount(strip(open));
  const root = page.getByTestId(IDS.strip);
  const fold = page.getByTestId(IDS.fold);
  await expect(fold).toHaveText('Question open · 38 answers');
  await fold.click();

  await expect(root).toHaveAccessibleName(`Question, open: ${QUESTION}`);
  await expect(page.getByTestId(IDS.close)).toHaveAccessibleName(`Close question: ${QUESTION}`);
  await expect(page.getByTestId(IDS.reveal)).toHaveAccessibleName(`Reveal results: ${QUESTION}`);
  await expect(page.getByTestId(IDS.answered)).toHaveText('38');
  // It has no summary line, as it has no bars.
  await expect(page.getByTestId(POLL_PANEL_TEST_IDS.summary)).toHaveCount(0);
  await expect(root).not.toContainText('Lowest');

  await view.update(strip({ ...open, phase: 'draft' }));
  await expect(page.getByTestId(IDS.open)).toHaveAccessibleName(`Open question: ${QUESTION}`);

  await view.update(strip({ ...open, phase: 'closed' }));
  await expect(page.getByTestId(IDS.newRound)).toHaveAccessibleName(`New round: ${QUESTION}`);

  // The provider words a refusal for a poll.
  await view.update(
    strip(open, 'The poll had already moved on. The buttons now show what you can do.'),
  );
  await expect(page.getByTestId(IDS.error)).toHaveText(
    'The question had already moved on. The buttons now show what you can do.',
  );

  // A poll after it says poll again.
  const poll = pollControlView('open');
  await view.update(strip(poll));
  await expect(root).toHaveAccessibleName(`Poll, open: ${poll.question}`);
  await expect(page.getByTestId(IDS.close)).toHaveAccessibleName(`Close poll: ${poll.question}`);
});
