import { createI18n, UI_LANGUAGES, type TFunction, type UiLanguage } from '@slideworks/core/i18n';
import { describe, expect, test } from 'vitest';
import * as texts from './texts';

type Say = (t: TFunction) => string;

// Keyed by the exports, so a new text without a line here fails the type check.
const TEXTS: Record<keyof typeof texts, Say> = {
  secondsLeft: (t) => texts.secondsLeft(t, 14),
  tenSecondsLeft: texts.tenSecondsLeft,
  lateAnswer: texts.lateAnswer,
  offlineWithLimit: texts.offlineWithLimit,
  ringLabel: (t) => texts.ringLabel(t, 14),
};

const EXPECTED: Partial<Record<UiLanguage, Record<keyof typeof texts, string>>> = {
  en: {
    secondsLeft: '14 s',
    tenSecondsLeft: '10 seconds left',
    lateAnswer: 'Your answer arrived after time ran out, so it doesn’t count.',
    offlineWithLimit: 'You’re offline. Your answer counts only if it arrives before time runs out.',
    ringLabel: '14 seconds left',
  },
  de: {
    secondsLeft: '14 s',
    tenSecondsLeft: 'Noch 10 Sekunden',
    lateAnswer: 'Ihre Antwort kam nach Ablauf der Zeit an und zählt deshalb nicht.',
    offlineWithLimit:
      'Sie sind offline. Ihre Antwort zählt nur, wenn sie vor Ablauf der Zeit ankommt.',
    ringLabel: 'Noch 14 Sekunden',
  },
  ja: {
    secondsLeft: '14秒',
    tenSecondsLeft: '残り10秒',
    lateAnswer: '回答は制限時間を過ぎてから届いたため、集計されません。',
    offlineWithLimit: 'オフラインです。回答は、制限時間内に届いた場合にのみ集計されます。',
    ringLabel: '残り14秒',
  },
  th: {
    secondsLeft: '14 วิ',
    tenSecondsLeft: 'เหลือ 10 วินาที',
    lateAnswer: 'คำตอบของคุณมาถึงหลังหมดเวลา จึงไม่ถูกนับ',
    offlineWithLimit: 'คุณออฟไลน์อยู่ คำตอบจะถูกนับก็ต่อเมื่อส่งถึงก่อนหมดเวลา',
    ringLabel: 'เหลือ 14 วินาที',
  },
};

// What a reader counts as characters: a Thai vowel sign joins the letter it sits on.
const characters = (text: string) => [...new Intl.Segmenter().segment(text)].length;

describe('time texts', () => {
  test.each(Object.entries(EXPECTED))(
    'Texts_WhenLanguageIs_%s_ShouldSayEachLine',
    (language, expected) => {
      const { t } = createI18n(language as UiLanguage);
      const said = Object.fromEntries(Object.entries(TEXTS).map(([name, say]) => [name, say(t)]));
      expect(said).toEqual(expected);
    },
  );

  test('RingLabel_WhenOneSecondLeft_ShouldBeSingular', () => {
    expect(texts.ringLabel(createI18n('en').t, 1)).toBe('1 second left');
  });

  // 600 s is the longest limit that can be set.
  test.each(UI_LANGUAGES)(
    'SecondsLeft_WhenLongestLimitIn_%s_ShouldFitFiveCharacters',
    (language) => {
      const shown = texts.secondsLeft(createI18n(language).t, 600);
      expect(shown).toContain('600');
      expect(characters(shown)).toBeLessThanOrEqual(5);
    },
  );
});
