// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { createChecker } from '../check';
import { kind } from './scatter';

interface Fs {
  readFileSync(path: URL, encoding: 'utf8'): string;
}
const fs = (
  globalThis as unknown as { process: { getBuiltinModule(id: 'node:fs'): Fs } }
).process.getBuiltinModule('node:fs');

function errorsOf(data: unknown) {
  const c = createChecker();
  const result = kind.check(data, c);
  return { result, errors: c.errors };
}

const many = (count: number, x = 0): [number, number][] =>
  Array.from({ length: count }, (_, i) => [x + i, i]);
const valid = {
  x: 'Lines changed',
  y: 'Hours to merge',
  groups: [{ name: 'Mobile app', dots: many(18) }],
};
const withGroups = (...groups: object[]) => errorsOf({ ...valid, groups }).errors;
const withDot = (dot: unknown) => withGroups({ name: 'Web', dots: [[1, 2], [2, 3], dot] });
const withNames = (...names: object[]) => errorsOf({ ...valid, names }).errors;
const name = (dot: number, group = 'Mobile app') => ({ group, dot, label: 'Offline mode' });
const tooMany = (got: number) =>
  `data.groups: at most 300 dots in all (got ${got}). Narrow the question, or use box-plot or heatmap. Don't send a sample of the dots`;
const noTrend =
  'data.trend: every dot has the same x, so there is no trend to draw. Set trend to false';

