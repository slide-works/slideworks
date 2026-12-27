import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { CATALOGUE_LANGUAGES, createI18n, type UiLanguage } from '@slideworks/core/i18n';
import { AppRoutes } from '../../AppRoutes';
import type { AudienceCurrent } from '../../guest/audienceEvents';
import { guestView } from '../../test-support/fixtures/guestStates';
import { stubApi } from '../../test-support/stubApi';
import { stubDeckHub } from '../../test-support/stubDeckHub';
import { stubOpenResponses } from '../stubOpenResponses';
import { OPEN_RESPONSE_TEST_IDS as IDS } from '../testIds';
import type { GuestResponseView } from '../types';
import { OpenAnswerCard } from './OpenAnswerCard';
import { WordCard } from './WordCard';

// The phone's word-cloud and open-text cards read in the four checked languages: our words fit and none is a raw
// template. The question and what guests typed are content and stay as they are.
const LANGS = ['en', 'de', 'th', 'ja'] as const;
type Lang = (typeof LANGS)[number];
const Title = (lang: Lang) => lang[0].toUpperCase() + lang.slice(1);

const QUESTION = 'One word for today?';
const ROUND = { phase: 'open', round: 'round_1', number: 1, revision: 4, revealed: true } as const;
const PROFANE = { status: 409, json: { error: 'profane', message: 'That word is not allowed.' } };

const wordsView = (mineWords: string[]): GuestResponseView => ({
  ...ROUND,
  kind: 'word-cloud',
  question: QUESTION,
  guests: 2,
  mineWords,
});
const textView = (mineText: string): GuestResponseView => ({
  ...ROUND,
  kind: 'open-text',
  question: QUESTION,
  guests: 2,
  mineText,
});

// The cards sit on the guest page's dark ground, so they are mounted on one.
const GROUND = { background: '#0b1230', color: 'white', padding: 16, minHeight: 844 } as const;

type Scene =
  | 'WordCardEmpty'
  | 'WordCardSent'
  | 'WordCardError'
  | 'OpenTextEmpty'
  | 'OpenTextSent'
  | 'OpenTextError';
const SCENES: Scene[] = [
  'WordCardEmpty',
  'WordCardSent',
  'WordCardError',
  'OpenTextEmpty',
  'OpenTextSent',
  'OpenTextError',
];

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
});

const on = (layout: 'word-cloud' | 'open-text'): AudienceCurrent =>
  ({
    ...guestView('live').state.current!,
    layout,
    slots: { question: QUESTION },
  }) as AudienceCurrent;

async function mountScene(
  scene: Scene,
  lang: Lang,
  mount: (node: React.JSX.Element, options?: { hooksConfig?: object }) => Promise<unknown>,
  page: Page,
) {
  const config = { hooksConfig: { lang } };
  switch (scene) {
    case 'WordCardEmpty':
      await stubOpenResponses(page, { slide: 3, view: wordsView([]) });
      await mount(
        <div style={GROUND}>
          <WordCard code="482913" slide={3} status="live" />
        </div>,
        config,
      );
      await expect(page.getByTestId(IDS.question)).toHaveText(QUESTION);
      return;
    case 'WordCardSent':
      await stubOpenResponses(page, { slide: 3, view: wordsView(['Calm', 'Ready']) });
      await mount(
        <div style={GROUND}>
          <WordCard code="482913" slide={3} status="live" />
        </div>,
        config,
      );
      await expect(page.getByTestId(IDS.mineEntry)).toHaveCount(2);
      return;
    case 'WordCardError': {
      const stub = await stubOpenResponses(page, { slide: 3, view: wordsView([]) });
      stub.reply(PROFANE);
      await mount(
        <div style={GROUND}>
          <WordCard code="482913" slide={3} status="live" />
        </div>,
        config,
      );
      await page.getByTestId(IDS.input).first().fill('rude');
      await page.getByTestId(IDS.submit).click();
      await expect(page.getByTestId(IDS.error)).toBeVisible();
      return;
    }
    case 'OpenTextEmpty':
      await stubOpenResponses(page, { slide: 3, view: textView('') });
      await mount(
        <div style={GROUND}>
          <OpenAnswerCard code="482913" slide={3} status="live" />
        </div>,
        config,
      );
      await expect(page.getByTestId(IDS.question)).toHaveText(QUESTION);
      return;
    case 'OpenTextSent':
      await stubOpenResponses(page, { slide: 3, view: textView('More demos please') });
      await mount(
        <div style={GROUND}>
          <OpenAnswerCard code="482913" slide={3} status="live" />
        </div>,
        config,
      );
      await expect(page.getByTestId(IDS.mine)).toBeVisible();
      return;
    case 'OpenTextError': {
      const stub = await stubOpenResponses(page, { slide: 3, view: textView('') });
      stub.reply(PROFANE);
      await mount(
        <div style={GROUND}>
          <OpenAnswerCard code="482913" slide={3} status="live" />
        </div>,
        config,
      );
      await page.getByTestId(IDS.input).fill('rude answer');
      await page.getByTestId(IDS.submit).click();
      await expect(page.getByTestId(IDS.error)).toBeVisible();
      return;
    }
  }
}

