// A guest's phone: getting in, then each slide that asks for an answer, open and answered.

// Taps until the Send button comes alive, or gives up and lets the send fail with the reason.
const until = async (guest, tap) => {
  for (let i = 0; i < 120; i++) {
    if (await guest.getByTestId('question-foot-send').isEnabled()) return;
    await tap(i);
  }
};

// Fills in the answer of the question on screen, by its type.
const answers = {
  poll: async (guest) => guest.getByTestId('poll-option-1').click(),
  ranking: async (guest) => {
    const items = guest.getByTestId('ranking-input-item');
    const count = await items.count();
    await until(guest, (i) => items.nth(i % count).click());
  },
  scales: async (guest) => {
    const scores = guest.locator('[data-testid^="scales-score-"][data-testid$="-3"]');
    const count = await scores.count();
    for (let i = 0; i < count; i++) await scores.nth(i).click();
  },
  points: async (guest) => {
    const more = guest.getByTestId('points-input-more').first();
    await until(guest, () => more.click());
  },
  // Each placed idea brings up the next one by itself.
  grid: async (guest) => until(guest, () => guest.getByTestId('place-pad-surface').click()),
  guess: async (guest) => guest.getByTestId('guess-input-field').fill('4200'),
  pin: async (guest) => guest.getByTestId('place-pad-surface').click(),
};

const cards = {
  poll: 'poll-card',
  ranking: 'question-card',
  scales: 'question-card',
  points: 'question-card',
  grid: 'question-card',
  guess: 'question-card',
  pin: 'question-card',
};

// A guest's phone on its side shows only the slide: that is then the picture, and there is nothing to answer.
const sideways = async (t, guest, testId) => {
  const card = guest.getByTestId(testId);
  await card.waitFor({ state: 'attached' });
  if (t.size.width <= t.size.height || (await card.isVisible())) return false;
  await t.shot('', { of: guest });
  return true;
};

const questionScene = (layout) => ({
  name: layout,
  async run(t) {
    await t.live.show(layout);
    await t.live.openRound();
    const guest = await t.live.guest();
    if (await sideways(t, guest, cards[layout])) return;
    await t.shot('', { of: guest, ends: true });
    await answers[layout](guest);
    const send = guest.getByTestId('question-foot-send');
    if (layout !== 'poll') await send.click();
    await guest.getByTestId(layout === 'poll' ? 'poll-foot-sent' : 'question-foot-sent').waitFor();
    await t.shot('sent', { of: guest, ends: true });
  },
});

const wordsScene = (layout, card, words) => ({
  name: layout,
  async run(t) {
    await t.live.show(layout);
    await t.live.openRound();
    const guest = await t.live.guest();
    if (await sideways(t, guest, card)) return;
    await t.shot('', { of: guest, ends: true });
    await guest.getByTestId('open-response-input').first().fill(words);
    await guest.getByTestId('open-response-submit').click();
    await guest
      .getByTestId('open-response-mine')
      .or(guest.getByTestId('open-response-room'))
      .first()
      .waitFor();
    await t.shot('sent', { of: guest, ends: true });
  },
});

export default [
  {
    name: 'join-code',
    async run(t) {
      const page = await t.open(null);
      await page.goto(`${t.base}/join`);
      await page.getByTestId('join-code-page').waitFor();
      await t.shot('', { of: page, full: true });
      await page.context().close();
    },
  },
  {
    name: 'sign-in',
    async run(t) {
      const page = await t.open(null);
      await page.goto(`${t.base}/signin`);
      await page.getByTestId('signin-proxy').waitFor();
      await t.shot('', { of: page, full: true });
      await page.context().close();
    },
  },
  {
    name: 'following',
    async run(t) {
      await t.live.show('title');
      const guest = await t.live.guest();
      await guest.getByTestId('guest-slide').waitFor();
      await t.shot('', { of: guest, ends: true });
    },
  },
  ...['poll', 'ranking', 'scales', 'points', 'grid', 'guess', 'pin'].map(questionScene),
  wordsScene('word-cloud', 'open-response-word-card', 'Internationalisation'),
  wordsScene(
    'open-text',
    'open-response-answer-card',
    'Let the regional teams release on their own day, without waiting for one shared window.',
  ),
  {
    name: 'questions',
    async run(t) {
      await t.live.show('qa');
      const guest = await t.live.guest();
      if (await sideways(t, guest, 'qa-tab-questions')) return;
      await guest.getByTestId('qa-tab-questions').click();
      await guest.getByTestId('qa-list').waitFor();
      await t.shot('', { of: guest, ends: true });
      await guest.getByTestId('qa-ask-bar-ask').click();
      await guest.getByTestId('qa-ask-sheet').waitFor();
      await t.shot('ask', { of: guest });
      await guest.getByTestId('qa-ask-sheet-close').click();
    },
  },
  {
    name: 'ended',
    async run(t) {
      const guest = await t.live.guest();
      await t.live.end();
      await guest.getByTestId('guest-ended').waitFor();
      await t.shot('', { of: guest, ends: true });
    },
  },
];
