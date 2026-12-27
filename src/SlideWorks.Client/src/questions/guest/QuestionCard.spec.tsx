import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { AppRoutes } from '../../AppRoutes';
import { ActivitySlot } from '../../guest/ActivitySlot';
import { GuestLanguageContext } from '../../guest/language/GuestLanguageContext';
import { GUEST_TEST_IDS } from '../../guest/testIds';
import type { AudienceStatus } from '../../guest/useAudience';
import type { GuestPollView, PollActivity } from '../../polls/types';
import { AudienceHarness } from '../../test-support/AudienceHarness';
import { guestView } from '../../test-support/fixtures/guestStates';
import {
  questionActivity,
  questionGuestView,
  questionTally,
} from '../../test-support/fixtures/questionStates';
import { stubApi } from '../../test-support/stubApi';
import { stubDeckHub } from '../../test-support/stubDeckHub';
import { stubPollApi } from '../../test-support/stubPollApi';
import { POINTS_INPUT_TEST_IDS } from './points/testIds';
import { RANKING_INPUT_TEST_IDS } from './ranking/testIds';
import { SCALES_TEST_IDS, scalesScoreTestId } from './scales/testIds';
import { QUESTION_CARD_TEST_IDS as IDS } from './testIds';

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

type Mount = Parameters<Parameters<typeof test>[2]>[0]['mount'];

const open = questionActivity('scales');
const closed: PollActivity = { ...open, phase: 'closed' };
const NOBODY = questionTally('scales', { answered: 0, room: null });

const viewOf = (activity: PollActivity, more: Partial<GuestPollView> = {}): GuestPollView => ({
  activity,
  mine: null,
  tally: null,
  joinedLate: false,
  ...more,
});
const answered = (activity: PollActivity = open): GuestPollView => ({
  ...questionGuestView('scales'),
  activity,
});

const id = (page: Page, testId: string) => page.getByTestId(testId);

// The scales' input: one of its buttons, rating statements from the first with 5, and the draft it shows.
const scales = (page: Page) => id(page, SCALES_TEST_IDS.input);
const first = (page: Page) => id(page, scalesScoreTestId(0, 1));
async function rate(page: Page, how: 'part' | 'full') {
  for (let i = 0; i < (how === 'part' ? 1 : open.options.length); i++)
    await id(page, scalesScoreTestId(i, 5)).click();
}
async function expectScores(page: Page, scores: (number | null)[]) {
  await expect(scales(page).getByRole('radiogroup')).toHaveCount(scores.length);
  await expect(scales(page).getByRole('radio', { checked: true })).toHaveCount(
    scores.filter((score) => score !== null).length,
  );
  for (const [i, score] of scores.entries())
    if (score !== null) await expect(id(page, scalesScoreTestId(i, score))).toBeChecked();
}

type Shown = { activity?: PollActivity; status?: AudienceStatus; slide?: number; lang?: string };

const slot = ({ activity = open, status = 'live', slide = 3, lang }: Shown = {}) => (
  <AudienceHarness code="482913" view={guestView('live')}>
    <GuestLanguageContext value={lang ?? null}>
      <div style={{ display: 'flex', flexDirection: 'column', height: 600 }}>
        <ActivitySlot
          code="482913"
          activity={activity}
          status={status}
          presenter="Sam Rivera"
          slide={slide}
        />
      </div>
    </GuestLanguageContext>
  </AudienceHarness>
);

// The card over the stub routes and hub, with the activity and status in the test's hands.
async function card(page: Page, mount: Mount, view: GuestPollView, shown: Shown = {}) {
  const hub = await stubDeckHub(page, { audience: { state: guestView('live').state } });
  const api = await stubPollApi(page, { view, hub });
  const component = await mount(slot({ activity: view.activity!, ...shown }));
  return { hub, api, component };
}

// Each row of C8's table.

test('is locked with no Send while the guest’s own answer loads', async ({ mount, page }) => {
  await stubDeckHub(page, { audience: { state: guestView('live').state } });
  const api = await stubPollApi(page, { view: viewOf(open) });
  api.queueGet({ hold: true });

  await mount(slot());

  await expect(first(page)).toBeDisabled();
  await expect(id(page, IDS.send)).toHaveCount(0);
  await expect.poll(() => api.gets).toBe(1);
  await api.release();
  await expect(first(page)).toBeEnabled();
});

test('shows why the server won’t give the answer, and never that it wasn’t sent', async ({
  mount,
  page,
}) => {
  await stubDeckHub(page, { audience: { state: guestView('live').state } });
  const api = await stubPollApi(page, { view: viewOf(open) });
  api.queueGet({ status: 400, json: { error: 'no_guest' } });

  await mount(slot());

  await expect(id(page, IDS.refused)).toHaveText(
    'Your browser isn’t keeping this site’s cookie. Allow cookies for this site, then reload the page.',
  );
  await expect(id(page, IDS.foot)).not.toContainText('wasn’t sent');
  await expect(id(page, IDS.send)).toHaveCount(0);
});

