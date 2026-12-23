// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { createChecker } from '../check';
import { kind } from './code';
import { sampleOf } from './screens/guide.helpers';

const valid = { text: 'var a = 1;\nvar b = 2;', language: 'csharp' };

function check(data: unknown) {
  const c = createChecker();
  const result = kind.check(data, c);
  return { result, errors: c.errors };
}

const lines = (count: number, width = 10) =>
  Array.from({ length: count }, () => 'x'.repeat(width)).join('\n');

describe('code kind', () => {
  it('check_WhenTheGuideSampleIsChecked_ShouldAcceptIt', () => {
    const file = sampleOf('code');
    expect(file.kind).toBe('code');
    expect(check(file.data).errors).toEqual([]);
  });

  it('check_WhenTheDataIsValid_ShouldReturnIt', () => {
    const full = { ...valid, file: 'A.cs', label: 'Before', added: [2], removed: [1] };
    expect(check(full)).toEqual({ result: full, errors: [] });
  });

  it('check_WhenTheMostIsGiven_ShouldAcceptTwelveLinesOf110Columns', () => {
    expect(check({ text: lines(12, 110), language: 'text' }).errors).toEqual([]);
  });

  it('check_WhenThereIsBeforeAndAfter_ShouldAcceptTwelveLinesOf50ColumnsEachSide', () => {
    const side = { text: lines(12, 50), language: 'text' };
    expect(check({ ...side, after: side }).errors).toEqual([]);
  });

  it('check_WhenTheCodeIsTooWide_ShouldSayHowMuchThereIs', () => {
    expect(check({ text: lines(3, 111), language: 'text' }).errors).toEqual([
      'data.text: too much code for this picture: 3 lines, longest 111 characters',
    ]);
  });

  it('check_WhenTheCodeIsTooWideOnTheAfterSideOnly_ShouldNameThatSide', () => {
    expect(check({ ...valid, after: { text: lines(2, 51), language: 'text' } }).errors).toEqual([
      'data.after.text: too much code for this picture: 2 lines, longest 51 characters',
    ]);
  });

  it('check_WhenChineseOrJapaneseCharactersAreCounted_ShouldCountEachAsTwoColumns', () => {
    expect(check({ text: '日'.repeat(55), language: 'text' }).errors).toEqual([]);
    expect(check({ text: '日'.repeat(56), language: 'text' }).errors).toEqual([
      'data.text: too much code for this picture: 1 lines, longest 112 characters',
    ]);
  });

  it('check_WhenThereAre13Lines_ShouldRefuseThem', () => {
    expect(check({ text: lines(13), language: 'text' }).errors).toEqual([
      'data.text: at most 12 lines (got 13)',
    ]);
  });

  it('check_WhenATabIsUsed_ShouldAskForSpaces', () => {
    expect(check({ text: 'a\n\tb', language: 'text', file: 'a\tb' }).errors).toEqual([
      'data.text: use spaces, not tabs',
      'data.file: use spaces, not tabs',
    ]);
  });

  it('check_WhenFocusIsGivenWithAfter_ShouldRefuseIt', () => {
    expect(check({ ...valid, after: valid, focus: [{ from: 1, to: 1 }] }).errors).toEqual([
      'data.focus: not allowed with after',
    ]);
  });

  it('check_WhenFocusIsOutOfOrOverTheLines_ShouldRefuseEachAtItsPath', () => {
    expect(
      check({
        ...valid,
        focus: [
          { from: 2, to: 1 },
          { from: 1, to: 3 },
          { from: 3, to: 3 },
        ],
      }).errors,
    ).toEqual([
      'data.focus[0].to: at least 2',
      'data.focus[1].to: at most 2 (the number of lines)',
      'data.focus[2].from: at most 2 (the number of lines)',
      'data.focus[2].to: at most 2 (the number of lines)',
    ]);
  });

  it('check_WhenAddedOrRemovedPointsPastTheLastLine_ShouldRefuseIt', () => {
    expect(check({ ...valid, added: [3], after: { ...valid, removed: [1, 4] } }).errors).toEqual([
      'data.added[0]: at most 2 (the number of lines)',
      'data.after.removed[1]: at most 2 (the number of lines)',
    ]);
  });

  it('check_WhenTheLimitsAreBroken_ShouldReportEachOneAtItsPath', () => {
    const { errors } = check({
      text: valid.text,
      language: 'cobol',
      file: 'f'.repeat(61),
      label: 'l'.repeat(25),
      added: [0],
      removed: [13],
      focus: [],
    });
    expect(errors).toEqual([
      "data.language: expected one of 'csharp', 'typescript', 'javascript', 'tsx', 'json', 'yaml', 'sql', 'bash', 'python', 'go', 'java', 'kotlin', 'scala', 'swift', 'rust', 'html', 'css', 'text' (got 'cobol')",
      'data.file: at most 60 characters (got 61)',
      'data.label: at most 24 characters (got 25)',
      'data.added[0]: at least 1',
      'data.removed[0]: at most 12',
      'data.focus: at least 1 item',
    ]);
  });

  it('check_WhenAKeyIsUnknownOrMissing_ShouldNameIt', () => {
    expect(check({ ...valid, theme: 'dark' }).errors).toEqual(['data.theme: unknown field']);
    expect(check({ text: 'a' }).errors).toEqual(['data.language: required']);
    expect(check({ ...valid, after: { ...valid, after: valid } }).errors).toEqual([
      'data.after.after: unknown field',
    ]);
  });
});
