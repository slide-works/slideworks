import { describe, expect, it } from 'vitest';
import { wrapWords } from './wordWrap';

const wrap = (text: string, width: number) => wrapWords(text, 'sans-serif', 20, 500, width);

describe('wrapWords', () => {
  it('wrapWords_WhenAWordIsTooWide_ShouldRefuseItWholeAndNeverCutIt', () => {
    expect(wrap('Campaign', 20)).toEqual({ tooWide: 'Campaign' });
    expect(wrap('Small Campaign', 20)).toEqual({ tooWide: 'Small' });
  });

  it('wrapWords_WhenSeveralWordsFit_ShouldBreakOnlyAtSpaces', () => {
    const wide = wrap('Edge cache', 10_000);
    expect(wide).toEqual({ lines: ['Edge cache'] });
    const narrow = wrap('Edge cache', 60);
    expect(narrow).toEqual({ lines: ['Edge', 'cache'] });
  });

  it('wrapWords_WhenTextHasNoSpaces_ShouldBreakAtWordEdgesOfTheSegmenter', () => {
    const thai = 'สวัสดีครับยินดีต้อนรับ';
    const result = wrap(thai, 10_000);
    expect(result).toEqual({ lines: [thai] });
    const two = wrap(thai, 100);
    if ('tooWide' in two) throw new Error('should break at word edges');
    expect(two.lines.length).toBeGreaterThan(1);
    expect(two.lines.join('')).toBe(thai);
    const japanese = wrap('東京都渋谷区神宮前一丁目の店', 120);
    if ('tooWide' in japanese) throw new Error('should break at word edges');
    expect(japanese.lines.join('')).toBe('東京都渋谷区神宮前一丁目の店');
  });
});
