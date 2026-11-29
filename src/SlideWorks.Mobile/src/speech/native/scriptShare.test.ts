import { describe, expect, it } from 'vitest';
import { scriptConfidence } from './scriptShare';

describe('scriptConfidence', () => {
  it('ScriptConfidence_WhenEnglishTextInLatin_ShouldBeOneWithFourTokens', () => {
    expect(scriptConfidence('en', 'hello there, 2 friends', 5)).toBe(1);
  });
  it('ScriptConfidence_WhenFewTokens_ShouldScaleDown', () => {
    expect(scriptConfidence('th', 'สวัสดี', 2)).toBe(0.5);
  });
  it('ScriptConfidence_WhenThaiDecoderHearsLatin_ShouldBeLow', () => {
    expect(scriptConfidence('th', 'hello ครับ', 8)).toBeLessThan(0.5);
  });
  it('ScriptConfidence_WhenNoLetters_ShouldBeZero', () => {
    expect(scriptConfidence('en', ' 12 ', 4)).toBe(0);
  });
  it('ScriptConfidence_WhenLanguageUnknown_ShouldThrow', () => {
    expect(() => scriptConfidence('xx', 'a', 4)).toThrow();
  });
});