test('says a draft round isn’t open yet, with the input locked', async ({ mount, page }) => {
  const draft: PollActivity = { ...open, round: null, phase: 'draft' };
  await card(page, mount, viewOf(draft));

  await expect(id(page, IDS.notOpen)).toHaveText(
    'Sam Rivera hasn’t opened this question yet. It opens by itself, so keep this page open.',
  );
  await expect(first(page)).toBeDisabled();
  await expect(id(page, IDS.send)).toHaveCount(0);
});

test('shows progress while choosing, and sends only a ready draft', async ({ mount, page }) => {
  const { api } = await card(page, mount, viewOf(open));

  await expect(id(page, IDS.kind)).toHaveText('Scales · 1 to 5');
  await expect(id(page, IDS.question)).toHaveText(open.question);
  await expect(id(page, IDS.privacy)).toHaveText('Private: Sam Rivera sees totals only');
  await expect(id(page, IDS.progress)).toHaveText('0 of 4 rated');
  await expect(id(page, IDS.foot)).toContainText('You can change it later');
  await expect(id(page, IDS.send)).toBeDisabled();

  await rate(page, 'part');
  await expect(id(page, IDS.progress)).toHaveText('1 of 4 rated');
  await expect(id(page, IDS.send)).toBeDisabled();

  await rate(page, 'full');
  await expect(id(page, IDS.send)).toHaveAccessibleName(`Send answer: ${open.question}`);
  await id(page, IDS.send).click();

  await expect(id(page, IDS.sent)).toBeVisible();
  expect(api.questionAnswers).toEqual([{ round: open.round, values: [5, 5, 5, 5], revision: 0 }]);
});

test('is locked and says so while sending', async ({ mount, page }) => {
  const { api } = await card(page, mount, viewOf(open));
  api.queueAnswer({ hold: true });
  await rate(page, 'full');

  await id(page, IDS.send).click();

  await expect(id(page, IDS.sending)).toHaveText('Sending your answer…');
  await expect(first(page)).toBeDisabled();
  await expect(id(page, IDS.send)).toHaveCount(0);
  await expect(id(page, IDS.foot)).toBeFocused();
});

test('keeps an answer sent offline, and sends it once back', async ({ mount, page }) => {
  const { api, component } = await card(page, mount, viewOf(open));
  await rate(page, 'full');
  await component.update(slot({ status: 'reconnecting' }));

  await id(page, IDS.send).click();

  await expect(id(page, IDS.queued)).toHaveText(
    'You’re offline. Your answer is saved on this phone and goes when you’re back.',
  );
  await expect(first(page)).toBeDisabled();
  expect(api.questionAnswers).toEqual([]);
  await component.update(slot({ status: 'live' }));
  await expect(id(page, IDS.sent)).toBeVisible();
  expect(api.questionAnswers).toHaveLength(1);
});

test('takes a waiting answer back with Change my answer', async ({ mount, page }) => {
  const { api, component } = await card(page, mount, viewOf(open));
  await rate(page, 'full');
  await component.update(slot({ status: 'reconnecting' }));
  await id(page, IDS.send).click();

  await id(page, IDS.change).click();

  await expect(first(page)).toBeEnabled();
  await expectScores(page, [5, 5, 5, 5]);
  await expect(id(page, IDS.send)).toBeEnabled();
  expect(api.questionAnswers).toEqual([]);
});

test('asks again after a 409, with Send it and Clear', async ({ mount, page }) => {
  const { api } = await card(page, mount, viewOf(open));
  await rate(page, 'full');
  api.queueAnswer({ status: 409, json: { error: 'stale', current: viewOf(open) } });

  await id(page, IDS.send).click();

  await expect(id(page, IDS.conflict)).toHaveText(
    'Sam Rivera changed the question. Send this answer again?',
  );
  await expect(id(page, IDS.sendIt)).toHaveAccessibleName(`Send it: ${open.question}`);
  await id(page, IDS.clear).click();
  await expect(id(page, IDS.progress)).toHaveText('0 of 4 rated');
});

test('says a failed answer wasn’t sent, why, and sends it again', async ({ mount, page }) => {
  const { api } = await card(page, mount, viewOf(open));
  await rate(page, 'full');
  api.queueAnswer({ status: 429, json: { error: 'too_many_answers' } });

  await id(page, IDS.send).click();

  await expect(page.getByRole('alert')).toContainText('Your answer wasn’t sent.');
  await expect(id(page, IDS.failed)).toHaveText(
    'You’ve changed your answer a lot in the last minute. Wait a moment, then send it again.',
  );
  await id(page, IDS.sendAgain).click();
  await expect(id(page, IDS.sent)).toBeVisible();
  expect(api.questionAnswers).toHaveLength(2);
});

