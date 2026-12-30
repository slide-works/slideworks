import { createI18n, type TFunction, type UiLanguage } from '@slideworks/core/i18n';
import { describe, expect, test } from 'vitest';
import * as texts from './texts';

type Say = (t: TFunction) => string;

// Keyed by the exports, so a new text without a line here fails the type check.
const TEXTS: Record<keyof typeof texts, Say> = {
  timesUp: texts.timesUp,
  timeLeft: texts.timeLeft,
  paused: texts.paused,
  pausedLower: texts.pausedLower,
  lastMinutes: (t) => texts.lastMinutes(t, 5),
  lastMinutesLower: (t) => texts.lastMinutesLower(t, 5),
  lastSeconds: (t) => texts.lastSeconds(t, 10),
  lastSecondsLower: (t) => texts.lastSecondsLower(t, 10),
  startsWhen: (t) => texts.startsWhen(t, 'Sam Rivera'),
  backTo: (t) => texts.backTo(t, 'Sam Rivera'),
  minutesLeft: (t) => texts.minutesLeft(t, 5),
  secondsLeftAloud: (t) => texts.secondsLeftAloud(t, 10),
  ringName: (t) => texts.ringName(t, '18:42'),
  cardName: texts.cardName,
  warnWords: (t) => texts.warnWords(t, 60_000, false),
  warnAloud: (t) => texts.warnAloud(t, 60_000),
};

const EXPECTED: Partial<Record<UiLanguage, Record<keyof typeof texts, string>>> = {
  en: {
    timesUp: 'Time’s up',
    timeLeft: 'left',
    paused: 'Paused',
    pausedLower: 'paused',
    lastMinutes: 'Last 5 minutes',
    lastMinutesLower: 'last 5 minutes',
    lastSeconds: 'Last 10 seconds',
    lastSecondsLower: 'last 10 seconds',
    startsWhen: 'Starts when Sam Rivera does',
    backTo: 'Back to Sam Rivera',
    minutesLeft: '5 minutes left',
    secondsLeftAloud: '10 seconds left',
    ringName: 'Countdown, 18:42 left',
    cardName: 'Countdown',
    warnWords: 'Last minute',
    warnAloud: 'One minute left',
  },
  de: {
    timesUp: 'Zeit ist um',
    timeLeft: 'übrig',
    paused: 'Pausiert',
    pausedLower: 'pausiert',
    lastMinutes: 'Letzte 5 Minuten',
    lastMinutesLower: 'letzte 5 Min.',
    lastSeconds: 'Letzte 10 Sekunden',
    lastSecondsLower: 'letzte 10 Sek.',
    startsWhen: 'Beginnt, sobald Sam Rivera die Zeit startet',
    backTo: 'Zurück zu Sam Rivera',
    minutesLeft: 'Noch 5 Minuten',
    secondsLeftAloud: 'Noch 10 Sekunden',
    ringName: 'Countdown, noch 18:42',
    cardName: 'Countdown',
    warnWords: 'Letzte Minute',
    warnAloud: 'Noch eine Minute',
  },
  ja: {
    timesUp: '時間切れ',
    timeLeft: '残り',
    paused: '一時停止',
    pausedLower: '一時停止',
    lastMinutes: 'ラスト5分',
    lastMinutesLower: 'ラスト5分',
    lastSeconds: 'ラスト10秒',
    lastSecondsLower: 'ラスト10秒',
    startsWhen: 'Sam Riveraが開始すると始まります',
    backTo: 'Sam Riveraの話に戻ります',
    minutesLeft: '残り5分',
    secondsLeftAloud: '残り10秒',
    ringName: 'カウントダウン、残り18:42',
    cardName: 'カウントダウン',
    warnWords: 'ラスト1分',
    warnAloud: '残り1分',
  },
  th: {
    timesUp: 'หมดเวลา',
    timeLeft: 'ที่เหลือ',
    paused: 'หยุดชั่วคราว',
    pausedLower: 'หยุดชั่วคราว',
    lastMinutes: '5 นาทีสุดท้าย',
    lastMinutesLower: '5 นาทีสุดท้าย',
    lastSeconds: '10 วินาทีสุดท้าย',
    lastSecondsLower: '10 วิสุดท้าย',
    startsWhen: 'จะเริ่มเมื่อ Sam Rivera เริ่มจับเวลา',
    backTo: 'กลับไปที่ Sam Rivera',
    minutesLeft: 'เหลือ 5 นาที',
    secondsLeftAloud: 'เหลือ 10 วินาที',
    ringName: 'นับถอยหลัง เหลือ 18:42',
    cardName: 'นับถอยหลัง',
    warnWords: '1 นาทีสุดท้าย',
    warnAloud: 'เหลือ 1 นาที',
  },
};

describe('countdown texts', () => {
  test.each(Object.entries(EXPECTED))(
    'Texts_WhenLanguageIs_%s_ShouldSayEachLine',
    (language, expected) => {
      const { t } = createI18n(language as UiLanguage);
      const said = Object.fromEntries(Object.entries(TEXTS).map(([name, say]) => [name, say(t)]));
      expect(said).toEqual(expected);
    },
  );

  test.each([
    ['lastMinutes', ['Last minute', 'Last 2 minutes', 'Last 5 minutes']],
    ['lastMinutesLower', ['last minute', 'last 2 minutes', 'last 5 minutes']],
    ['lastSeconds', ['Last second', 'Last 2 seconds', 'Last 5 seconds']],
    ['lastSecondsLower', ['last second', 'last 2 seconds', 'last 5 seconds']],
    ['minutesLeft', ['One minute left', '2 minutes left', '5 minutes left']],
    ['secondsLeftAloud', ['1 second left', '2 seconds left', '5 seconds left']],
  ] as const)('%s_WhenOneTwoOrFive_ShouldUseTheRightForm', (name, expected) => {
    const { t } = createI18n('en');
    expect([1, 2, 5].map((n) => texts[name](t, n))).toEqual(expected);
  });

  test.each([
    [60_000, 'Last minute', 'last minute', 'One minute left'],
    [300_000, 'Last 5 minutes', 'last 5 minutes', '5 minutes left'],
    [10_000, 'Last 10 seconds', 'last 10 seconds', '10 seconds left'],
    [90_000, 'Last 90 seconds', 'last 90 seconds', '90 seconds left'],
  ])(
    'WarnWords_WhenWarningAt_%i_Ms_ShouldChooseMinutesOnlyForWholeOnes',
    (warnMs, words, lower, aloud) => {
      const { t } = createI18n('en');
      expect(texts.warnWords(t, warnMs, false)).toBe(words);
      expect(texts.warnWords(t, warnMs, true)).toBe(lower);
      expect(texts.warnAloud(t, warnMs)).toBe(aloud);
    },
  );
});
