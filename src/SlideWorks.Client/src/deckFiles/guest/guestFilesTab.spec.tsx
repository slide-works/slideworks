import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { createI18n } from '@slideworks/core/i18n/i18n';
import { AppRoutes } from '../../AppRoutes';
import { GUEST_COUNTDOWN_TEST_IDS as COUNTDOWN } from '../../countdown/guest/testIds';
import type { AudienceFile, AudienceState } from '../../guest/audienceEvents';
import { expectEveryControlFits } from '../../guest/i18nFit';
import { GUEST_LAYOUT_KEY } from '../../guest/layout/guestLayout';
import { GUEST_TEST_IDS } from '../../guest/testIds';
import { stubOpenResponses } from '../../openResponses/stubOpenResponses';
import { OPEN_RESPONSE_TEST_IDS as OPEN } from '../../openResponses/testIds';
import type { AudienceStatus } from '../../guest/useAudience';
import { POLL_CARD_TEST_IDS, pollOptionTestId } from '../../polls/testIds';
import type { PollActivity } from '../../polls/types';
import { GuestQa } from '../../qa/guest/GuestQa';
import {
  QA_ASK_SHEET_TEST_IDS,
  QA_REACTION_ROW_TEST_IDS,
  QA_TABS_TEST_IDS,
  QA_LIST_TEST_IDS,
} from '../../qa/testIds';
import type { QaRoom } from '../../qa/types';
import { QUESTION_CARD_TEST_IDS as CARD } from '../../questions/guest/testIds';
import { AskSheetProbe } from '../../test-support/AskSheetProbe';
import { guestRunningWith } from '../../test-support/fixtures/countdown';
import { audienceState, guestView } from '../../test-support/fixtures/guestStates';
import { readyWheel } from '../../test-support/fixtures/wheel';
import { GUEST_WHEEL_TEST_IDS as WHEEL } from '../../wheel/guest/testIds';
import { guestPoll, pollActivity } from '../../test-support/fixtures/pollStates';
import { guestQuestions, qaRoom } from '../../test-support/fixtures/qaStates';
import { questionActivity } from '../../test-support/fixtures/questionStates';
import { deckFiles } from '../../test-support/fixtures/screens';
import { stubApi } from '../../test-support/stubApi';
import { stubDeckHub, type StubAudienceOptions } from '../../test-support/stubDeckHub';
import { stubPollApi } from '../../test-support/stubPollApi';
import { stubQuestionsApi } from '../../test-support/stubQuestionsApi';
import { GUEST_FILE_TEST_IDS as FILES } from './testIds';

// The Files tab and "For this slide" on a guest's phone (SW-569 C10): the tab logic over GuestQa, which holds the tab,
// and the card, the join and the layouts over the whole guest page.
const PHONE = { width: 360, height: 740 };
const TWO_PANES = { width: 890, height: 626 };
const SIDEWAYS = { width: 844, height: 390 };

test.beforeEach(async ({ page }) => {
  await page.setViewportSize(PHONE);
  await page.evaluate(() => localStorage.clear());
});

type Mount = Parameters<Parameters<typeof test>[2]>[0]['mount'];

// The first goes with the slide on screen, the second doesn't.
const FILES_HERE: AudienceFile[] = deckFiles.audienceFiles;
const [WORKSHEET, BUDGET] = FILES_HERE as [AudienceFile, AudienceFile];
const VIEW = guestQuestions('view');
const OPEN_POLL = pollActivity('open');

const phone = {
  height: 740,
  display: 'flex',
  flexDirection: 'column',
  gap: 12,
  padding: '16px 16px 12px',
  background: 'var(--sw-night)',
  color: 'white',
} as const;

function guest({
  files = FILES_HERE,
  questions = 'open',
  activity = null,
  status = 'live',
  seq = 1,
}: {
  files?: AudienceFile[] | null;
  questions?: QaRoom['questions'];
  activity?: PollActivity | null;
  status?: AudienceStatus;
  seq?: number;
} = {}) {
  return (
    <div style={phone}>
      <GuestQa
        code="482913"
        state={audienceState({
          activity,
          room: qaRoom(questions),
          seq,
          files: files?.length ? files : undefined,
        })}
        status={status}
        presenter="Sam Rivera"
      >
        <AskSheetProbe />
      </GuestQa>
    </div>
  );
}

const bar = (page: Page) => page.getByTestId(QA_TABS_TEST_IDS.bar);
const slideTab = (page: Page) => page.getByTestId(QA_TABS_TEST_IDS.slideTab);
const questionsTab = (page: Page) => page.getByTestId(QA_TABS_TEST_IDS.questionsTab);
const filesTab = (page: Page) => page.getByTestId(FILES.tab);
const panel = (page: Page) => page.getByTestId(FILES.panel);
const card = (page: Page) => page.getByTestId(FILES.card);
const slideStart = (page: Page) => page.getByTestId(FILES.slideStart);
const rows = (page: Page) => panel(page).getByTestId(FILES.row);

for (const [when, questions, files, tabs] of [
  ['files with questions off', 'off', FILES_HERE, ['Slide', 'Files2']],
  ['files and questions', 'open', FILES_HERE, ['Slide', 'Questions3', 'Files2']],
  ['questions alone', 'open', [], ['Slide', 'Questions3']],
  ['neither', 'off', [], []],
] as const) {
  test(`the tab bar shows what there is: ${when}`, async ({ mount, page }) => {
    await stubQuestionsApi(page, { view: VIEW });
    await mount(guest({ questions, files: [...files] }));
    // The page has rendered before anything is counted as absent.
    await expect(page.getByTestId('probe-sheet-open')).toBeVisible();

    await expect(bar(page).getByRole('tab')).toHaveText([...tabs]);
    await expect(bar(page)).toHaveCount(tabs.length ? 1 : 0);
    await expect(panel(page)).toHaveCount(files.length ? 1 : 0);
  });
}

