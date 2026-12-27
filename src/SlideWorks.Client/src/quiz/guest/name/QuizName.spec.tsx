import { test, expect } from '@playwright/experimental-ct-react';
import type { ComponentFixtures } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { AppRoutes } from '../../../AppRoutes';
import { GUEST_TEST_IDS } from '../../../guest/testIds';
import type { GuestPollView } from '../../../polls/types';
import { guestView } from '../../../test-support/fixtures/guestStates';
import {
  quizActivity,
  quizGuestView,
  type QuizSample,
} from '../../../test-support/fixtures/quizStates';
import { stubApi } from '../../../test-support/stubApi';
import { stubDeckHub } from '../../../test-support/stubDeckHub';
import { stubPollApi } from '../../../test-support/stubPollApi';
import { stubQuizApi } from '../../../test-support/stubQuizApi';
import { QUIZ_PLACE_TEST_IDS } from '../place/testIds';
import { QUIZ_QUESTION_TEST_IDS } from '../question/testIds';
import { QUIZ_CARD_TEST_IDS } from '../testIds';
import { QUIZ_NAME_TEST_IDS as IDS } from './testIds';

test.use({ viewport: { width: 390, height: 740 } });

type Mount = ComponentFixtures['mount'];

// The guest's own part on one of quiz.json's moments, with what this test changes about them.
function viewOf(sample: QuizSample, guest: Partial<NonNullable<GuestPollView['quiz']>> = {}) {
  const view = quizGuestView(sample);
  return { ...view, quiz: { ...view.quiz!, ...guest } };
}

// A guest's page with the quiz on screen, on one of quiz.json's moments.
async function phone(
  page: Page,
  mount: Mount,
  sample: QuizSample,
  { view = viewOf(sample), lang }: { view?: GuestPollView; lang?: string } = {},
) {
  const join = guestView('live');
  const hub = await stubDeckHub(page, { audience: { state: join.state } });
  await stubApi(page, { '/api/join/482913': { json: join } });
  const poll = await stubPollApi(page, { view });
  const quiz = await stubQuizApi(page);
  await mount(<AppRoutes />, {
    hooksConfig: { route: '/j/482913', ...(lang && { lang }) },
  });
  await expect(page.getByTestId(GUEST_TEST_IDS.activityWaiting)).toBeVisible();
  hub.pushActivity(quizActivity(sample));
  await expect(page.getByTestId(QUIZ_CARD_TEST_IDS.card)).toBeVisible();

  const move = (next: QuizSample, nextView = viewOf(next)) => {
    poll.setView({ ...nextView, activity: quizActivity(next) });
    hub.pushActivity(quizActivity(next));
  };
  const names = () => quiz.calls.filter((call) => call.call === 'name').map((call) => call.body);
  return { hub, poll, quiz, move, names };
}

const at = (page: Page, id: string) => page.getByTestId(id);
const row = (page: Page) => page.getByTestId(QUIZ_CARD_TEST_IDS.card);
const TAKEN = 'Ploy is taken. How about Ploy 2?';

test('takes the suggested name in one tap', async ({ mount, page }) => {
  // What a browser's bars leave of a phone, where the slide takes the top of it.
  await page.setViewportSize({ width: 390, height: 664 });
  const { poll, names } = await phone(page, mount, 'startNoName');
  await expect(at(page, IDS.heading)).toHaveText('Pick a name for the quiz');
  await expect(at(page, IDS.box)).toHaveValue('Calm Badger');
  await expect(at(page, IDS.box)).not.toBeFocused();
  await expect(at(page, IDS.hint)).toHaveText(
    'Everyone in the room can see it. Up to 20 characters. Sam Rivera can see what you answer, and it’s kept with this session.',
  );
  poll.setView(viewOf('startNamed', { name: 'Calm Badger' }));
  // Without scrolling.
  await expect(at(page, IDS.play)).toBeInViewport({ ratio: 1 });

  await at(page, IDS.play).click();

  await expect(at(page, IDS.named)).toHaveText('Calm Badger');
  await expect(at(page, IDS.playingAs)).toHaveText('You’re playing as');
  await expect(at(page, IDS.startsWhen)).toHaveText(
    'The first question starts when Sam Rivera is ready.',
  );
  await expect(at(page, IDS.announce)).toHaveText('You’re playing as Calm Badger');
  await expect(at(page, IDS.change)).toBeFocused();
  expect(names()).toEqual([{ name: 'Calm Badger' }]);
});

test('sends one name for two quick taps', async ({ mount, page }) => {
  const { names } = await phone(page, mount, 'startNoName');
  await expect(at(page, IDS.box)).toHaveValue('Calm Badger');

  await at(page, IDS.play).evaluate((button: HTMLButtonElement) => {
    button.click();
    button.click();
  });

  await expect(at(page, IDS.named)).toHaveText('Calm Badger');
  expect(names()).toHaveLength(1);
});