test('shows a sent answer with the count, the room’s numbers and Change my answer', async ({
  mount,
  page,
}) => {
  await card(page, mount, answered());

  await expect(id(page, IDS.sent)).toContainText('Answer sent');
  await expect(id(page, IDS.announce)).toHaveText('Answer sent');
  await expect(id(page, IDS.answered)).toHaveText('38 answers so far');
  await expect(scales(page)).toContainText('Room 3.8');
  await expectScores(page, [4, 3, 5, 3]);
  await expect(id(page, IDS.resultsLater)).toHaveCount(0);

  await id(page, IDS.change).click();

  await expect(first(page)).toBeEnabled();
  await expect(id(page, IDS.announce)).toHaveText('You can change your answer now.');
  await expect(scales(page)).not.toContainText('Room 3.8');
});

test('says when results wait for the close', async ({ mount, page }) => {
  const later: PollActivity = { ...open, results: 'afterClose', roomSeesCounts: false };
  await card(page, mount, answered(later));

  await expect(id(page, IDS.resultsLater)).toHaveText(
    'Results show on the big screen when Sam Rivera closes the question.',
  );
});

test('locks a sent answer when the question closes', async ({ mount, page }) => {
  await card(page, mount, answered(closed));

  await expect(id(page, IDS.closed)).toContainText('Question closed');
  await expect(id(page, IDS.closed)).toContainText('38 answers');
  await expect(first(page)).toBeDisabled();
  await expect(id(page, IDS.change)).toHaveCount(0);
});

for (const [how, reason] of [
  ['part', 'You hadn’t finished, so nothing was sent.'],
  ['full', 'You didn’t tap Send, so nothing was sent.'],
] as const) {
  test(`says nothing was sent when it closes on a ${how} draft`, async ({ mount, page }) => {
    const { api, component } = await card(page, mount, viewOf(open));
    await rate(page, how);
    api.setView(viewOf(closed, { tally: NOBODY }));

    await component.update(slot({ activity: closed }));

    await expect(id(page, IDS.notSent)).toHaveText(reason);
    await expect(id(page, IDS.closed)).toContainText('Question closed');
    expect(api.questionAnswers).toEqual([]);
  });
}

test('says the points weren’t all used when it closes on part of them', async ({ mount, page }) => {
  const points = questionActivity('points');
  const { api, component } = await card(page, mount, viewOf(points));
  await id(page, POINTS_INPUT_TEST_IDS.more).first().click();
  api.setView(viewOf({ ...points, phase: 'closed' }));

  await component.update(slot({ activity: { ...points, phase: 'closed' } }));

  await expect(id(page, IDS.notSent)).toHaveText(
    'You hadn’t used all your points, so nothing was sent.',
  );
});

test('says an untouched question got no answer', async ({ mount, page }) => {
  await card(page, mount, viewOf(closed));

  await expect(id(page, IDS.noAnswer)).toHaveText('You didn’t send an answer for this one.');
});

test('says the guest joined after it closed', async ({ mount, page }) => {
  await card(page, mount, viewOf(closed, { joinedLate: true }));

  await expect(id(page, IDS.joinedLate)).toHaveText('You joined after this question closed.');
});

test('draws only the not-open note in a draft round the server won’t read', async ({
  mount,
  page,
}) => {
  await stubDeckHub(page, { audience: { state: guestView('live').state } });
  const draft: PollActivity = { ...open, round: null, phase: 'draft' };
  const api = await stubPollApi(page, { view: viewOf(draft) });
  api.queueGet({ status: 400, json: { error: 'no_guest' } });

  await mount(slot({ activity: draft }));

  await expect.poll(() => api.gets).toBe(1);
  await expect(id(page, IDS.notOpen)).toBeVisible();
  await expect(id(page, IDS.refused)).toHaveCount(0);
});

test('sends the answer again with Send it after a 409', async ({ mount, page }) => {
  const { api } = await card(page, mount, viewOf(open));
  await rate(page, 'full');
  api.queueAnswer({ status: 409, json: { error: 'stale', current: viewOf(open) } });
  await id(page, IDS.send).click();

  await id(page, IDS.sendIt).click();

  await expect(id(page, IDS.sent)).toBeVisible();
  expect(api.questionAnswers).toHaveLength(2);
  expect(api.questionAnswers[1]).toEqual(api.questionAnswers[0]);
});

