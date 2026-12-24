import { describe, expect, it } from 'vitest';
import {
  AXIS_TEXT,
  MIN_TEXT,
  areaStyle,
  barStyle,
  baseOption,
  categoryAxis,
  endDot,
  hiddenValueAxis,
  labelStyle,
  lineStyle,
  spreadLabels,
  valueAxis,
} from './chartBase';
import type { DrawTokens } from './tokens';

// Stand-in values: the base only passes them on.
const t: DrawTokens = {
  ink: 'ink',
  muted: 'muted',
  grid: 'grid',
  card: 'card',
  paper: 'paper',
  accent: '#2f5bea',
  accentPast: 'past',
  good: 'good',
  bad: 'bad',
  warn: 'warn',
  fontBody: 'body-font',
  fontHead: 'head-font',
};

const gaps = (ys: number[]) => {
  const sorted = [...ys].sort((a, b) => a - b);
  return sorted.slice(1).map((y, i) => y - sorted[i]!);
};

describe('spreadLabels', () => {
  it('leaves labels that are far enough apart where they are', () => {
    expect(spreadLabels([10, 100, 200], 30)).toEqual([10, 100, 200]);
  });

  it('keeps the order and the gap of three equal values', () => {
    const ys = spreadLabels([50, 50, 50], 30);
    expect(ys[0]!).toBeLessThan(ys[1]!);
    expect(ys[1]!).toBeLessThan(ys[2]!);
    expect(gaps(ys)).toEqual([30, 30]);
    expect(ys[1]).toBe(50);
  });

  it('keeps the order of labels given in any order', () => {
    const ys = spreadLabels([80, 71, 75], 20);
    expect(ys[1]!).toBeLessThan(ys[2]!);
    expect(ys[2]!).toBeLessThan(ys[0]!);
    expect(Math.min(...gaps(ys))).toBeGreaterThanOrEqual(20 - 1e-9);
  });

  it('pushes a chain apart as far as it needs to', () => {
    const ys = spreadLabels([0, 10, 20, 30, 100], 25);
    expect(Math.min(...gaps(ys))).toBeGreaterThanOrEqual(25 - 1e-9);
    expect(ys[4]).toBe(100);
  });

  it('keeps labels inside the bounds while there is room', () => {
    expect(spreadLabels([0, 0, 0], 30, { min: 0, max: 100 })).toEqual([0, 30, 60]);
    expect(spreadLabels([100, 100, 100], 30, { min: 0, max: 100 })).toEqual([40, 70, 100]);
    expect(spreadLabels([50, 50, 50], 30, { min: 0, max: 100 })).toEqual([20, 50, 80]);
    const ys = spreadLabels([-20, 5, 90, 140], 25, { min: 0, max: 120 });
    expect(Math.min(...ys)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...ys)).toBeLessThanOrEqual(120);
    expect(Math.min(...gaps(ys))).toBeGreaterThanOrEqual(25 - 1e-9);
  });

  it('keeps the gap and the order, starting at the minimum, when there is no room', () => {
    // Three labels need 60 and there are 40: the gap wins and the last runs past the maximum.
    expect(spreadLabels([20, 20, 20], 30, { min: 0, max: 40 })).toEqual([0, 30, 60]);
    expect(spreadLabels([30, 10, 20], 30, { min: 0, max: 40 })).toEqual([60, 0, 30]);
  });

  it('copes with no labels and one', () => {
    expect(spreadLabels([], 30)).toEqual([]);
    expect(spreadLabels([7], 30)).toEqual([7]);
  });
});

// Every font size an option sets, wherever it sits.
function fontSizes(value: unknown): number[] {
  if (typeof value !== 'object' || value === null) return [];
  return Object.entries(value).flatMap(([key, inner]) =>
    key === 'fontSize' && typeof inner === 'number' ? [inner] : fontSizes(inner),
  );
}

describe('the chart base', () => {
  it('draws no animation, legend or tooltip', () => {
    const base = baseOption(t);
    expect(base.animation).toBe(false);
    expect(base).not.toHaveProperty('legend');
    expect(base).not.toHaveProperty('tooltip');
  });

  it('never sets text under the minimum, even when asked to', () => {
    expect(labelStyle(t, 'ink', 10).fontSize).toBe(MIN_TEXT);
    const sizes = fontSizes([
      baseOption(t),
      categoryAxis(t, ['a']),
      valueAxis(t, '{value}%'),
      labelStyle(t, 'ink'),
    ]);
    expect(sizes.length).toBeGreaterThan(3);
    expect(Math.min(...sizes)).toBeGreaterThanOrEqual(MIN_TEXT);
    expect(AXIS_TEXT).toBeGreaterThanOrEqual(MIN_TEXT);
  });

  it('takes the font and colours from the tokens', () => {
    expect(categoryAxis(t, ['a']).axisLabel.fontFamily).toBe('body-font');
    expect(valueAxis(t).splitLine.lineStyle.color).toBe('grid');
    expect(lineStyle(t, 'main').color).toBe('#2f5bea');
    expect(lineStyle(t, 'quiet').color).toBe('past');
    expect(lineStyle(t, 'compare').type).toEqual([1, 11]);
    expect(barStyle(t, 'quiet', [0, 8, 8, 0]).color).toBe('past');
    expect(hiddenValueAxis.show).toBe(false);
  });

  it('fades the area under the highlighted line from the accent to nothing, and draws no other gradient', () => {
    const { color } = areaStyle(t);
    expect(color.type).toBe('linear');
    expect([color.x, color.y, color.x2, color.y2]).toEqual([0, 0, 0, 1]);
    expect(color.colorStops.map((stop) => stop.offset)).toEqual([0, 1]);
    expect(color.colorStops[0]!.color).toBe('#2f5bea4d');
    expect(color.colorStops[1]!.color).toBe('#2f5bea00');
    expect(
      JSON.stringify([barStyle(t, 'main', [0, 0, 0, 0]), endDot(t), lineStyle(t, 'main')]),
    ).not.toContain('colorStops');
  });

  it('fades the area to nothing at the zero line, and stronger towards the line on both sides, when zero is inside its box', () => {
    const stops = (zero?: number) =>
      areaStyle(t, zero).color.colorStops.map((s) => [s.offset, s.color]);
    // Zero in the middle of the box: strong at both ends, nothing between.
    expect(stops(0.25)).toEqual([
      [0, '#2f5bea4d'],
      [0.25, '#2f5bea00'],
      [1, '#2f5bea4d'],
    ]);
    // Zero at the top of the box (a line below zero everywhere): nothing at the top, strong at the line.
    expect(stops(0)).toEqual([
      [0, '#2f5bea00'],
      [1, '#2f5bea4d'],
    ]);
    // Zero at the bottom, or not given: as before.
    expect(stops(1)).toEqual(stops(undefined));
    expect(stops(undefined)).toEqual([
      [0, '#2f5bea4d'],
      [1, '#2f5bea00'],
    ]);
  });

  it('rings the end dot in the ground it sits on', () => {
    expect(endDot(t).borderColor).toBe('paper');
    expect(endDot(t, t.card).borderColor).toBe('card');
  });
});