test('offers a free name when it is taken', async ({ mount, page }) => {
  const { poll, quiz, names } = await phone(page, mount, 'startNoName');
  await expect(at(page, IDS.box)).toHaveValue('Calm Badger');
  await at(page, IDS.box).fill('Ploy');
  quiz.refuse('name', 'name_taken');

  await at(page, IDS.play).click();

  await expect(at(page, IDS.refusal)).toHaveText(TAKEN);
  await expect(at(page, IDS.refusal)).toHaveAttribute('role', 'alert');
  await expect(at(page, IDS.play)).toHaveText('Play as Ploy 2');
  await expect(at(page, IDS.play)).toBeFocused();
  await expect(at(page, IDS.box)).toHaveValue('Ploy');
  poll.setView(viewOf('startNamed', { name: 'Ploy 2' }));

  await at(page, IDS.play).click();

  await expect(at(page, IDS.named)).toHaveText('Ploy 2');
  expect(names()).toEqual([{ name: 'Ploy' }, { name: 'Ploy 2' }]);
});

test('says why a name was refused', async ({ mount, page }) => {
  const { quiz } = await phone(page, mount, 'startNoName');
  const box = at(page, IDS.box);
  await expect(box).toHaveValue('Calm Badger');
  await box.fill('Rude');
  for (const [refusal, words] of [
    ['name_refused', 'Please pick another name. This one can’t go on the big screen.'],
    ['name_too_long', 'A name can be at most 20 characters.'],
    ['too_many_attempts', 'You’re sending too fast. Wait a moment and try again.'],
  ] as const) {
    quiz.refuse('name', refusal);
    await box.press('Enter');
    await expect(at(page, IDS.refusal)).toHaveText(words);
    await expect(box).toBeFocused();
    await expect(box).toHaveAttribute('aria-invalid', 'true');
    await expect(box).toHaveValue('Rude');
  }

  // Offline on "Play as": the call never reaches the server.
  quiz.drop('name');
  await at(page, IDS.play).click();

  await expect(at(page, IDS.refusal)).toHaveText(
    'Your phone couldn’t reach the talk. Check your connection, then try again.',
  );
  await expect(at(page, IDS.play)).toHaveText('Play as Rude');

  await box.fill('Kind');

  await expect(at(page, IDS.refusal)).toHaveCount(0);
});

test('puts another suggestion in the box', async ({ mount, page }) => {
  const { quiz } = await phone(page, mount, 'startNoName');
  const box = at(page, IDS.box);
  await expect(box).toHaveValue('Calm Badger');
  await box.fill('Mine');

  await at(page, IDS.suggest).click();

  await expect(box).toHaveValue('Calm Badger');
  await expect(at(page, IDS.announce)).toHaveText('Calm Badger');
  quiz.refuse('suggestion', 'too_many_attempts');
  await at(page, IDS.suggest).click();
  await expect(at(page, IDS.refusal)).toHaveText(
    'You’re sending too fast. Wait a moment and try again.',
  );
  await expect(box).toHaveValue('Calm Badger');
});

test('leaves the box empty when no suggestion can be had', async ({ mount, page }) => {
  const join = guestView('live');
  const hub = await stubDeckHub(page, { audience: { state: join.state } });
  await stubApi(page, { '/api/join/482913': { json: join } });
  await stubPollApi(page, { view: viewOf('startNoName') });
  const quiz = await stubQuizApi(page);
  quiz.refuse('suggestion', 'too_many_attempts');
  await mount(<AppRoutes />, { hooksConfig: { route: '/j/482913' } });
  await expect(page.getByTestId(GUEST_TEST_IDS.activityWaiting)).toBeVisible();
  hub.pushActivity(quizActivity('startNoName'));
  await expect.poll(() => quiz.calls.length).toBe(1);

  await expect(at(page, IDS.box)).toHaveValue('');
  await expect(at(page, IDS.play)).toBeDisabled();
  await at(page, IDS.box).fill('Noor');
  await expect(at(page, IDS.play)).toHaveText('Play as Noor');
  await expect(at(page, IDS.play)).toBeEnabled();
});

test('cuts a pasted name to what a name can hold', async ({ mount, page }) => {
  await phone(page, mount, 'startNoName');
  const box = at(page, IDS.box);
  await expect(box).toHaveValue('Calm Badger');

  await box.fill('a'.repeat(200));
  await expect(box).toHaveValue('a'.repeat(20));

  // Twenty Thai characters of three units each.
  await box.fill('กี่'.repeat(20));
  await expect(box).toHaveValue('กี่'.repeat(20));
});