test('the Files tab names its count, and its panel lists every file with Get', async ({
  mount,
  page,
}) => {
  await mount(guest({ questions: 'off' }));
  await expect(filesTab(page)).toHaveAccessibleName('Files, 2 files');
  await expect(page.getByTestId(FILES.tabBadge)).toHaveAttribute('aria-hidden', 'true');
  await expect(panel(page)).toBeHidden();

  await filesTab(page).click();

  await expect(filesTab(page)).toHaveAttribute('aria-selected', 'true');
  await expect(panel(page)).toBeVisible();
  await expect(page.getByTestId(QA_TABS_TEST_IDS.slidePanel)).toBeHidden();
  await expect(rows(page)).toHaveCount(2);
  await expect(panel(page).getByRole('link', { name: `Get ${BUDGET.name}` })).toBeVisible();
});

test('no Files tab before the phone has joined, and it stays through a reconnect', async ({
  mount,
  page,
}) => {
  const component = await mount(guest({ questions: 'off', status: 'connecting' }));
  await expect(page.getByTestId('probe-sheet-open')).toBeVisible();
  await expect(bar(page)).toHaveCount(0);

  await component.update(guest({ questions: 'off', status: 'live' }));
  await expect(filesTab(page)).toBeVisible();
  await filesTab(page).click();

  await component.update(guest({ questions: 'off', status: 'reconnecting' }));
  await expect(filesTab(page)).toHaveAttribute('aria-selected', 'true');
  await expect(rows(page)).toHaveCount(2);
});

test('Left, Right, Home and End go through three tabs', async ({ mount, page }) => {
  await stubQuestionsApi(page, { view: VIEW });
  await mount(guest());
  await slideTab(page).focus();

  for (const [key, tab] of [
    ['ArrowRight', questionsTab],
    ['ArrowRight', filesTab],
    ['ArrowRight', slideTab],
    ['ArrowLeft', filesTab],
    ['ArrowLeft', questionsTab],
    ['End', filesTab],
    ['Home', slideTab],
  ] as const) {
    await page.keyboard.press(key);
    await expect(tab(page), key).toBeFocused();
    await expect(tab(page), key).toHaveAttribute('aria-selected', 'true');
    await expect(bar(page).locator('[tabindex="0"]')).toHaveCount(1);
  }
});

test('Left, Right, Home and End go through two tabs, Slide and Files', async ({ mount, page }) => {
  await mount(guest({ questions: 'off' }));
  await slideTab(page).focus();

  for (const [key, tab] of [
    ['ArrowRight', filesTab],
    ['ArrowRight', slideTab],
    ['ArrowLeft', filesTab],
    ['Home', slideTab],
    ['End', filesTab],
  ] as const) {
    await page.keyboard.press(key);
    await expect(tab(page), key).toBeFocused();
    await expect(tab(page), key).toHaveAttribute('aria-selected', 'true');
  }
});

for (const questions of ['open', 'off'] as const) {
  for (const on of ['the tab', 'a file’s Get'] as const) {
    test(`files going away while Files shows lands on Slide, questions ${questions}, focus on ${on}`, async ({
      mount,
      page,
    }) => {
      await stubQuestionsApi(page, { view: VIEW });
      const component = await mount(guest({ questions }));
      await filesTab(page).click();
      if (on === 'a file’s Get') await panel(page).getByTestId(FILES.get).first().focus();
      await expect(
        on === 'the tab' ? filesTab(page) : panel(page).getByTestId(FILES.get).first(),
      ).toBeFocused();

      await component.update(guest({ questions, files: [], seq: 2 }));

      await expect(filesTab(page)).toHaveCount(0);
      await expect(panel(page)).toHaveCount(0);
      await expect(page.getByTestId('probe-sheet-open')).toBeVisible();
      if (questions === 'open') {
        await expect(slideTab(page)).toHaveAttribute('aria-selected', 'true');
        await expect(slideTab(page)).toBeFocused();
        await expect(slideStart(page)).toHaveCount(0);
      } else {
        await expect(bar(page)).toHaveCount(0);
        await expect(slideStart(page)).toBeFocused();
        await expect(slideStart(page)).toHaveText('Slide');
        // It is there only while it holds the focus.
        await slideStart(page).blur();
        await expect(slideStart(page)).toHaveCount(0);
      }

      // The files' return lands on Slide too, not back on Files.
      await component.update(guest({ questions, seq: 3 }));
      await expect(slideTab(page)).toHaveAttribute('aria-selected', 'true');
    });
  }
}

test('questions turned off while on them, with a file: lands on the Slide tab', async ({
  mount,
  page,
}) => {
  await stubQuestionsApi(page, { view: VIEW });
  const component = await mount(guest());
  await questionsTab(page).click();

  await component.update(guest({ questions: 'off', seq: 2 }));

  await expect(slideTab(page)).toHaveAttribute('aria-selected', 'true');
  await expect(slideTab(page)).toBeFocused();
  await expect(filesTab(page)).toBeVisible();
});

test('questions turned off and a file handed out at once: Slide and Files', async ({
  mount,
  page,
}) => {
  await stubQuestionsApi(page, { view: VIEW });
  const component = await mount(guest({ files: [] }));
  await questionsTab(page).click();

  await component.update(guest({ questions: 'off', seq: 2 }));

  await expect(bar(page).getByRole('tab')).toHaveText(['Slide', 'Files2']);
  await expect(slideTab(page)).toHaveAttribute('aria-selected', 'true');
  await expect(slideTab(page)).toBeFocused();
  await expect(page.getByTestId('probe-sheet-open')).toBeVisible();
});

