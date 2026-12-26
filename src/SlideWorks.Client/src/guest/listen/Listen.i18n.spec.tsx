import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { createI18n } from '@slideworks/core/i18n';
import { captionLine, captionsState } from '../../test-support/fixtures/captions';
import { guestView } from '../../test-support/fixtures/guestStates';
import { pollActivity } from '../../test-support/fixtures/pollStates';
import { sendListenView, setAppBridge } from '../../test-support/listen/appBridge';
import {
  GuestFollowingHarness,
  type GuestFollowingTestHandle,
} from '../../test-support/listen/GuestFollowingHarness';
import { GuestLanguageContext } from '../language/GuestLanguageContext';
import {
  LANGS,
  LANG_TITLE,
  expectEveryControlFits,
  expectNoTemplateText,
  type Lang,
} from '../i18nFit';
import { expectNoTemplateWords } from '../i18nFitBoxes';
import { GUEST_TEST_IDS } from '../testIds';
import { LISTEN_TEST_IDS as IDS } from './testIds';
import type { WebVoice } from './types';

const PORTRAIT = { width: 390, height: 844 };
const LANDSCAPE = { width: 844, height: 390 };

// The reader's language decides everything on the page: the voices the phone offers, and the caption lines (content in
// the reader's language, D9/D15). The speaker talks another language, so Listen is offered (en readers hear German).
const VOICES: Record<Lang, WebVoice[]> = {
  en: [
    { id: 'samantha', name: 'Samantha', lang: 'en-US', local: true },
    { id: 'daniel', name: 'Daniel', lang: 'en-GB', local: true },
  ],
  de: [
    { id: 'anna', name: 'Anna', lang: 'de-DE', local: true },
    { id: 'markus', name: 'Markus', lang: 'de-DE', local: true },
  ],
  th: [
    { id: 'kanya', name: 'Kanya', lang: 'th-TH', local: true },
    { id: 'narin', name: 'Narin', lang: 'th-TH', local: true },
  ],
  ja: [
    { id: 'kyoko', name: 'Kyoko', lang: 'ja-JP', local: true },
    { id: 'otoya', name: 'Otoya', lang: 'ja-JP', local: true },
  ],
};
const SENTENCE: Record<Lang, string> = {
  en: 'The first thing to slice is the user action, not the layer.',
  de: 'Zuerst schneidet man nach der Nutzeraktion, nicht nach der Schicht.',
  th: 'ขั้นแรกที่ต้องแบ่งคือการกระทำของผู้ใช้ ไม่ใช่เลเยอร์',
  ja: 'まず分けるのはレイヤーではなく、ユーザーの操作です。',
};

const SPEAKS = (lang: Lang) => (lang === 'en' ? 'de' : 'en');
const liveState = (lang: Lang) =>
  captionsState('pausedLeftApp', {
    state: 'live',
    pausedBy: null,
    listening: [SPEAKS(lang)],
    speakerName: 'Sam Rivera',
  });
// One line: a second final with the same text would show the sentence twice in the caption bubble.
const linesOf = (lang: Lang) => [
  captionLine('finalTranslated', { seq: 1, text: SENTENCE[lang], lang, from: SPEAKS(lang) }),
];

// The live page with no Q&A card, so only the listening and captions controls are under test; the poll chip state has an
// open poll.
// The logo is stubbed out: the sample's image URL does not load in a component test and shows a broken-image icon.
const noLogo = (view: ReturnType<typeof guestView>) => ({
  ...view,
  look: { ...view.look, logo: null },
});
const withoutQa = noLogo(guestView('live', { room: null }));
const withOpenRoom = noLogo(guestView('live'));
const withOpenPoll = {
  ...withOpenRoom,
  state: { ...withOpenRoom.state, activity: pollActivity('open') },
};

type Mount = Parameters<Parameters<typeof test>[2]>[0]['mount'];

