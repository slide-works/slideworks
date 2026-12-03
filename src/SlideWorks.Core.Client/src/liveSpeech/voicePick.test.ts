import { describe, expect, it } from 'vitest';
import { normaliseTag, pickVoice, voiceTargets } from './voicePick';

const v = (lang: string) => ({ lang });

describe('voicePick', () => {
  it('pickVoice_WhenOnlyCantoneseForMandarinGuest_ShouldReturnNull', () => {
    const targets = voiceTargets('zh-Hant', 'zh-TW');
    expect(pickVoice([v('zh-HK'), v('yue-HK'), v('zh-CN')], targets)).toBeNull();
    expect(pickVoice([v('zh-TW')], targets)).toEqual(v('zh-TW'));
    expect(pickVoice([v('zh-TW')], voiceTargets('zh-Hant', 'zh-HK'))).toBeNull();
  });

  it('pickVoice_WhenUnderscoreTag_ShouldMatch', () => {
    expect(pickVoice([v('en_US'), v('th_TH')], voiceTargets('th', null))).toEqual(v('th_TH'));
    expect(pickVoice([v('in_ID')], voiceTargets('id', null))).toEqual(v('in_ID'));
    expect(pickVoice([v('cmn-Hans-CN')], voiceTargets('zh-Hans', null))).toEqual(v('cmn-Hans-CN'));
  });

  it('pickVoice_WhenOnlySamePrimaryExists_ShouldFallBackToIt', () => {
    expect(pickVoice([v('en-GB'), v('en-AU')], voiceTargets('en-US', null))).toEqual(v('en-GB'));
    expect(pickVoice([v('en-US'), v('en-GB')], ['en-GB'])).toEqual(v('en-GB'));
  });

  it('pickVoice_WhenCantoneseTargetAndOnlyYueCnVoice_ShouldMatchSamePrimary', () => {
    expect(pickVoice([v('yue-CN')], voiceTargets('zh-Hant', 'zh-HK'))).toEqual(v('yue-CN'));
    expect(pickVoice([v('cmn-CN')], voiceTargets('zh-Hant', 'zh-TW'))).toEqual(v('cmn-CN'));
    expect(pickVoice([v('cmn-CN')], voiceTargets('zh-Hant', 'zh-HK'))).toBeNull();
  });

  it('pickVoice_WhenBareZhOrOtherZhRegion_ShouldNeverCrossVarieties', () => {
    expect(pickVoice([v('zh')], voiceTargets('zh-Hant', 'zh-HK'))).toBeNull();
    expect(pickVoice([v('zh-CN'), v('zh-TW')], voiceTargets('zh-Hant', 'zh-HK'))).toBeNull();
    expect(pickVoice([v('zh-HK'), v('zh-CN')], voiceTargets('zh-Hant', 'zh-TW'))).toBeNull();
    expect(pickVoice([v('zh-HK')], voiceTargets('zh-Hans', null))).toBeNull();
  });

  it('voiceTargets_WhenZhHantCantonese_ShouldListYueTags', () => {
    expect(voiceTargets('zh-Hant', 'zh-HK')).toEqual(['zh-HK', 'yue-HK', 'yue-Hant-HK', 'yue']);
  });

  it('voiceTargets_WhenZhHantWithNoChoice_ShouldBeEmptyAndPickNothing', () => {
    expect(voiceTargets('zh-Hant', null)).toEqual([]);
    expect(pickVoice([v('zh-TW'), v('zh-HK')], [])).toBeNull();
  });

  it('voiceTargets_WhenOtherCodes_ShouldMapOrReturnItself', () => {
    expect(voiceTargets('th', null)).toEqual(['th-TH']);
    expect(voiceTargets('id', null)).toEqual(['id-ID', 'in-ID']);
    expect(voiceTargets('zh-Hans', null)).toEqual(['zh-CN', 'cmn-CN', 'cmn-Hans-CN', 'zh-SG']);
    expect(voiceTargets('zh-Hant', 'zh-TW')).toEqual(['zh-TW', 'cmn-TW', 'cmn-Hant-TW']);
    expect(voiceTargets('ja', null)).toEqual(['ja']);
  });

  it('normaliseTag_ShouldDropScriptAndLowerCase', () => {
    expect(normaliseTag('yue_Hant_HK')).toBe('yue-hk');
    expect(normaliseTag('zh-Hans-CN')).toBe('zh-cn');
  });
});