test('a poll opening while Files shows goes to Slide, and takes the focus with it', async ({
  mount,
  page,
}) => {
  await stubQuestionsApi(page, { view: VIEW });
  const component = await mount(guest());
  await filesTab(page).click();
  await panel(page).getByTestId(FILES.get).first().focus();

  await component.update(guest({ activity: OPEN_POLL, seq: 2 }));

  await expect(slideTab(page)).toHaveAttribute('aria-selected', 'true');
  await expect(slideTab(page)).toBeFocused();
  await expect(panel(page)).toBeHidden();
  await expect(
    page.getByRole('status').filter({ hasText: 'A poll just opened. Showing the Slide tab.' }),
  ).toHaveCount(1);

  // Back on Files with it open, the Slide tab carries the dot.
  await filesTab(page).click();
  await expect(page.getByTestId(QA_TABS_TEST_IDS.slideDot)).toBeVisible();
});

test('an ask sheet left open when questions were turned off does not hold the guest on Files', async ({
  mount,
  page,
}) => {
  await stubQuestionsApi(page, { view: VIEW });
  const component = await mount(guest());
  await questionsTab(page).click();
  await page.getByTestId('probe-sheet-show').dispatchEvent('click');
  await expect(page.getByTestId('probe-sheet-open')).toHaveText('true');
  await component.update(guest({ questions: 'off', seq: 2 }));
  await filesTab(page).click();

  await component.update(guest({ questions: 'off', activity: OPEN_POLL, seq: 3 }));

  await expect(slideTab(page)).toHaveAttribute('aria-selected', 'true');
});

test('a file arriving is said once, and the files there at the join are not', async ({
  mount,
  page,
}) => {
  const said = page.getByRole('status').filter({ hasText: 'New file' });
  const component = await mount(guest({ questions: 'off', status: 'connecting' }));
  await component.update(guest({ questions: 'off', files: [WORKSHEET] }));
  await expect(filesTab(page)).toBeVisible();
  await expect(said).toHaveCount(0);

  await component.update(guest({ questions: 'off', seq: 2 }));
  await expect(said).toHaveText(`New file: ${BUDGET.name}`);

  // Taken back and handed out again, it is not news.
  await component.update(guest({ questions: 'off', files: [WORKSHEET], seq: 3 }));
  await component.update(
    guest({
      questions: 'off',
      files: [WORKSHEET, BUDGET, { ...BUDGET, id: 'df_new', name: 'plan.pdf' }],
      seq: 4,
    }),
  );
  await expect(said).toHaveText('New file: plan.pdf');
});

// Safari before 17.4 has no checkVisibility.
const asOldSafari = async (page: Page) => {
  const left = await page.evaluate(() => {
    const had = 'checkVisibility' in Element.prototype;
    delete (Element.prototype as Partial<Element>).checkVisibility;
    return { had, has: 'checkVisibility' in Element.prototype };
  });
  expect(left).toEqual({ had: true, has: false });
};

for (const gone of ['the files', 'the questions'] as const) {
  test(`without checkVisibility, ${gone} going away leaves a focused control alone`, async ({
    mount,
    page,
  }) => {
    const errors: Error[] = [];
    page.on('pageerror', (error) => errors.push(error));
    await stubQuestionsApi(page, { view: VIEW });
    const files = gone === 'the files' ? FILES_HERE : [];
    const component = await mount(
      guest({ questions: gone === 'the files' ? 'off' : 'open', files }),
    );
    await (gone === 'the files' ? filesTab(page) : questionsTab(page)).click();
    await asOldSafari(page);
    // A control of the page's own, outside the tabs, which stays whatever goes.
    await page.evaluate(() => {
      const button = document.body.appendChild(document.createElement('button'));
      button.textContent = 'Stays';
      button.focus();
    });
    const stays = page.getByRole('button', { name: 'Stays' });
    await expect(stays).toBeFocused();

    await component.update(guest({ questions: 'off', files: [], seq: 2 }));

    await expect(bar(page)).toHaveCount(0);
    await expect(stays).toBeFocused();
    // The focus stayed, so there is no stray "Slide" for a screen reader.
    await expect(slideStart(page)).toHaveCount(0);
    expect(errors).toEqual([]);
  });
}

test('a file arriving with a poll is said as well as the switch', async ({ mount, page }) => {
  await stubQuestionsApi(page, { view: VIEW });
  const component = await mount(guest({ files: [WORKSHEET] }));
  await questionsTab(page).click();

  await component.update(guest({ activity: OPEN_POLL, seq: 2 }));

  await expect(
    page.getByRole('status').filter({ hasText: 'A poll just opened. Showing the Slide tab.' }),
  ).toHaveCount(1);
  await expect(page.getByRole('status').filter({ hasText: 'New file' })).toHaveText(
    `New file: ${BUDGET.name}`,
  );
});

const ROOM = qaRoom('off');

