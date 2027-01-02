import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { createI18n } from '@slideworks/core/i18n/i18n';
import { AppRoutes } from '../../AppRoutes';
import type { AudienceFile, AudienceState } from '../../guest/audienceEvents';
import { expectEveryControlFits } from '../../guest/i18nFit';
import { GUEST_LAYOUT_KEY } from '../../guest/layout/guestLayout';
import { GUEST_TEST_IDS } from '../../guest/testIds';
import type { AudienceStatus } from '../../guest/useAudience';
import { POLL_CARD_TEST_IDS, pollOptionTestId } from '../../polls/testIds';
import type { PollActivity } from '../../polls/types';
import { GuestQa } from '../../qa/guest/GuestQa';
import { QA_REACTION_ROW_TEST_IDS, QA_TABS_TEST_IDS } from '../../qa/testIds';
import type { QaRoom } from '../../qa/types';
import { AskSheetProbe } from '../../test-support/AskSheetProbe';
import { audienceState, guestView } from '../../test-support/fixtures/guestStates';
import { guestPoll, pollActivity } from '../../test-support/fixtures/pollStates';
import { guestQuestions, qaRoom } from '../../test-support/fixtures/qaStates';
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