test('can’t send again, or send it, while the draft isn’t ready', async ({ mount, page }) => {
  const ranking = questionActivity('ranking');
  const { api } = await card(page, mount, viewOf(ranking));
  // Tapping all but the last ranks every item; tapping the first again takes it out, and once more puts it back.
  const items = page.getByTestId(RANKING_INPUT_TEST_IDS.item);
  await expect(items).toHaveCount(ranking.options.length);
  for (let i = 0; i < ranking.options.length - 1; i++) await items.nth(i).click();
  api.queueAnswer({ status: 429, json: { error: 'too_many_answers' } });
  await id(page, IDS.send).click();
  await expect(id(page, IDS.sendAgain)).toBeEnabled();

  await items.nth(0).click();
  await expect(id(page, IDS.sendAgain)).toBeDisabled();

  await items.nth(0).click();
  api.queueAnswer({ status: 409, json: { error: 'stale', current: viewOf(ranking) } });
  await id(page, IDS.sendAgain).click();
  await expect(id(page, IDS.sendIt)).toBeEnabled();
  // The first item is in last place by now, where a tap changes nothing.
  await items.nth(1).click();
  await expect(id(page, IDS.sendIt)).toBeDisabled();
});

test('says it is sending, not offline, when a waiting answer’s read is retried while live', async ({
  mount,
  page,
}) => {
  const { api, component } = await card(page, mount, viewOf(open));
  await rate(page, 'full');
  await component.update(slot({ status: 'reconnecting' }));
  await id(page, IDS.send).click();
  await expect(id(page, IDS.queued)).toBeVisible();
  api.queueGet({ networkDown: true });
  api.queueGet({ networkDown: true });

  await component.update(slot({ status: 'live' }));

  await expect(id(page, IDS.queued)).toHaveText('Sending your answer…');
  await expect(id(page, IDS.sent)).toBeVisible({ timeout: 10_000 });
});

test('shows the earlier answer, which counts, when a change misses the close', async ({
  mount,
  page,
}) => {
  const { api, component } = await card(page, mount, answered());
  await id(page, IDS.change).click();
  await rate(page, 'full');
  api.queueAnswer({ hold: true });
  await id(page, IDS.send).click();
  await expect(id(page, IDS.sending)).toBeVisible();
  await expect.poll(() => api.questionAnswers.length).toBe(1);

  api.setView(answered(closed));
  await component.update(slot({ activity: closed }));
  await api.release();

  await expect(id(page, IDS.failed)).toHaveText(
    'The question closed before your answer could be sent.',
  );
  await expect(id(page, IDS.closed)).toContainText('38 answers');
  await expectScores(page, [4, 3, 5, 3]);
  await expect(scales(page)).toContainText('Room 3.8');
});

test('shows no count on a sent answer with no tally', async ({ mount, page }) => {
  await card(page, mount, { ...answered(), tally: null });

  await expect(id(page, IDS.sent)).toBeVisible();
  await expect(id(page, IDS.answered)).toHaveCount(0);
});

test('reads in the phone’s language from the first read', async ({ mount, page }) => {
  const reads: string[] = [];
  page.on('request', (request) => {
    const path = new URL(request.url()).pathname;
    if (path.endsWith('/poll')) reads.push(path);
  });
  await stubDeckHub(page, { audience: { state: guestView('live').state } });
  await stubPollApi(page, { view: viewOf(open) });

  await mount(slot({ lang: 'th' }));

  await expect(id(page, IDS.send)).toBeVisible();
  expect(reads[0]).toBe('/th/api/join/482913/poll');
});

test('ranks on a ranking’s card', async ({ mount, page }) => {
  const ranking = questionActivity('ranking');
  const { api } = await card(page, mount, viewOf(ranking));
  await expect(id(page, IDS.kind)).toHaveText('Ranking');
  await expect(id(page, IDS.progress)).toHaveText('Tap your first choice');

  const items = page.getByTestId(RANKING_INPUT_TEST_IDS.item);
  await expect(items).toHaveCount(ranking.options.length);
  for (let i = 0; i < ranking.options.length - 1; i++) await items.nth(i).click();
  await id(page, IDS.send).click();

  await expect(id(page, IDS.sent)).toBeVisible();
  expect(api.questionAnswers[0]!.values).toEqual(ranking.options.map((_, i) => i));
});

test('hides the room’s numbers beside a changed draft while a reconnect reads', async ({
  mount,
  page,
}) => {
  const { api, component } = await card(page, mount, answered());
  await id(page, IDS.change).click();
  await rate(page, 'part');
  api.queueGet({ hold: true });
  const reads = api.gets;
  await component.update(slot({ status: 'reconnecting' }));

  await component.update(slot({ status: 'live' }));

  await expect.poll(() => api.gets).toBe(reads + 1);
  await expect(id(page, IDS.progress)).toHaveCount(0);
  await expectScores(page, [5, 3, 5, 3]);
  await expect(scales(page)).not.toContainText('Room');
  await api.release();
});

