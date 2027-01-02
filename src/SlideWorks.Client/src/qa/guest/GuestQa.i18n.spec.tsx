import type { ReactElement } from 'react';
import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import {
  createI18n,
  languageName,
  relativeMinutes,
  uiLanguageOf,
} from '@slideworks/core/i18n/i18n';
import { expectNoCrampedBoxes, expectNoTemplateWords } from '../../guest/i18nFitBoxes';
import { AppLanguageProvider } from '../../i18n/AppLanguage';
import { AppLanguageProbe } from '../../test-support/AppLanguageProbe';
import { AskSheetProbe } from '../../test-support/AskSheetProbe';
import { AudienceHarness } from '../../test-support/AudienceHarness';
import { audienceState, guestView } from '../../test-support/fixtures/guestStates';
import { pollActivity } from '../../test-support/fixtures/pollStates';
import {
  guestQuestion,
  guestQuestionExample,
  guestQuestions,
  qaRoom,
} from '../../test-support/fixtures/qaStates';
import { stubDeckHub } from '../../test-support/stubDeckHub';
import { stubQuestionsApi } from '../../test-support/stubQuestionsApi';
import {
  QA_ASK_SHEET_TEST_IDS as SHEET,
  QA_LIST_TEST_IDS as LIST,
  QA_POLL_OPENED_TEST_IDS as POLL_OPENED,
  QA_REACTION_ROW_TEST_IDS as REACTIONS,
  QA_TABS_TEST_IDS as TABS,
  questionNotTranslatedTestId,
  questionOriginalTestId,
  questionRowTestId,
  questionSentAsTestId,
  questionShowOriginalTestId,
  questionTextTestId,
  questionTranslatedTestId,
  questionTranslatingTestId,
  questionWithdrawTestId,
} from '../testIds';
import type { GuestQuestion } from '../types';
import { AskBar } from './AskBar';
import { AskSheet } from './AskSheet';
import { AskSheetFixture, type AskSheetFixtureProps } from './AskSheetFixture';
import { GuestQa } from './GuestQa';
import { GuestTabs } from './GuestTabs';
import { PhoneReactionsFixture } from './PhoneReactionsFixture';
import { QuestionList } from './QuestionList';
import { QuestionsFixture, type QuestionsFixtureProps } from './QuestionsFixture';
import { QuestionsLive } from './QuestionsLive';
import { ReactionRow } from './ReactionRow';

// The guest's Questions tab read in English, German, Thai and Japanese (D15): every state of the list, the ask sheet, the
// tabs and the reaction row on a 360 px phone, with nothing clipped and no ICU template left in the words.
test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
});

const LANGS = ['en', 'de', 'th', 'ja'] as const;
type Lang = (typeof LANGS)[number];
const NAME: Record<Lang, string> = { en: 'English', de: 'German', th: 'Thai', ja: 'Japanese' };

// The words the app shows in a language, from the catalogue itself.
const wordsOf = (lang: string) => createI18n(uiLanguageOf(lang)).t;

const VIEW = guestQuestions('view');
const OPEN_POLL = pollActivity('open');
const own = guestQuestionExample('ownSentAs');
const ownFailed = guestQuestionExample('ownSentAsFailed');
const translated = guestQuestionExample('translated');
const failed = guestQuestionExample('failed');
const pending = guestQuestionExample('pending');
const PRESENTER = 'Sam Rivera';

const PHONE = { width: 360, padding: 16, background: 'var(--sw-night)' } as const;

type ListProps = Omit<QuestionsFixtureProps, 'children'>;

// The list and the Ask bar as GuestTabs lays them out in the Questions panel.
const list = (props: ListProps = {}) => (
  <QuestionsFixture room={VIEW.room} questions={VIEW.questions} mine={VIEW.mine} {...props}>
    <AskSheetFixture>
      <div style={{ ...PHONE, height: 700, display: 'flex', flexDirection: 'column', gap: 12 }}>
        <QuestionList presenter={PRESENTER} />
        <AskBar />
      </div>
    </AskSheetFixture>
  </QuestionsFixture>
);