type Step = {
  // Screenshot file stem, and the title word.
  file: string;
  word: string;
  size: { width: number; height: number };
  // The app owns listening: the page shows what the app tells it (bridge) instead of its own web controller.
  app?: { status: string; readingSeq?: number; nextSeq?: number; skipped?: number };
  openPoll?: boolean;
  // Brings the state up once mounted and waits until it shows.
  show(page: Page, lang: Lang): Promise<void>;
  // What the screenshot is of: a test id, or the page.
  shot: string | null;
};

// A tap on the slide in landscape shows the overlay, which holds the Listen, Captions and Full screen buttons.
async function showOverlay(page: Page) {
  await page.evaluate(() => {
    Object.defineProperty(document, 'fullscreenEnabled', { value: true, configurable: true });
    Object.defineProperty(HTMLElement.prototype, 'requestFullscreen', {
      value: () => Promise.resolve(),
      configurable: true,
      writable: true,
    });
  });
  await page.mouse.click(420, 200);
  await expect(page.getByTestId(IDS.overlayListen)).toBeVisible();
}

// Every state the page shows around listening. The screenshot tests and the fit/template tests walk this one list.
const STEPS: Step[] = [
  {
    file: 'listen-button-idle',
    word: 'ButtonIdle',
    size: PORTRAIT,
    show: (page) => expect(page.getByTestId(IDS.listenButton)).toBeVisible(),
    shot: IDS.listenButton,
  },
  {
    file: 'listen-sheet-open',
    word: 'SheetOpen',
    size: PORTRAIT,
    show: async (page) => {
      await page.getByTestId(IDS.listenButton).click();
      await expect(page.getByTestId(IDS.speed).first()).toBeVisible();
    },
    shot: null,
  },
  {
    file: 'listen-strip-playing',
    word: 'StripPlaying',
    size: PORTRAIT,
    app: { status: 'listening', readingSeq: 1, nextSeq: 2 },
    show: (page) => expect(page.getByTestId(IDS.stripHeader)).toBeVisible(),
    shot: IDS.strip,
  },
  {
    file: 'listen-strip-paused',
    word: 'StripPaused',
    size: PORTRAIT,
    app: { status: 'pausedHeadphones', readingSeq: 1, nextSeq: 2 },
    show: (page) => expect(page.getByTestId(IDS.resume)).toBeVisible(),
    shot: IDS.strip,
  },
  {
    file: 'listen-rail',
    word: 'Rail',
    size: LANDSCAPE,
    app: { status: 'listening', readingSeq: 1, nextSeq: 2, skipped: 2 },
    show: (page) => expect(page.getByTestId(IDS.rail)).toBeVisible(),
    shot: null,
  },
  {
    file: 'listen-resume-banner',
    word: 'ResumeBanner',
    size: PORTRAIT,
    // Web only: the browser refuses to speak a line, so listening stops and offers Resume.
    show: async (page, lang) => {
      await page.getByTestId(IDS.listenButton).click();
      await page.getByTestId(IDS.start).click();
      const line = { ...linesOf(lang)[0], seq: 9 };
      type Seam = { __guestFollowingTest: GuestFollowingTestHandle };
      await page.evaluate((l) => (window as unknown as Seam).__guestFollowingTest.emit(l), line);
      await expect
        .poll(() =>
          page.evaluate(
            () => (window as unknown as Seam).__guestFollowingTest.engine.spoken.length,
          ),
        )
        .toBeGreaterThan(0);
      await page.evaluate(() =>
        (window as unknown as Seam).__guestFollowingTest.engine.spoken
          .at(-1)!
          .on.fail('notAllowed'),
      );
      await expect(page.getByTestId(IDS.resumeBanner)).toBeVisible();
    },
    shot: IDS.resumeBanner,
  },
  {
    file: 'listen-overlay-button',
    word: 'OverlayButton',
    size: LANDSCAPE,
    show: showOverlay,
    shot: IDS.overlayListen,
  },
  {
    file: 'listen-captions-menu',
    word: 'CaptionsMenuOpen',
    size: LANDSCAPE,
    show: async (page) => {
      await showOverlay(page);
      await page.getByTestId(IDS.ccButton).click();
      await expect(page.getByTestId(IDS.ccMenu)).toBeVisible();
    },
    shot: null,
  },
  {
    file: 'listen-poll-chip',
    word: 'PollChip',
    size: LANDSCAPE,
    openPoll: true,
    show: (page) => expect(page.getByTestId(IDS.pollChip)).toBeVisible(),
    shot: IDS.pollChip,
  },
];