for (const [name, control] of [
  ['Send', IDS.send],
  ['Change my answer', IDS.change],
  ['an input button', scalesScoreTestId(0, 1)],
] as const) {
  test(`keeps the focus off the page when a reconnect reads with it on ${name}`, async ({
    mount,
    page,
  }) => {
    const view = control === IDS.change ? answered() : viewOf(open);
    const { api, component } = await card(page, mount, view);
    if (control === IDS.send) await rate(page, 'full');
    await id(page, control).focus();
    await expect(id(page, control)).toBeFocused();
    api.queueGet({ hold: true });
    await component.update(slot({ status: 'reconnecting' }));

    await component.update(slot({ status: 'live' }));

    const expected = control === scalesScoreTestId(0, 1) ? control : IDS.foot;
    await expect(first(page)).toBeDisabled();
    await expect(id(page, expected)).toBeFocused();
    await expect.poll(() => api.gets).toBe(2);
    await api.release();
    await expect(first(page)).toHaveAttribute('aria-disabled', String(control === IDS.change));
    await expect(id(page, expected)).toBeFocused();
  });
}

test('moves the focus to the foot when the question closes with it on Send', async ({
  mount,
  page,
}) => {
  const { api, component } = await card(page, mount, viewOf(open));
  await rate(page, 'full');
  await id(page, IDS.send).focus();
  api.setView(viewOf(closed));

  await component.update(slot({ activity: closed }));

  await expect(id(page, IDS.foot)).toBeFocused();
});

test('leaves the focus alone when the guest has left the button', async ({ mount, page }) => {
  const { api, component } = await card(page, mount, viewOf(open));
  await rate(page, 'full');
  await id(page, IDS.send).focus();
  await id(page, IDS.send).blur();
  api.setView(viewOf(closed));

  await component.update(slot({ activity: closed }));

  await expect(id(page, IDS.closed)).toBeVisible();
  await expect(id(page, IDS.foot)).not.toBeFocused();
});

test('takes no input from a locked control', async ({ mount, page }) => {
  await card(page, mount, answered());

  await first(page).click({ force: true });

  await expectScores(page, [4, 3, 5, 3]);
});

test('says “Answer sent” when it is sent, and not again after a reconnect', async ({
  mount,
  page,
}) => {
  const { api, component } = await card(page, mount, viewOf(open));
  await rate(page, 'full');
  await id(page, IDS.send).click();
  await expect(id(page, IDS.announce)).toHaveText('Answer sent');
  await id(page, IDS.announce).evaluate((region) => {
    const said: string[] = [];
    (window as unknown as { said: string[] }).said = said;
    new MutationObserver(() => said.push(region.textContent ?? '')).observe(region, {
      childList: true,
      characterData: true,
      subtree: true,
    });
  });
  api.queueGet({ hold: true });
  const reads = api.gets;
  await component.update(slot({ status: 'reconnecting' }));
  await component.update(slot({ status: 'live' }));
  await expect(id(page, IDS.sent)).toHaveCount(0);
  // release() only answers what has reached the stub, and the page asks a moment after the card has changed.
  await expect.poll(() => api.gets).toBe(reads + 1);

  await api.release();

  await expect(id(page, IDS.sent)).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { said: string[] }).said)).toEqual([]);
});

// What every input on the page was drawn with, from the moment it was put there.
async function watchInputs(page: Page) {
  await page.evaluate(() => {
    const drawn: string[] = [];
    (window as unknown as { drawn: string[] }).drawn = drawn;
    new MutationObserver((changes) => {
      for (const node of changes.flatMap((change) => [...change.addedNodes])) {
        if (!(node instanceof Element)) continue;
        const input = node.matches('[data-testid="scales-input"]')
          ? node
          : node.querySelector('[data-testid="scales-input"]');
        if (!input) continue;
        const groups = [...input.querySelectorAll('[role="radiogroup"]')];
        const scores = groups.map((group) => {
          const chosen = group.querySelector<HTMLInputElement>('input:checked');
          return chosen ? Number(chosen.value) : null;
        });
        drawn.push(`${groups[0]!.querySelector('p')!.textContent} ${JSON.stringify(scores)}`);
      }
    }).observe(document.body, { childList: true, subtree: true });
  });
  return () => page.evaluate(() => (window as unknown as { drawn: string[] }).drawn);
}

test('puts a new question’s input up once, with its own texts and empty draft', async ({
  mount,
  page,
}) => {
  const { api, component } = await card(page, mount, viewOf(open));
  await rate(page, 'part');
  const next: PollActivity = { ...open, round: 'round-two', options: ['New', 'Other'] };
  api.setView(viewOf(next));
  const drawn = await watchInputs(page);

  await component.update(slot({ activity: next, slide: 4 }));

  await expect(scales(page)).toContainText('New');
  await expect(id(page, IDS.send)).toBeVisible();
  expect(await drawn()).toEqual(['New [null,null]']);
});

