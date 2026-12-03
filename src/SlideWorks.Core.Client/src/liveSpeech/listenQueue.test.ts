import { describe, expect, it } from 'vitest';
import {
  chunkText,
  createListenQueue,
  isListenable,
  queuedLineOf,
  segmentByCodePoints,
  segmentPrefix,
  showsListen,
  type ListenLine,
} from './listenQueue';

function line(over: Partial<ListenLine> = {}): ListenLine {
  return {
    seq: 1,
    kind: 'final',
    lang: 'th',
    from: 'en',
    text: 'สวัสดี',
    translated: true,
    ...over,
  };
}

function queued(seq: number, chunks: string[] = [`line ${seq}`]) {
  return { seq, lang: 'th', chunks };
}

describe('listenQueue', () => {
  it('next_WhenFourLinesWait_ShouldReturnNewestAndSkipThree', () => {
    const q = createListenQueue();
    [1, 2, 3, 4].forEach((s) => q.push(queued(s)));
    const got = q.next();
    expect(got?.line.seq).toBe(4);
    expect(got?.skipped).toBe(3);
    expect(q.waiting()).toBe(0);
  });

  it('next_WhenThreeWait_ShouldReturnOldest', () => {
    const q = createListenQueue();
    [1, 2, 3].forEach((s) => q.push(queued(s)));
    expect(q.next()).toEqual({ line: queued(1), skipped: 0 });
    expect(q.waiting()).toBe(2);
    expect(q.newest()?.seq).toBe(3);
  });

  it('push_WhenLineOver200Chars_ShouldKeepOneEntryWithChunks', () => {
    const text = `${'First sentence here. '.repeat(6)}${'Second one follows now. '.repeat(6)}`;
    expect(text.length).toBeGreaterThan(200);
    const q = createListenQueue();
    q.push(queuedLineOf(line({ text, lang: 'en', from: 'th' })));
    expect(q.waiting()).toBe(1);
    const chunks = q.newest()!.chunks;
    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks.every((c) => c.length <= 200)).toBe(true);
    expect(chunks.join(' ')).toBe(text.trim());
  });

  it('next_WhenLongLineAndFourLinesWait_ShouldCountLinesNotChunks', () => {
    const q = createListenQueue();
    q.push(queued(1, ['a', 'b', 'c', 'd', 'e']));
    q.push(queued(2));
    q.push(queued(3));
    expect(q.next()?.skipped).toBe(0);
    q.push(queued(4));
    q.push(queued(5));
    const got = q.next();
    expect(got?.skipped).toBe(3);
    expect(got?.line.seq).toBe(5);
  });

  it('push_WhenRevisionOfQueuedSeq_ShouldReplaceInPlace', () => {
    const q = createListenQueue();
    q.push(queued(1));
    q.push(queued(2));
    q.push(queued(1, ['revised']));
    expect(q.waiting()).toBe(2);
    expect(q.next()?.line.chunks).toEqual(['revised']);
  });

  it('next_WhenEmpty_ShouldReturnNullAndClearEmpties', () => {
    const q = createListenQueue();
    expect(q.next()).toBeNull();
    expect(q.newest()).toBeNull();
    q.push(queued(1));
    q.clear();
    expect(q.waiting()).toBe(0);
  });

  it('chunkText_WhenLatinInsideThaiAtTheSplit_ShouldNotSplitInsideTheLatinToken', () => {
    const thai = 'ฉันใช้เว็บไซต์ example.com และเวอร์ชัน 3.5 ทุกวัน ';
    const text = `${thai.repeat(6)}ตอนนี้ใช้ Wi-Fi.Fast ได้ดี. จบแล้วครับ.`;
    const chunks = chunkText(text);
    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks.every((c) => !c.endsWith('example.') && !c.endsWith('3.'))).toBe(true);
    expect(chunks.join(' ').replace(/\s+/g, ' ')).toBe(text.replace(/\s+/g, ' ').trim());
  });
});

