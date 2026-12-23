// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { createChecker } from '../check';
import { bodySize, kind, wrappedLines } from './api';

interface Fs {
  readFileSync(path: URL, encoding: 'utf8'): string;
}
const fs = (
  globalThis as unknown as { process: { getBuiltinModule(id: 'node:fs'): Fs } }
).process.getBuiltinModule('node:fs');

const valid = { method: 'POST', path: '/v2/rates', status: 200, response: '{}' };

function errorsOf(data: unknown) {
  const c = createChecker();
  const result = kind.check(data, c);
  return { result, errors: c.errors };
}

describe('api kind', () => {
  it('check_WhenTheGuideSampleIsChecked_ShouldAcceptIt', () => {
    const guide = fs.readFileSync(
      new URL('../../../../contracts/pictures/api.md', import.meta.url),
      'utf8',
    );
    const sample = /```json\n([\s\S]*?)\n```/.exec(guide)![1];
    const file = JSON.parse(sample) as { kind: string; data: unknown };
    expect(file.kind).toBe('api');
    expect(errorsOf(file.data).errors).toEqual([]);
  });

  it('check_WhenTheDataIsValid_ShouldReturnIt', () => {
    expect(errorsOf(valid)).toEqual({ result: valid, errors: [] });
  });

  it('check_WhenARequestIsGivenWithGet_ShouldRefuseIt', () => {
    const { result, errors } = errorsOf({ ...valid, method: 'GET', request: '{}' });
    expect(result).toBeUndefined();
    expect(errors).toEqual(['data.request: not allowed with GET']);
  });

  it('check_WhenAKeyIsUnknown_ShouldReportItsPath', () => {
    expect(errorsOf({ ...valid, header: 'x' }).errors).toEqual(['data.header: unknown field']);
  });

  it('check_WhenTheLimitsAreBroken_ShouldReportEachOne', () => {
    const { errors } = errorsOf({
      method: 'TRACE',
      path: 'p'.repeat(81),
      request: 'r'.repeat(601),
      status: 99,
      response: 'x'.repeat(901),
      note: 'n'.repeat(81),
    });
    expect(errors).toEqual([
      "data.method: expected one of 'GET', 'POST', 'PUT', 'PATCH', 'DELETE' (got 'TRACE')",
      'data.path: at most 80 characters (got 81)',
      'data.request: at most 600 characters (got 601)',
      'data.status: at least 100',
      'data.response: at most 900 characters (got 901)',
      'data.note: at most 80 characters (got 81)',
    ]);
  });

  it('check_WhenTheDataIsNotAnObject_ShouldSayExpectedAnObject', () => {
    expect(errorsOf([]).errors).toEqual(['data: expected an object']);
  });

  it('bodySize_WhenTheBodiesAreShort_ShouldGrowToTheLargestSize', () => {
    expect(bodySize(800, 500, [{ hasTrail: false, body: '{ "a": 1 }' }])).toBe(32);
  });

  it('bodySize_WhenTheBodiesAreLong_ShouldNeverGoUnder20', () => {
    const body = Array.from({ length: 40 }, () => 'a long line of text '.repeat(6)).join('\n');
    expect(bodySize(800, 500, [{ hasTrail: false, body }])).toBe(20);
  });

  it('bodySize_WhenOneBodyIsLonger_ShouldGiveBothTheSizeThatSuitsTheLongerOne', () => {
    const short = { hasTrail: false, body: '{}' };
    const long = {
      hasTrail: false,
      body: Array.from({ length: 9 }, () => 'x'.repeat(40)).join('\n'),
    };
    expect(bodySize(800, 500, [short, long])).toBe(bodySize(800, 500, [long]));
    expect(bodySize(800, 500, [long])).toBeLessThan(bodySize(800, 500, [short]));
  });

  it('wrappedLines_WhenLinesAreLongOrBreakAtSpaces_ShouldCountTheRowsTheyTake', () => {
    expect(wrappedLines('abc\ndef', 10)).toBe(2);
    expect(wrappedLines('abcdefghij', 4)).toBe(3);
    expect(wrappedLines('aaa bbb ccc', 7)).toBe(2);
  });

  it('wrappedLines_WhenTheTextIsJapaneseOrChinese_ShouldCountEachCharacterAsTwoColumns', () => {
    // Ten wide characters are twenty columns: two rows at ten columns, as codeFit counts them.
    expect(wrappedLines('あいうえおかきくけこ', 10)).toBe(2);
    expect(wrappedLines('你好你好你好', 6)).toBe(2);
    expect(wrappedLines('你好你好你好', 12)).toBe(1);
  });
});