// The room's entries arrive on the audience event, so these two go through the whole guest page.
async function mountRoom(
  kind: 'word-cloud' | 'open-text',
  lang: Lang,
  mount: Parameters<typeof mountScene>[2],
  page: Page,
) {
  // The whole page, tab bar included, whatever the language's banners add to its height.
  await page.setViewportSize({ width: 390, height: 1100 });
  const guest = guestView('live');
  const live = { ...guest, state: { ...guest.state, current: on(kind) } };
  const hub = await stubDeckHub(page, { audience: { state: live.state } });
  await stubApi(page, { '/api/join/482913': { json: live } });
  await stubOpenResponses(page, {
    slide: 3,
    view: kind === 'word-cloud' ? wordsView(['Calm']) : textView('More demos please'),
  });
  await mount(<AppRoutes />, { hooksConfig: { route: `/${lang}/j/482913`, lang } });
  await expect(page.getByTestId(IDS.question)).toHaveText(QUESTION);
  if (kind === 'word-cloud')
    hub.pushWordCloud({
      ...ROUND,
      type: 'wordCloud',
      slide: 3,
      guests: 3,
      words: [
        { text: 'Calm', count: 2, hidden: false },
        { text: 'Ready', count: 1, hidden: false },
      ],
    });
  else
    hub.pushOpenText({
      ...ROUND,
      type: 'openText',
      slide: 3,
      guests: 3,
      answers: [
        { number: 1, text: 'More demos please', hidden: false },
        { number: 2, text: 'Shorter meetings', hidden: false },
      ],
    });
  await expect(page.getByTestId(IDS.roomEntry).first()).toBeVisible();
  if (lang === 'th') {
    await expect(page.getByText('Turn sideways to read the slide full screen')).toHaveCount(0);
    await expect(page.getByText(/lines on this slide are in/)).toHaveCount(0);
  }
}

async function overflowing(page: Page) {
  return page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('button, input, textarea, h2, p, ul, li, section')]
      .filter((el) => el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1)
      .map(
        (el) =>
          `${el.dataset.testid ?? el.tagName}: ${el.scrollWidth}x${el.scrollHeight} in ${el.clientWidth}x${el.clientHeight}`,
      ),
  );
}

async function shownWords(page: Page) {
  return page.evaluate(() => {
    const labels = [...document.querySelectorAll('[aria-label]')].map((el) =>
      el.getAttribute('aria-label'),
    );
    const placeholders = [...document.querySelectorAll('[placeholder]')].map((el) =>
      el.getAttribute('placeholder'),
    );
    return [document.body.innerText, ...labels, ...placeholders].join('\n');
  });
}

