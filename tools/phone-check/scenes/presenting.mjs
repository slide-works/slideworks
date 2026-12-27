// The player, the presenter window, the phone remote and what the remote does while a poll or questions are open.
import { PEOPLE } from '../client.mjs';

async function question(t) {
  const guest = await t.live.guest();
  await guest.getByTestId('qa-tab-questions').click();
  await guest.getByTestId('qa-ask-bar-ask').click();
  await guest
    .getByTestId('qa-ask-sheet-text')
    .fill(
      'How will the fulfilment centres in every region keep shipping while the old system is switched off?',
    );
  await guest.getByTestId('qa-ask-sheet-send').click();
  await guest.getByTestId('qa-ask-sheet').waitFor({ state: 'hidden' });
}

export default [
  {
    name: 'player',
    async run(t) {
      await t.go(`/d/${t.data.long}`);
      await t.id('player-page').waitFor();
      await t.shot('');
    },
  },
  {
    name: 'presenter-window',
    async run(t) {
      await t.go(`/decks/${t.data.long}/present`);
      await t.id('presenter-page').or(t.id('speaker-page')).first().waitFor();
      await t.shot('', { full: true });
      await t.go(`/decks/${t.data.long}/present?window=1`);
      await t.id('presenter-page').waitFor();
      await t.shot('window', { full: true });
    },
  },
  {
    name: 'remote-pick',
    async run(t) {
      // A talk is listed only while a presenter window of it is connected: a remote or a guest's phone does not count.
      await t.live.start();
      const laptop = await t.open(PEOPLE.presenter);
      await laptop.goto(`${t.base}/decks/${t.data.live}/present?window=1`);
      await laptop.getByTestId('presenter-page').waitFor();
      await t.go('/remote');
      await t.id('remote-live-card').first().waitFor();
      await t.shot('', { full: true });
      await laptop.context().close();
    },
  },
  {
    name: 'remote',
    async run(t) {
      await t.live.show('title');
      const remote = await t.live.remote();
      await t.shot('', { of: remote });
      await remote.getByRole('button', { name: 'Slides' }).click();
      await remote.getByTestId('slides-sheet').waitFor();
      await t.shot('slides', { of: remote });
      await remote.getByTestId('slides-sheet-done').first().click();
    },
  },
  {
    name: 'remote-poll',
    async run(t) {
      await t.live.show('poll');
      await t.live.openRound();
      const remote = await t.live.remote();
      await remote.getByTestId('poll-strip').waitFor();
      await t.shot('', { of: remote });
      await question(t);
      // The strips start folded.
      await remote.getByTestId('qa-strip-fold').click();
      await remote.getByTestId('qa-strip-text').waitFor();
      await t.shot('with-question', { of: remote });
      await remote.getByTestId('qa-strip-all').click();
      await remote.getByTestId('qa-strip-sheet').waitFor();
      await t.shot('questions', { of: remote });
      await remote.getByTestId('qa-strip-sheet-close').click();
    },
  },
  {
    name: 'remote-long-answer',
    async run(t) {
      await t.live.show('open-text');
      await t.live.openRound();
      const guest = await t.live.guest();
      await guest
        .getByTestId('open-response-input')
        .fill(
          `Read the appendix first: https://example.test/${'northwind-harbour-fulfilment'.repeat(3)}`,
        );
      await guest.getByTestId('open-response-submit').click();
      const remote = await t.live.remote();
      await remote.getByTestId('open-strip-fold').click();
      await remote.getByTestId('open-response-hide-1').waitFor();
      await t.shot('', { of: remote });
    },
  },
  {
    name: 'other-phone',
    async run(t) {
      await t.live.show('poll');
      // A second remote of the same presenter: it can only watch until it takes control.
      const second = await t.open(PEOPLE.presenter);
      await second.addInitScript(() => sessionStorage.clear());
      await second.goto(`${t.base}/remote/${t.data.live}`);
      await second.getByRole('button', { name: /take control/i }).waitFor();
      await t.shot('', { of: second });
      await second.context().close();
    },
  },
];
