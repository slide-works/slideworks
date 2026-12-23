import { describe, expect, it } from 'vitest';
import {
  AXIS_TEXT,
  MIN_TEXT,
  areaStyle,
  barStyle,
  baseOption,
  categoryAxis,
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
  accent: 'accent',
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
    expect(lineStyle(t, 'main').color).toBe('accent');
    expect(lineStyle(t, 'quiet').color).toBe('past');
    expect(lineStyle(t, 'compare').type).toEqual([1, 11]);
    expect(barStyle(t, 'quiet', [0, 8, 8, 0]).color).toBe('past');
    expect(hiddenValueAxis.show).toBe(false);
  });

  it('draws the area under a line as one flat tint, not a gradient', () => {
    const area = areaStyle(t);
    expect(typeof area.color).toBe('string');
    expect(area.opacity).toBeLessThan(0.3);
  });
});
