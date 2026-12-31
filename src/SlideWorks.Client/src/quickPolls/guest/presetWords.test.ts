import { createI18n } from '@slideworks/core/i18n';
import { theCatalogue } from '@slideworks/core/i18n/catalogue/index';
import { describe, expect, it } from 'vitest';
import { quickPollActivity } from '../../test-support/fixtures/quickPollStates';
import type { QuickPreset } from '../types';
import { presetWords } from './presetWords';

const { t } = createI18n('th', theCatalogue);

const shown = (preset: QuickPreset) => {
  const { options, quick } = quickPollActivity(preset);
  return presetWords(t, preset, quick!.typed, options);
};

describe('presetWords', () => {
  it('translates a preset’s own texts by position', () => {
    expect(shown('yesNo')).toEqual(['ใช่', 'ไม่ใช่']);
    expect(shown('yesNoNotSure')).toEqual(['ใช่', 'ไม่ใช่', 'ไม่แน่ใจ']);
    expect(shown('agree')).toEqual([
      'เห็นด้วยอย่างยิ่ง',
      'เห็นด้วย',
      'เฉยๆ',
      'ไม่เห็นด้วย',
      'ไม่เห็นด้วยอย่างยิ่ง',
    ]);
    expect(shown('rating')).toEqual(['คะแนน']);
  });

  it('leaves typed texts alone', () => {
    expect(shown('abcd')).toEqual(['Tabs', 'Spaces', 'C', 'D']);
    expect(presetWords(t, 'yesNo', true, ['Agree', 'No'])).toEqual(['Agree', 'No']);
  });

  it('shows the texts as sent for a preset this phone does not know', () => {
    expect(presetWords(t, 'cloud' as QuickPreset, false, ['Yes', 'Maybe'])).toEqual([
      'Yes',
      'Maybe',
    ]);
  });
});