test('changes a name and goes back', async ({ mount, page }) => {
  const { names } = await phone(page, mount, 'startNamed');
  await at(page, IDS.change).click();
  await expect(at(page, IDS.box)).toHaveValue('Ploy');
  await expect(at(page, IDS.box)).toBeFocused();
  await at(page, IDS.box).fill('Aiko');

  await at(page, IDS.back).click();

  await expect(at(page, IDS.named)).toHaveText('Ploy');
  await expect(at(page, IDS.change)).toBeFocused();
  await at(page, IDS.change).click();
  await expect(at(page, IDS.box)).toHaveValue('Ploy');
  expect(names()).toEqual([]);
});

test('keeps what was typed when the quiz starts', async ({ mount, page }) => {
  const { move, names } = await phone(page, mount, 'startNoName');
  await expect(at(page, IDS.box)).toHaveValue('Calm Badger');
  await at(page, IDS.box).fill('Marcus');

  // A state of the same start screen arrives: the box is the same one, with its words and its focus.
  move('startNobodyNamed');
  await expect(at(page, IDS.box)).toHaveValue('Marcus');
  await expect(at(page, IDS.box)).toBeFocused();

  move('open', viewOf('open', { name: 'Marcus' }));

  await expect.poll(names, { timeout: 10_000 }).toEqual([{ name: 'Marcus' }]);
  await expect(row(page)).toHaveAttribute('data-row', 'open');
  await expect(at(page, IDS.noticeLine)).toHaveCount(0);
});

test('shows the assigned name and why when the typed one was not taken', async ({
  mount,
  page,
}) => {
  const { move, quiz } = await phone(page, mount, 'startNoName');
  await expect(at(page, IDS.box)).toHaveValue('Calm Badger');
  await at(page, IDS.box).fill('Rude');
  quiz.refuse('name', 'name_refused');

  move('waitingAssigned');

  await expect(at(page, IDS.notice)).toHaveAttribute('data-notice', 'assigned', {
    timeout: 10_000,
  });
  await expect(at(page, IDS.noticeText)).toHaveText('You’re playing as Swift Heron');
  await expect(at(page, IDS.noticeJoined)).toHaveText(
    'You joined during question 2, so you can still earn points from here on.',
  );
  await expect(at(page, IDS.notice)).toContainText(
    'Please pick another name. This one can’t go on the big screen.',
  );
  await expect(at(page, IDS.notice)).toContainText(
    'Sam Rivera can see what you answer, and it’s kept with this session.',
  );
});

test('says the presenter changed the name', async ({ mount, page }) => {
  await phone(page, mount, 'startRenamed');
  const words = 'Sam Rivera changed your name to Calm Badger. Your points stay with you.';

  await expect(at(page, IDS.notice)).toHaveAttribute('data-notice', 'renamed');
  await expect(at(page, IDS.noticeText)).toContainText('Sam Rivera changed your name to');
  await expect(at(page, IDS.noticeName)).toHaveText('Calm Badger');
  await expect(at(page, IDS.noticeAnnounce)).toHaveText(words);
  await expect(at(page, IDS.noticeChange)).toHaveText('Pick another name');
});

test('says a change of name in one line on a question', async ({ mount, page }) => {
  await phone(page, mount, 'openRenamed');

  await expect(at(page, IDS.noticeLine)).toHaveAttribute('data-notice', 'renamed');
  await expect(at(page, IDS.noticeText)).toHaveText(
    'Sam Rivera changed your name to Calm Badger. Your points stay with you.',
  );
  await expect(at(page, IDS.notice)).toHaveCount(0);

  await at(page, IDS.noticeChange).click();

  await expect(at(page, IDS.box)).toHaveValue('Calm Badger');
});

test('holds an assigned name until the guest has answered, so no answer moves', async ({
  mount,
  page,
}) => {
  // A late joiner, who has no name yet.
  const { move, poll } = await phone(page, mount, 'open', {
    view: viewOf('open', { name: null }),
  });
  const answers = at(page, QUIZ_QUESTION_TEST_IDS.answers);
  await expect(answers.getByRole('button')).toHaveCount(4);
  const before = (await answers.boundingBox())!;

  // The read that names them lands with the answers already up.
  move('open', viewOf('openAssignedLate'));
  const reads = poll.gets;
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect.poll(() => poll.gets).toBeGreaterThan(reads);
  await page.waitForLoadState('networkidle');

  await expect(at(page, IDS.noticeLine)).toHaveCount(0);
  expect((await answers.boundingBox())!.y).toBe(before.y);

  poll.queueAnswer({ json: { picks: [1], revision: 1, elapsedMs: 3000 } });
  await at(page, QUIZ_QUESTION_TEST_IDS.answer(1)).click();

  await expect(at(page, IDS.noticeLine)).toHaveAttribute('data-notice', 'assigned');
  await expect(at(page, IDS.noticeText)).toHaveText('You’re playing as Swift Heron');
  await expect(at(page, IDS.noticeChange)).toHaveText('Change my name');
});

