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
import { QuizName } from './QuizName';
import { QuizNotice } from './QuizNotice';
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
  const { poll, names } = await phone(page, mount, 'startNoName');
  await expect(at(page, IDS.box)).toHaveValue('Calm Badger');
  // The save is followed by a read, which has the name.
  poll.setView(viewOf('startNamed', { name: 'Calm Badger' }));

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

test('keeps a long name as typed and says why it was refused', async ({ mount, page }) => {
  const { quiz, names } = await phone(page, mount, 'startNoName');
  const box = at(page, IDS.box);
  await expect(box).toHaveValue('Calm Badger');
  const session = await page.context().newCDPSession(page);
  const refusedAsTyped = async (typed: string) => {
    await expect(box).toHaveValue(typed);
    quiz.refuse('name', 'name_too_long');
    await box.press('Enter');
    await expect(at(page, IDS.refusal)).toHaveText('A name can be at most 20 characters.');
    await expect(box).toHaveValue(typed);
    expect(names().at(-1)).toEqual({ name: typed });
  };

  await box.fill('');
  await box.pressSequentially('abcdefghijklmnopqrstuvwxy');
  await refusedAsTyped('abcdefghijklmnopqrstuvwxy');

  // A paste.
  await box.fill('a'.repeat(200));
  await refusedAsTyped('a'.repeat(200));

  // A word composed past the limit, then committed.
  await box.fill('abcdefghijklmnopqr');
  await box.press('End');
  await session.send('Input.imeSetComposition', {
    text: 'きょう',
    selectionStart: 3,
    selectionEnd: 3,
  });
  await session.send('Input.insertText', { text: '今日です' });
  await refusedAsTyped('abcdefghijklmnopqr今日です');

  // Into the middle, the caret stays where it was.
  await box.fill('abcdefghijklmnopqrst');
  await box.evaluate((input: HTMLInputElement) => input.setSelectionRange(3, 3));
  await page.keyboard.type('XY');
  await expect(box).toHaveValue('abcXYdefghijklmnopqrst');
});

// A route that answers when the test says.
async function hold(page: Page, url: RegExp, reply: { status: number; json: unknown }) {
  let send = () => {};
  const sent = new Promise<void>((resolve) => (send = resolve));
  let asked = 0;
  await page.route(url, async (route) => {
    asked += 1;
    await sent;
    await route.fulfill(reply);
  });
  return {
    asked: () => asked,
    async release() {
      const landed = page.waitForResponse(url);
      send();
      await (await landed).finished();
    },
  };
}

const NAME_URL = /\/quiz\/name$/;
const TAKEN_REPLY = { status: 409, json: { error: 'name_taken', suggestion: 'Ploy 2' } };

test('drops a suggestion that lands after newer typing', async ({ mount, page }) => {
  await phone(page, mount, 'startNoName');
  const box = at(page, IDS.box);
  await expect(box).toHaveValue('Calm Badger');
  const slow = await hold(page, /\/quiz\/suggestion$/, { status: 200, json: { name: 'Late Yak' } });
  await at(page, IDS.suggest).click();
  await expect.poll(slow.asked).toBe(1);

  await box.fill('Marcus');
  await slow.release();

  await expect(box).toHaveValue('Marcus');
  await expect(at(page, IDS.play)).toHaveText('Play as Marcus');
});

test('drops a refusal that lands after newer typing', async ({ mount, page }) => {
  await phone(page, mount, 'startNoName');
  const box = at(page, IDS.box);
  await expect(box).toHaveValue('Calm Badger');
  const slow = await hold(page, NAME_URL, TAKEN_REPLY);
  await box.fill('Ploy');
  await at(page, IDS.play).click();
  await expect.poll(slow.asked).toBe(1);

  await box.fill('Marcus');
  await slow.release();

  await expect(at(page, IDS.play)).toBeEnabled();
  await expect(at(page, IDS.play)).toHaveText('Play as Marcus');
  await expect(at(page, IDS.refusal)).toHaveCount(0);
});

