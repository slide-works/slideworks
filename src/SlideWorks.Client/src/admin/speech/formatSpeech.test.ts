import { describe, expect, it } from 'vitest';
import { formatBytes, formatMs } from './formatSpeech';

describe('formatBytes', () => {
  it.each([
    [1807522, '1.7 MB'],
    [670576784, '640 MB'],
    [3 * 1024 * 1024 * 1024, '3.0 GB'],
    [2048, '2 KB'],
  ])('formatBytes_When%dBytes_ShouldSay%s', (bytes, text) => {
    expect(formatBytes(bytes)).toBe(text);
  });
});

describe('formatMs', () => {
  it('formatMs_WhenNull_ShouldShowDash', () => {
    expect(formatMs(null)).toBe('—');
  });

  it('formatMs_WhenNumber_ShouldShowMilliseconds', () => {
    expect(formatMs(240)).toBe('240 ms');
  });
});
