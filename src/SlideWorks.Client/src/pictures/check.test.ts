import { describe, expect, it } from 'vitest';
import { createChecker } from './check';

describe('Checker', () => {
  it('run_WhenTheDataIsValid_ShouldReturnItAndReportNothing', () => {
    const c = createChecker();
    const rule = c.object({
      name: c.text(10),
      size: c.whole(1, 5),
      tags: c.list(1, 2, c.oneOf(['a', 'b'])),
      note: c.optional(c.text(10)),
      none: c.nullable(c.bool),
    });
    expect(c.run(rule, { name: 'Harbour', size: 3, tags: ['a'], none: null })).toEqual({
      name: 'Harbour',
      size: 3,
      tags: ['a'],
      none: null,
    });
    expect(c.errors).toEqual([]);
  });

  it('run_WhenAKeyIsUnknownDeepInTheData_ShouldReportItsFullPath', () => {
    const c = createChecker();
    const rule = c.object({ rows: c.list(1, 5, c.object({ label: c.text(24) })) });
    c.run(rule, { rows: [{ label: 'a' }, { label: 'b' }, { label: 'c', colour: 'red' }] });
    expect(c.errors).toEqual(['data.rows[2].colour: unknown field']);
  });

  it('run_WhenSeveralThingsAreWrong_ShouldReportEveryOne', () => {
    const c = createChecker();
    const rule = c.object({
      label: c.text(5),
      count: c.whole(1, 9),
      kind: c.oneOf(['x', 'y']),
      rows: c.list(2, 3, c.number()),
    });
    c.run(rule, { label: 'far too long', count: 2.5, kind: 'z', rows: [1], extra: 1 });
    expect(c.errors).toEqual([
      'data.extra: unknown field',
      'data.label: at most 5 characters (got 12)',
      'data.count: expected a whole number',
      "data.kind: expected one of 'x', 'y' (got 'z')",
      'data.rows: at least 2 items',
    ]);
  });

  it('run_WhenARequiredKeyIsMissing_ShouldSayRequired', () => {
    const c = createChecker();
    c.run(c.object({ label: c.text(5), note: c.optional(c.text(5)) }), {});
    expect(c.errors).toEqual(['data.label: required']);
  });

  it('run_WhenANumberIsOutOfRange_ShouldSayAtLeastOrAtMost', () => {
    const c = createChecker();
    c.run(c.object({ low: c.number(0, 10), high: c.whole(1, 3) }), { low: -1, high: 4 });
    expect(c.errors).toEqual(['data.low: at least 0', 'data.high: at most 3']);
  });

  it('run_WhenTextBreaksTheLineRules_ShouldSayWhy', () => {
    const c = createChecker();
    c.run(c.object({ one: c.text(20), many: c.text(20, { lines: true }), empty: c.text(5) }), {
      one: 'a\nb',
      many: 'a\tb',
      empty: '  ',
    });
    expect(c.errors).toEqual([
      'data.one: line breaks are not allowed here',
      'data.many: control characters are not allowed',
      'data.empty: must not be empty',
    ]);
  });

  it('run_WhenTextHasLineBreaksWhereAllowed_ShouldAcceptThem', () => {
    const c = createChecker();
    expect(c.run(c.text(20, { lines: true }), 'a\nb')).toBe('a\nb');
  });

  it('image_WhenTheNameHasAFolderOrAnUnknownType_ShouldRefuseIt', () => {
    const c = createChecker();
    const rule = c.object({ a: c.image, b: c.image, c: c.image });
    expect(c.run(rule, { a: 'shot.png', b: 'dir/shot.png', c: 'shot.gif' })).toBeUndefined();
    expect(c.errors.map((error) => error.split(':')[0])).toEqual(['data.b', 'data.c']);
  });

  it('icon_WhenTheNameIsNotInTheSet_ShouldRefuseIt', () => {
    const c = createChecker();
    c.run(c.object({ icon: c.icon }), { icon: 'no-such-icon' });
    expect(c.errors).toEqual(["data.icon: unknown icon 'no-such-icon'"]);
  });

  it('fail_WhenAKindReportsAFieldRule_ShouldKeepItBesideTheShapeErrors', () => {
    const c = createChecker();
    c.run(c.object({ a: c.text(1) }), { a: 'ab' });
    c.fail('data.b', 'not allowed with GET');
    expect(c.errors).toEqual([
      'data.a: at most 1 characters (got 2)',
      'data.b: not allowed with GET',
    ]);
    expect(c.ok()).toBe(false);
  });

  it('run_WhenAnOptionalFieldIsNull_ShouldTreatItAsAbsent', () => {
    const c = createChecker();
    const rule = c.object({ note: c.optional(c.text(5)), name: c.text(5) });
    expect(c.run(rule, { note: null, name: 'Sam' })).toEqual({ name: 'Sam' });
    expect(c.errors).toEqual([]);
  });

  it('run_WhenARequiredFieldIsNull_ShouldSayRequired', () => {
    const c = createChecker();
    c.run(c.object({ name: c.text(5) }), { name: null });
    expect(c.errors).toEqual(['data.name: required']);
  });

  it('run_WhenAKeyIsAnObjectBuiltInName_ShouldRefuseItAsUnknown', () => {
    const c = createChecker();
    c.run(c.object({ label: c.text(5) }), { label: 'a', constructor: 1, toString: 2 });
    expect(c.errors).toEqual(['data.constructor: unknown field', 'data.toString: unknown field']);
  });

  it('run_WhenAListIsTooShort_ShouldStillReportTheErrorsOfItsItems', () => {
    const c = createChecker();
    c.run(c.object({ rows: c.list(3, 5, c.text(2)) }), { rows: ['abc'] });
    expect(c.errors).toEqual([
      'data.rows: at least 3 items',
      'data.rows[0]: at most 2 characters (got 3)',
    ]);
  });

  it('run_WhenAListIsTooLong_ShouldNotWalkItsItems', () => {
    const c = createChecker();
    c.run(c.object({ rows: c.list(1, 2, c.text(2)) }), { rows: ['abc', 'abc', 'abc'] });
    expect(c.errors).toEqual(['data.rows: at most 2 items']);
  });

  it('run_WhenAnUnknownNameIsLong_ShouldEchoFortyCharactersAndEscapeLineBreaks', () => {
    const c = createChecker();
    const long = 'k'.repeat(45);
    c.run(c.object({}), { [long]: 1, 'a\nb\u0000': 2 });
    expect(c.errors).toEqual([
      `data.${'k'.repeat(40)}…: unknown field`,
      'data.a\\nb\\u0000: unknown field',
    ]);
  });

  it('oneOf_WhenTheValueIsLongOrHasALineBreak_ShouldEchoItTheWayTheServerDoes', () => {
    const c = createChecker();
    c.run(c.object({ a: c.oneOf(['x']) }), { a: 'p\nq' });
    expect(c.errors).toEqual(["data.a: expected one of 'x' (got 'p\\nq')"]);
  });

  it('icon_WhenTheNameIsNearOneInTheSet_ShouldSuggestIt', () => {
    const c = createChecker();
    c.run(c.object({ icon: c.icon }), { icon: 'chek' });
    expect(c.errors).toHaveLength(1);
    expect(c.errors[0]).toMatch(/^data\.icon: unknown icon 'chek'; did you mean 'check'/);
  });

  it('run_WhenAnOptionalNullableFieldIsNull_ShouldKeepTheNull', () => {
    const c = createChecker();
    const rule = c.object({ note: c.optional(c.nullable(c.text(5))), name: c.text(5) });
    expect(c.run(rule, { note: null, name: 'Sam' })).toEqual({ note: null, name: 'Sam' });
    expect(c.run(rule, { name: 'Sam' })).toEqual({ name: 'Sam' });
    expect(c.errors).toEqual([]);
  });

  it.each([
    ['zero-width spaces', '\u200b\u200b'],
    ['a joiner and a byte order mark', '\u200d\ufeff'],
    ['a word joiner among spaces', ' \u2060 '],
  ])('text_WhenItIsOnly%s_ShouldBeRefusedAsEmpty', (_name, text) => {
    const c = createChecker();
    c.run(c.text(5), text);
    expect(c.errors).toEqual(['data: must not be empty']);
  });
});
