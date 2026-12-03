// Which device voice reads a language (C4): tags are normalised, an exact match wins, then the same primary language,
// and a Chinese voice never stands in for another Chinese variety (Mandarin for Cantonese or the reverse).

export type ZhHantChoice = 'zh-HK' | 'zh-TW';

const TARGETS: Record<string, string[]> = {
  th: ['th-TH'],
  id: ['id-ID', 'in-ID'],
  'zh-Hans': ['zh-CN', 'cmn-CN', 'cmn-Hans-CN', 'zh-SG'],
};
const MANDARIN_TW = ['zh-TW', 'cmn-TW', 'cmn-Hant-TW'];
const CANTONESE_HK = ['zh-HK', 'yue-HK', 'yue-Hant-HK', 'yue'];

// The voice tags that can read `language`. zh-Hant needs the guest's choice; with none yet there is nothing to look for.
export function voiceTargets(language: string, zhHant: ZhHantChoice | null): string[] {
  if (language === 'zh-Hant') {
    if (zhHant === 'zh-TW') return MANDARIN_TW;
    if (zhHant === 'zh-HK') return CANTONESE_HK;
    return [];
  }
  return TARGETS[language] ?? [language];
}

// '_' to '-', script subtag dropped, lower case.
export function normaliseTag(tag: string): string {
  return tag
    .replace(/_/g, '-')
    .split('-')
    .filter((part, i) => i === 0 || !/^[A-Za-z]{4}$/.test(part))
    .join('-')
    .toLowerCase();
}

// A bare 'zh' voice or target is ambiguous between varieties; cmn and yue name one variety, so they may fall back to a
// same-primary voice. Other Chinese languages are not offered.
const AMBIGUOUS_PRIMARIES = new Set(['zh', 'wuu', 'nan', 'hak', 'gan']);

export function pickVoice<V extends { lang: string }>(voices: V[], targets: string[]): V | null {
  const wanted = targets.map(normaliseTag);
  for (const target of wanted) {
    const exact = voices.find((v) => normaliseTag(v.lang) === target);
    if (exact !== undefined) return exact;
  }
  for (const target of wanted) {
    const primary = target.split('-')[0]!;
    if (AMBIGUOUS_PRIMARIES.has(primary)) continue;
    const same = voices.find((v) => normaliseTag(v.lang).split('-')[0] === primary);
    if (same !== undefined) return same;
  }
  return null;
}
