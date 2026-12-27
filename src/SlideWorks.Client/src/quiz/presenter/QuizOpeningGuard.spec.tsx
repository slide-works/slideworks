import { test, expect } from '@playwright/experimental-ct-react';
import { PollControlLive } from '../../polls/presenter/PollControlLive';
import { PollPanel } from '../../polls/presenter/PollPanel';
import { PollStrip } from '../../polls/presenter/PollStrip';
import { pushPollControl } from '../../test-support/stubPollControlApi';
import { QuizShowProvider } from './QuizShow';
import { DECK, QUIZ, SLIDES, settle, stubs, unfold, view } from './standingsSpec.helpers';
import { QUIZ_PANEL_TEST_IDS as PANEL, QUIZ_STRIP_TEST_IDS as STRIP } from './testIds';

// How long Close is held off after a question opens, on the panel and on the remote.
function presenter(on: 'panel' | 'strip') {
  return (
    <PollControlLive deckId={DECK} slide={QUIZ}>
      <QuizShowProvider slides={SLIDES} slide={QUIZ} step={1} toStep={() => undefined}>
        {on === 'panel' ? <PollPanel deckId={DECK} /> : <PollStrip deckId={DECK} />}
      </QuizShowProvider>
    </PollControlLive>
  );
}

for (const [on, ids] of [
  ['panel', PANEL],
  ['strip', STRIP],
] as const) {
  test(`takes no press for 1 s after an opening nobody pressed (${on})`, async ({
    mount,
    page,
  }) => {
    const { hub, api } = await stubs(page, view('ready', 1));
    await page.clock.install({ time: 0 });
    await mount(presenter(on));
    if (on === 'strip') await unfold(page);
    await expect(page.getByTestId(ids.start)).toBeVisible();
    await page.clock.pauseAt(10_000);
    const calls = () => api.calls.map((call) => call.call);

    pushPollControl(hub, view('open', 1, 200));
    await expect(page.getByTestId(ids.close)).toBeVisible();
    await page.clock.runFor(900);
    // The button says it takes no press, so only a forced click reaches it.
    await expect(page.getByTestId(ids.close)).toHaveAttribute('aria-disabled', 'true');
    await page.getByTestId(ids.close).click({ force: true });
    // The remote has no keys.
    if (on === 'panel') await page.keyboard.press('p');
    expect(calls()).toEqual([]);

    await page.clock.runFor(200);
    await expect(page.getByTestId(ids.close)).not.toHaveAttribute('aria-disabled');
    await page.getByTestId(ids.close).click();
    await expect.poll(calls).toEqual(['close']);
  });

  test(`takes a press after 500 ms when Start the clock now was pressed (${on})`, async ({
    mount,
    page,
  }) => {
    const { hub, api } = await stubs(page, view('ready', 1));
    api.setControl(view('ready', 1));
    await page.clock.install({ time: 0 });
    await mount(presenter(on));
    if (on === 'strip') await unfold(page);
    await expect(page.getByTestId(ids.start)).toBeVisible();
    await page.clock.pauseAt(10_000);
    const calls = () => api.calls.map((call) => call.call);

    await page.getByTestId(ids.start).click();
    await expect.poll(calls).toEqual(['start']);
    pushPollControl(hub, view('open', 1, 200));
    await expect(page.getByTestId(ids.close)).toBeVisible();
    await settle(page);
    await page.getByTestId(ids.close).click();
    await expect.poll(calls).toEqual(['start', 'close']);
  });

  test(`says it takes no press for 500 ms after a move, without dimming (${on})`, async ({
    mount,
    page,
  }) => {
    const { hub } = await stubs(page, view('open', 1));
    await page.clock.install({ time: 0 });
    await mount(presenter(on));
    if (on === 'strip') await unfold(page);
    const close = page.getByTestId(ids.close);
    await expect(close).toBeVisible();
    await expect(close).not.toHaveAttribute('aria-disabled');
    await page.clock.pauseAt(10_000);

    pushPollControl(hub, view('closedAnswered', 1, 200));
    const answer = page.getByTestId(ids.answer);
    await expect(answer).toHaveAttribute('aria-disabled', 'true');
    await expect(answer).toHaveCSS('opacity', '1');
    await answer.focus();
    await page.clock.runFor(400);
    await expect(answer).toHaveAttribute('aria-disabled', 'true');
    await page.clock.runFor(200);
    await expect(answer).not.toHaveAttribute('aria-disabled');
    await expect(answer).toBeFocused();
  });
}