test('keeps the input when the slide is renumbered within a round', async ({ mount, page }) => {
  const { component } = await card(page, mount, viewOf(open));
  await rate(page, 'part');
  await first(page).focus();
  const drawn = await watchInputs(page);

  await component.update(slot({ slide: 4 }));
  await component.update(slot({ slide: 5 }));

  await expect(first(page)).toBeFocused();
  await expectScores(page, [5, null, null, null]);
  expect(await drawn()).toEqual([]);
});

// The awkward cases.

test('starts the draft again in a new round', async ({ mount, page }) => {
  const { api, component } = await card(page, mount, viewOf(open));
  await rate(page, 'part');
  const next: PollActivity = { ...open, round: 'round-two', number: 2 };
  api.setView(viewOf(next));

  await component.update(slot({ activity: next }));

  await expect(id(page, IDS.round)).toHaveText('Round 2');
  await expectScores(page, [null, null, null, null]);
});

test('draws a next slide of another type from its own activity', async ({ mount, page }) => {
  const { api, component } = await card(page, mount, answered());
  await expect(id(page, IDS.sent)).toBeVisible();
  const points = questionActivity('points');
  api.setView(viewOf(points));

  await component.update(slot({ activity: points, slide: 4 }));

  await expect(id(page, IDS.kind)).toHaveText('100 points');
  await expect(id(page, IDS.progress)).toHaveText('Use all 100 to send');
  await expect(id(page, POINTS_INPUT_TEST_IDS.value)).toHaveText(['0', '0', '0', '0']);
  await expect(id(page, IDS.sent)).toHaveCount(0);
});

test('says the answer wasn’t sent when the close beats it', async ({ mount, page }) => {
  const { api, component } = await card(page, mount, viewOf(open));
  api.queueAnswer({ hold: true });
  await rate(page, 'full');
  await id(page, IDS.send).click();
  await expect(id(page, IDS.sending)).toBeVisible();
  await expect.poll(() => api.questionAnswers.length).toBe(1);

  api.setView(viewOf(closed));
  await component.update(slot({ activity: closed }));
  await api.release();

  await expect(id(page, IDS.failed)).toHaveText(
    'The question closed before your answer could be sent.',
  );
  await expect(id(page, IDS.closed)).toContainText('Question closed');
  await expect(id(page, IDS.sendAgain)).toHaveCount(0);
});

test('shows no result to a guest who hasn’t answered, though a tally is in before the read', async ({
  mount,
  page,
}) => {
  const hub = await stubDeckHub(page, { audience: { state: guestView('live').state } });
  const api = await stubPollApi(page, { view: viewOf(open), hub });
  api.queueGet({ hold: true });
  await mount(slot());
  await expect.poll(() => api.gets).toBe(1);
  await expect.poll(() => hub.audienceJoins.length).toBe(1);

  hub.pushPollTally(questionTally('scales'));
  await api.release();

  await expect(id(page, IDS.send)).toBeVisible();
  await expect(scales(page)).not.toContainText('Room');
});

test('keeps the draft when the language changes', async ({ mount, page }) => {
  const { api, component } = await card(page, mount, viewOf(open));
  await rate(page, 'part');
  const thai: PollActivity = {
    ...open,
    question: 'ข้อใดจริงกับทีมของเรา',
    options: ['หนึ่ง', 'สอง', 'สาม', 'สี่'],
  };
  api.setView(viewOf(thai));

  await component.update(slot({ activity: thai, lang: 'th' }));

  await expect(id(page, IDS.question)).toHaveText(thai.question);
  await expect(scales(page)).toContainText('สอง');
  await expectScores(page, [5, null, null, null]);
});

// Safari doesn't focus a button that is tapped. Stopping the mouse's default does the same here.
const likeSafari = (page: Page) =>
  page.evaluate(() => document.addEventListener('mousedown', (e) => e.preventDefault(), true));

for (const [name, control, view] of [
  ['Send', IDS.send, viewOf(open)],
  ['Change my answer', IDS.change, answered()],
] as const) {
  test(`focuses the foot after a tap on ${name} that didn’t focus it`, async ({ mount, page }) => {
    await card(page, mount, view);
    if (control === IDS.send) await rate(page, 'full');
    await likeSafari(page);

    await id(page, control).click();

    await expect(id(page, control)).toHaveCount(0);
    await expect(id(page, IDS.foot)).toBeFocused();
  });
}

test('writes a right-to-left question from the right', async ({ mount, page }) => {
  const question = 'ما مدى صحة هذا عن فريقنا اليوم؟';
  await card(page, mount, viewOf({ ...open, question }));
  await expect(id(page, IDS.question)).toHaveText(question);

  // Where the words end up in the heading: the gap on each side of them.
  const gap = await id(page, IDS.question).evaluate((heading) => {
    const words = document.createRange();
    words.selectNodeContents(heading);
    const [text, box] = [words.getBoundingClientRect(), heading.getBoundingClientRect()];
    return { left: text.left - box.left, right: box.right - text.right };
  });

  await expect(id(page, IDS.question)).toHaveCSS('direction', 'rtl');
  expect(gap.right).toBeLessThan(2);
  expect(gap.left).toBeGreaterThan(2);
});