// The real guest shell (header, slide, captions, landscape layer) with the fake listen and caption seams, reading `lang`.
async function openStep(mount: Mount, page: Page, lang: Lang, step: Step) {
  await page.setViewportSize(step.size);
  await setAppBridge(page, step.app !== undefined);
  const component = await mount(
    <GuestLanguageContext value={lang}>
      <GuestFollowingHarness
        view={step.openPoll ? withOpenPoll : withoutQa}
        status="live"
        captionsState={liveState(lang)}
        lines={linesOf(lang)}
        voices={VOICES[lang]}
      />
    </GuestLanguageContext>,
    { hooksConfig: { lang } },
  );
  await expect(page.getByTestId(GUEST_TEST_IDS.following)).toBeVisible();
  if (step.app) await sendListenView(page, step.app);
  await step.show(page, lang);
  return component;
}

test('PollChip_WhenTheOverlayOpens_ShouldKeepTheOneThingSaid', async ({ mount, page }) => {
  const step = STEPS.find((each) => each.word === 'PollChip')!;
  await openStep(mount, page, 'en', step);
  const said = page.getByRole('status').filter({ hasText: 'Poll open' });
  await expect(said).toHaveCount(1);
  const node = await said.elementHandle();

  await page.getByRole('button', { name: 'Show slide controls' }).click();
  await expect(page.getByTestId(IDS.pollChip)).toHaveCount(0);

  expect(await node!.evaluate((el) => el.isConnected && el.textContent)).toContain('Poll open');
});

// Walks every state with a check that reads the page.
async function everyStep(
  mount: Mount,
  page: Page,
  lang: Lang,
  check: (page: Page) => Promise<void>,
) {
  for (const step of STEPS) {
    const component = await openStep(mount, page, lang, step);
    await check(page);
    await component.unmount();
  }
}

for (const lang of LANGS) {
  const L = LANG_TITLE[lang];

  test.describe(lang, () => {
    test(`Listen_WhenReadIn${L}_ShouldFitEveryButtonAndChip`, async ({ mount, page }) => {
      await everyStep(mount, page, lang, expectEveryControlFits);
    });

    test(`Listen_WhenReadIn${L}_ShouldShowNoTemplateText`, async ({ mount, page }) => {
      await everyStep(mount, page, lang, async (shown) => {
        await expectNoTemplateText(shown);
        await expectNoTemplateWords(shown);
      });
    });

    for (const step of STEPS) {
      test(`screenshot: Listen_When${step.word}In${L}_ShouldMatchScreenshot`, async ({
        mount,
        page,
      }) => {
        await openStep(mount, page, lang, step);
        await expectEveryControlFits(page);
        await expectNoTemplateWords(page);
        const name = `${step.file}-${lang}.png`;
        if (step.shot === null) await expect(page).toHaveScreenshot(name);
        else await expect(page.getByTestId(step.shot)).toHaveScreenshot(name);
      });
    }
  });
}

test('Listen_WhenTheReaderIsYue_ShouldShowZhHantWords', async ({ mount, page }) => {
  await page.setViewportSize(PORTRAIT);
  await mount(
    <GuestLanguageContext value="yue">
      <GuestFollowingHarness
        view={withoutQa}
        status="live"
        captionsState={liveState('en')}
        lines={linesOf('en')}
        voices={[{ id: 'sinji', name: 'Sinji', lang: 'zh-HK', local: true }]}
      />
    </GuestLanguageContext>,
    { hooksConfig: { lang: 'yue' } },
  );
  await page.getByTestId(IDS.listenButton).click();
  await expect(page.getByTestId(IDS.start)).toHaveText(createI18n('zh-Hant').t('Start listening'));
});