// The whole guest page over the stub hub, with the files on the state.
async function follow(
  page: Page,
  mount: Mount,
  {
    room = ROOM,
    files = FILES_HERE,
    activity = null,
    audience = {},
  }: {
    room?: QaRoom;
    files?: AudienceFile[];
    activity?: PollActivity | null;
    audience?: Partial<StubAudienceOptions>;
  } = {},
) {
  const view = guestView('live');
  const current = activity
    ? {
        ...view.state.current!,
        layout: 'poll' as const,
        slots: { question: activity.question, options: activity.options },
      }
    : view.state.current;
  const state: AudienceState = {
    ...view.state,
    current,
    room,
    activity,
    files: files.length ? files : undefined,
  };
  const hub = await stubDeckHub(page, { audience: { state, ...audience } });
  await stubApi(page, { '/api/join/482913': { json: { ...view, state } } });
  if (activity) await stubPollApi(page, { view: { ...guestPoll('notAnswered'), activity }, hub });
  await mount(<AppRoutes />, { hooksConfig: { route: '/j/482913' } });
  await expect(page.getByTestId(GUEST_TEST_IDS.following)).toBeVisible({ timeout: 15_000 });
  await expect.poll(() => hub.audienceJoins.length, { timeout: 15_000 }).toBeGreaterThan(0);
  const arrive = (next: AudienceFile[]) =>
    hub.pushAudienceEvent({ ...state, seq: state.seq + 1, files: next });
  return { hub, state, arrive };
}

const box = async (page: Page, testId: string) => (await page.getByTestId(testId).boundingBox())!;

test('"For this slide" sits under the slide with the files that are here', async ({
  mount,
  page,
}) => {
  await follow(page, mount);

  await expect(card(page)).toContainText('For this slide');
  await expect(card(page).getByTestId(FILES.name)).toHaveText([WORKSHEET.name]);
  const slide = await box(page, GUEST_TEST_IDS.slide);
  expect((await box(page, FILES.card)).y).toBeGreaterThanOrEqual(slide.y + slide.height);
});

for (const size of [PHONE, { width: 320, height: 568 }]) {
  test(`the reactions and tabs stay in view over a slide with files, ${size.width}x${size.height}`, async ({
    mount,
    page,
  }) => {
    await page.setViewportSize(size);
    await follow(page, mount, { room: qaRoom('open') });
    await expect(card(page)).toBeVisible();

    await expect(bar(page)).toBeInViewport({ ratio: 1 });
    await expect(page.getByTestId(QA_REACTION_ROW_TEST_IDS.row)).toBeInViewport({ ratio: 1 });
  });
}

test('no card when no file is here', async ({ mount, page }) => {
  await follow(page, mount, { files: [BUDGET] });
  await expect(filesTab(page)).toBeVisible();
  await expect(card(page)).toHaveCount(0);
});

test('no card and no Files tab while the join is refused', async ({ mount, page }) => {
  await follow(page, mount, { audience: { refuse: 'too_many_attempts' } });
  // The page draws the slide from the read it already has, which names the files.
  await expect(page.getByTestId(GUEST_TEST_IDS.slide)).toBeVisible();
  await expect(card(page)).toHaveCount(0);
  await expect(filesTab(page)).toHaveCount(0);
});

test('no card and no Files tab until the hub answers the join, then both', async ({
  mount,
  page,
}) => {
  const { hub } = await follow(page, mount, { audience: { holdJoin: true } });
  await expect(page.getByTestId(GUEST_TEST_IDS.slide)).toBeVisible();
  await expect(card(page)).toHaveCount(0);
  await expect(filesTab(page)).toHaveCount(0);

  hub.releaseAudienceJoins();

  await expect(card(page)).toBeVisible();
  await expect(filesTab(page)).toBeVisible();
});

test('the card and the tab stay while the connection comes back', async ({ mount, page }) => {
  const { hub } = await follow(page, mount, { audience: {} });
  await expect(card(page)).toBeVisible();

  hub.drop();

  await expect(page.getByTestId(GUEST_TEST_IDS.reconnecting)).toBeVisible();
  await expect(card(page)).toBeVisible();
  await expect(filesTab(page)).toBeVisible();
});

test('an unsent poll pick survives a file arriving', async ({ mount, page }) => {
  const activity = pollActivity('open', { max: 2 });
  const { arrive } = await follow(page, mount, { activity, files: [] });
  await page.getByTestId(pollOptionTestId(1)).check();
  await expect(page.getByTestId(POLL_CARD_TEST_IDS.send)).toBeVisible();
  await expect(filesTab(page)).toHaveCount(0);

  arrive(FILES_HERE);

  await expect(filesTab(page)).toBeVisible();
  await expect(card(page)).toBeVisible();
  await expect(page.getByTestId(pollOptionTestId(1))).toBeChecked();
});

test('a language change does not say an arrived file again', async ({ mount, page }) => {
  const { arrive } = await follow(page, mount, { files: [WORKSHEET] });
  await expect(filesTab(page)).toBeVisible();
  arrive(FILES_HERE);
  const said = page.getByRole('status').filter({ hasText: BUDGET.name });
  await expect(said).toHaveText(`New file: ${BUDGET.name}`);

  await page.getByTestId(GUEST_TEST_IDS.languageChip).click();
  await page.locator('[data-language="de"]').click();

  await expect(filesTab(page)).toContainText(createI18n('de').t('Files'));
  await expect(said).toHaveText(`New file: ${BUDGET.name}`);
  await expect(
    page
      .getByRole('status')
      .filter({ hasText: createI18n('de').t('New file: {name}', { name: BUDGET.name }) }),
  ).toHaveCount(0);
});

for (const [change, before, after] of [
  ['arriving', [BUDGET], FILES_HERE],
  ['leaving', FILES_HERE, [BUDGET]],
] as const) {
  test(`a half-typed question survives a file ${change}`, async ({ mount, page }) => {
    await stubQuestionsApi(page, { view: VIEW });
    const { arrive } = await follow(page, mount, { room: qaRoom('open'), files: [...before] });
    await questionsTab(page).click();
    await page.getByTestId(QA_LIST_TEST_IDS.askBar).click();
    const text = page.getByTestId(QA_ASK_SHEET_TEST_IDS.text);
    await text.fill('Will the slides be');

    arrive([...after]);

    await expect(card(page)).toHaveCount(after.length > 1 ? 1 : 0);
    await expect(text).toHaveValue('Will the slides be');
    await expect(text).toBeFocused();
  });
}