// The ask sheet over its two fixture providers, as AskSheet.spec lays it out.
function sheet(
  props: ListProps & Omit<AskSheetFixtureProps, 'children'> = {},
  { sheetOpen = true }: { sheetOpen?: boolean } = {},
) {
  const { pollJustOpened, ...questions } = props;
  return (
    <QuestionsFixture {...questions}>
      <AskSheetFixture open={sheetOpen} pollJustOpened={pollJustOpened}>
        <div style={{ ...PHONE, height: 700, display: 'flex', flexDirection: 'column' }}>
          <div style={{ flex: 1 }} />
          <AskBar />
          <AskSheet presenter={PRESENTER} />
        </div>
      </AskSheetFixture>
    </QuestionsFixture>
  );
}

// The questions of the row-state screenshots, each with its own number.
const rowsOf = (...rows: GuestQuestion[]) =>
  rows.map((row, index) => ({ ...row, number: 20 + index }));

// A whole Questions tab (the real GuestTabs) with a question in every row state, for the fit and template checks.
function fullTabs({
  tab = 'questions',
  cooling = false,
}: { tab?: 'slide' | 'questions'; cooling?: boolean } = {}) {
  const questions = [
    ...VIEW.questions,
    ...rowsOf(
      { ...own, state: 'waiting' },
      { ...ownFailed, state: 'waiting' },
      { ...own, sentAs: { text: null, language: 'en', state: 'pending' as const } },
      translated,
      failed,
      pending,
    ),
  ];
  return (
    <QuestionsFixture room={VIEW.room} questions={questions} mine={VIEW.mine}>
      <PhoneReactionsFixture cooling={cooling} error={cooling ? 'too_many_reactions' : null}>
        <div style={{ ...PHONE, height: 740, display: 'flex', flexDirection: 'column', gap: 12 }}>
          <GuestTabs
            tab={tab}
            onTab={() => {}}
            activity={OPEN_POLL}
            room={VIEW.room}
            code="482913"
            files={[]}
            presenter={PRESENTER}
          >
            <div data-testid="slide-content" style={{ aspectRatio: '16 / 9' }} />
          </GuestTabs>
        </div>
      </PhoneReactionsFixture>
    </QuestionsFixture>
  );
}

