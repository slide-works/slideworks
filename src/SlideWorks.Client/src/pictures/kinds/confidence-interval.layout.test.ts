// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { ConfidenceIntervalData } from './confidence-interval';
import { layoutInterval, rangeMiddle, scaleEnds } from './confidence-interval/layout';
import { resultOf } from './confidence-interval/result';
import { wordsOf, writtenRows } from './confidence-interval/words';

const row = (low: number, high: number, effect = (low + high) / 2) => ({
  label: 'Phone',
  n: 16400,
  effect,
  low,
  high,
});
const data = (
  rows: ConfidenceIntervalData['rows'],
  fields: Partial<ConfidenceIntervalData> = {},
): ConfidenceIntervalData => ({
  unit: 'pts',
  of: 'people',
  period: '14 days',
  better: 'up',
  rows,
  ...fields,
});

describe('confidence-interval result', () => {
  it('resultOf_WhenTheRangeIsOnOneSideOfZero_ShouldSayWhichIsGood', () => {
    expect(resultOf(row(1, 2), 'up')).toBe('better');
    expect(resultOf(row(1, 2), 'down')).toBe('worse');
    expect(resultOf(row(-2, -1), 'up')).toBe('worse');
    expect(resultOf(row(-2, -1), 'down')).toBe('better');
  });

  it('resultOf_WhenTheRangeCrossesOrTouchesZero_ShouldSayNoClearChange', () => {
    for (const better of ['up', 'down'] as const) {
      expect(resultOf(row(-1, 1), better)).toBe('none');
      expect(resultOf(row(0, 2), better)).toBe('none');
      expect(resultOf(row(-2, 0), better)).toBe('none');
    }
  });

  it('writtenRows_WhenLowIsJustAboveZero_ShouldSayBetterAndNotWriteItAsZero', () => {
    const [written] = writtenRows(data([row(0.004, 2.7, 1.3)]));
    expect(written).toMatchObject({ range: '+0.004 to +2.700', verdict: 'Better' });
  });

  it('writtenRows_WhenLowIsTooSmallToWrite_ShouldStillGoByTheNumberSent', () => {
    expect(writtenRows(data([row(1e-9, 2.7, 1.3)]))[0]!.verdict).toBe('Better');
    expect(writtenRows(data([row(-1e-9, 2.7, 1.3)]))[0]!.verdict).toBe('No clear change');
  });

  it('wordsOf_WhenRowsAreSent_ShouldHoldEveryNumber', () => {
    expect(wordsOf(data([row(1.7, 3.5, 2.6)], { level: 99.9 }))).toBe(
      '14 days. Bars show the 99.9% confidence interval. Phone, 16,400 people: +2.6 pts, +1.7 to +3.5, Better.',
    );
  });

  it('wordsOf_WhenANumberIsTooSmallToWrite_ShouldHoldItInFullAndNotAsZero', () => {
    expect(wordsOf(data([row(1e-7, 2e-7, 1.5e-7)]))).toContain(
      ': +0.00000015 pts, +0.0000001 to +0.0000002, Better.',
    );
  });

  it('wordsOf_WhenTwoNumbersAreClose_ShouldNotWriteThemTheSame', () => {
    expect(wordsOf(data([row(-1_249_999, 1_249_999, 1_234_567)]))).toContain(
      ': +1,234,567 pts, −1,249,999 to +1,249,999, No clear change.',
    );
  });
});

describe('confidence-interval scale', () => {
  it('scaleEnds_WhenEveryRowIsOnOneSide_ShouldKeepRoomOnTheOtherSideOfZero', () => {
    expect(scaleEnds([row(1, 4)])).toEqual([-0.6, 4]);
    expect(scaleEnds([row(-4, -1)])).toEqual([-4, 0.6]);
  });

  it('scaleEnds_WhenBothSidesAreLong_ShouldEndAtTheValues', () => {
    expect(scaleEnds([row(-3, 4)])).toEqual([-3, 4]);
  });

  it('rangeMiddle_WhenTheWordsWouldCrossZero_ShouldMoveThemToOneSide', () => {
    const at = { zero: 500, half: 60, from: 100, to: 900 };
    expect(rangeMiddle(row(-1, 2), { ...at, mid: 520 })).toBe(572);
    expect(rangeMiddle(row(-2, 1), { ...at, mid: 480 })).toBe(428);
    expect(rangeMiddle(row(1, 2), { ...at, mid: 700 })).toBe(700);
  });

  it('rangeMiddle_WhenABarIsOnOneSideAndThatSideHasNoRoom_ShouldNotWriteOnTheOtherSide', () => {
    const at = { zero: 150, half: 60, from: 100, to: 900, mid: 110 };
    expect(rangeMiddle(row(-2, -1.9), at)).toBeUndefined();
    expect(rangeMiddle(row(-2, 0), at)).toBeUndefined();
    expect(rangeMiddle(row(0, 2), { ...at, zero: 850, to: 900, mid: 890 })).toBeUndefined();
  });

  it('rangeMiddle_WhenABarCrossesZeroAndOneSideHasNoRoom_ShouldUseTheOtherOrGiveNothing', () => {
    const at = { zero: 150, half: 60, from: 100, mid: 140 };
    expect(rangeMiddle(row(-0.2, 0.1), { ...at, to: 900 })).toBe(222);
    expect(rangeMiddle(row(-0.2, 0.1), { ...at, to: 200 })).toBeUndefined();
  });
});