test('drops a refusal that lands after Back', async ({ mount, page }) => {
  await phone(page, mount, 'startNamed');
  await at(page, IDS.change).click();
  const slow = await hold(page, NAME_URL, TAKEN_REPLY);
  await at(page, IDS.box).fill('Aiko');
  await at(page, IDS.play).click();
  await expect.poll(slow.asked).toBe(1);

  await at(page, IDS.back).click();
  await slow.release();
  await at(page, IDS.change).click();

  await expect(at(page, IDS.play)).toBeEnabled();
  await expect(at(page, IDS.play)).toHaveText('Play as Ploy');
  await expect(at(page, IDS.refusal)).toHaveCount(0);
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

for (const sample of ['waiting', 'ready', 'open'] as const) {
  test(`moves the focus to the question when the quiz starts ${sample}`, async ({
    mount,
    page,
  }) => {
    const { move } = await phone(page, mount, 'startNoName');
    await expect(at(page, IDS.box)).toHaveValue('Calm Badger');
    await at(page, IDS.box).focus();

    move(sample, viewOf(sample, { name: 'Calm Badger' }));

    await expect(at(page, QUIZ_QUESTION_TEST_IDS.heading)).toBeFocused();
  });
}

test('says on the whole card that the typed name was taken', async ({ mount, page }) => {
  const { move, quiz } = await phone(page, mount, 'startNoName');
  await expect(at(page, IDS.box)).toHaveValue('Calm Badger');
  await at(page, IDS.box).fill('Ploy');
  quiz.refuse('name', 'name_taken');

  move('waitingAssigned');

  await expect(at(page, IDS.notice)).toContainText(TAKEN, { timeout: 10_000 });
});

// The first question arrives with a typed name that was refused.
for (const [width, height, lang] of [
  [360, 640, 'en'],
  [320, 568, 'en'],
  [360, 640, 'de'],
  [320, 568, 'de'],
] as const) {
  test(`has an answer in view when the clock starts at ${width}x${height} in ${lang}`, async ({
    mount,
    page,
  }) => {
    await page.setViewportSize({ width, height });
    const join = guestView('live');
    const hub = await stubDeckHub(page, { audience: { state: join.state } });
    await stubApi(page, { '/api/join/482913': { json: join } });
    const poll = await stubPollApi(page, { view: viewOf('startNoName') });
    const quiz = await stubQuizApi(page);
    await mount(<AppRoutes />, {
      hooksConfig: { route: lang === 'en' ? '/j/482913' : `/${lang}/j/482913` },
    });
    await expect(page.getByTestId(GUEST_TEST_IDS.activityWaiting)).toBeVisible();
    hub.pushActivity(quizActivity('startNoName'));
    await expect(at(page, IDS.box)).toHaveValue('Calm Badger');
    await at(page, IDS.box).fill('Rude');
    quiz.refuse('name', 'name_refused');
    const named = viewOf('waitingAssigned');
    const move = (next: QuizSample) => {
      poll.setView({ ...named, activity: quizActivity(next) });
      hub.pushActivity(quizActivity(next));
    };

    move('waiting');
    await expect(at(page, IDS.notice)).toBeVisible({ timeout: 10_000 });
    move('ready');
    await expect(at(page, IDS.noticeLine)).toBeVisible();
    move('open');

    await expect(at(page, QUIZ_QUESTION_TEST_IDS.answer(0))).toBeInViewport({ ratio: 1 });
    await expect(at(page, IDS.noticeLine)).toBeAttached();
    await expect(at(page, IDS.noticeJoined)).toHaveCount(0);
    if (lang === 'de') await expect(at(page, IDS.noticeText)).toContainText('Sie spielen');

    move('closedNotAnswered');

    await expect(at(page, IDS.noticeLine)).toContainText(
      lang === 'de' ? 'Bitte wählen' : 'Please pick another name.',
    );
  });
}

test('brings a refusal into view above a keyboard', async ({ mount, page }) => {
  // A page resized by its keyboard.
  await page.setViewportSize({ width: 360, height: 360 });
  const { quiz } = await phone(page, mount, 'startNoName');
  const box = at(page, IDS.box);
  await expect(box).toHaveValue('Calm Badger');
  await box.fill('Rude');
  await box.evaluate((input) => input.scrollIntoView({ block: 'end' }));
  await box.focus();
  quiz.refuse('name', 'name_refused');

  await box.press('Enter');

  await expect(at(page, IDS.refusal)).toBeInViewport({ ratio: 1 });
  await expect(box).toBeFocused();
  await at(page, IDS.play).evaluate((button) => button.scrollIntoView({ block: 'center' }));
  await expect(at(page, IDS.play)).toBeInViewport({ ratio: 1 });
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

test('says a change of name in one line on a closed question', async ({ mount, page }) => {
  await phone(page, mount, 'closedNotAnswered', {
    view: viewOf('closedNotAnswered', { name: 'Calm Badger', renamed: true }),
  });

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

test('holds a change of name that lands on an open question', async ({ mount, page }) => {
  const { move, poll } = await phone(page, mount, 'open');
  const answers = at(page, QUIZ_QUESTION_TEST_IDS.answers);
  await expect(answers.getByRole('button')).toHaveCount(4);
  const before = (await answers.boundingBox())!;

  move('open', viewOf('openRenamed'));
  const reads = poll.gets;
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect.poll(() => poll.gets).toBeGreaterThan(reads);
  await page.waitForLoadState('networkidle');

  await expect(at(page, IDS.noticeLine)).toHaveCount(0);
  expect((await answers.boundingBox())!.y).toBe(before.y);

  poll.queueAnswer({ json: { picks: [1], revision: 1, elapsedMs: 3000 } });
  await at(page, QUIZ_QUESTION_TEST_IDS.answer(1)).click();

  await expect(at(page, IDS.noticeLine)).toHaveAttribute('data-notice', 'renamed');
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

const nothing = () => {};
const noName = () => Promise.resolve('Calm Badger');
const saved = () => Promise.resolve({ type: 'saved' } as const);

// The parts themselves, since a guest's route picks its own language: the box, and a whole card's notice, in a card as
// wide as a 320 px phone's.
for (const [lang, heading, notice] of [
  ['de', 'Wählen Sie einen Namen', 'Sie spielen'],
  ['th', 'เลือกชื่อ', 'คุณเล่นในชื่อ'],
  ['ja', '名前', '参加中'],
] as const) {
  for (const textSize of ['100%', '200%']) {
    test(`fits at 320 px in ${lang} at ${textSize} text`, async ({ mount, page }) => {
      const component = await mount(
        <div style={{ width: 288, overflowWrap: 'anywhere' }}>
          <QuizName
            presenter="Sam"
            name={null}
            editing={false}
            draft="Calm Badger"
            online
            onDraft={nothing}
            onSuggest={noName}
            onSave={saved}
            onChange={nothing}
            onBack={nothing}
          />
          <QuizNotice
            kind="assigned"
            whole
            presenter="Sam"
            name="Swift Heron"
            fromQuestion={2}
            refusal="name_taken"
            taken={{ name: 'Ploy', suggestion: 'Ploy 2' }}
            brief={false}
            changeBelow={false}
            onChange={nothing}
          />
        </div>,
        { hooksConfig: { lang } },
      );
      await page.evaluate((size) => (document.documentElement.style.fontSize = size), textSize);
      await expect(component.getByTestId(IDS.heading)).toContainText(heading);
      await expect(component.getByTestId(IDS.noticeText)).toContainText(notice);

      const spilling = await component.evaluate((part) =>
        [part, ...part.querySelectorAll<HTMLElement>('*')]
          .filter((el) => !el.classList.contains('sr-only') && el.clientWidth > 0)
          .filter((el) => el.tagName !== 'INPUT' && el.scrollWidth > el.clientWidth + 1)
          .map((el) => `${el.dataset.testid ?? el.tagName}: ${el.textContent}`),
      );
      expect(spilling).toEqual([]);
    });
  }
}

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

// The one-line notices, on a closed question.
for (const [scene, guest] of [
  ['line-renamed', { name: 'Calm Badger', renamed: true }],
  ['line-assigned', { name: 'Swift Heron', assigned: true, fromQuestion: 2 }],
] as const) {
  test(`screenshot: quiz name ${scene} 320`, async ({ mount, page }) => {
    await page.setViewportSize({ width: 320, height: 844 });
    await phone(page, mount, 'closedNotAnswered', { view: viewOf('closedNotAnswered', guest) });
    await expect(at(page, IDS.noticeLine)).toBeVisible();
    await expect(row(page)).toHaveScreenshot(`quiz-name-${scene}-320.png`);
  });
}
