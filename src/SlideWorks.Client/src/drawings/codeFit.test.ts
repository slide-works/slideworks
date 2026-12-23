// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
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

  it('counts a rocket and a car as 2, as every wide emoji is', () => {
    // The same line as CodeFitTests in Core: rocket, space, deploy, space, car.
    expect(columnsOf('\u{1F680} deploy \u{1F697}')).toBe(12);
  });

  it('counts a combining mark with its letter', () => {
    expect(columnsOf('éx')).toBe(2);
  });
});

describe('codeFit without Intl.Segmenter', () => {
  // A fresh copy of the module, loaded while Intl.Segmenter is what the test put there.
  async function loadWithout(): Promise<typeof import('./codeFit')> {
    const original = Object.getOwnPropertyDescriptor(Intl, 'Segmenter');
    try {
      delete (Intl as { Segmenter?: unknown }).Segmenter;
      vi.resetModules();
      const fresh = await import('./codeFit');
      // The segmenter is made at the first count, so it is made in here.
      expect(fresh.columnsOf('x')).toBe(1);
      return fresh;
    } finally {
      if (original !== undefined) Object.defineProperty(Intl, 'Segmenter', original);
      vi.resetModules();
    }
  }

  it('still imports and counts code points when the browser has none', async () => {
    const fresh = await loadWithout();

    expect(Intl.Segmenter).toBeTypeOf('function');
    expect(fresh.columnsOf('日本語')).toBe(6);
    // A code point outside the BMP is one character, not two UTF-16 units.
    expect(fresh.columnsOf('x\u{1F600}')).toBe(3);
    expect(fresh.codeFit({ panels: [{ text: 'x'.repeat(110) }], width: 1680, height: 580 })).toBe(
      24,
    );
    expect(
      fresh.codeFit({ panels: [{ text: 'x'.repeat(111) }], width: 1680, height: 580 }),
    ).toBeNull();
  });
});

describe('codeFit lines', () => {
  const fit = (text: string) => codeFit({ panels: [{ text }], width: 1680, height: 580 });

  it('counts a blank line as a line', () => {
    expect(fit(Array(12).fill('x').join('\n'))).toBe(24);
    expect(fit(['x', '', 'x', ...Array(9).fill('x')].join('\n'))).toBe(24);
    expect(fit([...Array(12).fill('x'), '', ''].join('\n'))).toBeNull();
  });

  it('counts a trailing newline as one more line', () => {
    expect(fit(Array(12).fill('x').join('\n') + '\n')).toBeNull();
    expect(fit(Array(11).fill('x').join('\n') + '\n')).toBe(24);
  });

  it('counts a carriage return as one column, as the server refuses it before it counts', () => {
    expect(columnsOf('x\r')).toBe(2);
    expect(fit('x'.repeat(109) + '\r')).toBe(24);
    expect(fit('x'.repeat(110) + '\r')).toBeNull();
    expect(fit(Array(12).fill('x').join('\r\n'))).toBe(24);
  });
});