describe('scatter kind', () => {
  it('check_WhenTheGuideSampleIsChecked_ShouldAcceptIt', () => {
    const guide = fs.readFileSync(
      new URL('../../../../contracts/pictures/scatter.md', import.meta.url),
      'utf8',
    );
    const file = JSON.parse(/```json\n([\s\S]*?)\n```/.exec(guide)![1]!) as {
      kind: string;
      data: unknown;
    };
    expect(file.kind).toBe('scatter');
    expect(errorsOf(file.data).errors).toEqual([]);
  });

  it('check_WhenTheDataIsValid_ShouldReturnIt', () => {
    expect(errorsOf(valid)).toEqual({ result: valid, errors: [] });
  });

  it('check_WhenTheTextsAreAtTheirLimits_ShouldAcceptThem', () => {
    const data = {
      x: 'x'.repeat(40),
      y: 'y'.repeat(40),
      groups: [{ name: 'g'.repeat(20), highlight: true, dots: many(3) }],
      names: [{ group: 'g'.repeat(20), dot: 3, label: 'l'.repeat(24) }],
      trend: false,
    };
    expect(errorsOf(data).errors).toEqual([]);
  });

  it('check_WhenATextIsTooLong_ShouldReportIt', () => {
    expect(
      errorsOf({
        x: 'x'.repeat(41),
        y: 'y'.repeat(41),
        groups: [{ name: 'g'.repeat(21), dots: many(3) }],
        names: [{ group: 'g'.repeat(21), dot: 1, label: 'l'.repeat(25) }],
      }).errors,
    ).toEqual([
      'data.x: at most 40 characters (got 41)',
      'data.y: at most 40 characters (got 41)',
      'data.groups[0].name: at most 20 characters (got 21)',
      'data.names[0].group: at most 20 characters (got 21)',
      'data.names[0].label: at most 24 characters (got 25)',
    ]);
  });

  it('check_WhenThereAreNoneOrTooManyGroupsOrNames_ShouldRefuseThem', () => {
    const group = (n: number) => ({ name: `g${n}`, dots: many(3) });
    expect(withGroups()).toEqual(['data.groups: at least 1 item']);
    expect(withGroups(group(1), group(2), group(3))).toEqual([]);
    expect(withGroups(group(1), group(2), group(3), group(4))).toEqual([
      'data.groups: at most 3 items',
    ]);
    expect(withNames()).toEqual(['data.names: at least 1 item']);
    expect(withNames(...[1, 2, 3, 4, 5].map((d) => name(d)))).toEqual([]);
    expect(withNames(...[1, 2, 3, 4, 5, 6].map((d) => name(d)))).toEqual([
      'data.names: at most 5 items',
    ]);
  });

  it('check_WhenTheDotsInAllAreAtTheLimits_ShouldAcceptThem', () => {
    expect(withGroups({ name: 'a', dots: many(3) })).toEqual([]);
    expect(withGroups({ name: 'a', dots: many(300) })).toEqual([]);
    expect(withGroups({ name: 'a', dots: many(150) }, { name: 'b', dots: many(150) })).toEqual([]);
  });

  it('check_WhenThereAreTooFewOrTooManyDots_ShouldSayHowMany', () => {
    expect(withGroups({ name: 'a', dots: many(2) })).toEqual([
      'data.groups: at least 3 dots in all (got 2)',
    ]);
    expect(withGroups({ name: 'a', dots: many(301) })).toEqual([tooMany(301)]);
    expect(
      withGroups(
        { name: 'a', dots: many(101) },
        { name: 'b', dots: many(100) },
        { name: 'c', dots: many(100) },
      ),
    ).toEqual([tooMany(301)]);
  });

  it('check_WhenAGroupIsEmpty_ShouldAskForADot', () => {
    expect(withGroups({ name: 'a', dots: many(3) }, { name: 'b', dots: [] })).toEqual([
      'data.groups[1].dots: at least 1 item',
    ]);
  });

  it('check_WhenADotIsNotTwoNumbersInRange_ShouldReportIt', () => {
    expect(withDot([-1e12, 1e12])).toEqual([]);
    expect(withDot([1])).toEqual(['data.groups[0].dots[2]: at least 2 items']);
    expect(withDot([1, 2, 3])).toEqual(['data.groups[0].dots[2]: at most 2 items']);
    expect(withDot([1, null])).toEqual(['data.groups[0].dots[2][1]: expected a number']);
    expect(withDot([1, '2'])).toEqual(['data.groups[0].dots[2][1]: expected a number']);
    expect(withDot([-2e12, 2e12])).toEqual([
      'data.groups[0].dots[2][0]: at least -1000000000000',
      'data.groups[0].dots[2][1]: at most 1000000000000',
    ]);
  });

  it('check_WhenGroupsShareANameOrAHighlight_ShouldSayWhich', () => {
    const group = { name: 'Web', highlight: true, dots: many(3) };
    expect(withGroups(group, group)).toEqual([
      'data.groups[1].name: used by another group',
      'data.groups: at most one group can be highlighted',
    ]);
  });

  it('check_WhenANamePointsAtNoDot_ShouldSayWhy', () => {
    expect(withNames(name(1, 'Mobil app'))).toEqual([
      "data.names[0].group: no group called 'Mobil app'",
    ]);
    expect(withNames(name(0))).toEqual(['data.names[0].dot: at least 1']);
    expect(withNames(name(1.5))).toEqual(['data.names[0].dot: expected a whole number']);
    expect(withNames(name(18))).toEqual([]);
    expect(withNames(name(19))).toEqual(["data.names[0].dot: 'Mobile app' has 18 dots"]);
    expect(withNames(name(2), name(2))).toEqual(['data.names[1]: this dot already has a name']);
  });

  it('check_WhenEveryDotHasOneX_ShouldRefuseOnlyATrend', () => {
    const dots = [
      [5, 1],
      [5, 2],
      [5, 3],
    ];
    const data = { ...valid, groups: [{ name: 'Web', dots }] };
    expect(errorsOf(data).errors).toEqual([noTrend]);
    expect(errorsOf({ ...data, trend: true }).errors).toEqual([noTrend]);
    expect(errorsOf({ ...data, trend: false }).errors).toEqual([]);
  });

  it('check_WhenTheXValuesDifferOnlyByFloatNoise_ShouldRefuseATrendAsForOneX', () => {
    const dots = [
      [0.3, 1],
      [0.1 + 0.2, 2],
      [0.3, 3],
    ];
    const data = { ...valid, groups: [{ name: 'Web', dots }] };
    expect(errorsOf(data).errors).toEqual([noTrend]);
    expect(errorsOf({ ...data, trend: true }).errors).toEqual([noTrend]);
    expect(errorsOf({ ...data, trend: false }).errors).toEqual([]);
  });

  it('check_WhenThereAreSeveralFaults_ShouldReportEachOne', () => {
    const { result, errors } = errorsOf({
      groups: [
        { name: 'Web', highlight: true, dots: [[1, 1]] },
        { name: 'Web', highlight: true, dots: [[1, 2]] },
      ],
      names: [name(2, 'Web'), name(1, 'Search')],
      extra: 1,
    });
    expect(result).toBeUndefined();
    expect(errors).toEqual([
      'data.extra: unknown field',
      'data.x: required',
      'data.y: required',
      'data.groups[1].name: used by another group',
      'data.groups: at most one group can be highlighted',
      'data.groups: at least 3 dots in all (got 2)',
      "data.names[0].dot: 'Web' has 1 dot",
      "data.names[1].group: no group called 'Search'",
    ]);
  });

  it('check_WhenTheDataIsNotAnObject_ShouldSayOnlyThat', () => {
    expect(errorsOf(null).errors).toEqual(['data: expected an object']);
  });
});
