import { afterEach, describe, expect, it, vi } from 'vitest';
import { graphemes, lineWidth, NAME_EM, namesMargin, nameHeight, wrapName } from './names';

afterEach(() => vi.unstubAllGlobals());

const widest = (lines: string[]) => Math.max(...lines.map(lineWidth));

describe('wrapName', () => {
  it('keeps a short name on one line', () => {
    expect(wrapName('Target')).toEqual(['Target']);
  });

  it('breaks a long name at spaces', () => {
    const lines = wrapName('Median lead time for changes');
    expect(lines.length).toBe(2);
    expect(lines.join(' ')).toBe('Median lead time for changes');
    expect(widest(lines)).toBeLessThanOrEqual(NAME_EM);
  });

  it('lets a long German word use the room, and hyphenates only what must break', () => {
    expect(wrapName('Bereitstellungshäufigkeit')).toEqual(['Bereitstellungshäufigkeit']);
    const lines = wrapName('Wiederherstellungszeitraumverlauf');
    expect(lines.length).toBeGreaterThan(1);
    expect(lines.slice(0, -1).every((l) => l.endsWith('-'))).toBe(true);
    expect(lines.join('').replaceAll('-', '')).toBe('Wiederherstellungszeitraumverlauf');
    expect(widest(lines)).toBeLessThanOrEqual(NAME_EM);
  });

  it('breaks a run of wide capitals to the line width', () => {
    const lines = wrapName('W'.repeat(30));
    expect(lines.join('').replaceAll('-', '')).toBe('W'.repeat(30));
    expect(widest(lines)).toBeLessThanOrEqual(NAME_EM);
  });

  it('breaks Thai between words, never inside a letter with its marks', () => {
    const name = 'ระยะเวลาเฉลี่ยที่ใช้ในการส่งมอบ';
    const lines = wrapName(name);
    expect(lines.length).toBeGreaterThan(1);
    expect(lines.join('')).toBe(name);
    const ends = new Set<number>();
    let end = 0;
    for (const { segment } of new Intl.Segmenter('en', { granularity: 'word' }).segment(name)) {
      end += segment.length;
      ends.add(end);
    }
    let at = 0;
    for (const line of lines.slice(0, -1)) {
      at += line.length;
      expect(ends.has(at), `a line ends inside a word at ${at}`).toBe(true);
    }
    for (const line of lines) expect(line).not.toMatch(/^\p{M}/u);
    expect(widest(lines)).toBeLessThanOrEqual(NAME_EM);
  });

  it('breaks a Thai word that is too long on its own between characters, not inside one', () => {
    const word = 'สถาบันเทคโนโลยีปทุมวันนวัตกรรมการศึกษา'.repeat(2);
    const lines = wrapName(word);
    expect(lines.join('')).toBe(word);
    for (const line of lines) expect(line).not.toMatch(/^\p{M}/u);
    expect(widest(lines)).toBeLessThanOrEqual(NAME_EM);
  });

  it('keeps an emoji with its joiners', () => {
    const family = '👨‍👩‍👧‍👦';
    const lines = wrapName(family.repeat(14));
    expect(lines.join('')).toBe(family.repeat(14));
    for (const line of lines) expect(graphemes(line).every((g) => g === family)).toBe(true);
  });

  it('works without Intl.Segmenter, still never inside a character', () => {
    vi.stubGlobal('Intl', { ...Intl, Segmenter: undefined });
    const name = 'ระยะเวลาเฉลี่ยที่ใช้ในการส่งมอบ'.repeat(2);
    const lines = wrapName(name);
    expect(lines.join('')).toBe(name);
    for (const line of lines) expect(line).not.toMatch(/^\p{M}/u);
  });
});

describe('wide characters', () => {
  it('counts a Chinese, Japanese or Korean character as a whole em', () => {
    expect(lineWidth('部署频率')).toBeGreaterThanOrEqual(4);
    expect(lineWidth('デプロイ')).toBeGreaterThanOrEqual(4);
    expect(lineWidth('배포빈도')).toBeGreaterThanOrEqual(4);
  });

  it('wraps translated names to the line width', () => {
    for (const name of [
      'デプロイの頻度と復旧にかかる平均時間の推移',
      '部署频率和平均恢复时间的变化趋势分析',
      '배포 빈도와 평균 복구 시간의 변화 추이',
    ]) {
      const lines = wrapName(name);
      expect(lines.join('').replaceAll(' ', '')).toBe(name.replaceAll(' ', ''));
      expect(widest(lines), name).toBeLessThanOrEqual(NAME_EM);
    }
  });
});

describe('namesMargin', () => {
  it('grows with the longest line and with a swatch', () => {
    expect(namesMargin(['Target'], 0)).toBeLessThan(namesMargin(['Median lead time'], 0));
    expect(namesMargin(['Target'], 24)).toBeGreaterThan(namesMargin(['Target'], 0));
  });

  it('is as tall as the name with most lines', () => {
    expect(nameHeight(['A', 'Median lead time for changes'])).toBeGreaterThan(nameHeight(['A']));
  });
});

describe('capitals and pictographs', () => {
  it('counts a capital with a mark or in Cyrillic as wide as a capital W, not as a small letter', () => {
    for (const capitals of ['ЖЩЮШ', 'ÄÖÜ', 'ÉÀÇ']) {
      expect(lineWidth(capitals) / [...capitals].length, capitals).toBeGreaterThanOrEqual(0.82);
    }
  });

  it('keeps small letters narrower than capitals', () => {
    expect(lineWidth('жщюш')).toBeLessThan(lineWidth('ЖЩЮШ'));
  });

  it('counts a red heart, with or without its variation selector, as wide as an emoji', () => {
    expect(lineWidth('\u2764\ufe0f')).toBeGreaterThanOrEqual(1.2);
    expect(lineWidth('\u2764')).toBeGreaterThanOrEqual(1.2);
  });
});

describe('lineWidth', () => {
  it('counts wide capitals wider than narrow letters', () => {
    expect(lineWidth('WWWWWWWW')).toBeGreaterThan(lineWidth('iiiiiiii') * 2);
    expect(lineWidth('WWWWWWWW')).toBeGreaterThanOrEqual(8);
  });

  it('adds nothing for a mark on a letter', () => {
    expect(lineWidth('เ')).toBe(lineWidth('เ' + '่'));
  });
});