for (const lang of LANGS) {
  const Name = NAME[lang];
  const config = { hooksConfig: { lang } };
  const words = wordsOf(lang);

  // Every screen state of the guest's Questions tab, one after the other in one mount: the tabs and list, the reaction row
  // (Slide tab) with and without its cooling note, the open ask sheet with a name and text, and the poll-opened banner.
  const walkStates = async (
    mount: (node: ReactElement) => Promise<{ update(node: ReactElement): Promise<void> }>,
    page: Page,
    check: () => Promise<void>,
  ) => {
    const inLang = (node: ReactElement) => (
      <AppLanguageProvider segment={lang}>{node}</AppLanguageProvider>
    );
    const component = await mount(inLang(fullTabs()));
    await expect(page.getByTestId(TABS.questionsPanel)).toBeVisible();
    await check();

    await component.update(inLang(fullTabs({ tab: 'slide' })));
    await expect(page.getByTestId(REACTIONS.row)).toBeVisible();
    await check();
    await component.update(inLang(fullTabs({ tab: 'slide', cooling: true })));
    await expect(page.getByTestId(REACTIONS.row)).toBeVisible();
    await check();

    await component.update(inLang(fullTabs()));
    await page.getByTestId(LIST.ask).click();
    await expect(page.getByTestId(SHEET.title)).toBeVisible();
    await page.getByTestId(SHEET.nameSwitch).click();
    await page.getByTestId(SHEET.name).fill('Noor');
    await page.getByTestId(SHEET.text).fill('ใช้ API ของ Slack ได้ไหม?');
    await check();

    await component.update(inLang(sheet({ pollJustOpened: true })));
    await expect(page.getByTestId(POLL_OPENED.banner)).toBeVisible();
    await expect(page.getByTestId(POLL_OPENED.goToPoll)).toBeVisible();
    await check();
  };

  test(`GuestQa_WhenReadIn${Name}_ShouldFitEveryTabTagAndButton`, async ({ mount, page }) => {
    await stubQuestionsApi(page, { view: VIEW });
    await walkStates(mount, page, () => expectNoCrampedBoxes(page));
  });

  test(`GuestQa_WhenReadIn${Name}_ShouldShowNoTemplateText`, async ({ mount, page }) => {
    await stubQuestionsApi(page, { view: VIEW });
    await walkStates(mount, page, () => expectNoTemplateWords(page));
  });

  test(`QuestionRow_WhenEachTranslationStateReadIn${Name}_ShouldShowTheLabelsOfThatLanguage`, async ({
    mount,
    page,
  }) => {
    const ui = uiLanguageOf(lang);
    await mount(list({ questions: rowsOf(translated, failed, pending) }), config);
    await expect(page.getByTestId(questionTranslatedTestId(20))).toHaveText(words('Translated'));
    const toggle = page.getByTestId(questionShowOriginalTestId(20));
    await expect(toggle).toHaveText(words('Show original'));
    await toggle.click();
    await expect(toggle).toHaveText(words('Hide original'));
    await expect(page.getByTestId(questionOriginalTestId(20))).toContainText(
      words('Original · {language}', {
        language: languageName(translated.original?.language ?? 'en', ui),
      }),
    );
    await expect(page.getByTestId(questionNotTranslatedTestId(21))).toHaveText(
      words('Not translated'),
    );
    await expect(page.getByTestId(questionTranslatingTestId(22))).toHaveText(words('Translating…'));
    await expect(page.getByTestId(`qa-question-meta-20`)).toContainText(
      relativeMinutes(translated.ageMinutes, ui),
    );
  });

  test(`QuestionRow_WhenOwnQuestionInEachSentAsStateReadIn${Name}_ShouldShowTheLabelsOfThatLanguage`, async ({
    mount,
    page,
  }) => {
    const waiting = { sentAs: { text: null, language: 'en', state: 'pending' as const } };
    await mount(
      list({
        questions: rowsOf(own, ownFailed, { ...own, ...waiting }),
      }),
      config,
    );
    const done = page.getByTestId(questionSentAsTestId(20));
    await expect(done).toContainText(words('Sent to {presenter} as', { presenter: PRESENTER }));
    await expect(done).toContainText(words('Reads wrong?'));
    await expect(page.getByTestId(questionWithdrawTestId(20))).toHaveText(words('Withdraw'));
    await expect(page.getByTestId(questionWithdrawTestId(20))).toHaveAccessibleName(
      words('Withdraw your question: {question}', { question: own.text }),
    );
    const bad = page.getByTestId(questionSentAsTestId(21));
    await expect(bad).toContainText(words('Not translated'));
    await expect(bad).toContainText(
      words('{presenter} sees it as you wrote it.', { presenter: PRESENTER }),
    );
    await expect(page.getByTestId(questionSentAsTestId(22))).toHaveText(
      words('Translating for {presenter}…', { presenter: PRESENTER }),
    );
  });

  test(`GuestQa_WhenAskSheetReadIn${Name}_ShouldWordTheSheetInThatLanguage`, async ({
    mount,
    page,
  }) => {
    await mount(sheet(), config);
    await expect(page.getByTestId(SHEET.title)).toHaveText(words('Ask a question'));
    await expect(page.getByTestId(SHEET.text)).toHaveAttribute(
      'placeholder',
      words('What would you like {presenter} to answer?', { presenter: PRESENTER }),
    );
    await expect(page.getByTestId(SHEET.send)).toHaveText(words('Send anonymously'));
    await expect(page.getByTestId(SHEET.languageNote)).toContainText(
      languageName(guestQuestions().speakerLanguage, uiLanguageOf(lang)),
    );
  });

  // The screenshots.
  const shot = (
    state: string,
    file: string,
    body: (page: Page) => Promise<void>,
    node: ReactElement,
  ) =>
    test(`screenshot: GuestQa_When${state}In${lang}_ShouldMatchScreenshot`, async ({
      mount,
      page,
    }) => {
      await stubQuestionsApi(page, { view: VIEW });
      await mount(node, config);
      await body(page);
      await expect(page).toHaveScreenshot(`guest-qa-${file}-${lang}.png`);
    });
  const none = async (page: Page) => {
    await expect(page.locator('body')).toBeVisible();
  };

  shot('Tabs', 'tabs', none, fullTabs());
  shot('ListTop', 'list-top', none, list());
  shot('ListNew', 'list-new', none, list({ sort: 'new' }));
  shot(
    'OwnQuestionStates',
    'own',
    none,
    list({
      questions: rowsOf(own, ownFailed, {
        ...own,
        sentAs: { text: null, language: 'en', state: 'pending' as const },
      }),
    }),
  );
  shot(
    'OthersStates',
    'others',
    async (page) => {
      await page.getByTestId(questionShowOriginalTestId(20)).click();
    },
    list({ questions: rowsOf(translated, failed, pending) }),
  );
  shot('Empty', 'empty', none, list({ questions: [] }));
  shot('Closed', 'closed', none, list({ room: qaRoom('closed') }));
  shot('OffHere', 'off-here', none, list({ room: qaRoom('offHere') }));
  shot(
    'LoadFailed',
    'load-failed',
    none,
    list({ state: 'failed', error: 'no_session', errorFrom: 'read', questions: [] }),
  );
  shot(
    'WithdrawRefusedNoQuestion',
    'withdraw-no-question',
    none,
    list({ error: 'no_question', errorFrom: 'withdraw', questions: rowsOf(own) }),
  );
  shot(
    'WithdrawRefusedAnswered',
    'withdraw-answered',
    none,
    list({ error: 'answered', errorFrom: 'withdraw', questions: rowsOf(own) }),
  );
  shot(
    'WithdrawRefusedOnScreen',
    'withdraw-on-screen',
    none,
    list({ error: 'on_screen', errorFrom: 'withdraw', questions: rowsOf(own) }),
  );
  shot('AskSheet', 'sheet', none, sheet());
  shot(
    'AskSheetNamed',
    'sheet-named',
    async (page) => {
      await page.getByTestId(SHEET.nameSwitch).click();
      await page.getByTestId(SHEET.name).fill('Noor');
      await page.getByTestId(SHEET.text).fill('ใช้ API ของ Slack ได้ไหม?');
    },
    sheet(),
  );
  shot(
    'AskSheetLimited',
    'sheet-limited',
    none,
    sheet({ asking: 'limited', retryIn: 42, error: 'too_many_questions' }),
  );
  shot('AskSheetQueued', 'sheet-queued', none, sheet({ asking: 'queued' }));
  shot('AskSheetPollOpened', 'sheet-poll', none, sheet({ pollJustOpened: true }));
  shot(
    'AskSheetAnonymousWithText',
    'sheet-anonymous-text',
    async (page) => {
      await page.getByTestId(SHEET.text).fill('ใช้ API ของ Slack ได้ไหม?');
    },
    sheet(),
  );
  shot('AskSheetSameLanguage', 'sheet-same', none, sheet({ speakerLanguage: lang }));
  // The reader line for a speaker who reads another language than the guest (German for English readers).
  shot(
    'AskSheetOtherLanguage',
    'sheet-other',
    none,
    sheet({ speakerLanguage: lang === 'en' ? 'de' : 'en' }),
  );
  shot(
    'ReactionRow',
    'reactions',
    none,
    <PhoneReactionsFixture>
      <div style={{ ...PHONE, padding: '48px 16px 12px' }}>
        <ReactionRow presenter={PRESENTER} />
      </div>
    </PhoneReactionsFixture>,
  );
  shot(
    'ReactionRowCooling',
    'reactions-cooling',
    none,
    <PhoneReactionsFixture cooling error="too_many_reactions">
      <div style={{ ...PHONE, padding: '48px 16px 12px' }}>
        <ReactionRow presenter={PRESENTER} />
      </div>
    </PhoneReactionsFixture>,
  );
}

