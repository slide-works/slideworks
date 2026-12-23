import { describe, expect, it } from 'vitest';
import { chartDescription, chartTitle } from './describeChart';

const chart = {
  kind: 'bar' as const,
  xLabels: ['Q1', 'Q2', 'Q3'],
  series: [
    { name: 'Payments', values: [10, 8.5, 37500] },
    { name: 'Search', values: [-2, 0, 1_000_000_000] },
  ],
};

describe('chartTitle', () => {
  it('names the kind and the series', () => {
    expect(chartTitle(chart)).toBe('Bar chart: Payments, Search');
    expect(chartTitle({ ...chart, kind: 'line' })).toBe('Line chart: Payments, Search');
  });
});

describe('chartDescription', () => {
  it('lists every series value against its x label, with the unit', () => {
    expect(chartDescription({ ...chart, yUnit: 'days' })).toBe(
      'Payments (days): Q1 10, Q2 8.5, Q3 37,500. Search (days): Q1 -2, Q2 0, Q3 1,000,000,000.',
    );
  });

  it('places the marker on or between the x labels', () => {
    expect(chartDescription({ ...chart, marker: { x: 2, label: 'Flags on' } })).toMatch(
      / Marker "Flags on" at Q2\.$/,
    );
    expect(chartDescription({ ...chart, marker: { x: 2.5, label: 'Launch' } })).toMatch(
      / Marker "Launch" between Q2 and Q3\.$/,
    );
    expect(chartDescription({ ...chart, marker: { x: 0.5, label: 'Start' } })).toMatch(
      / Marker "Start" before Q1\.$/,
    );
    expect(chartDescription({ ...chart, marker: { x: 3.5, label: 'End' } })).toMatch(
      / Marker "End" after Q3\.$/,
    );
  });
});

describe('chart highlight, comparison and totals', () => {
  it('says the highlighted series and the comparison line', () => {
    const text = chartDescription({
      ...chart,
      highlight: 2,
      compare: { name: 'Target', values: [9, 9, 9] },
      yUnit: 'days',
    });
    expect(text).toContain('Highlighted: Search.');
    expect(text).toContain('Compared with Target (days): Q1 9, Q2 9, Q3 9.');
  });

  it('gives the totals of the first and last column of a stacked chart', () => {
    const stacked = {
      kind: 'stacked' as const,
      xLabels: ['Q1', 'Q2', 'Q3'],
      series: [
        { name: 'A', values: [1, 2, 3] },
        { name: 'B', values: [4, 5, 6] },
      ],
    };
    expect(chartTitle(stacked)).toBe('Stacked column chart: A, B');
    expect(chartDescription(stacked)).toContain('Total: Q1 5, Q3 9.');
  });

  it('writes a stacked total without float noise', () => {
    const noisy = {
      kind: 'stacked' as const,
      xLabels: ['Q1', 'Q2'],
      series: [
        { name: 'A', values: [0.1, 45.1] },
        { name: 'B', values: [0.2, 30.2] },
        { name: 'C', values: [0, 24.7] },
      ],
    };
    expect(chartDescription(noisy)).toContain('Total: Q1 0.3, Q2 100.');
  });
});