for (const lang of LANGS) {
  for (const scene of SCENES) {
    test(`screenshot: OpenResponses_When${scene}In${Title(lang)}_ShouldMatchScreenshot`, async ({
      mount,
      page,
    }) => {
      await mountScene(scene, lang, mount, page);
      await expect(page).toHaveScreenshot({ maxDiffPixels: 100 });
    });
  }

  for (const kind of ['word-cloud', 'open-text'] as const) {
    const name = kind === 'word-cloud' ? 'WordRoom' : 'OpenTextRoom';
    test(`screenshot: OpenResponses_When${name}In${Title(lang)}_ShouldMatchScreenshot`, async ({
      mount,
      page,
    }) => {
      await mountRoom(kind, lang, mount, page);
      await expect(page).toHaveScreenshot({ maxDiffPixels: 100 });
    });
  }

  test(`OpenResponses_WhenReadIn${Title(lang)}_ShouldFitEveryOptionButtonAndFoot`, async ({
    mount,
    page,
  }) => {
    for (const scene of SCENES) {
      const held: { unmount?: () => Promise<void> }[] = [];
      await mountScene(
        scene,
        lang,
        async (node, options) => {
          const component = await mount(node, options);
          held.push(component);
          return component;
        },
        page,
      );
      expect(await overflowing(page), `${scene} in ${lang}`).toEqual([]);
      await held[0].unmount?.();
    }
  });

  test(`OpenResponses_WhenReadIn${Title(lang)}_ShouldShowNoTemplateText`, async ({
    mount,
    page,
  }) => {
    for (const scene of SCENES) {
      const held: { unmount?: () => Promise<void> }[] = [];
      await mountScene(
        scene,
        lang,
        async (node, options) => {
          const component = await mount(node, options);
          held.push(component);
          return component;
        },
        page,
      );
      expect(await shownWords(page), `${scene} in ${lang}`).not.toMatch(/[{}#]/);
      await held[0].unmount?.();
    }
  });
}

test('OpenResponses_WhenTheReaderIsYue_ShouldShowZhHantWords', async ({ mount, page }) => {
  await stubOpenResponses(page, { slide: 3, view: wordsView([]) });
  await mount(<WordCard code="482913" slide={3} status="live" />, { hooksConfig: { lang: 'yue' } });

  await expect(page.getByTestId(IDS.submit)).toHaveText(createI18n('zh-Hant').t('Send'));
});

// The sentence about never tapping Send names the button these cards have, in every language.
for (const language of CATALOGUE_LANGUAGES as readonly UiLanguage[]) {
  test(`OpenResponses_WhenNothingWasSentIn_${language}_ShouldNameTheCardsSendButton`, async ({
    mount,
    page,
  }) => {
    for (const kind of ['word-cloud', 'open-text'] as const) {
      const guest = guestView('live');
      const live = { ...guest, state: { ...guest.state, current: on(kind) } };
      const hub = await stubDeckHub(page, { audience: { state: live.state } });
      await stubApi(page, { '/api/join/482913': { json: live } });
      await stubOpenResponses(page, {
        slide: 3,
        view: kind === 'word-cloud' ? wordsView([]) : textView(''),
      });
      const component = await mount(<AppRoutes />, {
        hooksConfig: { route: `/${language}/j/482913`, lang: language },
      });
      await page.getByTestId(IDS.input).first().fill('Calm');
      const button = (await page.getByTestId(IDS.submit).innerText()).trim();

      const closed = { ...ROUND, phase: 'closed', revision: 5, slide: 3, guests: 2 } as const;
      if (kind === 'word-cloud') hub.pushWordCloud({ ...closed, type: 'wordCloud', words: [] });
      else hub.pushOpenText({ ...closed, type: 'openText', answers: [] });

      const say = (name: string) =>
        createI18n(language).t('You didn’t tap {button}, so nothing was sent.', { button: name });
      // The translation takes the button's name, not words of its own: a longer label would hold the short one too.
      expect(say('§')).toContain('§');
      const sentence = say(button);
      const card = page.getByTestId(kind === 'word-cloud' ? IDS.wordCard : IDS.answerCard);
      await expect(card.getByText(sentence, { exact: true })).toBeVisible();
      await component.unmount();
    }
  });
}