const SAME_SAMPLE = [translated, failed, pending].map((q, index) => ({ ...q, number: 20 + index }));

test('GuestQa_WhenTwoGuestsReadDifferentLanguages_ShouldShowEachTheSameRowsInTheirOwnWords', async ({
  mount,
  page,
}) => {
  await mount(
    <div style={{ display: 'flex' }}>
      {(['de', 'ja'] as const).map((lang) => (
        <div key={lang} data-testid={`guest-${lang}`}>
          <AppLanguageProvider segment={lang}>
            {list({ questions: SAME_SAMPLE })}
          </AppLanguageProvider>
        </div>
      ))}
    </div>,
  );
  const de = wordsOf('de');
  const ja = wordsOf('ja');
  expect(de('Translated')).not.toBe(ja('Translated'));
  for (const [lang, t] of [
    ['de', de],
    ['ja', ja],
  ] as const) {
    const guest = page.getByTestId(`guest-${lang}`);
    await expect(guest.getByTestId(questionRowTestId(20))).toBeVisible();
    await expect(guest.getByTestId(questionRowTestId(21))).toBeVisible();
    await expect(guest.getByTestId(questionRowTestId(22))).toBeVisible();
    await expect(guest.getByTestId(questionTranslatedTestId(20))).toHaveText(t('Translated'));
    await expect(guest.getByTestId(questionNotTranslatedTestId(21))).toHaveText(
      t('Not translated'),
    );
    await expect(guest.getByTestId(questionTranslatingTestId(22))).toHaveText(t('Translating…'));
    await expect(guest.getByTestId(questionTextTestId(20))).toHaveText(translated.text);
  }
});