test('an unsent poll pick survives a file leaving', async ({ mount, page }) => {
  const activity = pollActivity('open', { max: 2 });
  const { arrive } = await follow(page, mount, { activity });
  await page.getByTestId(pollOptionTestId(1)).check();
  await expect(filesTab(page)).toBeVisible();

  arrive([]);

  await expect(filesTab(page)).toHaveCount(0);
  await expect(page.getByTestId(pollOptionTestId(1))).toBeChecked();
});

const manyFiles = (here: boolean): AudienceFile[] =>
  Array.from({ length: 20 }, (_, i) => ({ ...WORKSHEET, id: `df_${i}`, name: `${i}.pdf`, here }));

test.describe('phone in Spanish at 320 px and 200% text', () => {
  test.use({ locale: 'es-ES' });

  test('tabs on two rows leave the reactions in view, above them', async ({ mount, page }) => {
    await page.setViewportSize({ width: 320, height: 800 });
    await follow(page, mount, { room: qaRoom('open'), files: manyFiles(true) });
    // After follow, whose stub hub reloads the page.
    await page.addStyleTag({ content: 'html { font-size: 200% }' });
    await expect(filesTab(page)).toContainText(createI18n('es').t('Files'));
    const reactions = page.getByTestId(QA_REACTION_ROW_TEST_IDS.row);
    // The tabs really are on two rows, and the page is longer than the screen.
    expect((await filesTab(page).boundingBox())!.y).toBeGreaterThan(
      (await slideTab(page).boundingBox())!.y,
    );
    expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBeGreaterThan(800);

    await expect(bar(page)).toBeInViewport({ ratio: 1 });
    await expect(reactions).toBeInViewport({ ratio: 1 });
    await expect
      .poll(async () => {
        const row = (await reactions.boundingBox())!;
        return (await bar(page).boundingBox())!.y - (row.y + row.height);
      })
      .toBeGreaterThanOrEqual(0);
  });
});

for (const size of [PHONE, TWO_PANES]) {
  test(`the tabs stay on screen over 20 files, none for this slide, ${size.width}x${size.height}`, async ({
    mount,
    page,
  }) => {
    await page.setViewportSize(size);
    await follow(page, mount, { room: qaRoom('open'), files: manyFiles(false) });
    await filesTab(page).click();
    await expect(rows(page)).toHaveCount(20);
    await expect(card(page)).toHaveCount(0);

    await expect(bar(page)).toBeInViewport({ ratio: 1 });
    await rows(page).last().scrollIntoViewIfNeeded();
    await expect(rows(page).last().getByTestId(FILES.get)).toBeInViewport({ ratio: 1 });
    await expect(bar(page)).toBeInViewport({ ratio: 1 });
  });
}

test('in two panes a file for the slide does not push the tabs down', async ({ mount, page }) => {
  await page.setViewportSize(TWO_PANES);
  const { arrive } = await follow(page, mount, { room: qaRoom('open'), files: [] });
  await expect(bar(page)).toBeInViewport({ ratio: 1 });
  const before = await box(page, QA_TABS_TEST_IDS.bar);

  arrive(FILES_HERE);

  await expect(card(page)).toBeVisible();
  await expect(bar(page)).toBeInViewport({ ratio: 1 });
  expect((await box(page, QA_TABS_TEST_IDS.bar)).y).toBeLessThanOrEqual(before.y + 0.5);
  await card(page).getByTestId(FILES.get).scrollIntoViewIfNeeded();
  await expect(card(page).getByTestId(FILES.get)).toBeInViewport({ ratio: 1 });
});

test('in two panes the slide and its card stay on the left and the files open on the right', async ({
  mount,
  page,
}) => {
  await page.setViewportSize(TWO_PANES);
  await follow(page, mount, { room: qaRoom('open') });
  await filesTab(page).click();

  await expect(page.getByTestId(GUEST_TEST_IDS.slide)).toBeVisible();
  await expect(card(page)).toBeVisible();
  const pane = await box(page, GUEST_TEST_IDS.paneRight);
  for (const id of [FILES.panel, QA_TABS_TEST_IDS.bar])
    expect((await box(page, id)).x, id).toBeGreaterThanOrEqual(pane.x - 0.5);
  const left = await box(page, FILES.card);
  expect(left.x + left.width).toBeLessThanOrEqual(pane.x + 0.5);
});

test('held sideways, the bar, Files and the card are hidden and the slide shows', async ({
  mount,
  page,
}) => {
  await follow(page, mount);
  await filesTab(page).click();
  await expect(panel(page)).toBeVisible();

  await page.setViewportSize(SIDEWAYS);

  await expect(page.getByTestId(GUEST_TEST_IDS.slide)).toBeVisible();
  // Each is there and not shown.
  for (const hidden of [bar(page), panel(page), card(page)]) {
    await expect(hidden).toHaveCount(1);
    await expect(hidden).toBeHidden();
  }
});

