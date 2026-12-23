// @vitest-environment node
import { describe, expect, it } from 'vitest';
import table from '@contracts/code-fit.json';
import { codeFit, columnsOf } from './codeFit';

type Row = {
  note: string;
  width: number;
  height: number;
  panels: { lines: number; columns: number; wide?: boolean }[];
  fontSize: number | null;
};

// A panel of the row's size: its first line is the longest, the rest are one letter.
function textOf({ lines, columns, wide }: Row['panels'][number]): string {
  const first = wide ? '日'.repeat(columns / 2) : 'x'.repeat(columns);
  return [first, ...Array.from({ length: lines - 1 }, () => 'y')].join('\n');
}

describe('codeFit', () => {
  it.each((table.rows as Row[]).map((row) => [row.note, row] as const))('%s', (_note, row) => {
    const panels = row.panels.map((p) => ({ text: textOf(p) }));

    expect(codeFit({ panels, width: row.width, height: row.height })).toBe(row.fontSize);
  });

  it('no panel gives null', () => {
    expect(codeFit({ panels: [], width: 1680, height: 580 })).toBeNull();
  });
});

describe('columnsOf', () => {
  it('counts a wide character as 2', () => {
    expect(columnsOf('日本語')).toBe(6);
    expect(columnsOf('ab日')).toBe(4);
  });

  it('counts a combining mark with its letter', () => {
    expect(columnsOf('éx')).toBe(2);
  });
});