test('GuestQa_WhenLanguageSwitchedWhileTheAskSheetIsOpen_ShouldRewordTheSheetAndKeepTheTypedText', async ({
  mount,
  page,
}) => {
  const tree = (segment: string) => (
    <AppLanguageProvider segment={segment}>
      <AppLanguageProbe />
      {sheet()}
    </AppLanguageProvider>
  );
  const component = await mount(tree('en'));
  const typed = 'ใช้ API ของ Slack ได้ไหม?';
  await expect(page.getByTestId(SHEET.title)).toHaveText(wordsOf('en')('Ask a question'));
  await page.getByTestId(SHEET.text).fill(typed);

  for (const lang of ['de', 'th', 'ja'] as const) {
    await component.update(tree(lang));
    await expect(page.getByTestId('app-language')).toContainText(lang);
    await expect(page.getByTestId(SHEET.title)).toHaveText(wordsOf(lang)('Ask a question'));
    await expect(page.getByTestId(SHEET.send)).toHaveText(wordsOf(lang)('Send anonymously'));
    await expect(page.getByTestId(SHEET.text)).toHaveValue(typed);
    await expect(page.getByTestId(SHEET.sheet)).toBeVisible();
  }
});

test('GuestQa_WhenThaiSitsNextToLatinInTheAskSheet_ShouldNotClipOrOverflow', async ({
  mount,
  page,
}) => {
  await mount(sheet(), { hooksConfig: { lang: 'th' } });
  await page.getByTestId(SHEET.text).fill('ใช้ API ของ Slack ได้ไหม?');
  const fits = await page
    .getByTestId(SHEET.text)
    .evaluate((el) => el.scrollWidth <= el.clientWidth + 1);
  expect(fits).toBe(true);
  await expectNoCrampedBoxes(page);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    ),
  ).toBeLessThanOrEqual(0);
});