for (const layout of ['one', 'two'] as const) {
  test(`20 files with 120-character names: every one is reached and nothing goes sideways, ${layout} pane`, async ({
    mount,
    page,
  }) => {
    await page.setViewportSize(layout === 'two' ? TWO_PANES : { width: 320, height: 640 });
    await page.addInitScript(([key, value]) => localStorage.setItem(key, value), [
      GUEST_LAYOUT_KEY,
      layout,
    ] as const);
    const many = Array.from({ length: 20 }, (_, i) => ({
      ...WORKSHEET,
      id: `df_${i}`,
      name: `${'a'.repeat(114)}${String(i).padStart(2, '0')}.pdf`,
    }));
    await follow(page, mount, { files: many });
    await expect(card(page).getByTestId(FILES.row)).toHaveCount(20);

    // The last file of the card, then the last of the tab.
    await card(page).getByTestId(FILES.get).last().scrollIntoViewIfNeeded();
    await expect(card(page).getByTestId(FILES.get).last()).toBeInViewport({ ratio: 1 });
    await filesTab(page).click();
    await expect(rows(page)).toHaveCount(20);
    await rows(page).last().scrollIntoViewIfNeeded();
    await expect(rows(page).last().getByTestId(FILES.get)).toBeInViewport({ ratio: 1 });
    await expectEveryControlFits(page);
    await slideTab(page).click();
    await expect(slideTab(page)).toHaveAttribute('aria-selected', 'true');
  });
}

// No tab or Get is narrower than its words, and nothing goes past the side of the screen.
const cut = (page: Page) =>
  page.evaluate(() => [
    ...Array.from(document.querySelectorAll<HTMLElement>('[role="tab"], [role="tabpanel"] a'))
      .filter((el) => el.clientWidth > 0)
      .filter((el) => {
        const { left, right } = el.getBoundingClientRect();
        return el.scrollWidth > el.clientWidth + 1 || left < 0 || right > window.innerWidth;
      })
      .map((el) => el.textContent),
    ...(document.documentElement.scrollWidth > window.innerWidth ? ['the page'] : []),
  ]);