test('shows the held name when the question closes', async ({ mount, page }) => {
  const { move, poll } = await phone(page, mount, 'open', {
    view: viewOf('open', { name: null }),
  });
  await expect(at(page, QUIZ_QUESTION_TEST_IDS.answers)).toBeVisible();
  const reads = poll.gets;
  move('open', viewOf('openAssignedLate'));
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect.poll(() => poll.gets).toBeGreaterThan(reads);

  move('closedNotAnswered', viewOf('closedNotAnswered', { name: 'Swift Heron', assigned: true }));

  await expect(at(page, IDS.noticeLine)).toHaveAttribute('data-notice', 'assigned', {
    timeout: 10_000,
  });
});

for (const sample of ['boardAssigned', 'winnersDone'] as const) {
  test(`leaves the change of name to the place card on ${sample}`, async ({ mount, page }) => {
    await phone(page, mount, sample, {
      view: viewOf(sample, { name: 'Swift Heron', assigned: true }),
    });

    await expect(at(page, IDS.noticeLine)).toHaveAttribute('data-notice', 'assigned');
    await expect(at(page, QUIZ_PLACE_TEST_IDS.change)).toBeVisible();
    await expect(at(page, IDS.noticeChange)).toHaveCount(0);
  });
}

test('fits at 320 px with the keyboard up and 200% text in German', async ({ mount, page }) => {
  // What is left above a keyboard on a short phone, still taller than wide.
  await page.setViewportSize({ width: 320, height: 330 });
  const session = await page.context().newCDPSession(page);
  const textSize = (standard: number) =>
    session.send('Page.setFontSizes', { fontSizes: { standard } });
  await textSize(32);
  // The setting outlives the test in this browser, so it is put back whatever happens.
  try {
    await phone(page, mount, 'startNoName', { lang: 'de' });
    await expect(at(page, IDS.box)).toHaveValue('Calm Badger');

    const spilling = await row(page).evaluate((card) =>
      [card, ...card.querySelectorAll<HTMLElement>('*')]
        .filter((el) => !el.classList.contains('sr-only') && el.clientWidth > 0)
        .filter((el) => el.tagName !== 'INPUT' && el.scrollWidth > el.clientWidth + 1)
        .map((el) => `${el.dataset.testid ?? el.tagName}: ${el.textContent}`),
    );
    expect(spilling).toEqual([]);
    await at(page, IDS.play).scrollIntoViewIfNeeded();
    await expect(at(page, IDS.play)).toBeInViewport({ ratio: 1 });
  } finally {
    await textSize(16);
  }
});

// The design's name phones, and the named screen between them.
const SCENES: [
  string,
  QuizSample,
  (page: Page, api: Awaited<ReturnType<typeof phone>>) => Promise<void>,
][] = [
  ['pick', 'startNoName', async (page) => expect(at(page, IDS.box)).toHaveValue('Calm Badger')],
  [
    'refused',
    'startNoName',
    async (page, { quiz }) => {
      await expect(at(page, IDS.box)).toHaveValue('Calm Badger');
      await at(page, IDS.box).fill('B*****d');
      quiz.refuse('name', 'name_refused');
      await at(page, IDS.play).click();
      await expect(at(page, IDS.refusal)).toBeVisible();
    },
  ],
  [
    'taken',
    'startNoName',
    async (page, { quiz }) => {
      await expect(at(page, IDS.box)).toHaveValue('Calm Badger');
      await at(page, IDS.box).fill('Ploy');
      quiz.refuse('name', 'name_taken');
      await at(page, IDS.play).click();
      await expect(at(page, IDS.refusal)).toHaveText(TAKEN);
    },
  ],
  ['named', 'startNamed', async (page) => expect(at(page, IDS.named)).toBeVisible()],
  ['removed', 'startRenamed', async (page) => expect(at(page, IDS.notice)).toBeVisible()],
  ['late', 'waitingAssigned', async (page) => expect(at(page, IDS.notice)).toBeVisible()],
];

for (const width of [320, 390]) {
  for (const [scene, sample, reach] of SCENES) {
    test(`screenshot: quiz name ${scene} ${width}`, async ({ mount, page }) => {
      // Tall enough for the whole card under the slide.
      await page.setViewportSize({ width, height: 844 });
      const api = await phone(page, mount, sample);
      await reach(page, api);
      await expect(row(page)).toHaveScreenshot(`quiz-name-${scene}-${width}.png`);
    });
  }
}