test('GuestQa_WhenAQuestionMixesThaiAndLatinReadInGerman_ShouldWrapInsideItsRow', async ({
  mount,
  page,
}) => {
  const mixed = guestQuestion(1, {
    text: 'ใช้ API ของ Slack ได้ไหม? ใช้ Webhook และ OAuth ร่วมกันได้หรือเปล่า',
  });
  await mount(list({ questions: [mixed] }), { hooksConfig: { lang: 'de' } });
  const row = page.getByTestId(questionRowTestId(1));
  await expect(row).toBeVisible();
  expect(await row.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  const text = page.getByTestId(questionTextTestId(1));
  await expect(text).toHaveText(mixed.text);
  expect(await text.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
});

test('screenshot: GuestQa_WhenThaiSitsNextToLatinInTh_ShouldMatchScreenshot', async ({
  mount,
  page,
}) => {
  const mixed = guestQuestion(1, {
    text: 'ใช้ API ของ Slack ได้ไหม? ใช้ Webhook และ OAuth ร่วมกันได้หรือเปล่า',
  });
  await mount(list({ questions: [mixed, ...rowsOf(own)] }), { hooksConfig: { lang: 'th' } });
  await expect(page).toHaveScreenshot('guest-qa-thai-latin-th.png');
});

// C8's exact words in English, typed out here on purpose.
const REFUSALS = [
  ['NoQuestion', 404, 'no_question', "This question isn't yours to withdraw, or it's gone."],
  ['Answered', 409, 'answered', 'Sam Rivera has already answered this question.'],
  [
    'OnScreen',
    409,
    'on_screen',
    "Sam Rivera is showing this question. You can withdraw it once it's off the screen.",
  ],
] as const;

for (const [Name, status, error, sentence] of REFUSALS) {
  test(`Withdraw_WhenRefusedAs${Name}_ShouldShowTheExactSentence`, async ({ mount, page }) => {
    const room = qaRoom('open');
    const live = guestView('live', { room });
    await stubDeckHub(page, { audience: { state: live.state } });
    const api = await stubQuestionsApi(page, { view: guestQuestions('ownSentAs', { room }) });
    api.queueWithdraw({ status, json: { error } });
    await mount(
      <AudienceHarness code="482913" view={live}>
        <QuestionsLive code="482913" language="en" room={room} status="live" showing={false}>
          <div style={PHONE}>
            <QuestionList presenter={PRESENTER} />
          </div>
        </QuestionsLive>
      </AudienceHarness>,
    );
    await page.getByTestId(questionWithdrawTestId(1)).click();
    await expect(page.getByTestId(LIST.error)).toHaveText(sentence);
    await expect(page.getByTestId(questionRowTestId(1))).toBeVisible();
  });
}

test('QuestionRow_WhenEachTranslationState_ShouldShowTheExactLabels', async ({ mount, page }) => {
  await mount(list({ questions: rowsOf(translated, failed, pending) }));
  await expect(page.getByTestId(questionTranslatedTestId(20))).toHaveText('Translated');
  const toggle = page.getByTestId(questionShowOriginalTestId(20));
  await expect(toggle).toHaveText('Show original');
  await toggle.click();
  await expect(toggle).toHaveText('Hide original');
  await expect(page.getByTestId(questionOriginalTestId(20))).toContainText('Original · English');
  await expect(page.getByTestId(questionNotTranslatedTestId(21))).toHaveText('Not translated');
  await expect(page.getByTestId(questionTranslatingTestId(22))).toHaveText('Translating…');
});

test('QuestionRow_WhenOwnQuestionInEachSentAsState_ShouldShowTheExactLabels', async ({
  mount,
  page,
}) => {
  const waiting = { ...own, sentAs: { text: null, language: 'en', state: 'pending' as const } };
  await mount(list({ questions: rowsOf(own, ownFailed, waiting) }));
  const done = page.getByTestId(questionSentAsTestId(20));
  await expect(done).toContainText('Sent to Sam Rivera as');
  await expect(done).toContainText('Reads wrong?');
  await expect(page.getByTestId(questionWithdrawTestId(20))).toHaveText('Withdraw');
  const bad = page.getByTestId(questionSentAsTestId(21));
  await expect(bad).toContainText('Not translated');
  await expect(bad).toContainText('Sam Rivera sees it as you wrote it.');
  await expect(page.getByTestId(questionSentAsTestId(22))).toHaveText(
    'Translating for Sam Rivera…',
  );
});

test('GuestTabs_WhenLanguageSwitchedAfterPollNote_ShouldRewordTheNote', async ({ mount, page }) => {
  await stubQuestionsApi(page, { view: VIEW });
  const tree = (segment: string, activity: typeof OPEN_POLL | null, seq: number) => (
    <AppLanguageProvider segment={segment}>
      <GuestQa
        code="482913"
        state={audienceState({ activity, room: qaRoom('open'), seq })}
        status="live"
        presenter={PRESENTER}
      >
        <AskSheetProbe />
      </GuestQa>
    </AppLanguageProvider>
  );
  const component = await mount(tree('en', null, 1));
  await page.getByTestId(TABS.questionsTab).click();
  await expect(page.getByTestId(TABS.questionsPanel)).toBeVisible();
  const status = page.getByRole('status').filter({ hasText: /./ });
  await component.update(tree('en', OPEN_POLL, 2));
  await expect(status).toHaveText(wordsOf('en')('A poll just opened. Showing the Slide tab.'));

  await component.update(tree('de', OPEN_POLL, 2));
  await expect(status).toHaveText(wordsOf('de')('A poll just opened. Showing the Slide tab.'));
  await component.update(tree('th', OPEN_POLL, 2));
  await expect(status).toHaveText(wordsOf('th')('A poll just opened. Showing the Slide tab.'));
});

test('GuestQa_WhenOnlyReactionsAreShown_ShouldNameEveryButtonInTheLanguage', async ({
  mount,
  page,
}) => {
  await mount(
    <PhoneReactionsFixture>
      <ReactionRow presenter={PRESENTER} />
    </PhoneReactionsFixture>,
    { hooksConfig: { lang: 'ja' } },
  );
  await expect(page.getByRole('group', { name: wordsOf('ja')('Reactions') })).toHaveAttribute(
    'data-testid',
    REACTIONS.row,
  );
});