// The card in the guest page.

// The guest page with a question on slide 2.
async function guestPage(
  page: Page,
  activity: PollActivity,
  poll: GuestPollView,
  { joins = true } = {},
) {
  const view = guestView('live');
  const state = { ...view.state, activity };
  const hub = await stubDeckHub(page, { audience: { state } });
  await stubApi(page, { '/api/join/482913': { json: { ...view, state } } });
  const api = await stubPollApi(page, { view: poll, hub: joins ? hub : undefined });
  return { hub, api };
}

const route = { hooksConfig: { route: '/j/482913' } };
const scroller = (page: Page) => id(page, IDS.scroll);
// On a phone the page scrolls the card.
const scrollTop = (page: Page) => page.evaluate(() => window.scrollY);
const toBottom = (page: Page) =>
  page.evaluate(() => window.scrollTo(0, document.scrollingElement!.scrollHeight));
// Swipes up on what shows of the card, as a thumb does, until Send shows in full or twenty swipes are gone.
async function swipeToSend(page: Page) {
  const touch = await page.context().newCDPSession(page);
  for (let swipes = 0; swipes < 20; swipes++) {
    const box = (await scroller(page).boundingBox())!;
    const { height } = page.viewportSize()!;
    const top = Math.max(box.y, 0);
    const bottom = Math.min(box.y + box.height, height);
    const x = Math.round(box.x + box.width / 2);
    const from = bottom - (bottom - top) / 6;
    const travel = ((bottom - top) * 2) / 3;
    const finger = (type: 'touchStart' | 'touchMove' | 'touchEnd', y?: number) =>
      touch.send('Input.dispatchTouchEvent', {
        type,
        touchPoints: y === undefined ? [] : [{ x, y: Math.round(y) }],
      });
    await finger('touchStart', from);
    for (let step = 1; step <= 10; step++) await finger('touchMove', from - (travel * step) / 10);
    await finger('touchEnd');
    const shown = await id(page, IDS.send).evaluate(
      (send) =>
        new Promise<number>((done) =>
          new IntersectionObserver(([entry]) => done(entry!.intersectionRatio)).observe(send),
        ),
    );
    if (shown >= 0.99) return;
  }
}
const noSideways = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test('scrolls the whole card with the page, slide and all', async ({ mount, page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await guestPage(page, open, viewOf(open));
  await mount(<AppRoutes />, route);
  await expect(id(page, IDS.send)).toBeVisible();
  const slide = (await id(page, GUEST_TEST_IDS.slide).boundingBox())!;
  const heading = (await id(page, IDS.question).boundingBox())!;
  expect(await scrollTop(page)).toBe(0);
  await expect(id(page, IDS.send)).not.toBeInViewport();

  await toBottom(page);

  await expect(id(page, IDS.send)).toBeInViewport();
  expect((await id(page, IDS.question).boundingBox())!.y).toBeLessThan(heading.y);
  expect((await id(page, GUEST_TEST_IDS.slide).boundingBox())!.y).toBeLessThan(slide.y);
  expect(await scroller(page).evaluate((el) => el.scrollHeight - el.clientHeight)).toBe(0);
});

test('keeps scroll and focus when results arrive', async ({ mount, page }) => {
  await page.setViewportSize({ width: 360, height: 746 });
  const hidden = { ...answered(), tally: questionTally('scales', { room: null }) };
  const { hub } = await guestPage(page, open, hidden as GuestPollView);
  await mount(<AppRoutes />, route);
  await expect(id(page, IDS.sent)).toBeVisible();
  await expect.poll(() => hub.audienceJoins.length).toBe(1);
  await toBottom(page);
  await id(page, IDS.change).focus();
  const before = await scrollTop(page);
  expect(before).toBeGreaterThan(0);

  hub.pushPollTally(questionTally('scales', { answered: 39 }));

  await expect(scales(page)).toContainText('Room 3.8');
  await expect(id(page, IDS.answered)).toHaveText('39 answers so far');
  expect(await scrollTop(page)).toBe(before);
  await expect(id(page, IDS.change)).toBeFocused();
});

test('keeps its place through a reconnect after Send', async ({ mount, page }) => {
  await page.setViewportSize({ width: 360, height: 746 });
  const { hub, api } = await guestPage(page, open, answered());
  await mount(<AppRoutes />, route);
  await expect(id(page, IDS.sent)).toBeVisible();
  await expect.poll(() => hub.audienceJoins.length).toBe(1);
  await toBottom(page);
  const before = await scrollTop(page);
  api.queueGet({ hold: true });
  // A slow join makes the card read a second time, so count from here.
  const reads = api.gets;

  hub.drop();

  await expect.poll(() => api.gets).toBe(reads + 1);
  await expect(id(page, IDS.sent)).toHaveCount(0);
  await expect(scales(page)).toContainText('Room 3.8');
  expect(await scrollTop(page)).toBe(before);
  await api.release();
  await expect(id(page, IDS.sent)).toBeVisible();
  expect(await scrollTop(page)).toBe(before);
  expect(api.questionAnswers).toEqual([]);
});

const wide: PollActivity = {
  ...open,
  question: 'Wie sehr trifft das auf unsere Zusammenarbeitsgewohnheiten zu?',
  options: ['Datenschutzgrundverordnungsbeauftragte', 'Kurz', 'Auch kurz', 'Noch eins'],
};

test('fits 320 px without sideways scroll', async ({ mount, page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await guestPage(page, wide, viewOf(wide));
  await mount(<AppRoutes />, route);
  await swipeToSend(page);

  await expect(id(page, IDS.send)).toBeInViewport({ ratio: 0.99 });
  expect(await noSideways(page)).toBeLessThanOrEqual(0);
  expect(await scroller(page).evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
});

for (const [name, size, font] of [
  ['text at 200 %', { width: 390, height: 844 }, '200%'],
  ['a short wide screen', { width: 1024, height: 600 }, '100%'],
] as const) {
  test(`shows Send in full to swipes on the card with ${name}`, async ({ mount, page }) => {
    await page.setViewportSize(size);
    await guestPage(page, wide, viewOf(wide));
    await mount(<AppRoutes />, route);
    await page.addStyleTag({ content: `html { font-size: ${font} }` });
    await expect(id(page, IDS.send)).toBeVisible();
    await expect(id(page, IDS.send)).not.toBeInViewport({ ratio: 0.99 });

    await swipeToSend(page);

    await expect(id(page, IDS.send)).toBeInViewport({ ratio: 0.99 });
    expect(await noSideways(page)).toBeLessThanOrEqual(0);
  });
}

test('scrolls in its own pane on a wide screen', async ({ mount, page }) => {
  await page.setViewportSize({ width: 890, height: 626 });
  await guestPage(page, open, viewOf(open));
  await mount(<AppRoutes />, route);
  await swipeToSend(page);

  await expect(id(page, IDS.send)).toBeInViewport({ ratio: 0.99 });
  const slide = (await id(page, GUEST_TEST_IDS.slide).boundingBox())!;
  const box = (await scroller(page).boundingBox())!;
  expect(box.y).toBeGreaterThan(slide.y + slide.height - 1);
  expect(await noSideways(page)).toBeLessThanOrEqual(0);
});

test('stops a pull from reloading the page while the guest page is up', async ({ mount, page }) => {
  const root = page.locator('html');
  await expect(root).toHaveCSS('overscroll-behavior-y', 'auto');
  await guestPage(page, open, viewOf(open));

  const component = await mount(<AppRoutes />, route);
  await expect(id(page, IDS.send)).toBeVisible();

  await expect(root).toHaveCSS('overscroll-behavior-y', 'contain');
  await component.unmount();
  await expect(root).toHaveCSS('overscroll-behavior-y', 'auto');
});

// Screenshots.

const phone = { width: 360, height: 746 };

test('screenshot: question card choosing', async ({ mount, page }) => {
  await page.setViewportSize(phone);
  await guestPage(page, open, viewOf(open));
  await mount(<AppRoutes />, route);
  await expect(id(page, IDS.send)).toBeVisible();
  await expect(page).toHaveScreenshot('question-card-choosing.png');
});

test('screenshot: question card sent', async ({ mount, page }) => {
  await page.setViewportSize(phone);
  await guestPage(page, open, answered());
  await mount(<AppRoutes />, route);
  await expect(id(page, IDS.sent)).toBeVisible();
  await toBottom(page);
  await expect(page).toHaveScreenshot('question-card-sent.png');
});

test('screenshot: question card offline', async ({ mount, page }) => {
  await page.setViewportSize(phone);
  await stubDeckHub(page, { audience: { state: guestView('live').state } });
  await stubPollApi(page, { view: viewOf(open) });
  const component = await mount(slot());
  await rate(page, 'full');
  await component.update(slot({ status: 'reconnecting' }));
  await id(page, IDS.send).click();
  await expect(id(page, IDS.queued)).toBeVisible();
  await expect(id(page, IDS.scroll)).toHaveScreenshot('question-card-offline.png');
});

test('screenshot: question card closed part done', async ({ mount, page }) => {
  await page.setViewportSize(phone);
  const { api, component } = await card(page, mount, viewOf(open));
  await rate(page, 'part');
  api.setView(viewOf(closed, { tally: NOBODY }));
  await component.update(slot({ activity: closed }));
  await expect(id(page, IDS.notSent)).toBeVisible();
  await expect(id(page, IDS.scroll)).toHaveScreenshot('question-card-closed-part-done.png');
});
