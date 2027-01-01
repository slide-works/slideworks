import { createI18n, type TFunction, type UiLanguage } from '@slideworks/core/i18n';
import { describe, expect, test } from 'vitest';
import type { SentClock } from '../time/types';
import * as texts from './texts';
import type { Wheel, WheelSpin } from './types';

type Say = (t: TFunction) => string;

// Keyed by the exports, so a new text without a line here fails the type check.
const TEXTS: Record<keyof typeof texts, Say> = {
  onTheWheel: (t) => texts.onTheWheel(t, 12),
  spinning: texts.spinning,
  spinningCard: texts.spinningCard,
  picked: texts.picked,
  before: texts.before,
  beforeNames: (t) => texts.beforeNames(t, 'Alex Chen, Mira Okafor'),
  firstPick: texts.firstPick,
  notSpunYet: texts.notSpunYet,
  spinsTheWheel: (t) => texts.spinsTheWheel(t, 'Sam Rivera'),
  pickedAloud: (t) => texts.pickedAloud(t, 'Alex Chen'),
  wheelWithEntries: (t) => texts.wheelWithEntries(t, 12),
  wheelSpinning: texts.wheelSpinning,
  wheelStoppedOn: (t) => texts.wheelStoppedOn(t, 'Alex Chen'),
  cardName: texts.cardName,
};

// French has other plural rules than English: 0 and 1 are "one", and a million is "many".
const EXPECTED: Partial<Record<UiLanguage, Record<keyof typeof texts, string>>> = {
  en: {
    onTheWheel: '12 on the wheel',
    spinning: 'Spinning',
    spinningCard: 'Spinning…',
    picked: 'Picked',
    before: 'Before',
    beforeNames: 'Before: Alex Chen, Mira Okafor',
    firstPick: 'The first pick',
    notSpunYet: 'Not spun yet',
    spinsTheWheel: 'Sam Rivera spins the wheel',
    pickedAloud: 'Picked: Alex Chen',
    wheelWithEntries: 'Wheel with 12 entries',
    wheelSpinning: 'Wheel, spinning',
    wheelStoppedOn: 'Wheel, stopped on Alex Chen',
    cardName: 'Wheel',
  },
  fr: {
    onTheWheel: '12 sur la roue',
    spinning: 'Ça tourne',
    spinningCard: 'Ça tourne…',
    picked: 'Résultat',
    before: 'Avant',
    beforeNames: 'Avant : Alex Chen, Mira Okafor',
    firstPick: 'Le premier tirage',
    notSpunYet: 'Pas encore lancée',
    spinsTheWheel: 'Sam Rivera fait tourner la roue',
    pickedAloud: 'Résultat : Alex Chen',
    wheelWithEntries: 'Roue avec 12 entrées',
    wheelSpinning: 'Roue, en rotation',
    wheelStoppedOn: 'Roue, arrêtée sur Alex Chen',
    cardName: 'Roue',
  },
};

// C3's samples, typed: a member the type lacks, or one of the wrong type, fails the type check. They are as the server
// sends them, so the clock has no receivedAt yet.
type SentWheel = Omit<Wheel, 'spin'> & {
  spin?: Omit<WheelSpin, 'clock'> & { clock: SentClock };
};
const KEY = '0f8c2f5a4b7e4c1d9a3e6b2d7c5f1a90';
const SPIN = {
  id: 1798761600000,
  clock: { closesAt: 1798761605000, limitMs: 5000, now: 1798761600000 },
  land: -0.2,
};
const LANDED: SentWheel = {
  key: KEY,
  total: 4,
  on: 3,
  off: [2],
  picked: [2],
  last: { index: 1, name: 'Noor' },
  stays: false,
  canSpin: true,
  before: ['Ploy'],
};
const SAMPLES: Record<'ready' | 'spinning' | 'landed' | 'guest', SentWheel> = {
  ready: {
    key: KEY,
    total: 4,
    on: 4,
    off: [],
    picked: [],
    stays: false,
    canSpin: true,
    before: [],
  },
  spinning: { ...LANDED, spin: SPIN },
  landed: LANDED,
  guest: {
    total: 4,
    on: 3,
    off: [2],
    last: { index: 1, name: 'Noor' },
    before: ['Ploy'],
    spin: SPIN,
  },
};

describe('wheel texts', () => {
  test.each(Object.entries(EXPECTED))(
    'Texts_WhenLanguageIs_%s_ShouldSayEachLine',
    (language, expected) => {
      const { t } = createI18n(language as UiLanguage);
      const said = Object.fromEntries(Object.entries(TEXTS).map(([name, say]) => [name, say(t)]));
      expect(said).toEqual(expected);
    },
  );

  test.each([
    ['en', 1, '1 on the wheel', 'Wheel with 1 entry'],
    ['en', 4997, '4,997 on the wheel', 'Wheel with 4,997 entries'],
    ['de', 1, '1 auf dem Glücksrad', 'Glücksrad mit 1 Eintrag'],
    ['de', 4997, '4.997 auf dem Glücksrad', 'Glücksrad mit 4.997 Einträgen'],
    ['fr', 1, '1 sur la roue', 'Roue avec 1 entrée'],
    // French groups thousands with a narrow no-break space.
    ['fr', 4997, '4\u202f997 sur la roue', 'Roue avec 4\u202f997 entrées'],
  ] as const)(
    'Counts_WhenLanguageIs_%s_AndThereAre_%i_ShouldWriteTheNumberItsWay',
    (language, n, onTheWheel, withEntries) => {
      const { t } = createI18n(language);
      expect(texts.onTheWheel(t, n)).toBe(onTheWheel);
      expect(texts.wheelWithEntries(t, n)).toBe(withEntries);
    },
  );

  test('Names_WhenThaiInAGermanSentence_ShouldKeepThemWhole', () => {
    const { t } = createI18n('de');

    expect(texts.spinsTheWheel(t, 'สมชาย ใจดี')).toBe('สมชาย ใจดี dreht das Glücksrad');
    expect(texts.pickedAloud(t, 'สมชาย ใจดี')).toBe('Ausgewählt: สมชาย ใจดี');
  });

  test('Types_WhenGivenEachContractSample_ShouldTakeIt', () => {
    expect(Object.keys(SAMPLES)).toEqual(['ready', 'spinning', 'landed', 'guest']);
    expect(SAMPLES.guest.key).toBeUndefined();
  });
});