test('three tabs in German at 320 px and 200% text: no cut words', async ({ mount, page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await stubQuestionsApi(page, { view: VIEW });
  await mount(guest(), { hooksConfig: { lang: 'de' } });
  // The tabs' own text is sized in px, so it is doubled by hand along with the rem sizes.
  await page.addStyleTag({
    content: 'html { font-size: 200% } [role="tab"] { font-size: 26px !important }',
  });
  const t = createI18n('de').t;

  await expect(bar(page).getByRole('tab')).toHaveText([
    t('Slide'),
    `${t('Questions')}3`,
    `${t('Files')}2`,
  ]);
  expect(await cut(page)).toEqual([]);
  await filesTab(page).click();
  await expect(rows(page)).toHaveCount(2);
  expect(await cut(page)).toEqual([]);
});

// The guest page in two panes with files on the state, over what there is to answer. With `files` empty the hub hands
// them out later, through `arrive`.
async function twoPanesOver(
  page: Page,
  mount: Mount,
  what:
    | 'a points question'
    | 'a 2x2 grid'
    | 'an open question'
    | 'a word cloud'
    | 'the slide’s countdown',
  size: { width: number; height: number },
  files: AudienceFile[] = FILES_HERE,
) {
  await page.setViewportSize(size);
  // Upright, two panes are a pick on a touch screen.
  if (size.width < size.height)
    await page.addInitScript(([key, value]) => localStorage.setItem(key, value), [
      GUEST_LAYOUT_KEY,
      'two',
    ] as const);
  const view = guestView('live');
  const activity =
    what === 'a points question'
      ? questionActivity('points')
      : what === 'a 2x2 grid'
        ? questionActivity('grid')
        : null;
  const open = what === 'an open question' || what === 'a word cloud';
  const question = 'One word for today?';
  const current = open
    ? {
        ...view.state.current!,
        layout: what === 'a word cloud' ? ('word-cloud' as const) : ('open-text' as const),
        slots: { question },
      }
    : activity
      ? {
          ...view.state.current!,
          layout: 'poll' as const,
          slots: { question: activity.question, options: activity.options },
        }
      : view.state.current;
  const countdown = what === 'the slide’s countdown' ? guestRunningWith(600_000) : undefined;
  const state: AudienceState = {
    ...view.state,
    current,
    room: qaRoom('open'),
    activity,
    countdown,
    files: files.length ? files : undefined,
  };
  const hub = await stubDeckHub(page, { audience: { state } });
  await stubApi(page, { '/api/join/482913': { json: { ...view, state } } });
  if (activity)
    await stubPollApi(page, {
      view: { activity, mine: null, tally: null, joinedLate: false },
      hub,
    });
  if (open) {
    const round = {
      phase: 'open' as const,
      round: 'round_1',
      number: 1,
      revision: 1,
      revealed: false,
      guests: 0,
      question,
    };
    await stubOpenResponses(page, {
      slide: current!.index,
      view:
        what === 'a word cloud'
          ? { ...round, kind: 'word-cloud', mineWords: [] }
          : { ...round, kind: 'open-text', mineText: '' },
    });
  }
  await mount(<AppRoutes />, { hooksConfig: { route: '/j/482913' } });
  const answer = activity
    ? page.getByTestId(GUEST_TEST_IDS.activity)
    : open
      ? page.getByTestId(what === 'a word cloud' ? OPEN.wordCard : OPEN.answerCard)
      : page.getByTestId(COUNTDOWN.card);
  await expect(answer).toBeVisible({ timeout: 15_000 });
  await expect.poll(() => hub.audienceJoins.length, { timeout: 15_000 }).toBeGreaterThan(0);
  const arrive = (next: AudienceFile[]) =>
    hub.pushAudienceEvent({ ...state, seq: state.seq + 1, files: next });
  return { answer, activity, open, countdown, arrive };
}

// In two panes side by side the guest's answer comes first: over something to answer, or the slide's own countdown, the
// page grows for the file card and nothing is cut off inside the activity area. A question's card scrolls in its own
// box, as it does without a file.
const ANSWERS = ['a points question', 'a 2x2 grid', 'an open question', 'a word cloud'] as const;
for (const size of [TWO_PANES, { width: 1020, height: 770 }, { width: 770, height: 1020 }]) {
  test.describe(`two panes with a file here, ${size.width}x${size.height}`, () => {
    test.use({ hasTouch: size.width < size.height });

    for (const what of [...ANSWERS, 'the slide’s countdown'] as const) {
      test(`${what} is reached whole`, async ({ mount, page }) => {
        const { answer, activity, open, countdown } = await twoPanesOver(page, mount, what, size);
        await expect(card(page)).toBeVisible();
        await expect(page.getByTestId(GUEST_TEST_IDS.paneRight)).toHaveCount(1);
        const heading = activity
          ? page.getByTestId(CARD.question)
          : open
            ? page.getByTestId(OPEN.question)
            : page.getByTestId(COUNTDOWN.label);
        const first = countdown
          ? page.getByTestId(COUNTDOWN.time)
          : answer.locator('button, input, textarea, [role="slider"]').first();
        if (activity) await expect(heading).toBeVisible();
        else if (open) await expect(page.getByTestId(OPEN.input).first()).toBeEnabled();

        // Nothing is cut off: the area doesn't scroll and nothing spills out of it.
        const area = card(page).locator('..');
        await expect
          .poll(() => area.evaluate((el) => el.scrollHeight - el.clientHeight))
          .toBeLessThanOrEqual(0);
        // A question's card may scroll; nothing else in it may, and nothing at all may hide what doesn't fit.
        expect(
          await answer.evaluate(
            (el, mayScroll) =>
              [el, ...el.querySelectorAll('*')]
                .filter((each) => each.tagName !== 'TEXTAREA' && each.clientHeight > 1)
                .filter((each) => {
                  const overflow = getComputedStyle(each).overflowY;
                  return mayScroll
                    ? overflow === 'hidden' || overflow === 'clip'
                    : overflow !== 'visible';
                })
                .filter((each) => each.scrollHeight > each.clientHeight + 1)
                .map((each) => `${each.tagName} ${each.scrollHeight}/${each.clientHeight}`),
            !!activity,
          ),
        ).toEqual([]);
        // Both are in view before anything is scrolled.
        for (const part of [heading, first]) await expect(part).toBeInViewport({ ratio: 1 });
        // And everything else in the card can be brought into view.
        const parts = answer.locator('h2, p, button, input, textarea, [role="slider"]');
        let reached = 0;
        for (const part of await parts.all()) {
          const shown = await part.evaluate((el) => el.clientHeight > 1 || el.tagName === 'SPAN');
          if (!shown || !(await part.isVisible())) continue;
          await part.evaluate((el) => el.scrollIntoView({ block: 'nearest' }));
          // Not 1: a scroll stops on a whole pixel.
          await expect(part).toBeInViewport({ ratio: 0.95 });
          reached += 1;
        }
        expect(reached).toBeGreaterThan(0);
      });
    }

    if (size.width !== TWO_PANES.width) {
      test('the tabs are on the screen under a points question', async ({ mount, page }) => {
        await twoPanesOver(page, mount, 'a points question', size, [WORKSHEET]);
        await expect(card(page)).toBeVisible();
        await expect(page.getByTestId(CARD.question)).toBeVisible();

        await expect(bar(page)).toBeInViewport({ ratio: 1 });
      });
    }
  });
}

test('in two panes a focused control of the grid stays in view when a file comes', async ({
  mount,
  page,
}) => {
  await page.setViewportSize(TWO_PANES);
  const { answer, arrive } = await twoPanesOver(page, mount, 'a 2x2 grid', TWO_PANES, []);
  // The first of the pad's two sliders, part-way down the card.
  const control = answer.locator('input[type="range"]').first();
  await control.focus();
  await expect(control).toBeInViewport({ ratio: 0.95 });
  await expect(card(page)).toHaveCount(0);

  arrive([WORKSHEET]);

  await expect(card(page)).toBeVisible();
  await expect(control).toBeFocused();
  await expect(control).toBeInViewport({ ratio: 0.95 });
});

// In one pane the reactions and tabs are pinned over the slide's files. With the Tab key, from the last file's Get, each
// field of the card and its Send is whole on the screen with nothing over it.
const THREE_HERE = [WORKSHEET, { ...WORKSHEET, id: 'df_2' }, { ...WORKSHEET, id: 'df_3' }];
for (const what of ['an open question', 'a word cloud'] as const) {
  for (const [size, shortened] of [
    [{ width: 320, height: 568 }, null],
    [PHONE, null],
    [{ width: 390, height: 844 }, 508],
  ] as const) {
    for (const files of [[WORKSHEET], THREE_HERE]) {
      test(`${what}: the focused field and Send are never under the foot, ${size.width}x${shortened ?? size.height}, ${files.length} files`, async ({
        mount,
        page,
      }) => {
        await page.setViewportSize(size);
        const { answer } = await twoPanesOver(page, mount, what, size, files);
        const fields = answer.getByTestId(OPEN.input);
        await expect(fields.first()).toBeEnabled();
        // Send is a tab stop only with something typed.
        await fields.first().fill('Curious');
        // The keyboard takes its room from the page.
        if (shortened) await page.setViewportSize({ width: size.width, height: shortened });
        const gets = card(page).getByTestId(FILES.get);
        await expect(gets).toHaveCount(files.length);
        // The foot's height has reached the card: Tab is not pressed before the page has measured it.
        await expect
          .poll(async () => {
            const margin = await gets
              .first()
              .evaluate((el) => parseFloat(getComputedStyle(el).scrollMarginBottom));
            const row = (await page.getByTestId(QA_REACTION_ROW_TEST_IDS.row).boundingBox())!;
            return margin - row.height - (await bar(page).boundingBox())!.height;
          })
          .toBeGreaterThanOrEqual(0);
        await gets.last().focus();

        const stops = [...(await fields.all()), answer.getByTestId(OPEN.submit)];
        for (const stop of stops) {
          await page.keyboard.press('Tab');
          await expect(stop).toBeFocused();
          expect(
            await stop.evaluate((el) => {
              const { x, top, bottom, width } = el.getBoundingClientRect();
              return [top + 2, (top + bottom) / 2, bottom - 2].filter(
                (y) => !el.contains(document.elementFromPoint(x + width / 2, y)),
              ).length;
            }),
            await stop.evaluate((el) => {
              const { top, bottom } = el.getBoundingClientRect();
              return `${el.tagName} at ${top}-${bottom} of ${innerHeight}`;
            }),
          ).toBe(0);
        }
      });
    }
  }
}

test('two panes with a file here and nothing to answer: the tabs stay and the area scrolls', async ({
  mount,
  page,
}) => {
  await page.setViewportSize(TWO_PANES);
  await follow(page, mount, { room: qaRoom('open') });
  await expect(card(page)).toBeVisible();
  await expect(bar(page)).toBeInViewport({ ratio: 1 });
  await expect(card(page).locator('..')).toHaveCSS('overflow-y', 'auto');
});

// Tab through the page until every Get has had the focus: each is whole on the screen, with nothing over it.
async function expectEveryGetUncovered(page: Page, count: number) {
  const seen = new Set<string>();
  const covered: string[] = [];
  for (let press = 0; press < count * 2 + 20 && seen.size < count; press += 1) {
    await page.keyboard.press('Tab');
    const at = await page.evaluate((get) => {
      const el = document.activeElement as HTMLElement;
      if (el.dataset.testid !== get) return null;
      const { x, top, bottom, width } = el.getBoundingClientRect();
      const under = [top + 2, (top + bottom) / 2, bottom - 2].filter(
        (y) => !el.contains(document.elementFromPoint(x + width / 2, y)),
      );
      return { name: el.getAttribute('aria-label')!, top, bottom, under: under.length };
    }, FILES.get);
    if (at === null) continue;
    seen.add(at.name);
    if (at.under > 0) covered.push(`${at.name} at ${at.top}-${at.bottom}`);
  }
  expect(seen.size).toBe(count);
  expect(covered).toEqual([]);
}

for (const [size, text] of [
  [{ width: 390, height: 844 }, '100%'],
  [{ width: 320, height: 568 }, '200%'],
] as const) {
  for (const where of ['the Files tab', 'the card'] as const) {
    test(`a focused Get is never under the foot: ${where}, ${size.width}px, ${text} text`, async ({
      mount,
      page,
    }) => {
      await page.setViewportSize(size);
      await follow(page, mount, {
        room: qaRoom('open'),
        files: manyFiles(where === 'the card'),
      });
      await expect(filesTab(page)).toBeVisible();
      // After follow, whose stub hub reloads the page.
      await page.addStyleTag({ content: `html { font-size: ${text} }` });
      if (where === 'the Files tab') {
        await filesTab(page).click();
        await expect(rows(page)).toHaveCount(20);
      } else await expect(card(page).getByTestId(FILES.row)).toHaveCount(20);

      // The foot's new height has reached the Gets: Tab is not pressed before the page has measured it.
      const get = (where === 'the card' ? card(page) : panel(page)).getByTestId(FILES.get).first();
      await expect
        .poll(async () => {
          const margin = await get.evaluate((el) =>
            parseFloat(getComputedStyle(el).scrollMarginBottom),
          );
          const reactions = page.getByTestId(QA_REACTION_ROW_TEST_IDS.row);
          const over = (await reactions.isVisible()) ? (await reactions.boundingBox())!.height : 0;
          return margin - over - (await bar(page).boundingBox())!.height;
        })
        .toBeGreaterThanOrEqual(0);

      await expectEveryGetUncovered(page, 20);
    });
  }
}

// The wheel sets its own height, and the smaller slide makes room for it under the file.
for (const size of [TWO_PANES, { width: 1020, height: 770 }]) {
  test(`two panes with a file here over the wheel: the tabs stay and the wheel is whole, ${size.width}x${size.height}`, async ({
    mount,
    page,
  }) => {
    await page.setViewportSize(size);
    const view = guestView('live');
    const current = {
      ...view.state.current!,
      layout: 'wheel' as const,
      slots: {
        headline: 'Who presents next?',
        entries: ['Sam Rivera', 'Alex Chen', 'Mira Okafor'],
      },
    };
    const state: AudienceState = {
      ...view.state,
      current,
      room: qaRoom('open'),
      wheel: readyWheel(),
      files: FILES_HERE,
    };
    const hub = await stubDeckHub(page, { audience: { state } });
    await stubApi(page, { '/api/join/482913': { json: { ...view, state } } });
    await mount(<AppRoutes />, { hooksConfig: { route: '/j/482913' } });
    await expect(card(page)).toBeVisible({ timeout: 15_000 });
    await expect.poll(() => hub.audienceJoins.length).toBeGreaterThan(0);
    const wheel = page.getByTestId(WHEEL.card);

    await expect(wheel).toBeInViewport({ ratio: 1 });
    await expect(bar(page)).toBeInViewport({ ratio: 1 });
    const area = card(page).locator('..');
    expect(await area.evaluate((el) => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(0);
  });
}