describe('chunkText splitting', () => {
  it('chunkText_WhenNonTerminalPeriodBeforeSentenceEnd_ShouldSplitAfterToday', () => {
    const second = `${'This long second sentence keeps going '.repeat(4) + 'and going on and on '}until it ends.`;
    const first = 'Visit example.com today.';
    expect(first.length + second.length).toBeGreaterThan(200);
    expect(second.length).toBeLessThanOrEqual(200);
    expect(chunkText(`${first} ${second}`)).toEqual([first, second]);
  });

  it('chunkText_WhenVersionNumberInsideSentence_ShouldKeepItWhole', () => {
    const text = `Use version 3.5 now. ${'x'.repeat(190)}.`;
    expect(chunkText(text)).toEqual(['Use version 3.5 now.', `${'x'.repeat(190)}.`]);
  });

  it('chunkText_WhenLongThaiWithNoSpacesOrEnds_ShouldHardSplitAtMost200OnGraphemes', () => {
    const word = 'กรุงเทพมหานคร👨‍👩‍👧สวัสดี';
    const text = word.repeat(40);
    const chunks = chunkText(text);
    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks.every((c) => c.length <= 200)).toBe(true);
    expect(chunks.join('')).toBe(text);
    const seg = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
    const count = (t: string) => [...seg.segment(t)].length;
    expect(chunks.reduce((n, c) => n + count(c), 0)).toBe(count(text));
    expect(chunks.every((c) => !/^[\p{M}\u200d]/u.test(c))).toBe(true);
  });
});

describe('segmentPrefix fallback', () => {
  it('segmentPrefix_WhenNoIntlSegmenter_ShouldCutAtMost200WithoutSplittingMarksOrPairs', () => {
    // Thai consonant + vowel/tone marks, and an astral character (surrogate pair).
    const unit = 'กี้นํ้า𠮷';
    let rest = unit.repeat(60);
    const original = rest;
    const chunks: string[] = [];
    while (rest.length > 0) {
      const head = segmentPrefix(rest, segmentByCodePoints);
      chunks.push(head);
      rest = rest.slice(head.length);
    }
    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks.every((c) => c.length <= 200)).toBe(true);
    expect(chunks.join('')).toBe(original);
    expect(chunks.every((c) => !/^\p{M}/u.test(c))).toBe(true);
    expect(chunks.every((c) => !/[\ud800-\udbff]$/.test(c) && !/^[\udc00-\udfff]/.test(c))).toBe(
      true,
    );
  });

  it('segmentByCodePoints_ShouldJoinMarksToTheirBase', () => {
    expect(segmentByCodePoints('กี้a')).toEqual(['กี้', 'a']);
    expect(segmentByCodePoints('𠮷')).toEqual(['𠮷']);
  });
});

describe('listen rules', () => {
  it('isListenable_WhenLineSpokenInGuestLanguage_ShouldBeFalse', () => {
    expect(isListenable(line({ lang: 'th', from: 'th' }), 'th')).toBe(false);
    expect(isListenable(line(), 'th')).toBe(true);
  });

  it('isListenable_WhenPartial_ShouldBeFalse', () => {
    expect(isListenable(line({ kind: 'partial' }), 'th')).toBe(false);
    expect(isListenable(line({ translated: false }), 'th')).toBe(false);
    expect(isListenable(line({ lang: 'en' }), 'th')).toBe(false);
  });

  it('showsListen_WhenOnlySpokenLanguageIsGuests_ShouldBeFalse', () => {
    expect(showsListen(['th'], 'th')).toBe(false);
    expect(showsListen([], 'th')).toBe(false);
    expect(showsListen(['en'], null)).toBe(false);
  });

  it('showsListen_WhenMixedTalk_ShouldBeTrue', () => {
    expect(showsListen(['en', 'th'], 'th')).toBe(true);
    expect(showsListen(['en'], 'th')).toBe(true);
  });
});