describe('confidence-interval layout', () => {
  const eight = Array.from({ length: 8 }, () => row(1.7, 3.5));
  const lay = (d: ConfidenceIntervalData, width = 1680, height = 580) =>
    layoutInterval(d, width, height, 'sans-serif');

  it('layoutInterval_WhenRowsAreTall_ShouldPutTheResultUnderTheEffectAndCapTheRow', () => {
    const layout = lay(data([row(1.7, 3.5)]))!;
    expect(layout.rowHeight).toBe(104);
    expect(layout.type.stacked).toBe(true);
    // The one row and its scale are in the middle of the slot.
    expect(layout.top - 112).toBeCloseTo(580 - 98 - layout.bottom);
  });

  it('layoutInterval_WhenRowsAreShort_ShouldPutTheResultBesideTheEffect', () => {
    expect(lay(data(eight))!.type.stacked).toBe(false);
  });

  it('layoutInterval_WhenEveryRowIsAtOneEnd_ShouldKeepZeroInsideThePlot', () => {
    const layout = lay(data([row(100, 101)]), 820, 620)!;
    expect(layout.zero - layout.left).toBeGreaterThanOrEqual(0.13 * (layout.right - layout.left));
  });

  it('layoutInterval_WhenABarIsAtOneEndOfANarrowPlot_ShouldKeepItsWordsOnItsOwnSide', () => {
    const rows = [row(-2, -1.9), row(3.9, 4)];
    const layout = lay(data(rows), 820, 620)!;
    expect(layout.rangeX[0]!).toBeLessThan(layout.zero);
    expect(layout.rangeX[1]!).toBeGreaterThan(layout.zero);
  });

  it('layoutInterval_WhenEightRowsAreInAColumn_ShouldPlaceThem', () => {
    expect(lay(data(eight), 820, 620)).toBeDefined();
  });

  it('layoutInterval_WhenTheScaleHasHardlyALength_ShouldPlaceEverythingInside', () => {
    for (const [low, high] of [
      [0.3, 0.1 + 0.2],
      [1e-7, 2e-7],
      [-5e-324, 0],
      [0, 5e-324],
      [-1e-300, 1e-300],
    ] as const) {
      const layout = lay(data([row(low, high, low)]))!;
      const xs = [
        layout.x(low),
        layout.x(high),
        layout.zero,
        layout.noChangeX,
        ...layout.rangeX,
        ...layout.ticks.map((t) => t.x),
      ];
      for (const at of xs) {
        expect(at, `${low} to ${high}`).toBeGreaterThanOrEqual(0);
        expect(at, `${low} to ${high}`).toBeLessThanOrEqual(1680);
      }
    }
  });

  it('layoutInterval_WhenBarsThatCrossZeroNeedRoomForTheirWords_ShouldMakeIt', () => {
    const rows = [
      {
        label: 'Signed-in visitors, phone',
        n: 16400,
        effect: -1.2345,
        low: -2.4567,
        high: -0.0123,
      },
      { label: 'Checkout completion rate', n: 17300, effect: 0.8765, low: -0.2346, high: 1.9876 },
    ];
    const layout = lay(data(rows, { unit: '%' }), 820, 620)!;
    expect(layout).toBeDefined();
    expect(Math.abs(layout.rangeX[1]! - layout.zero)).toBeGreaterThan(0);
  });

  it('layoutInterval_WhenNamesCannotFit_ShouldGiveNothing', () => {
    const rows = eight.map((r) => ({ ...r, label: 'W'.repeat(28) }));
    expect(lay(data(rows), 820, 620)).toBeUndefined();
  });

  it('layoutInterval_WhenNumbersAreTooLongToStandClearOfZero_ShouldGiveNothing', () => {
    expect(lay(data([row(-1e12, 0.000001, 0)]), 820, 620)).toBeUndefined();
  });
});
